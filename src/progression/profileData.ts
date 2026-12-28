import type { ComboName, GameMode, House } from '../engine/types.ts';
import type { AllModeStats, ModeStats, SolitaireUnlocks } from '../storage/store.ts';
import type { AvatarConfig } from '../ui/avatar.ts';

export type AchievementId =
  | 'first_match'
  | 'first_win'
  | 'solitaire_slayer'
  | 'four_player_king'
  | 'high_sigilli'
  | 'bet_winner'
  | 'combo_scala'
  | 'combo_dominio'
  | 'win_streak_3'
  | 'veteran_10'
  | 'jolly_master'
  | 'all_in_hero';

export interface AchievementDef {
  readonly id: AchievementId;
  readonly title: string;
  readonly description: string;
  readonly badgeColor: 'biscotto' | 'alba' | 'zenit' | 'tramonto' | 'notte';
}

export const ACHIEVEMENT_DEFS: readonly AchievementDef[] = [
  { id: 'first_match', title: 'Primo Passo', description: 'Completa la tua prima partita.', badgeColor: 'biscotto' },
  { id: 'first_win', title: 'Prima Corona', description: 'Vinci la tua prima partita.', badgeColor: 'zenit' },
  { id: 'solitaire_slayer', title: 'Oltre il Custode', description: 'Batti il Custode in Solitario.', badgeColor: 'notte' },
  { id: 'four_player_king', title: 'Signore del Tavolo', description: 'Vinci una partita a 4 giocatori.', badgeColor: 'alba' },
  { id: 'high_sigilli', title: 'Collezionista', description: 'Ottieni 8 o più Sigilli in una partita.', badgeColor: 'zenit' },
  { id: 'bet_winner', title: 'Sangue Freddo', description: 'Vinci almeno 5 puntate totali.', badgeColor: 'tramonto' },
  { id: 'combo_scala', title: 'Armonia', description: 'Attiva una combo Scala.', badgeColor: 'tramonto' },
  { id: 'combo_dominio', title: 'Dominio Solare', description: 'Attiva un Dominio di Casata.', badgeColor: 'alba' },
  { id: 'win_streak_3', title: 'Serie d’Oro', description: 'Vinci 3 partite consecutive.', badgeColor: 'zenit' },
  { id: 'veteran_10', title: 'Veterano', description: 'Completa 10 partite totali.', badgeColor: 'biscotto' },
  { id: 'jolly_master', title: 'Illusionista', description: 'Schiera un Jolly in partita.', badgeColor: 'notte' },
  { id: 'all_in_hero', title: 'Tutto per Tutto', description: 'Conquista una fascia dopo un All-in.', badgeColor: 'alba' },
];

export interface MatchRecord {
  readonly clientMatchId: string;
  readonly mode: GameMode;
  readonly outcome: 'won' | 'lost' | 'drawn';
  readonly sigilli: number;
  readonly durationSec: number;
  readonly bestCombo: string;
  readonly playedAt: string;
}

export interface ProgressionProfile {
  readonly xp: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly betsWon: number;
  readonly bestComboRank: number;
  readonly bestComboName: string;
  readonly houseCounts: Readonly<Record<House, number>>;
  readonly unlockedAchievements: Readonly<Record<string, string>>; // achievementId -> ISO timestamp
  readonly recentMatches: readonly MatchRecord[]; // capped at 20
}

export interface MatchTelemetry {
  readonly mode: GameMode;
  readonly outcome: 'won' | 'lost' | 'drawn';
  readonly sigilli: number;
  readonly durationSec: number;
  readonly betsWonDelta: number;
  readonly hadAllInWin: boolean;
  readonly usedJolly: boolean;
  readonly combosActivated: readonly ComboName[];
  readonly housesPlayed: readonly House[];
}

export const PROFILE_STORAGE_KEY = 'meridiana:profile_v1';

const COMBO_PRIORITY: Readonly<Record<ComboName, number>> = {
  affinita: 1,
  coppia: 2,
  scala: 3,
  dominio: 4,
};

