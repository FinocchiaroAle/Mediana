import {
  SOLITAIRE_INITIAL_JOKERS,
  SOLITAIRE_INITIAL_RELICS,
} from '../engine/constants.ts';
import {
  computeLevelInfo,
  EMPTY_PROGRESSION,
  mergeProfilesLossless,
  type MatchRecord,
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
import { getLazySupabaseClient } from './supabaseClient.ts';
import {
  BackendError,
  type AccountProfile,
  type AccountSessionData,
  type FriendRequestItem,
  type FriendSnapshot,
  type FriendSummary,
} from './types.ts';

function mapSupabaseFailure(err: unknown): BackendError {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new BackendError('OFFLINE', 'Nessuna connessione internet.');
  }
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err);

  if (/503|failed to fetch|network|timeout|pgrst/i.test(msg)) {
    return new BackendError(
      'PAUSED',
      'Server Supabase temporaneamente non raggiungibile o in pausa (riattiva dalla dashboard Supabase).',
    );
  }
  if (/invalid login credentials/i.test(msg)) {
    return new BackendError('INVALID_CREDENTIALS', 'Email o password non corretti.');
  }
  if (/username/i.test(msg) && /unique|duplicate/i.test(msg)) {
    return new BackendError('USERNAME_TAKEN', 'Questo nome utente è già occupato.');
  }
  if (/already registered|user already exists/i.test(msg)) {
    return new BackendError('EMAIL_TAKEN', 'Email già registrata.');
  }
  if (/limit reached/i.test(msg)) {
    return new BackendError('RATE_LIMIT', 'Hai raggiunto il limite di richieste in sospeso (20).');
  }
  if (/block/i.test(msg)) {
    return new BackendError('BLOCKED', 'Operazione non disponibile verso questo utente.');
  }
  return new BackendError('UNKNOWN', msg || 'Errore di comunicazione con il server.');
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
    v = Math.imul(v ^ (i + 29), 1103515245) >>> 0;
  }
  return `MRD-${code}`;
}

export class SupabaseAdapter {
  public async isUsernameAvailable(username: string): Promise<boolean> {
    const sb = await getLazySupabaseClient();
    if (sb === null) return false;
    const { data, error } = await sb
      .from('profiles')
      .select('id')
      .ilike('username', username.trim())
      .limit(1);
    if (error) throw mapSupabaseFailure(error);
    return (data?.length ?? 0) === 0;
  }

