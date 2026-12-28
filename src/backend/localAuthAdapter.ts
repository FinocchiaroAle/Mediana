import {
  SOLITAIRE_INITIAL_JOKERS,
  SOLITAIRE_INITIAL_RELICS,
} from '../engine/constants.ts';
import {
  computeLevelInfo,
  EMPTY_PROGRESSION,
  mergeProfilesLossless,
  type ProgressionProfile,
} from '../progression/profileData.ts';
import {
  loadSolitaireUnlocks,
  loadStats,
  type AllModeStats,
  type SolitaireUnlocks,
  type UserSettings,
} from '../storage/store.ts';
import { sanitizeAvatarConfig, type AvatarConfig } from '../ui/avatar.ts';
import {
  BackendError,
  type AccountProfile,
  type AccountSessionData,
  type FriendRequestItem,
  type FriendSnapshot,
  type FriendSummary,
} from './types.ts';

interface LocalUserRow {
  readonly id: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly profile: AccountProfile;
  readonly progression: ProgressionProfile;
  readonly stats: AllModeStats;
  readonly unlocks: SolitaireUnlocks;
  readonly settings?: UserSettings;
}

interface LocalFriendshipRow {
  readonly id: string;
  readonly requesterId: string;
  readonly addresseeId: string;
  readonly status: 'pending' | 'accepted' | 'declined';
  readonly createdAt: string;
}

interface LocalBlockRow {
  readonly blockerId: string;
  readonly blockedId: string;
}

interface LocalDbSchema {
  readonly users: Record<string, LocalUserRow>;
  readonly friendships: readonly LocalFriendshipRow[];
  readonly blocks: readonly LocalBlockRow[];
  readonly currentUserId: string | null;
}

const DB_KEY = 'meridiana:local_accounts_db_v1';

const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

function assertOnline(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new BackendError(
      'OFFLINE',
      'Nessuna connessione internet. Puoi comunque giocare come Ospite.',
    );
  }
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle !== undefined) {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

function makeFriendCode(seedStr: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let hash = 5381;
  for (let i = 0; i < seedStr.length; i++) {
    hash = ((hash << 5) + hash + seedStr.charCodeAt(i)) >>> 0;
  }
  let code = '';
  let v = hash ^ Date.now();
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.abs(v) % alphabet.length]!;
    v = Math.imul(v ^ (i + 17), 1103515245) >>> 0;
  }
  return `MRD-${code}`;
}

function readDb(storage?: Storage): LocalDbSchema {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (s === null) {
    return { users: {}, friendships: [], blocks: [], currentUserId: null };
  }
  try {
    const raw = s.getItem(DB_KEY);
    if (!raw) return { users: {}, friendships: [], blocks: [], currentUserId: null };
    const p = JSON.parse(raw) as Partial<LocalDbSchema>;
    return {
      users: p.users && typeof p.users === 'object' ? p.users : {},
      friendships: Array.isArray(p.friendships) ? p.friendships : [],
      blocks: Array.isArray(p.blocks) ? p.blocks : [],
      currentUserId: typeof p.currentUserId === 'string' ? p.currentUserId : null,
    };
  } catch {
    return { users: {}, friendships: [], blocks: [], currentUserId: null };
  }
}

function writeDb(db: LocalDbSchema, storage?: Storage): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (s === null) return;
  try {
    s.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    // Ignore
  }
}