const COMBO_DISPLAY: Readonly<Record<ComboName, string>> = {
  affinita: 'Affinità',
  coppia: 'Coppia',
  scala: 'Scala',
  dominio: 'Dominio',
};

export const EMPTY_PROGRESSION: ProgressionProfile = {
  xp: 0,
  winStreak: 0,
  bestStreak: 0,
  betsWon: 0,
  bestComboRank: 0,
  bestComboName: 'Nessuna',
  houseCounts: { alba: 0, zenit: 0, tramonto: 0, notte: 0 },
  unlockedAchievements: {},
  recentMatches: [],
};

/** Pure XP -> Level curve (100 XP for Lv2, growing linearly by +40 per level). */
export function computeLevelInfo(xp: number): {
  readonly level: number;
  readonly currentLevelXp: number;
  readonly nextLevelXp: number;
  readonly progressRatio: number;
} {
  let rem = Math.max(0, Math.floor(xp));
  let level = 1;
  let need = 100;
  while (rem >= need) {
    rem -= need;
    level += 1;
    need = 100 + (level - 1) * 40;
  }
  return {
    level,
    currentLevelXp: rem,
    nextLevelXp: need,
    progressRatio: need > 0 ? Math.min(1, rem / need) : 0,
  };
}

export function getFavoriteHouse(counts: Readonly<Record<House, number>>): House | null {
  let best: House | null = null;
  let maxVal = 0;
  (['alba', 'zenit', 'tramonto', 'notte'] as const).forEach((h) => {
    if ((counts[h] ?? 0) > maxVal) {
      maxVal = counts[h] ?? 0;
      best = h;
    }
  });
  return best;
}

export function loadProgression(storage?: Storage): ProgressionProfile {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (s === null) return EMPTY_PROGRESSION;
  try {
    const raw = s.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESSION;
    const p = JSON.parse(raw) as Partial<ProgressionProfile>;
    return {
      xp: typeof p.xp === 'number' && Number.isFinite(p.xp) ? Math.max(0, p.xp) : 0,
      winStreak: typeof p.winStreak === 'number' ? Math.max(0, p.winStreak) : 0,
      bestStreak: typeof p.bestStreak === 'number' ? Math.max(0, p.bestStreak) : 0,
      betsWon: typeof p.betsWon === 'number' ? Math.max(0, p.betsWon) : 0,
      bestComboRank: typeof p.bestComboRank === 'number' ? p.bestComboRank : 0,
      bestComboName: typeof p.bestComboName === 'string' ? p.bestComboName : 'Nessuna',
      houseCounts: {
        alba: p.houseCounts?.alba ?? 0,
        zenit: p.houseCounts?.zenit ?? 0,
        tramonto: p.houseCounts?.tramonto ?? 0,
        notte: p.houseCounts?.notte ?? 0,
      },
      unlockedAchievements:
        p.unlockedAchievements !== null && typeof p.unlockedAchievements === 'object'
          ? p.unlockedAchievements
          : {},
      recentMatches: Array.isArray(p.recentMatches) ? p.recentMatches.slice(0, 20) : [],
    };
  } catch {
    return EMPTY_PROGRESSION;
  }
}

export function saveProgression(prof: ProgressionProfile, storage?: Storage): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (s === null) return;
  try {
    s.setItem(PROFILE_STORAGE_KEY, JSON.stringify(prof));
  } catch {
    // Ignore quota errors
  }
}

