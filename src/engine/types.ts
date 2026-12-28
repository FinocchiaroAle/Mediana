export type House = 'alba' | 'zenit' | 'tramonto' | 'notte';

export type CardKind = 'standard' | 'black_market' | 'jolly_eco' | 'jolly_ladro';

export type LawId =
  | 'quiete'
  | 'inversione'
  | 'risonanza'
  | 'silenzio'
  | 'strettoia'
  | 'umili';

export type EventId = 'calma' | 'marea_alta' | 'marea_bassa' | 'zenit_doro';

export type RelicId =
  | 'scambio'
  | 'clessidra'
  | 'specchio'
  | 'bussola'
  | 'velo'
  | 'corona'
  | 'fiche_doro'
  | 'lanterna';

export type JokerId = 'jolly_eco' | 'jolly_ladro';

export type GameMode = 'solitaire' | '2p' | '3p' | '4p';

export type DurationPreset = 'short' | 'medium' | 'long';

export type AITier = 'novizio' | 'stratega' | 'oracolo';

export type Phase =
  | 'relic_draft'
  | 'alba'
  | 'draft'
  | 'mercato_nero'
  | 'schieramento'
  | 'scommesse'
  | 'rivelazione'
  | 'discard_excess'
  | 'raddoppio_choice'
  | 'game_over';

export interface Card {
  readonly id: string;
  readonly kind: CardKind;
  readonly house: House | null;
  readonly value: number;
  readonly marketCost: number;
}

export interface PlayedCard {
  readonly card: Card;
  readonly ownerId: number;
  readonly faceDown: boolean;
  readonly peekedBy: readonly number[];
}

export interface RelicInstance {
  readonly id: RelicId;
  readonly coronaLane?: number;
}

export interface RaddoppioStake {
  readonly ownerId: number;
  readonly amount: number;
}

export interface LaneState {
  readonly index: number;
  readonly currentLaw: LawId;
  readonly nextLaw: LawId | null;
  readonly slotsByPlayer: Readonly<Record<number, readonly PlayedCard[]>>;
  readonly betsByPlayer: Readonly<Record<number, number>>;
  readonly foldedPlayers: readonly number[];
  readonly allInPlayers: readonly number[];
  readonly raiseCount: number;
  readonly bettingClosed: boolean;
  readonly raddoppio: RaddoppioStake | null;
  readonly custodeTarget?: number;
  readonly custodeReinforcement?: number;
}

export interface PlayerState {
  readonly id: number;
  readonly name: string;
  readonly seatType: 'human' | 'ai';
  readonly aiTier?: AITier;
  readonly vex: number;
  readonly sigilli: number;
  readonly hand: readonly Card[];
  readonly relics: readonly RelicInstance[];
  readonly usedFaceDownThisOra: boolean;
  readonly usedScambioThisOra: boolean;
  readonly usedLanternaThisOra: boolean;
  readonly passedSchieramento: boolean;
}

export interface SolitaireCalibration {
  readonly baseTarget: number;
  readonly oraSlope: number;
  readonly laneOffsets: readonly [number, number, number];
  readonly goalMultiplier: number;
}

export interface PlayerSetupConfig {
  readonly name: string;
  readonly seatType: 'human' | 'ai';
  readonly aiTier?: AITier;
}

export interface GameRulesConfig {
  readonly enableEvents?: boolean;
  readonly enableLaws?: boolean;
  readonly enableRaddoppio?: boolean;
}

export interface ResolvedGameRules {
  readonly enableEvents: boolean;
  readonly enableLaws: boolean;
  readonly enableRaddoppio: boolean;
}

export interface GameConfig {
  readonly mode: GameMode;
  readonly duration: DurationPreset;
  readonly seed: number;
  readonly players: readonly PlayerSetupConfig[];
  readonly laneCount?: 3 | 4;
  readonly unlockedRelics?: readonly RelicId[];
  readonly unlockedJokers?: readonly JokerId[];
  readonly solitaireCalibration?: SolitaireCalibration;
  readonly rules?: GameRulesConfig;
}

export interface PendingRaddoppio {
  readonly laneIndex: number;
  readonly playerId: number;
  readonly amount: number;
}

export type DiscardResume =
  | { readonly type: 'mercato_nero' }
  | { readonly type: 'mercato_nero_continue' }
  | {
      readonly type: 'rivelazione_post_lane';
      readonly laneIndex: number;
      readonly pendingRaddoppio: PendingRaddoppio | null;
    };

