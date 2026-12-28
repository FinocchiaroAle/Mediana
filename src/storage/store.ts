import {
  SOLITAIRE_INITIAL_JOKERS,
  SOLITAIRE_INITIAL_RELICS,
  SOLITAIRE_UNLOCK_ORDER,
} from '../engine/constants.ts';
import type { DurationPreset, GameMode, GameState, JokerId, PlayerSetupConfig, RelicId } from '../engine/types.ts';
import type { ThemeId } from '../ui/i18n.ts';

export interface SetupConfigSelection {
  readonly mode: GameMode;
  readonly duration: DurationPreset;
  readonly seats: readonly PlayerSetupConfig[];
  readonly advancedRules?: boolean;
}

export const STORAGE_KEYS = {
  activeMatch: 'meridiana:active_match',
  settings: 'meridiana:settings',
  stats: 'meridiana:stats',
  unlocks: 'meridiana:unlocks',
  music: 'meridiana:music_enabled',
  sessionMode: 'meridiana:session_mode',
} as const;

export type SessionMode = 'guest' | 'account' | null;

export interface UserSettings {
  readonly theme: ThemeId;
  readonly soundEnabled: boolean;
  readonly hapticsEnabled: boolean;
  readonly reducedMotion: boolean;
}

export interface ModeStats {
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly bestSigilli: number;
}

export type AllModeStats = Readonly<Record<GameMode, ModeStats>>;

export interface SolitaireUnlocks {
  readonly unlockedRelics: readonly RelicId[];
  readonly unlockedJokers: readonly JokerId[];
}

export interface SavedMatchPayload {
  readonly version: 1;
  readonly gameState: GameState;
  readonly lastRevealedHumanId: number | null;
  readonly lastSetup: SetupConfigSelection;
}

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'biscotto',
  soundEnabled: true,
  hapticsEnabled: true,
  reducedMotion: false,
};

const EMPTY_MODE_STAT: ModeStats = {
  played: 0,
  won: 0,
  drawn: 0,
  bestSigilli: 0,
};

const DEFAULT_STATS: AllModeStats = {
  solitaire: { ...EMPTY_MODE_STAT },
  '2p': { ...EMPTY_MODE_STAT },
  '3p': { ...EMPTY_MODE_STAT },
  '4p': { ...EMPTY_MODE_STAT },
};

const DEFAULT_UNLOCKS: SolitaireUnlocks = {
  unlockedRelics: [...SOLITAIRE_INITIAL_RELICS],
  unlockedJokers: [...SOLITAIRE_INITIAL_JOKERS],
};

const VALID_THEMES = new Set<ThemeId>([
  'biscotto',
  'grafite',
  'oceano',
  'smeraldo',
]);

