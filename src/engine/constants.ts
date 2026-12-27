import type {
  Card,
  DurationPreset,
  EventId,
  GameMode,
  House,
  JokerId,
  LawId,
  RelicId,
  SolitaireCalibration,
} from './types.ts';

export const HOUSES: readonly House[] = ['alba', 'zenit', 'tramonto', 'notte'];

export const LAW_IDS: readonly LawId[] = [
  'quiete',
  'inversione',
  'risonanza',
  'silenzio',
  'strettoia',
  'umili',
];

export const EVENT_IDS: readonly EventId[] = [
  'calma',
  'marea_alta',
  'marea_bassa',
  'zenit_doro',
];

export const RELIC_IDS: readonly RelicId[] = [
  'scambio',
  'clessidra',
  'specchio',
  'bussola',
  'velo',
  'corona',
  'fiche_doro',
  'lanterna',
];

export const DURATION_TO_ORE: Readonly<Record<DurationPreset, number>> = {
  short: 4,
  medium: 6,
  long: 8,
};

export const DEFAULT_LANES_BY_MODE: Readonly<Record<GameMode, 3 | 4>> = {
  solitaire: 3,
  '2p': 3,
  '3p': 3,
  '4p': 4,
};

export const DEFAULT_LANES_BY_PLAYER_COUNT: Readonly<Record<1 | 2 | 3 | 4, 3 | 4>> = {
  1: 3,
  2: 3,
  3: 3,
  4: 4,
};

export const MAX_HAND_SIZE = 8;
export const MAX_ALBA_VEX_CAP = 30;
export const STARTING_VEX = 10;
export const ALBA_BASE_VEX = 3;
export const MAX_SLOTS_DEFAULT = 3;
export const MAX_SLOTS_STRETTOIA = 2;
export const BLACK_MARKET_OFFERS_COUNT = 3;
export const MAX_OPEN_BET = 5;
export const MAX_RAISE_AMOUNT = 3;

export const CUSTODE_BAG_TEMPLATE: readonly number[] = [0, 0, 2, 2, 4, 4];

export const SOLITAIRE_INITIAL_RELICS: readonly RelicId[] = [
  'clessidra',
  'specchio',
  'velo',
  'corona',
];

export const SOLITAIRE_INITIAL_JOKERS: readonly JokerId[] = ['jolly_eco'];

export const SOLITAIRE_UNLOCK_ORDER: readonly (RelicId | 'jolly_ladro')[] = [
  'bussola',
  'fiche_doro',
  'jolly_ladro',
];

export const BASELINE_SOLITAIRE_CALIBRATION: SolitaireCalibration = {
  baseTarget: 6,
  oraSlope: 2,
  laneOffsets: [-2, 0, 2],
  goalMultiplier: 2,
};

export const DEFAULT_SOLITAIRE_CALIBRATION: SolitaireCalibration = {
  baseTarget: 7,
  oraSlope: 1,
  laneOffsets: [-2, 0, 2],
  goalMultiplier: 2,
};

export function getDeployCost(card: Card): number {
  if (card.kind !== 'standard') {
    return 0;
  }
  if (card.value <= 3) {
    return 0;
  }
  if (card.value <= 6) {
    return 1;
  }
  if (card.value <= 8) {
    return 2;
  }
  return 3;
}

export function createStandardDeck(deckCount: number): readonly Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < deckCount; d++) {
    for (const house of HOUSES) {
      for (let value = 1; value <= 10; value++) {
        cards.push({
          id: `std-d${d}-${house}-${value}`,
          kind: 'standard',
          house,
          value,
          marketCost: 0,
        });
      }
    }
  }
  return cards;
}

export function createBlackMarketDeck(
  deckCount: number,
  unlockedJokers: readonly JokerId[] = ['jolly_eco', 'jolly_ladro'],
): readonly Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < deckCount; d++) {
    for (const house of HOUSES) {
      cards.push({
        id: `bm-d${d}-${house}-11`,
        kind: 'black_market',
        house,
        value: 11,
        marketCost: 6,
      });
      cards.push({
        id: `bm-d${d}-${house}-12`,
        kind: 'black_market',
        house,
        value: 12,
        marketCost: 8,
      });
    }
    if (unlockedJokers.includes('jolly_eco')) {
      for (let copy = 0; copy < 2; copy++) {
        cards.push({
          id: `bm-d${d}-jolly_eco-${copy}`,
          kind: 'jolly_eco',
          house: null,
          value: 0,
          marketCost: 7,
        });
      }
    }
    if (unlockedJokers.includes('jolly_ladro')) {
      for (let copy = 0; copy < 2; copy++) {
        cards.push({
          id: `bm-d${d}-jolly_ladro-${copy}`,
          kind: 'jolly_ladro',
          house: null,
          value: 0,
          marketCost: 8,
        });
      }
    }
  }
  return cards;
}