function canonicalPair(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function isBlockedPair(db: LocalDbSchema, a: string, b: string): boolean {
  return db.blocks.some(
    (blk) => (blk.blockerId === a && blk.blockedId === b) || (blk.blockerId === b && blk.blockedId === a),
  );
}

export class LocalAuthAdapter {
  public async isUsernameAvailable(username: string, excludeUserId?: string): Promise<boolean> {
    if (!USERNAME_RE.test(username.trim())) return false;
    assertOnline();
    const db = readDb();
    const target = username.trim().toLowerCase();
    return !Object.values(db.users).some(
      (u) => u.id !== excludeUserId && u.profile.username.toLowerCase() === target,
    );
  }

  public async getCurrentSession(): Promise<AccountSessionData | null> {
    const db = readDb();
    if (db.currentUserId === null) return null;
    const u = db.users[db.currentUserId];
    if (u === undefined) return null;
    return {
      profile: u.profile,
      progression: u.progression,
      stats: u.stats,
      unlocks: u.unlocks,
      ...(u.settings !== undefined ? { settings: u.settings } : {}),
    };
  }

  public async signUp(input: {
    readonly username: string;
    readonly email: string;
    readonly password: string;
    readonly avatar: AvatarConfig;
    readonly guestProgression: ProgressionProfile;
    readonly settings?: UserSettings;
  }): Promise<AccountSessionData> {
    assertOnline();
    const username = input.username.trim();
    const email = input.email.trim().toLowerCase();
    if (!USERNAME_RE.test(username)) {
      throw new BackendError('INVALID_INPUT', 'Nome utente: 3–16 caratteri (lettere, numeri, _).');
    }
    if (!email.includes('@') || !email.includes('.')) {
      throw new BackendError('INVALID_INPUT', 'Inserisci un’email valida.');
    }
    if (input.password.length < 8) {
      throw new BackendError('INVALID_INPUT', 'La password deve avere almeno 8 caratteri.');
    }

    const db = readDb();
    if (Object.values(db.users).some((u) => u.profile.username.toLowerCase() === username.toLowerCase())) {
      throw new BackendError('USERNAME_TAKEN', 'Questo nome utente è già occupato.');
    }
    if (Object.values(db.users).some((u) => u.email === email)) {
      throw new BackendError('EMAIL_TAKEN', 'Esiste già un account con questa email.');
    }

    const id = `loc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const pwHash = await hashPassword(input.password, email);
    const now = new Date().toISOString();

    const emptyCloudStats: AllModeStats = {
      solitaire: { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
      '2p': { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
      '3p': { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
      '4p': { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
    };
    const merged = mergeProfilesLossless({
      guest: input.guestProgression,
      cloud: EMPTY_PROGRESSION,
      guestStats: loadStats(),
      cloudStats: emptyCloudStats,
      guestUnlocks: loadSolitaireUnlocks(),
      cloudUnlocks: {
        unlockedRelics: [...SOLITAIRE_INITIAL_RELICS],
        unlockedJokers: [...SOLITAIRE_INITIAL_JOKERS],
      },
      guestAvatar: sanitizeAvatarConfig(input.avatar),
    });

    const lvl = computeLevelInfo(merged.progression.xp).level;
    const profile: AccountProfile = {
      id,
      username,
      friendCode: makeFriendCode(username),
      avatar: merged.avatar,
      level: lvl,
      xp: merged.progression.xp,
      lastSeenAt: now,
    };

    const userRow: LocalUserRow = {
      id,
      email,
      passwordHash: pwHash,
      profile,
      progression: merged.progression,
      stats: merged.stats,
      unlocks: merged.unlocks,
      ...(input.settings !== undefined ? { settings: input.settings } : {}),
    };

    writeDb({
      ...db,
      users: { ...db.users, [id]: userRow },
      currentUserId: id,
    });

    return {
      profile,
      progression: merged.progression,
      stats: merged.stats,
      unlocks: merged.unlocks,
      ...(userRow.settings !== undefined ? { settings: userRow.settings } : {}),
    };
  }

  public async signIn(emailInput: string, password: string): Promise<AccountSessionData> {
    assertOnline();
    const email = emailInput.trim().toLowerCase();
    const db = readDb();
    const row = Object.values(db.users).find((u) => u.email === email);
    if (row === undefined) {
      throw new BackendError('INVALID_CREDENTIALS', 'Email o password non corretti.');
    }
    const pwHash = await hashPassword(password, email);
    if (pwHash !== row.passwordHash) {
      throw new BackendError('INVALID_CREDENTIALS', 'Email o password non corretti.');
    }

    const updatedProfile: AccountProfile = {
      ...row.profile,
      lastSeenAt: new Date().toISOString(),
    };
    const nextRow: LocalUserRow = { ...row, profile: updatedProfile };
    writeDb({
      ...db,
      users: { ...db.users, [row.id]: nextRow },
      currentUserId: row.id,
    });

    return {
      profile: updatedProfile,
      progression: nextRow.progression,
      stats: nextRow.stats,
      unlocks: nextRow.unlocks,
      ...(nextRow.settings !== undefined ? { settings: nextRow.settings } : {}),
    };
  }

  public async signOut(): Promise<void> {
    const db = readDb();
    writeDb({ ...db, currentUserId: null });
  }

  public async deleteAccount(): Promise<void> {
    assertOnline();
    const db = readDb();
    const uid = db.currentUserId;
    if (uid === null) return;
    const nextUsers = { ...db.users };
    delete nextUsers[uid];
    writeDb({
      users: nextUsers,
      friendships: db.friendships.filter((f) => f.requesterId !== uid && f.addresseeId !== uid),
      blocks: db.blocks.filter((b) => b.blockerId !== uid && b.blockedId !== uid),
      currentUserId: null,
    });
  }

  public async updateProfile(patch: {
    readonly username?: string;
    readonly avatar?: AvatarConfig;
  }): Promise<AccountProfile> {
    assertOnline();
    const db = readDb();
    const uid = db.currentUserId;
    if (uid === null || db.users[uid] === undefined) {
      throw new BackendError('INVALID_CREDENTIALS', 'Sessione scaduta.');
    }
    const row = db.users[uid]!;
    const nextUsername = patch.username?.trim() ?? row.profile.username;
    if (!USERNAME_RE.test(nextUsername)) {
      throw new BackendError('INVALID_INPUT', 'Nome utente: 3–16 caratteri (lettere, numeri, _).');
    }
    if (
      Object.values(db.users).some(
        (u) => u.id !== uid && u.profile.username.toLowerCase() === nextUsername.toLowerCase(),
      )
    ) {
      throw new BackendError('USERNAME_TAKEN', 'Questo nome utente è già occupato.');
    }
    const nextProfile: AccountProfile = {
      ...row.profile,
      username: nextUsername,
      avatar: patch.avatar ? sanitizeAvatarConfig(patch.avatar) : row.profile.avatar,
      lastSeenAt: new Date().toISOString(),
    };
    writeDb({
      ...db,
      users: { ...db.users, [uid]: { ...row, profile: nextProfile } },
    });
    return nextProfile;
  }

  public async syncProgress(data: {
    readonly progression: ProgressionProfile;
    readonly stats: AllModeStats;
    readonly unlocks: SolitaireUnlocks;
    readonly settings: UserSettings;
  }): Promise<void> {
    const db = readDb();
    const uid = db.currentUserId;
    if (uid === null || db.users[uid] === undefined) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const row = db.users[uid]!;
    const merged = mergeProfilesLossless({
      guest: data.progression,
      cloud: row.progression,
      guestStats: data.stats,
      cloudStats: row.stats,
      guestUnlocks: data.unlocks,
      cloudUnlocks: row.unlocks,
      cloudAvatar: row.profile.avatar,
    });
    const lvl = computeLevelInfo(merged.progression.xp).level;
    writeDb({
      ...db,
      users: {
        ...db.users,
        [uid]: {
          ...row,
          profile: {
            ...row.profile,
            xp: merged.progression.xp,
            level: lvl,
            lastSeenAt: new Date().toISOString(),
          },
          progression: merged.progression,
          stats: merged.stats,
          unlocks: merged.unlocks,
          settings: data.settings,
        },
      },
    });
  }

  public async loadFriends(): Promise<FriendSnapshot> {
    assertOnline();
    const db = readDb();
    const uid = db.currentUserId;
    if (uid === null) return { friends: [], requests: [] };

    const nowMs = Date.now();
    const friends: FriendSummary[] = [];
    const requests: FriendRequestItem[] = [];

    for (const f of db.friendships) {
      if (f.requesterId !== uid && f.addresseeId !== uid) continue;
      const otherId = f.requesterId === uid ? f.addresseeId : f.requesterId;
      if (isBlockedPair(db, uid, otherId)) continue;
      const other = db.users[otherId];
      if (other === undefined) continue;

      if (f.status === 'accepted') {
        const seenMs = Date.parse(other.profile.lastSeenAt) || 0;
        const played =
          other.stats.solitaire.played +
          other.stats['2p'].played +
          other.stats['3p'].played +
          other.stats['4p'].played;
        const won =
          other.stats.solitaire.won +
          other.stats['2p'].won +
          other.stats['3p'].won +
          other.stats['4p'].won;
        const bestSig = Math.max(
          other.stats.solitaire.bestSigilli,
          other.stats['2p'].bestSigilli,
          other.stats['3p'].bestSigilli,
          other.stats['4p'].bestSigilli,
        );
        friends.push({
          id: other.id,
          username: other.profile.username,
          friendCode: other.profile.friendCode,
          avatar: other.profile.avatar,
          level: other.profile.level,
          xp: other.profile.xp,
          lastSeenAt: other.profile.lastSeenAt,
          isOnline: nowMs - seenMs < 5 * 60 * 1000,
          matchesPlayed: played,
          matchesWon: won,
          bestSigilli: bestSig,
        });
      } else if (f.status === 'pending') {
        requests.push({
          friendshipId: f.id,
          direction: f.addresseeId === uid ? 'incoming' : 'outgoing',
          user: {
            id: other.id,
            username: other.profile.username,
            friendCode: other.profile.friendCode,
            avatar: other.profile.avatar,
            level: other.profile.level,
          },
          createdAt: f.createdAt,
        });
      }
    }

    return { friends, requests };
  }

  public async sendFriendRequest(query: string): Promise<void> {
    assertOnline();
    const q = query.trim().toLowerCase();
    if (!q) throw new BackendError('INVALID_INPUT', 'Inserisci un nome utente o codice amico.');
    const db = readDb();
    const uid = db.currentUserId;
    if (uid === null) throw new BackendError('INVALID_CREDENTIALS', 'Accedi per aggiungere amici.');

    const target = Object.values(db.users).find(
      (u) =>
        u.id !== uid &&
        !isBlockedPair(db, uid, u.id) &&
        (u.profile.username.toLowerCase() === q || u.profile.friendCode.toLowerCase() === q),
    );
    if (target === undefined) {
      throw new BackendError('NOT_FOUND', 'Nessun giocatore trovato con questo nome o codice.');
    }

    const pendingCount = db.friendships.filter(
      (f) => f.requesterId === uid && f.status === 'pending',
    ).length;
    if (pendingCount >= 20) {
      throw new BackendError('RATE_LIMIT', 'Hai troppe richieste in sospeso (massimo 20).');
    }

    const pair = canonicalPair(uid, target.id);
    const existing = db.friendships.find((f) => canonicalPair(f.requesterId, f.addresseeId) === pair);
    if (existing !== undefined) {
      if (existing.status === 'accepted') {
        throw new BackendError('INVALID_INPUT', 'Siete già amici.');
      }
      if (existing.status === 'pending') {
        throw new BackendError('INVALID_INPUT', 'Esiste già una richiesta in attesa.');
      }
    }

    const nextFriendships = db.friendships.filter(
      (f) => canonicalPair(f.requesterId, f.addresseeId) !== pair,
    );
    nextFriendships.push({
      id: `fr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      requesterId: uid,
      addresseeId: target.id,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    writeDb({ ...db, friendships: nextFriendships });
  }

  public async respondFriendRequest(
    friendshipId: string,
    decision: 'accepted' | 'declined' | 'cancel',
  ): Promise<void> {
    assertOnline();
    const db = readDb();
    const uid = db.currentUserId;
    if (uid === null) return;
    if (decision === 'cancel' || decision === 'declined') {
      writeDb({
        ...db,
        friendships: db.friendships.filter((f) => f.id !== friendshipId),
      });
      return;
    }
    writeDb({
      ...db,
      friendships: db.friendships.map((f) =>
        f.id === friendshipId && f.addresseeId === uid ? { ...f, status: 'accepted' } : f,
      ),
    });
  }

  public async removeFriend(friendId: string): Promise<void> {
    assertOnline();
    const db = readDb();
    const uid = db.currentUserId;
    if (uid === null) return;
    const pair = canonicalPair(uid, friendId);
    writeDb({
      ...db,
      friendships: db.friendships.filter((f) => canonicalPair(f.requesterId, f.addresseeId) !== pair),
    });
  }

  public async blockUser(targetId: string): Promise<void> {
    assertOnline();
    const db = readDb();
    const uid = db.currentUserId;
    if (uid === null || targetId === uid) return;
    const pair = canonicalPair(uid, targetId);
    const already = db.blocks.some((b) => b.blockerId === uid && b.blockedId === targetId);
    writeDb({
      ...db,
      friendships: db.friendships.filter((f) => canonicalPair(f.requesterId, f.addresseeId) !== pair),
      blocks: already ? db.blocks : [...db.blocks, { blockerId: uid, blockedId: targetId }],
    });
  }
}