export function createClientMatchId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function recordProgressionAfterMatch(
  telemetry: MatchTelemetry,
  totalMatchesPlayedIncludingThis: number,
  storage?: Storage,
  clientMatchId = createClientMatchId(),
  nowIso = new Date().toISOString(),
): {
  readonly profile: ProgressionProfile;
  readonly xpGained: number;
  readonly newlyUnlocked: readonly AchievementDef[];
  readonly record: MatchRecord;
} {
  const cur = loadProgression(storage);
  const xpGained =
    (telemetry.outcome === 'won' ? 55 : telemetry.outcome === 'drawn' ? 35 : 22) +
    telemetry.sigilli * 4 +
    telemetry.combosActivated.length * 6;

  const nextStreak = telemetry.outcome === 'won' ? cur.winStreak + 1 : 0;
  const nextBestStreak = Math.max(cur.bestStreak, nextStreak);
  const nextBetsWon = cur.betsWon + telemetry.betsWonDelta;

  let bestRank = cur.bestComboRank;
  let bestCombo = cur.bestComboName;
  let matchTopComboRank = 0;
  let matchTopComboLabel = '';
  for (const c of telemetry.combosActivated) {
    const r = COMBO_PRIORITY[c];
    if (r > bestRank) {
      bestRank = r;
      bestCombo = COMBO_DISPLAY[c];
    }
    if (r > matchTopComboRank) {
      matchTopComboRank = r;
      matchTopComboLabel = COMBO_DISPLAY[c];
    }
  }

  const nextCounts: Record<House, number> = { ...cur.houseCounts };
  for (const h of telemetry.housesPlayed) {
    nextCounts[h] = (nextCounts[h] ?? 0) + 1;
  }

  const nextAch: Record<string, string> = { ...cur.unlockedAchievements };
  const unlockedNow: AchievementDef[] = [];
  const grant = (id: AchievementId, condition: boolean) => {
    if (condition && nextAch[id] === undefined) {
      nextAch[id] = nowIso;
      const def = ACHIEVEMENT_DEFS.find((d) => d.id === id);
      if (def !== undefined) unlockedNow.push(def);
    }
  };

  grant('first_match', true);
  grant('first_win', telemetry.outcome === 'won');
  grant('solitaire_slayer', telemetry.mode === 'solitaire' && telemetry.outcome === 'won');
  grant('four_player_king', telemetry.mode === '4p' && telemetry.outcome === 'won');
  grant('high_sigilli', telemetry.sigilli >= 8);
  grant('bet_winner', nextBetsWon >= 5);
  grant('combo_scala', telemetry.combosActivated.includes('scala'));
  grant('combo_dominio', telemetry.combosActivated.includes('dominio'));
  grant('win_streak_3', nextBestStreak >= 3);
  grant('veteran_10', Math.max(totalMatchesPlayedIncludingThis, cur.recentMatches.length + 1) >= 10);
  grant('jolly_master', telemetry.usedJolly);
  grant('all_in_hero', telemetry.hadAllInWin);

  const record: MatchRecord = {
    clientMatchId,
    mode: telemetry.mode,
    outcome: telemetry.outcome,
    sigilli: telemetry.sigilli,
    durationSec: telemetry.durationSec,
    bestCombo: matchTopComboLabel,
    playedAt: nowIso,
  };

  const nextProfile: ProgressionProfile = {
    xp: cur.xp + xpGained,
    winStreak: nextStreak,
    bestStreak: nextBestStreak,
    betsWon: nextBetsWon,
    bestComboRank: bestRank,
    bestComboName: bestCombo,
    houseCounts: nextCounts,
    unlockedAchievements: nextAch,
    recentMatches: [record, ...cur.recentMatches].slice(0, 20),
  };

  saveProgression(nextProfile, storage);
  return {
    profile: nextProfile,
    xpGained,
    newlyUnlocked: unlockedNow,
    record,
  };
}

/**
 * Lossless merge between guest/local progression and cloud account state:
 * - Deduplicates match history strictly by `clientMatchId`
 * - Unions unlocked achievements & solitaire unlocks
 * - Preserves higher XP/streaks/stats without double-counting guest matches
 */
