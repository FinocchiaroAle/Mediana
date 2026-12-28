import { describe, expect, it } from 'vitest';
import { SOLITAIRE_INITIAL_JOKERS, SOLITAIRE_INITIAL_RELICS } from '../../../src/engine/constants.ts';
import { createInitialGame } from '../../../src/engine/index.ts';
import {
  clearActiveMatch,
  loadSavedMatch,
  loadSettings,
  loadSolitaireUnlocks,
  loadStats,
  recordMatchResult,
  resetStats,
  saveActiveMatch,
  saveSettings,
  STORAGE_KEYS,
  unlockNextSolitaireReward,
} from '../../../src/storage/store.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('Local Persistence Store', () => {
  it('saves, loads, and clears active matches cleanly', () => {
    const storage = createMemoryStorage();
    const gs = createInitialGame({
      mode: '2p',
      duration: 'short',
      seed: 123,
      players: [
        { name: 'G1', seatType: 'human' },
        { name: 'IA', seatType: 'ai', aiTier: 'novizio' },
      ],
    });

    saveActiveMatch(
      {
        version: 1,
        gameState: gs,
        lastRevealedHumanId: 0,
        lastSetup: {
          mode: '2p',
          duration: 'short',
          seats: [
            { name: 'G1', seatType: 'human' },
            { name: 'IA', seatType: 'ai', aiTier: 'novizio' },
          ],
        },
      },
      storage,
    );

    const loaded = loadSavedMatch(storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.gameState.ora).toBe(gs.ora);
    expect(loaded?.gameState.phase).toBe(gs.phase);

    clearActiveMatch(storage);
    expect(loadSavedMatch(storage)).toBeNull();
  });

  it('recovers cleanly from corrupted JSON in all storage keys', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEYS.activeMatch, '{corrupt');
    storage.setItem(STORAGE_KEYS.settings, '[[invalid');
    storage.setItem(STORAGE_KEYS.stats, 'not-json');
    storage.setItem(STORAGE_KEYS.unlocks, '{bad');

    expect(loadSavedMatch(storage)).toBeNull();
    expect(loadSettings(storage).theme).toBe('biscotto');
    expect(loadStats(storage)['3p'].played).toBe(0);
    expect(loadSolitaireUnlocks(storage).unlockedRelics).toEqual(SOLITAIRE_INITIAL_RELICS);

    // Legacy theme values migrate cleanly to default 'biscotto'
    storage.setItem(STORAGE_KEYS.settings, JSON.stringify({ theme: 'pastello-alba', soundEnabled: false }));
    expect(loadSettings(storage)).toEqual({
      theme: 'biscotto',
      soundEnabled: false,
      hapticsEnabled: true,
      reducedMotion: false,
    });
  });

  it('partitions mode stats across 1p, 2p, 3p, 4p and resets cleanly', () => {
    const storage = createMemoryStorage();
    recordMatchResult('solitaire', 'won', 10, storage);
    recordMatchResult('3p', 'won', 11, storage);
    recordMatchResult('3p', 'lost', 6, storage);
    recordMatchResult('4p', 'drawn', 9, storage);

    const stats = loadStats(storage);
    expect(stats.solitaire).toEqual({ played: 1, won: 1, drawn: 0, bestSigilli: 10 });
    expect(stats['2p']).toEqual({ played: 0, won: 0, drawn: 0, bestSigilli: 0 });
    expect(stats['3p']).toEqual({ played: 2, won: 1, drawn: 0, bestSigilli: 11 });
    expect(stats['4p']).toEqual({ played: 1, won: 0, drawn: 1, bestSigilli: 9 });

    const cleared = resetStats(storage);
    expect(cleared['3p'].played).toBe(0);
  });

  it('tracks Solitaire progressive unlocks and persists settings', () => {
    const storage = createMemoryStorage();
    saveSettings(
      { theme: 'oceano', soundEnabled: false, hapticsEnabled: false, reducedMotion: true },
      storage,
    );
    expect(loadSettings(storage)).toEqual({
      theme: 'oceano',
      soundEnabled: false,
      hapticsEnabled: false,
      reducedMotion: true,
    });

    const initial = loadSolitaireUnlocks(storage);
    expect(initial.unlockedRelics).toEqual(SOLITAIRE_INITIAL_RELICS);
    expect(initial.unlockedJokers).toEqual(SOLITAIRE_INITIAL_JOKERS);

    const u1 = unlockNextSolitaireReward(storage);
    expect(u1.newlyUnlocked).toBe('bussola');
    const u2 = unlockNextSolitaireReward(storage);
    expect(u2.newlyUnlocked).toBe('fiche_doro');
    const u3 = unlockNextSolitaireReward(storage);
    expect(u3.newlyUnlocked).toBe('jolly_ladro');
    const u4 = unlockNextSolitaireReward(storage);
    expect(u4.newlyUnlocked).toBeNull();
  });
});