export interface GameState {
  readonly mode: GameMode;
  readonly duration: DurationPreset;
  readonly ora: number;
  readonly totalOre: number;
  readonly laneCount: number;
  readonly phase: Phase;
  readonly rngState: number;
  readonly firstPlayerId: number;
  readonly activePlayerId: number;
  readonly currentEvent: EventId;
  readonly nextEvent: EventId | null;
  readonly zenitOroLane: number | null;
  readonly nextZenitOroLane: number | null;
  readonly players: readonly PlayerState[];
  readonly lanes: readonly LaneState[];
  readonly deck: readonly Card[];
  readonly discardPile: readonly Card[];
  readonly blackMarketDeck: readonly Card[];
  readonly blackMarketDiscard: readonly Card[];
  readonly draftMarket: readonly Card[];
  readonly draftQueue: readonly number[];
  readonly blackMarketOffers: readonly Card[];
  readonly blackMarketQueue: readonly number[];
  readonly relicOffers: readonly RelicId[];
  readonly relicDraftQueue: readonly number[];
  readonly bettingSubPhase: 'outer' | 'contest';
  readonly outerConsecutivePasses: number;
  readonly contestedLaneIndex: number | null;
  readonly contestedOpenerId: number | null;
  readonly contestQueue: readonly number[];
  readonly excessDiscardQueue: readonly number[];
  readonly resumeAfterDiscard: DiscardResume | null;
  readonly pendingRaddoppio: PendingRaddoppio | null;
  readonly custodeBag: readonly number[];
  readonly solitaireGoal: number;
  readonly solitaireCalibration: SolitaireCalibration;
  readonly unlockedRelics: readonly RelicId[];
  readonly unlockedJokers: readonly JokerId[];
  readonly winnerIds: readonly number[] | null;
  readonly isDraw: boolean;
  readonly rules?: ResolvedGameRules;
}

export type GameAction =
  | {
      readonly type: 'PICK_RELIC';
      readonly playerId: number;
      readonly relicId: RelicId;
      readonly coronaLane?: number;
    }
  | {
      readonly type: 'DRAFT_PICK';
      readonly playerId: number;
      readonly cardId: string;
    }
  | {
      readonly type: 'DISCARD_EXCESS';
      readonly playerId: number;
      readonly cardIds: readonly string[];
    }
  | {
      readonly type: 'BUY_BLACK_MARKET';
      readonly playerId: number;
      readonly cardId: string | null;
    }
  | {
      readonly type: 'DEPLOY_CARD';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly cardId: string;
      readonly faceDown: boolean;
      readonly dualUseDiscardIds: readonly string[];
    }
  | {
      readonly type: 'USE_SCAMBIO';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly ownCardId: string;
      readonly targetPlayerId: number;
      readonly targetCardId: string;
    }
  | {
      readonly type: 'USE_LANTERNA';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly targetPlayerId: number;
      readonly targetSlotIndex: number;
    }
  | {
      readonly type: 'PASS_SCHIERAMENTO';
      readonly playerId: number;
    }
  | {
      readonly type: 'BET_OPEN';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly amount: number;
      readonly allIn: boolean;
      readonly dualUseDiscardIds: readonly string[];
    }
  | {
      readonly type: 'BET_PASS';
      readonly playerId: number;
    }
  | {
      readonly type: 'BET_CALL';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly dualUseDiscardIds: readonly string[];
    }
  | {
      readonly type: 'BET_RAISE';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly raiseBy: number;
      readonly allIn: boolean;
      readonly dualUseDiscardIds: readonly string[];
    }
  | {
      readonly type: 'BET_FOLD';
      readonly playerId: number;
      readonly laneIndex: number;
    }
  | {
      readonly type: 'CHOOSE_RADDOPPIO';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly leaveOnLane: boolean;
    };

export type ComboName = 'coppia' | 'scala' | 'affinita' | 'dominio';

export interface ComboScore {
  readonly name: ComboName;
  readonly bonus: number;
}

export interface PlayerLaneScore {
  readonly playerId: number;
  readonly baseAndUmili: number;
  readonly houseBonus: number;
  readonly albaVex: number;
  readonly relicBonus: number;
  readonly combos: readonly ComboScore[];
  readonly comboTotal: number;
  readonly ecoBonus: number;
  readonly ladroBonus: number;
  readonly jokerBonus: number;
  readonly totalForce: number;
  readonly folded: boolean;
  readonly tramontoReturned: number;
}

export interface LaneRevealBreakdown {
  readonly laneIndex: number;
  readonly winnerId: number | null;
  readonly isTie: boolean;
  readonly potAwarded: number;
  readonly sigilliAwarded: number;
  readonly custodeTotal?: number;
  readonly custodeReinforcement?: number;
  readonly raddoppioPayout?: number;
  readonly playerScores: readonly PlayerLaneScore[];
}