export function mergeProfilesLossless(options: {
  readonly guest: ProgressionProfile;
  readonly cloud: ProgressionProfile;
  readonly guestStats: AllModeStats;
  readonly cloudStats: AllModeStats;
  readonly guestUnlocks: SolitaireUnlocks;
  readonly cloudUnlocks: SolitaireUnlocks;
  readonly cloudAvatar?: AvatarConfig;
  readonly guestAvatar?: AvatarConfig;
}): {
  readonly progression: ProgressionProfile;
  readonly stats: AllModeStats;
  readonly unlocks: SolitaireUnlocks;
  readonly avatar: AvatarConfig;
} {
  const { guest, cloud } = options;

  const seenMatches = new Map<string, MatchRecord>();
  for (const m of [...cloud.recentMatches, ...guest.recentMatches]) {
    if (!seenMatches.has(m.clientMatchId)) {
      seenMatches.set(m.clientMatchId, m);
    }
  }
  const mergedMatches = Array.from(seenMatches.values())
    .sort((a, b) => (b.playedAt > a.playedAt ? 1 : -1))
    .slice(0, 20);

  const mergedAch: Record<string, string> = { ...guest.unlockedAchievements };
  for (const [k, ts] of Object.entries(cloud.unlockedAchievements)) {
    if (mergedAch[k] === undefined || ts < mergedAch[k]!) {
      mergedAch[k] = ts;
    }
  }

  // Only count extra guest XP not already synced to avoid inflation across repeated logins
  const unsyncedGuestMatches = guest.recentMatches.filter(
    (gm) => !cloud.recentMatches.some((cm) => cm.clientMatchId === gm.clientMatchId),
  );
  const bonusXpFromGuest = unsyncedGuestMatches.length * 40;

  const bestIsCloud = cloud.bestComboRank >= guest.bestComboRank;
  const progression: ProgressionProfile = {
    xp: Math.max(cloud.xp + (cloud.xp === 0 ? guest.xp : bonusXpFromGuest), guest.xp),
    winStreak: Math.max(cloud.winStreak, guest.winStreak),
    bestStreak: Math.max(cloud.bestStreak, guest.bestStreak),
    betsWon: Math.max(cloud.betsWon, guest.betsWon),
    bestComboRank: Math.max(cloud.bestComboRank, guest.bestComboRank),
    bestComboName: bestIsCloud ? cloud.bestComboName : guest.bestComboName,
    houseCounts: {
      alba: Math.max(cloud.houseCounts.alba, guest.houseCounts.alba),
      zenit: Math.max(cloud.houseCounts.zenit, guest.houseCounts.zenit),
      tramonto: Math.max(cloud.houseCounts.tramonto, guest.houseCounts.tramonto),
      notte: Math.max(cloud.houseCounts.notte, guest.houseCounts.notte),
    },
    unlockedAchievements: mergedAch,
    recentMatches: mergedMatches,
  };

  const mergeModeStat = (a: ModeStats, b: ModeStats): ModeStats => ({
    played: Math.max(a.played, b.played),
    won: Math.max(a.won, b.won),
    drawn: Math.max(a.drawn, b.drawn),
    bestSigilli: Math.max(a.bestSigilli, b.bestSigilli),
  });
  const stats: AllModeStats = {
    solitaire: mergeModeStat(options.cloudStats.solitaire, options.guestStats.solitaire),
    '2p': mergeModeStat(options.cloudStats['2p'], options.guestStats['2p']),
    '3p': mergeModeStat(options.cloudStats['3p'], options.guestStats['3p']),
    '4p': mergeModeStat(options.cloudStats['4p'], options.guestStats['4p']),
  };

  const unlocks: SolitaireUnlocks = {
    unlockedRelics: Array.from(
      new Set([...options.cloudUnlocks.unlockedRelics, ...options.guestUnlocks.unlockedRelics]),
    ),
    unlockedJokers: Array.from(
      new Set([...options.cloudUnlocks.unlockedJokers, ...options.guestUnlocks.unlockedJokers]),
    ),
  };

  return {
    progression,
    stats,
    unlocks,
    avatar: options.cloudAvatar ?? options.guestAvatar ?? { shape: 'circle', color: 'biscotto', symbol: 'sun' },
  };
}
