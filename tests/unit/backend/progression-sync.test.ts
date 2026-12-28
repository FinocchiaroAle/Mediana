import { describe, expect, it } from 'vitest';
import { SOLITAIRE_INITIAL_JOKERS, SOLITAIRE_INITIAL_RELICS } from '../../../src/engine/constants.ts';
import {
  ACHIEVEMENT_DEFS,
  computeLevelInfo,
  EMPTY_PROGRESSION,
  mergeProfilesLossless,
  recordProgressionAfterMatch,
} from '../../../src/progression/profileData.ts';
import { LocalAuthAdapter } from '../../../src/backend/localAuthAdapter.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

describe('Progression, 12 Achievements & Lossless Sync', () => {
  it('computes XP levels and awards all 12 achievements deterministically without duplicates', () => {
    expect(ACHIEVEMENT_DEFS).toHaveLength(12);
    expect(computeLevelInfo(0).level).toBe(1);
    expect(computeLevelInfo(100).level).toBe(2);

    const storage = createMemoryStorage();
    recordProgressionAfterMatch(
      {
        mode: 'solitaire',
        outcome: 'won',
        sigilli: 9,
        durationSec: 210,
        betsWonDelta: 5,
        hadAllInWin: true,
        usedJolly: true,
        combosActivated: ['scala', 'dominio'],
        housesPlayed: ['alba', 'zenit'],
      },
      1,
      storage,
      'm-1',
    );
    recordProgressionAfterMatch(
      {
        mode: '4p',
        outcome: 'won',
        sigilli: 6,
        durationSec: 320,
        betsWonDelta: 0,
        hadAllInWin: false,
        usedJolly: false,
        combosActivated: ['coppia'],
        housesPlayed: ['tramonto'],
      },
      2,
      storage,
      'm-2',
    );
    const res3 = recordProgressionAfterMatch(
      {
        mode: '2p',
        outcome: 'won',
        sigilli: 5,
        durationSec: 180,
        betsWonDelta: 1,
        hadAllInWin: false,
        usedJolly: false,
        combosActivated: [],
        housesPlayed: ['notte'],
      },
      10,
      storage,
      'm-3',
    );

    expect(Object.keys(res3.profile.unlockedAchievements)).toHaveLength(12);
    expect(res3.profile.winStreak).toBe(3);
    expect(res3.profile.bestComboName).toBe('Dominio');
    expect(res3.profile.recentMatches).toHaveLength(3);
  });

  it('merges guest and cloud profiles idempotently by clientMatchId without duplicating unlocks', () => {
    const storageA = createMemoryStorage();
    const guestRec = recordProgressionAfterMatch(
      {
        mode: '2p',
        outcome: 'won',
        sigilli: 6,
        durationSec: 140,
        betsWonDelta: 2,
        hadAllInWin: false,
        usedJolly: true,
        combosActivated: ['coppia'],
        housesPlayed: ['alba'],
      },
      1,
      storageA,
      'shared-match-1',
    ).profile;

    const merged = mergeProfilesLossless({
      guest: guestRec,
      cloud: {
        ...EMPTY_PROGRESSION,
        xp: 20,
        recentMatches: guestRec.recentMatches, // Already synced match
        unlockedAchievements: { first_match: '2026-12-01T10:00:00.000Z' },
      },
      guestStats: {
        solitaire: { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
        '2p': { played: 1, won: 1, drawn: 0, bestSigilli: 6 },
        '3p': { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
        '4p': { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
      },
      cloudStats: {
        solitaire: { played: 1, won: 1, drawn: 0, bestSigilli: 8 },
        '2p': { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
        '3p': { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
        '4p': { played: 0, won: 0, drawn: 0, bestSigilli: 0 },
      },
      guestUnlocks: {
        unlockedRelics: [...SOLITAIRE_INITIAL_RELICS, 'bussola'],
        unlockedJokers: SOLITAIRE_INITIAL_JOKERS,
      },
      cloudUnlocks: {
        unlockedRelics: SOLITAIRE_INITIAL_RELICS,
        unlockedJokers: [...SOLITAIRE_INITIAL_JOKERS, 'jolly_ladro'],
      },
    });

    expect(merged.progression.recentMatches).toHaveLength(1);
    expect(merged.unlocks.unlockedRelics).toContain('bussola');
    expect(merged.unlocks.unlockedJokers).toContain('jolly_ladro');
    expect(merged.stats.solitaire.bestSigilli).toBe(8);
    expect(merged.stats['2p'].won).toBe(1);
  });

  it('local auth adapter supports signup, friend request, accept, block & delete account cleanly', async () => {
    const ls = createMemoryStorage();
    (globalThis as unknown as { window?: { localStorage: Storage } }).window = { localStorage: ls };
    const auth = new LocalAuthAdapter();

    const s1 = await auth.signUp({
      username: 'AliceOne',
      email: 'alice@meridiana.test',
      password: 'Password123',
      avatar: { shape: 'circle', color: 'alba', symbol: 'sun' },
      guestProgression: EMPTY_PROGRESSION,
    });
    expect(s1.profile.username).toBe('AliceOne');
    expect(await auth.isUsernameAvailable('AliceOne')).toBe(false);
    expect(await auth.isUsernameAvailable('BobTwo')).toBe(true);

    const s2 = await auth.signUp({
      username: 'BobTwo',
      email: 'bob@meridiana.test',
      password: 'Password123',
      avatar: { shape: 'hex', color: 'notte', symbol: 'moon' },
      guestProgression: EMPTY_PROGRESSION,
    });
    await auth.sendFriendRequest(s1.profile.friendCode);

    await auth.signIn('alice@meridiana.test', 'Password123');
    const snapA = await auth.loadFriends();
    expect(snapA.requests).toHaveLength(1);
    await auth.respondFriendRequest(snapA.requests[0]!.friendshipId, 'accepted');

    const acceptedA = await auth.loadFriends();
    expect(acceptedA.friends.map((f) => f.username)).toEqual(['BobTwo']);

    // Blocking removes friendship & prevents re-listing
    await auth.blockUser(s2.profile.id);
    expect((await auth.loadFriends()).friends).toHaveLength(0);

    // Deleting account removes user completely
    await auth.deleteAccount();
    expect(await auth.getCurrentSession()).toBeNull();
    await expect(auth.signIn('alice@meridiana.test', 'Password123')).rejects.toThrow();
  });
});