export type DomainEvent =
  | { readonly type: 'PHASE_CHANGED'; readonly phase: Phase; readonly ora: number }
  | {
      readonly type: 'RELIC_PICKED';
      readonly playerId: number;
      readonly relicId: RelicId;
      readonly coronaLane?: number;
    }
  | {
      readonly type: 'ALBA_INCOME';
      readonly playerId: number;
      readonly amount: number;
      readonly newVex: number;
    }
  | { readonly type: 'CARD_DRAFTED'; readonly playerId: number; readonly cardId: string }
  | {
      readonly type: 'CARDS_DISCARDED';
      readonly playerId: number;
      readonly cardIds: readonly string[];
      readonly reason: 'excess' | 'dual_use';
    }
  | {
      readonly type: 'BLACK_MARKET_BOUGHT';
      readonly playerId: number;
      readonly cardId: string | null;
      readonly cost: number;
    }
  | {
      readonly type: 'CARD_DEPLOYED';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly faceDown: boolean;
      readonly costPaid: number;
    }
  | {
      readonly type: 'CARD_SWAPPED';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly ownCardId: string;
      readonly targetPlayerId: number;
      readonly targetCardId: string;
    }
  | {
      readonly type: 'CARD_PEEKED';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly targetPlayerId: number;
      readonly targetSlotIndex: number;
    }
  | {
      readonly type: 'PLAYER_PASSED';
      readonly playerId: number;
      readonly phase: 'schieramento' | 'scommesse';
    }
  | {
      readonly type: 'BET_PLACED';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly amount: number;
      readonly kind: 'open' | 'call' | 'raise' | 'all_in' | 'fold';
    }
  | {
      readonly type: 'EXCESS_REFUNDED';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly amount: number;
    }
  | {
      readonly type: 'LANE_REVEALED';
      readonly laneIndex: number;
      readonly breakdown: LaneRevealBreakdown;
    }
  | {
      readonly type: 'SIGILLO_AWARDED';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly amount: number;
    }
  | {
      readonly type: 'TRAMONTO_RETURNED';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly cardIds: readonly string[];
    }
  | {
      readonly type: 'RADDOPPIO_RESOLVED';
      readonly laneIndex: number;
      readonly ownerId: number;
      readonly outcome: 'won' | 'tie' | 'forfeit';
      readonly payout: number;
    }
  | {
      readonly type: 'RADDOPPIO_CHOSEN';
      readonly playerId: number;
      readonly laneIndex: number;
      readonly leaveOnLane: boolean;
      readonly amount: number;
    }
  | { readonly type: 'CUSTODE_UNLOCKED'; readonly item: RelicId | 'jolly_ladro' }
  | {
      readonly type: 'GAME_OVER';
      readonly winnerIds: readonly number[];
      readonly isDraw: boolean;
    };

export interface StepResult {
  readonly state: GameState;
  readonly events: readonly DomainEvent[];
  readonly error?: string;
}

export interface PublicPlayedCard {
  readonly ownerId: number;
  readonly faceDown: boolean;
  readonly peekedByViewer: boolean;
  readonly card: Card | null;
}

export interface PublicPlayerInfo {
  readonly id: number;
  readonly name: string;
  readonly seatType: 'human' | 'ai';
  readonly aiTier?: AITier;
  readonly vex: number;
  readonly sigilli: number;
  readonly handCount: number;
  readonly relics: readonly RelicInstance[];
  readonly usedFaceDownThisOra: boolean;
  readonly usedScambioThisOra: boolean;
  readonly usedLanternaThisOra: boolean;
  readonly passedSchieramento: boolean;
}

export interface PublicLaneView {
  readonly index: number;
  readonly currentLaw: LawId;
  readonly nextLaw: LawId | null;
  readonly slotsByPlayer: Readonly<Record<number, readonly PublicPlayedCard[]>>;
  readonly betsByPlayer: Readonly<Record<number, number>>;
  readonly foldedPlayers: readonly number[];
  readonly allInPlayers: readonly number[];
  readonly raiseCount: number;
  readonly bettingClosed: boolean;
  readonly raddoppio: RaddoppioStake | null;
  readonly custodeTarget?: number;
}

export interface PublicGameView {
  readonly viewerId: number;
  readonly mode: GameMode;
  readonly duration: DurationPreset;
  readonly ora: number;
  readonly totalOre: number;
  readonly laneCount: number;
  readonly phase: Phase;
  readonly firstPlayerId: number;
  readonly activePlayerId: number;
  readonly currentEvent: EventId;
  readonly nextEvent: EventId | null;
  readonly zenitOroLane: number | null;
  readonly nextZenitOroLane: number | null;
  readonly deckCount: number;
  readonly discardPile: readonly Card[];
  readonly blackMarketDeckCount: number;
  readonly blackMarketDiscard: readonly Card[];
  readonly draftMarket: readonly Card[];
  readonly blackMarketOffers: readonly Card[];
  readonly relicOffers: readonly RelicId[];
  readonly viewerHand: readonly Card[];
  readonly players: readonly PublicPlayerInfo[];
  readonly lanes: readonly PublicLaneView[];
  readonly bettingSubPhase: 'outer' | 'contest';
  readonly contestedLaneIndex: number | null;
  readonly pendingRaddoppio: PendingRaddoppio | null;
  readonly custodeBagCount: number;
  readonly solitaireGoal: number;
  readonly winnerIds: readonly number[] | null;
  readonly isDraw: boolean;
  readonly rules?: ResolvedGameRules;
  readonly legalActions: readonly GameAction[];
}