function resolveStorage(storage?: Storage): Storage | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function safeParseJson<T>(raw: string | null): T | null {
  if (raw === null || raw.trim() === '') {
    return null;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function loadSettings(storage?: Storage): UserSettings {
  const s = resolveStorage(storage);
  if (s === null) {
    return DEFAULT_SETTINGS;
  }
  const parsed = safeParseJson<Partial<UserSettings>>(s.getItem(STORAGE_KEYS.settings));
  if (parsed === null || typeof parsed !== 'object') {
    return DEFAULT_SETTINGS;
  }
  const theme =
    parsed.theme !== undefined && VALID_THEMES.has(parsed.theme)
      ? parsed.theme
      : DEFAULT_SETTINGS.theme;
  return {
    theme,
    soundEnabled:
      typeof parsed.soundEnabled === 'boolean'
        ? parsed.soundEnabled
        : DEFAULT_SETTINGS.soundEnabled,
    hapticsEnabled:
      typeof parsed.hapticsEnabled === 'boolean'
        ? parsed.hapticsEnabled
        : DEFAULT_SETTINGS.hapticsEnabled,
    reducedMotion:
      typeof parsed.reducedMotion === 'boolean'
        ? parsed.reducedMotion
        : DEFAULT_SETTINGS.reducedMotion,
  };
}

export function saveSettings(settings: UserSettings, storage?: Storage): void {
  const s = resolveStorage(storage);
  if (s === null) {
    return;
  }
  try {
    s.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

function sanitizeModeStat(raw: unknown): ModeStats {
  if (raw === null || typeof raw !== 'object') {
    return { ...EMPTY_MODE_STAT };
  }
  const r = raw as Partial<ModeStats>;
  return {
    played: typeof r.played === 'number' && Number.isFinite(r.played) ? r.played : 0,
    won: typeof r.won === 'number' && Number.isFinite(r.won) ? r.won : 0,
    drawn: typeof r.drawn === 'number' && Number.isFinite(r.drawn) ? r.drawn : 0,
    bestSigilli:
      typeof r.bestSigilli === 'number' && Number.isFinite(r.bestSigilli)
        ? r.bestSigilli
        : 0,
  };
}

export function loadStats(storage?: Storage): AllModeStats {
  const s = resolveStorage(storage);
  if (s === null) {
    return DEFAULT_STATS;
  }
  const parsed = safeParseJson<Partial<Record<GameMode, unknown>>>(
    s.getItem(STORAGE_KEYS.stats),
  );
  if (parsed === null || typeof parsed !== 'object') {
    return DEFAULT_STATS;
  }
  return {
    solitaire: sanitizeModeStat(parsed.solitaire),
    '2p': sanitizeModeStat(parsed['2p']),
    '3p': sanitizeModeStat(parsed['3p']),
    '4p': sanitizeModeStat(parsed['4p']),
  };
}

export function recordMatchResult(
  mode: GameMode,
  outcome: 'won' | 'lost' | 'drawn',
  playerSigilli: number,
  storage?: Storage,
): AllModeStats {
  const current = loadStats(storage);
  const prev = current[mode];
  const nextModeStat: ModeStats = {
    played: prev.played + 1,
    won: prev.won + (outcome === 'won' ? 1 : 0),
    drawn: prev.drawn + (outcome === 'drawn' ? 1 : 0),
    bestSigilli: Math.max(prev.bestSigilli, playerSigilli),
  };
  const updated: AllModeStats = {
    ...current,
    [mode]: nextModeStat,
  };
  const s = resolveStorage(storage);
  if (s !== null) {
    try {
      s.setItem(STORAGE_KEYS.stats, JSON.stringify(updated));
    } catch {
      // Ignore quota errors
    }
  }
  return updated;
}

export function resetStats(storage?: Storage): AllModeStats {
  const s = resolveStorage(storage);
  if (s !== null) {
    try {
      s.setItem(STORAGE_KEYS.stats, JSON.stringify(DEFAULT_STATS));
    } catch {
      // Ignore
    }
  }
  return DEFAULT_STATS;
}

export function loadSolitaireUnlocks(storage?: Storage): SolitaireUnlocks {
  const s = resolveStorage(storage);
  if (s === null) {
    return DEFAULT_UNLOCKS;
  }
  const parsed = safeParseJson<Partial<SolitaireUnlocks>>(
    s.getItem(STORAGE_KEYS.unlocks),
  );
  if (
    parsed === null ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.unlockedRelics) ||
    !Array.isArray(parsed.unlockedJokers)
  ) {
    return DEFAULT_UNLOCKS;
  }
  return {
    unlockedRelics: parsed.unlockedRelics,
    unlockedJokers: parsed.unlockedJokers,
  };
}

export function unlockNextSolitaireReward(storage?: Storage): {
  readonly unlocks: SolitaireUnlocks;
  readonly newlyUnlocked: RelicId | 'jolly_ladro' | null;
} {
  const current = loadSolitaireUnlocks(storage);
  let newlyUnlocked: RelicId | 'jolly_ladro' | null = null;
  let nextRelics = current.unlockedRelics.slice();
  let nextJokers = current.unlockedJokers.slice();

  for (const item of SOLITAIRE_UNLOCK_ORDER) {
    if (item === 'jolly_ladro') {
      if (!nextJokers.includes('jolly_ladro')) {
        nextJokers.push('jolly_ladro');
        newlyUnlocked = 'jolly_ladro';
        break;
      }
    } else if (!nextRelics.includes(item)) {
      nextRelics.push(item);
      newlyUnlocked = item;
      break;
    }
  }

  const unlocks: SolitaireUnlocks = {
    unlockedRelics: nextRelics,
    unlockedJokers: nextJokers,
  };
  const s = resolveStorage(storage);
  if (s !== null && newlyUnlocked !== null) {
    try {
      s.setItem(STORAGE_KEYS.unlocks, JSON.stringify(unlocks));
    } catch {
      // Ignore
    }
  }
  return { unlocks, newlyUnlocked };
}

export function loadSavedMatch(storage?: Storage): SavedMatchPayload | null {
  const s = resolveStorage(storage);
  if (s === null) {
    return null;
  }
  const parsed = safeParseJson<Partial<SavedMatchPayload>>(
    s.getItem(STORAGE_KEYS.activeMatch),
  );
  if (
    parsed === null ||
    typeof parsed !== 'object' ||
    parsed.version !== 1 ||
    parsed.gameState === undefined ||
    parsed.gameState === null ||
    typeof parsed.gameState !== 'object' ||
    !Array.isArray(parsed.gameState.players) ||
    !Array.isArray(parsed.gameState.lanes) ||
    parsed.gameState.phase === 'game_over' ||
    parsed.lastSetup === undefined
  ) {
    return null;
  }
  return parsed as SavedMatchPayload;
}

export function saveActiveMatch(payload: SavedMatchPayload, storage?: Storage): void {
  const s = resolveStorage(storage);
  if (s === null) {
    return;
  }
  try {
    s.setItem(STORAGE_KEYS.activeMatch, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export function clearActiveMatch(storage?: Storage): void {
  const s = resolveStorage(storage);
  if (s === null) {
    return;
  }
  try {
    s.removeItem(STORAGE_KEYS.activeMatch);
  } catch {
    // Ignore
  }
}

export function loadMusicEnabled(storage?: Storage): boolean {
  const s = resolveStorage(storage);
  if (s === null) return false;
  return s.getItem(STORAGE_KEYS.music) === 'true';
}

export function saveMusicEnabled(enabled: boolean, storage?: Storage): void {
  const s = resolveStorage(storage);
  if (s === null) return;
  try {
    s.setItem(STORAGE_KEYS.music, enabled ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function loadSessionMode(storage?: Storage): SessionMode {
  const s = resolveStorage(storage);
  if (s === null) return null;
  const v = s.getItem(STORAGE_KEYS.sessionMode);
  return v === 'guest' || v === 'account' ? v : null;
}

export function saveSessionMode(mode: SessionMode, storage?: Storage): void {
  const s = resolveStorage(storage);
  if (s === null) return;
  try {
    if (mode === null) s.removeItem(STORAGE_KEYS.sessionMode);
    else s.setItem(STORAGE_KEYS.sessionMode, mode);
  } catch {
    // Ignore
  }
}