  public async getCurrentSession(): Promise<AccountSessionData | null> {
    const sb = await getLazySupabaseClient();
    if (sb === null) return null;
    const { data: userRes, error: authErr } = await sb.auth.getUser();
    if (authErr || userRes.user === null) return null;
    const uid = userRes.user.id;

    const [{ data: prof, error: profErr }, { data: save }, { data: matches }, { data: achs }] =
      await Promise.all([
        sb.from('profiles').select('id,username,friend_code,avatar,level,xp,last_seen_at').eq('id', uid).maybeSingle(),
        sb.from('saves').select('settings,unlocks').eq('user_id', uid).maybeSingle(),
        sb
          .from('match_results')
          .select('client_match_id,mode,outcome,sigilli,duration_sec,best_combo,played_at')
          .eq('user_id', uid)
          .order('played_at', { ascending: false })
          .limit(20),
        sb.from('achievements').select('achievement_id,unlocked_at').eq('user_id', uid),
      ]);

    if (profErr) throw mapSupabaseFailure(profErr);
    if (prof === null) return null;

    const unlockedAch: Record<string, string> = {};
    for (const a of achs ?? []) {
      unlockedAch[String(a.achievement_id)] = String(a.unlocked_at);
    }
    const recentMatches: MatchRecord[] = (matches ?? []).map((m) => ({
      clientMatchId: String(m.client_match_id),
      mode: m.mode as MatchRecord['mode'],
      outcome: m.outcome as MatchRecord['outcome'],
      sigilli: Number(m.sigilli),
      durationSec: Number(m.duration_sec),
      bestCombo: String(m.best_combo ?? ''),
      playedAt: String(m.played_at),
    }));

    const cloudProgression: ProgressionProfile = {
      ...EMPTY_PROGRESSION,
      xp: Number(prof.xp ?? 0),
      unlockedAchievements: unlockedAch,
      recentMatches,
    };

    const unlocks: SolitaireUnlocks = save?.unlocks
      ? (save.unlocks as SolitaireUnlocks)
      : {
          unlockedRelics: [...SOLITAIRE_INITIAL_RELICS],
          unlockedJokers: [...SOLITAIRE_INITIAL_JOKERS],
        };

    return {
      profile: {
        id: String(prof.id),
        username: String(prof.username),
        friendCode: String(prof.friend_code),
        avatar: sanitizeAvatarConfig(prof.avatar),
        level: Number(prof.level ?? 1),
        xp: Number(prof.xp ?? 0),
        lastSeenAt: String(prof.last_seen_at),
      },
      progression: cloudProgression,
      stats: loadStats(),
      unlocks,
      ...(save?.settings ? { settings: save.settings as UserSettings } : {}),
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
    const sb = await getLazySupabaseClient();
    if (sb === null) throw new BackendError('NOT_CONFIGURED', 'Supabase non configurato.');
    const username = input.username.trim();
    const { data, error } = await sb.auth.signUp({
      email: input.email.trim(),
      password: input.password,
    });
    if (error || data.user === null) throw mapSupabaseFailure(error ?? 'Signup failed');

    const uid = data.user.id;
    const lvl = computeLevelInfo(input.guestProgression.xp).level;
    const friendCode = makeFriendCode(username);
    const { error: insErr } = await sb.from('profiles').insert({
      id: uid,
      username,
      friend_code: friendCode,
      avatar: input.avatar,
      level: lvl,
      xp: input.guestProgression.xp,
    });
    if (insErr) throw mapSupabaseFailure(insErr);

    await this.syncProgress({
      progression: input.guestProgression,
      stats: loadStats(),
      unlocks: loadSolitaireUnlocks(),
      settings: input.settings ?? { theme: 'biscotto', soundEnabled: true, hapticsEnabled: true, reducedMotion: false },
    });

    const session = await this.getCurrentSession();
    if (session === null) {
      throw new BackendError('UNKNOWN', 'Account creato: disattiva Confirm email in Supabase per entrare subito.');
    }
    return session;
  }

  public async signIn(email: string, password: string): Promise<AccountSessionData> {
    const sb = await getLazySupabaseClient();
    if (sb === null) throw new BackendError('NOT_CONFIGURED', 'Supabase non configurato.');
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw mapSupabaseFailure(error);
    const session = await this.getCurrentSession();
    if (session === null) throw new BackendError('NOT_FOUND', 'Profilo utente non trovato.');
    return session;
  }

  public async signInWithGoogle(): Promise<void> {
    const sb = await getLazySupabaseClient();
    if (sb === null) throw new BackendError('NOT_CONFIGURED', 'Configura prima Supabase in SUPABASE_SETUP.md.');
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (error) throw mapSupabaseFailure(error);
  }

  public async signOut(): Promise<void> {
    const sb = await getLazySupabaseClient();
    if (sb !== null) await sb.auth.signOut();
  }

  public async deleteAccount(): Promise<void> {
    const sb = await getLazySupabaseClient();
    if (sb === null) return;
    const { error } = await sb.rpc('delete_my_account');
    if (error) throw mapSupabaseFailure(error);
    await sb.auth.signOut();
  }

  public async updateProfile(patch: {
    readonly username?: string;
    readonly avatar?: AvatarConfig;
  }): Promise<AccountProfile> {
    const sb = await getLazySupabaseClient();
    if (sb === null) throw new BackendError('NOT_CONFIGURED', 'Supabase non configurato.');
    const { data: userRes } = await sb.auth.getUser();
    if (userRes.user === null) throw new BackendError('INVALID_CREDENTIALS', 'Sessione scaduta.');
    const uid = userRes.user.id;
    const updateObj: Record<string, unknown> = { last_seen_at: new Date().toISOString() };
    if (patch.username !== undefined) updateObj.username = patch.username.trim();
    if (patch.avatar !== undefined) updateObj.avatar = patch.avatar;

    const { data, error } = await sb
      .from('profiles')
      .update(updateObj)
      .eq('id', uid)
      .select('id,username,friend_code,avatar,level,xp,last_seen_at')
      .single();
    if (error) throw mapSupabaseFailure(error);
    return {
      id: String(data.id),
      username: String(data.username),
      friendCode: String(data.friend_code),
      avatar: sanitizeAvatarConfig(data.avatar),
      level: Number(data.level),
      xp: Number(data.xp),
      lastSeenAt: String(data.last_seen_at),
    };
  }

  public async syncProgress(data: {
    readonly progression: ProgressionProfile;
    readonly stats: AllModeStats;
    readonly unlocks: SolitaireUnlocks;
    readonly settings: UserSettings;
  }): Promise<void> {
    const sb = await getLazySupabaseClient();
    if (sb === null) return;
    const { data: userRes } = await sb.auth.getUser();
    if (userRes.user === null) return;
    const uid = userRes.user.id;

    const existing = await this.getCurrentSession();
    const merged = existing
      ? mergeProfilesLossless({
          guest: data.progression,
          cloud: existing.progression,
          guestStats: data.stats,
          cloudStats: existing.stats,
          guestUnlocks: data.unlocks,
          cloudUnlocks: existing.unlocks,
        })
      : { progression: data.progression, unlocks: data.unlocks };

    const lvl = computeLevelInfo(merged.progression.xp).level;
    await sb
      .from('profiles')
      .update({ xp: merged.progression.xp, level: lvl, last_seen_at: new Date().toISOString() })
      .eq('id', uid);

    await sb.from('saves').upsert({
      user_id: uid,
      settings: data.settings,
      unlocks: merged.unlocks,
      version: 1,
      updated_at: new Date().toISOString(),
    });

    if (merged.progression.recentMatches.length > 0) {
      await sb.from('match_results').upsert(
        merged.progression.recentMatches.map((m) => ({
          user_id: uid,
          client_match_id: m.clientMatchId,
          mode: m.mode,
          outcome: m.outcome,
          sigilli: m.sigilli,
          duration_sec: m.durationSec,
          best_combo: m.bestCombo,
          played_at: m.playedAt,
        })),
        { onConflict: 'user_id,client_match_id', ignoreDuplicates: true },
      );
    }

    const achIds = Object.keys(merged.progression.unlockedAchievements);
    if (achIds.length > 0) {
      await sb.from('achievements').upsert(
        achIds.map((aid) => ({
          user_id: uid,
          achievement_id: aid,
          unlocked_at: merged.progression.unlockedAchievements[aid]!,
        })),
        { onConflict: 'user_id,achievement_id', ignoreDuplicates: true },
      );
    }
  }

  public async loadFriends(): Promise<FriendSnapshot> {
    const sb = await getLazySupabaseClient();
    if (sb === null) return { friends: [], requests: [] };
    const { data: userRes } = await sb.auth.getUser();
    if (userRes.user === null) return { friends: [], requests: [] };
    const uid = userRes.user.id;

    const { data: rows, error } = await sb
      .from('friendships')
      .select('id,requester_id,addressee_id,status,created_at')
      .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`);
    if (error) throw mapSupabaseFailure(error);

    const peerIds = (rows ?? []).map((r) => (r.requester_id === uid ? r.addressee_id : r.requester_id));
    if (peerIds.length === 0) return { friends: [], requests: [] };

    const { data: profs, error: pErr } = await sb
      .from('profiles')
      .select('id,username,friend_code,avatar,level,xp,last_seen_at')
      .in('id', peerIds);
    if (pErr) throw mapSupabaseFailure(pErr);

    const profMap = new Map((profs ?? []).map((p) => [String(p.id), p]));
    const nowMs = Date.now();
    const friends: FriendSummary[] = [];
    const requests: FriendRequestItem[] = [];

    for (const r of rows ?? []) {
      const pid = String(r.requester_id === uid ? r.addressee_id : r.requester_id);
      const p = profMap.get(pid);
      if (!p) continue;
      if (r.status === 'accepted') {
        const seenMs = Date.parse(String(p.last_seen_at)) || 0;
        const { data: mRows } = await sb
          .from('match_results')
          .select('outcome,sigilli')
          .eq('user_id', pid);
        const mList = mRows ?? [];
        friends.push({
          id: pid,
          username: String(p.username),
          friendCode: String(p.friend_code),
          avatar: sanitizeAvatarConfig(p.avatar),
          level: Number(p.level),
          xp: Number(p.xp),
          lastSeenAt: String(p.last_seen_at),
          isOnline: nowMs - seenMs < 5 * 60 * 1000,
          matchesPlayed: mList.length,
          matchesWon: mList.filter((x) => x.outcome === 'won').length,
          bestSigilli: mList.reduce((acc, x) => Math.max(acc, Number(x.sigilli ?? 0)), 0),
        });
      } else if (r.status === 'pending') {
        requests.push({
          friendshipId: String(r.id),
          direction: r.addressee_id === uid ? 'incoming' : 'outgoing',
          user: {
            id: pid,
            username: String(p.username),
            friendCode: String(p.friend_code),
            avatar: sanitizeAvatarConfig(p.avatar),
            level: Number(p.level),
          },
          createdAt: String(r.created_at),
        });
      }
    }

    return { friends, requests };
  }

  public async sendFriendRequest(query: string): Promise<void> {
    const sb = await getLazySupabaseClient();
    if (sb === null) throw new BackendError('NOT_CONFIGURED', 'Supabase non configurato.');
    const { data: userRes } = await sb.auth.getUser();
    if (userRes.user === null) throw new BackendError('INVALID_CREDENTIALS', 'Accedi per continuare.');
    const uid = userRes.user.id;
    const q = query.trim();
    const { data: found, error } = await sb
      .from('profiles')
      .select('id')
      .or(`username.ilike.${q},friend_code.ilike.${q}`)
      .neq('id', uid)
      .limit(1)
      .maybeSingle();
    if (error) throw mapSupabaseFailure(error);
    if (!found) throw new BackendError('NOT_FOUND', 'Giocatore non trovato.');

    const { error: insErr } = await sb.from('friendships').insert({
      requester_id: uid,
      addressee_id: found.id,
      status: 'pending',
    });
    if (insErr) throw mapSupabaseFailure(insErr);
  }

  public async respondFriendRequest(
    friendshipId: string,
    decision: 'accepted' | 'declined' | 'cancel',
  ): Promise<void> {
    const sb = await getLazySupabaseClient();
    if (sb === null) return;
    if (decision === 'cancel' || decision === 'declined') {
      const { error } = await sb.from('friendships').delete().eq('id', friendshipId);
      if (error) throw mapSupabaseFailure(error);
      return;
    }
    const { error } = await sb
      .from('friendships')
      .update({ status: 'accepted' })
      .eq('id', friendshipId);
    if (error) throw mapSupabaseFailure(error);
  }

  public async removeFriend(friendId: string): Promise<void> {
    const sb = await getLazySupabaseClient();
    if (sb === null) return;
    const { data: userRes } = await sb.auth.getUser();
    if (userRes.user === null) return;
    const uid = userRes.user.id;
    const { error } = await sb
      .from('friendships')
      .delete()
      .or(`and(requester_id.eq.${uid},addressee_id.eq.${friendId}),and(requester_id.eq.${friendId},addressee_id.eq.${uid})`);
    if (error) throw mapSupabaseFailure(error);
  }

  public async blockUser(targetId: string): Promise<void> {
    const sb = await getLazySupabaseClient();
    if (sb === null) return;
    const { data: userRes } = await sb.auth.getUser();
    if (userRes.user === null) return;
    const { error } = await sb.from('blocks').insert({
      blocker_id: userRes.user.id,
      blocked_id: targetId,
    });
    if (error) throw mapSupabaseFailure(error);
  }
}
