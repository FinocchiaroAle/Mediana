import {
  ALBA_BASE_VEX,
  BLACK_MARKET_OFFERS_COUNT,
  CUSTODE_BAG_TEMPLATE,
  DEFAULT_LANES_BY_MODE,
  DEFAULT_SOLITAIRE_CALIBRATION,
  DURATION_TO_ORE,
  EVENT_IDS,
  LAW_IDS,
  MAX_ALBA_VEX_CAP,
  MAX_HAND_SIZE,
  MAX_OPEN_BET,
  MAX_RAISE_AMOUNT,
  MAX_SLOTS_DEFAULT,
  MAX_SLOTS_STRETTOIA,
  RELIC_IDS,
  SOLITAIRE_INITIAL_JOKERS,
  SOLITAIRE_INITIAL_RELICS,
  STARTING_VEX,
  createBlackMarketDeck,
  createStandardDeck,
  getDeployCost,
} from './constants.ts';
import {
  anyOpenableLaneExists,
  canPlayerOpenLane,
  getHighestBet,
  getNonFoldedContenders,
  refundUncoveredExcess,
  resolvePreviousRaddoppio,
  settleLanePots,
} from './betting.ts';
import { evaluateLaneForce, rankNonFoldedContenders } from './force.ts';
import { nextInt, normalizeSeed, shuffle } from './rng.ts';
import {
  computeCustodeTarget,
  computeCustodeTotal,
  computeSolitaireGoal,
  didBeatCustode,
  drawCustodeReinforcement,
  getNextSolitaireUnlock,
} from './solitaire.ts';
import type {
  Card,
  DomainEvent,
  EventId,
  GameAction,
  GameConfig,
  GameState,
  LaneRevealBreakdown,
  LaneState,
  LawId,
  PendingRaddoppio,
  PlayedCard,
  PlayerLaneScore,
  PlayerState,
  RelicId,
  StepResult,
} from './types.ts';

function fail(state: GameState, error: string): StepResult {
  return { state, events: [], error };
}

function clockwiseOrderFrom(
  startPlayerId: number,
  players: readonly PlayerState[],
  includeStart = true,
): readonly number[] {
  const n = players.length;
  const startIdx = players.findIndex((p) => p.id === startPlayerId);
  if (startIdx === -1) {
    return players.map((p) => p.id);
  }
  const order: number[] = [];
  for (let offset = includeStart ? 0 : 1; offset < n; offset++) {
    const p = players[(startIdx + offset) % n];
    if (p !== undefined) {
      order.push(p.id);
    }
  }
  return order;
}

function nextClockwisePlayerId(
  currentId: number,
  players: readonly PlayerState[],
  predicate?: (p: PlayerState) => boolean,
): number {
  const n = players.length;
  const startIdx = players.findIndex((p) => p.id === currentId);
  if (startIdx === -1) {
    return players[0]?.id ?? 0;
  }
  for (let offset = 1; offset <= n; offset++) {
    const p = players[(startIdx + offset) % n];
    if (p !== undefined && (predicate === undefined || predicate(p))) {
      return p.id;
    }
  }
  return currentId;
}

function drawFromPile(
  deck: readonly Card[],
  discard: readonly Card[],
  count: number,
  rngState: number,
): {
  readonly drawn: readonly Card[];
  readonly deck: readonly Card[];
  readonly discard: readonly Card[];
  readonly rngState: number;
} {
  let workingDeck = deck.slice();
  let workingDiscard = discard.slice();
  let rng = rngState;
  const drawn: Card[] = [];

  for (let i = 0; i < count; i++) {
    if (workingDeck.length === 0) {
      if (workingDiscard.length === 0) {
        break;
      }
      const [reshuffled, nextRng] = shuffle(workingDiscard, rng);
      workingDeck = reshuffled.slice();
      workingDiscard = [];
      rng = nextRng;
    }
    const top = workingDeck.shift();
    if (top !== undefined) {
      drawn.push(top);
    }
  }

  return {
    drawn,
    deck: workingDeck,
    discard: workingDiscard,
    rngState: rng,
  };
}

function routeCardsToDiscard(
  cards: readonly Card[],
  discardPile: readonly Card[],
  blackMarketDiscard: readonly Card[],
): {
  readonly discardPile: readonly Card[];
  readonly blackMarketDiscard: readonly Card[];
} {
  const std: Card[] = [];
  const bm: Card[] = [];
  for (const card of cards) {
    if (card.kind === 'standard') {
      std.push(card);
    } else {
      bm.push(card);
    }
  }
  return {
    discardPile: std.length > 0 ? [...discardPile, ...std] : discardPile,
    blackMarketDiscard: bm.length > 0 ? [...blackMarketDiscard, ...bm] : blackMarketDiscard,
  };
}

function drawRandomLaw(rngState: number): readonly [LawId, number] {
  const [idx, nextRng] = nextInt(rngState, LAW_IDS.length);
  return [LAW_IDS[idx] ?? 'quiete', nextRng] as const;
}

function drawRandomEvent(
  rngState: number,
  laneCount: number,
): readonly [EventId, number | null, number] {
  const [idx, r1] = nextInt(rngState, EVENT_IDS.length);
  const event = EVENT_IDS[idx] ?? 'calma';
  if (event === 'zenit_doro') {
    const [laneIdx, r2] = nextInt(r1, laneCount);
    return [event, laneIdx, r2] as const;
  }
  return [event, null, r1] as const;
}

function buildSnakeDraftQueue(
  firstPlayerId: number,
  players: readonly PlayerState[],
  cardsPerPlayer: number,
): readonly number[] {
  const forward = clockwiseOrderFrom(firstPlayerId, players, true);
  const backward = forward.slice().reverse();
  const queue: number[] = [];
  for (let round = 0; round < cardsPerPlayer; round++) {
    const seq = round % 2 === 0 ? forward : backward;
    for (const pid of seq) {
      queue.push(pid);
    }
  }
  return queue;
}

function validateDualUseIds(
  hand: readonly Card[],
  dualUseDiscardIds: readonly string[],
  excludeCardId: string | null,
  maxAllowed: number,
): { readonly cards: readonly Card[]; readonly error?: string } {
  if (dualUseDiscardIds.length > maxAllowed) {
    return { cards: [], error: 'Too many dual-use discards for cost' };
  }
  const seen = new Set<string>();
  const cards: Card[] = [];
  for (const id of dualUseDiscardIds) {
    if (excludeCardId !== null && id === excludeCardId) {
      return { cards: [], error: 'Cannot dual-use discard the deployed card itself' };
    }
    if (seen.has(id)) {
      return { cards: [], error: 'Duplicate card in dual-use discards' };
    }
    seen.add(id);
    const card = hand.find((c) => c.id === id);
    if (card === undefined) {
      return { cards: [], error: 'Dual-use discard card not in hand' };
    }
    cards.push(card);
  }
  return { cards };
}

function runAlbaAndStartDraft(
  state: GameState,
  events: DomainEvent[],
): GameState {
  events.push({ type: 'PHASE_CHANGED', phase: 'alba', ora: state.ora });

  const eventBase =
    state.currentEvent === 'marea_alta'
      ? ALBA_BASE_VEX * 2
      : state.currentEvent === 'marea_bassa'
        ? Math.ceil(ALBA_BASE_VEX / 2)
        : ALBA_BASE_VEX;

  const updatedPlayers = state.players.map((p) => {
    const hasClessidra = p.relics.some((r) => r.id === 'clessidra');
    const gain = eventBase + (hasClessidra ? 1 : 0);
    const newVex =
      p.vex >= MAX_ALBA_VEX_CAP
        ? p.vex
        : Math.min(MAX_ALBA_VEX_CAP, p.vex + gain);
    events.push({
      type: 'ALBA_INCOME',
      playerId: p.id,
      amount: newVex - p.vex,
      newVex,
    });
    return { ...p, vex: newVex };
  });

  const cardsPerPlayer = state.ora === 1 ? 5 : 3;
  const marketSize = updatedPlayers.length * cardsPerPlayer + 2;
  const drawRes = drawFromPile(
    state.deck,
    state.discardPile,
    marketSize,
    state.rngState,
  );
  const draftQueue = buildSnakeDraftQueue(
    state.firstPlayerId,
    updatedPlayers,
    cardsPerPlayer,
  );
  const firstDrafter = draftQueue[0] ?? state.firstPlayerId;

  events.push({ type: 'PHASE_CHANGED', phase: 'draft', ora: state.ora });

  return {
    ...state,
    phase: 'draft',
    activePlayerId: firstDrafter,
    players: updatedPlayers,
    deck: drawRes.deck,
    discardPile: drawRes.discard,
    rngState: drawRes.rngState,
    draftMarket: drawRes.drawn,
    draftQueue,
  };
}

function enterSchieramento(state: GameState, events: DomainEvent[]): GameState {
  events.push({ type: 'PHASE_CHANGED', phase: 'schieramento', ora: state.ora });
  return {
    ...state,
    phase: 'schieramento',
    activePlayerId: state.firstPlayerId,
    blackMarketOffers: [],
    blackMarketQueue: [],
    excessDiscardQueue: [],
    resumeAfterDiscard: null,
  };
}

function startMercatoNero(state: GameState, events: DomainEvent[]): GameState {
  const drawRes = drawFromPile(
    state.blackMarketDeck,
    state.blackMarketDiscard,
    BLACK_MARKET_OFFERS_COUNT,
    state.rngState,
  );
  if (drawRes.drawn.length === 0) {
    return enterSchieramento(
      {
        ...state,
        blackMarketDeck: drawRes.deck,
        blackMarketDiscard: drawRes.discard,
        rngState: drawRes.rngState,
        excessDiscardQueue: [],
        resumeAfterDiscard: null,
      },
      events,
    );
  }
  const bmQueue = clockwiseOrderFrom(state.firstPlayerId, state.players, true);
  events.push({ type: 'PHASE_CHANGED', phase: 'mercato_nero', ora: state.ora });
  return {
    ...state,
    phase: 'mercato_nero',
    activePlayerId: bmQueue[0] ?? state.firstPlayerId,
    blackMarketDeck: drawRes.deck,
    blackMarketDiscard: drawRes.discard,
    rngState: drawRes.rngState,
    blackMarketOffers: drawRes.drawn,
    blackMarketQueue: bmQueue,
    excessDiscardQueue: [],
    resumeAfterDiscard: null,
  };
}

function finishMercatoNero(state: GameState, events: DomainEvent[]): GameState {
  const unsold = state.blackMarketOffers;
  const nextBmDiscard =
    unsold.length > 0
      ? [...state.blackMarketDiscard, ...unsold]
      : state.blackMarketDiscard;
  return enterSchieramento(
    {
      ...state,
      blackMarketDiscard: nextBmDiscard,
      blackMarketOffers: [],
      blackMarketQueue: [],
    },
    events,
  );
}

function enterScommesse(state: GameState, events: DomainEvent[]): GameState {
  if (!anyOpenableLaneExists(state)) {
    return resolveLanesFrom(state, 0, events);
  }
  events.push({ type: 'PHASE_CHANGED', phase: 'scommesse', ora: state.ora });
  return {
    ...state,
    phase: 'scommesse',
    activePlayerId: state.firstPlayerId,
    bettingSubPhase: 'outer',
    outerConsecutivePasses: 0,
    contestedLaneIndex: null,
    contestedOpenerId: null,
    contestQueue: [],
  };
}

function finalizeGameOver(state: GameState, events: DomainEvent[]): GameState {
  let workingState = state;
  let winnerIds: readonly number[] = [];
  let isDraw = false;

  if (workingState.mode === 'solitaire') {
    const p0 = workingState.players[0];
    const won = p0 !== undefined && p0.sigilli >= workingState.solitaireGoal;
    winnerIds = won ? [0] : [];
    isDraw = false;
    if (won) {
      const unlock = getNextSolitaireUnlock(
        workingState.unlockedRelics,
        workingState.unlockedJokers,
      );
      if (unlock === 'jolly_ladro') {
        workingState = {
          ...workingState,
          unlockedJokers: [...workingState.unlockedJokers, 'jolly_ladro'],
        };
        events.push({ type: 'CUSTODE_UNLOCKED', item: unlock });
      } else if (unlock !== null) {
        workingState = {
          ...workingState,
          unlockedRelics: [...workingState.unlockedRelics, unlock],
        };
        events.push({ type: 'CUSTODE_UNLOCKED', item: unlock });
      }
    }
  } else {
    const ranked = workingState.players.slice().sort((a, b) => {
      if (b.sigilli !== a.sigilli) {
        return b.sigilli - a.sigilli;
      }
      return b.vex - a.vex;
    });
    const best = ranked[0];
    if (best !== undefined) {
      const tied = ranked.filter(
        (p) => p.sigilli === best.sigilli && p.vex === best.vex,
      );
      winnerIds = tied.map((p) => p.id);
      isDraw = winnerIds.length >= 2;
    }
  }

  events.push({ type: 'PHASE_CHANGED', phase: 'game_over', ora: workingState.ora });
  events.push({ type: 'GAME_OVER', winnerIds, isDraw });

  return {
    ...workingState,
    phase: 'game_over',
    winnerIds,
    isDraw,
    pendingRaddoppio: null,
    excessDiscardQueue: [],
    resumeAfterDiscard: null,
  };
}

function advanceToNextOra(state: GameState, events: DomainEvent[]): GameState {
  const nextOra = state.ora + 1;
  const nextFirstPlayerId = nextClockwisePlayerId(
    state.firstPlayerId,
    state.players,
  );
  let rng = state.rngState;

  const enableEvents = state.rules?.enableEvents ?? true;
  const enableLaws = state.rules?.enableLaws ?? true;

  const currentEvent: EventId = enableEvents ? (state.nextEvent ?? 'calma') : 'calma';
  const zenitOroLane =
    enableEvents && currentEvent === 'zenit_doro' ? state.nextZenitOroLane : null;
  let nextEvent: EventId | null = null;
  let nextZenitOroLane: number | null = null;
  if (enableEvents && nextOra < state.totalOre) {
    const [ev, zLane, rNext] = drawRandomEvent(rng, state.laneCount);
    nextEvent = ev;
    nextZenitOroLane = zLane;
    rng = rNext;
  }

  const nextLanes: LaneState[] = [];
  for (const lane of state.lanes) {
    const currentLaw: LawId = enableLaws ? (lane.nextLaw ?? 'quiete') : 'quiete';
    let nextLaw: LawId | null = null;
    if (enableLaws && nextOra < state.totalOre) {
      const [drawnLaw, rLaw] = drawRandomLaw(rng);
      nextLaw = drawnLaw;
      rng = rLaw;
    }
    const baseLane: LaneState = {
      index: lane.index,
      currentLaw,
      nextLaw,
      slotsByPlayer: {},
      betsByPlayer: {},
      foldedPlayers: [],
      allInPlayers: [],
      raiseCount: 0,
      bettingClosed: false,
      raddoppio: lane.raddoppio,
    };
    if (state.mode === 'solitaire') {
      nextLanes.push({
        ...baseLane,
        custodeTarget: computeCustodeTarget(
          lane.index,
          nextOra,
          state.solitaireCalibration,
        ),
      });
    } else {
      nextLanes.push(baseLane);
    }
  }

  const resetPlayers = state.players.map((p) => ({
    ...p,
    usedFaceDownThisOra: false,
    usedScambioThisOra: false,
    usedLanternaThisOra: false,
    passedSchieramento: false,
  }));

  let nextState: GameState = {
    ...state,
    ora: nextOra,
    rngState: rng,
    firstPlayerId: nextFirstPlayerId,
    activePlayerId: nextFirstPlayerId,
    currentEvent,
    nextEvent,
    zenitOroLane,
    nextZenitOroLane,
    players: resetPlayers,
    lanes: nextLanes,
    pendingRaddoppio: null,
    excessDiscardQueue: [],
    resumeAfterDiscard: null,
    bettingSubPhase: 'outer',
    outerConsecutivePasses: 0,
    contestedLaneIndex: null,
    contestedOpenerId: null,
    contestQueue: [],
  };

  if (nextOra === 2 || nextOra === 4) {
    let offers: readonly RelicId[] = [];
    if (nextState.mode === 'solitaire') {
      const p0 = nextState.players[0];
      const owned = new Set(p0?.relics.map((r) => r.id) ?? []);
      const pool = nextState.unlockedRelics.filter(
        (r) => r !== 'lanterna' && r !== 'scambio' && !owned.has(r),
      );
      const [shuffledPool, rPool] = shuffle(pool, nextState.rngState);
      rng = rPool;
      offers = shuffledPool.slice(0, Math.min(3, shuffledPool.length));
    } else {
      const ownedByAny = new Set(
        nextState.players.flatMap((p) => p.relics.map((r) => r.id)),
      );
      const unowned = RELIC_IDS.filter((r) => !ownedByAny.has(r));
      const owned = RELIC_IDS.filter((r) => ownedByAny.has(r));
      const [sUnowned, r1] = shuffle(unowned, nextState.rngState);
      const [sOwned, r2] = shuffle(owned, r1);
      rng = r2;
      offers = [...sUnowned, ...sOwned].slice(0, nextState.players.length + 2);
    }

    if (offers.length > 0) {
      const queue = clockwiseOrderFrom(nextFirstPlayerId, resetPlayers, true);
      events.push({ type: 'PHASE_CHANGED', phase: 'relic_draft', ora: nextOra });
      return {
        ...nextState,
        phase: 'relic_draft',
        rngState: rng,
        relicOffers: offers,
        relicDraftQueue: queue,
        activePlayerId: queue[0] ?? nextFirstPlayerId,
      };
    }
    nextState = { ...nextState, rngState: rng };
  }

  return runAlbaAndStartDraft(nextState, events);
}

function resolveLanesFrom(
  state: GameState,
  startLaneIndex: number,
  events: DomainEvent[],
): GameState {
  let working = {
    ...state,
    phase: 'rivelazione' as const,
    excessDiscardQueue: [] as readonly number[],
    resumeAfterDiscard: null,
    pendingRaddoppio: null as PendingRaddoppio | null,
  };
  if (startLaneIndex === 0) {
    events.push({ type: 'PHASE_CHANGED', phase: 'rivelazione', ora: working.ora });
  }

  for (let laneIndex = startLaneIndex; laneIndex < working.laneCount; laneIndex++) {
    const lane = working.lanes[laneIndex];
    if (lane === undefined) {
      continue;
    }

    const baseScores = evaluateLaneForce(lane, working.players);
    const sigilloValue =
      working.ora === working.totalOre ||
      (working.currentEvent === 'zenit_doro' && working.zenitOroLane === lane.index)
        ? 2
        : 1;

    let winnerId: number | null = null;
    let isTie = false;
    let potAwarded = 0;
    let sigilliAwarded = 0;
    let custodeTotal: number | undefined;
    let custodeReinforcement: number | undefined;
    let raddoppioPayout: number | undefined;
    let pendingRaddoppio: PendingRaddoppio | null = null;
    let updatedPlayers = working.players.slice();
    let updatedLanes = working.lanes.slice();
    let updatedDiscard = working.discardPile;
    let updatedBmDiscard = working.blackMarketDiscard;
    let updatedBag = working.custodeBag;
    let updatedRng = working.rngState;
    const tramontoCounts = new Map<number, number>();

    if (working.mode === 'solitaire') {
      const p0 = updatedPlayers[0];
      const p0Score = baseScores.find((s) => s.playerId === 0);
      const hasPlayed = p0 !== undefined && p0Score !== undefined;
      let playerWon = false;

      if (hasPlayed) {
        const [k, nextBag, nextRng] = drawCustodeReinforcement(
          updatedBag,
          updatedRng,
        );
        updatedBag = nextBag;
        updatedRng = nextRng;
        custodeReinforcement = k;
        const target =
          lane.custodeTarget ??
          computeCustodeTarget(lane.index, working.ora, working.solitaireCalibration);
        custodeTotal = computeCustodeTotal(target, k, lane.currentLaw);
        playerWon = didBeatCustode(
          p0Score.totalForce,
          target,
          k,
          lane.currentLaw,
        );
      }

      if (playerWon && p0 !== undefined) {
        winnerId = 0;
        sigilliAwarded = sigilloValue;
        const bet = lane.betsByPlayer[0] ?? 0;
        let vexGain = p0Score?.albaVex ?? 0;
        if (bet > 0) {
          const hasFiche = p0.relics.some((r) => r.id === 'fiche_doro');
          potAwarded = 2 * bet;
          vexGain += potAwarded + (hasFiche ? 2 : 0);
        }
        updatedPlayers = [
          {
            ...p0,
            sigilli: p0.sigilli + sigilliAwarded,
            vex: p0.vex + vexGain,
          },
        ];
        events.push({
          type: 'SIGILLO_AWARDED',
          playerId: 0,
          laneIndex: lane.index,
          amount: sigilliAwarded,
        });
      } else if (p0 !== undefined && p0Score !== undefined && p0Score.albaVex > 0) {
        updatedPlayers = [{ ...p0, vex: p0.vex + p0Score.albaVex }];
      }

      const slots = lane.slotsByPlayer[0] ?? [];
      if (slots.length > 0 && updatedPlayers[0] !== undefined) {
        const shouldReturnTramonto =
          lane.currentLaw !== 'silenzio' && !playerWon;
        const returning: Card[] = [];
        const discarding: Card[] = [];
        for (const pc of slots) {
          if (shouldReturnTramonto && pc.card.house === 'tramonto') {
            returning.push(pc.card);
          } else {
            discarding.push(pc.card);
          }
        }
        if (returning.length > 0) {
          const currP0 = updatedPlayers[0];
          updatedPlayers = [
            { ...currP0, hand: [...currP0.hand, ...returning] },
          ];
          tramontoCounts.set(0, returning.length);
          events.push({
            type: 'TRAMONTO_RETURNED',
            playerId: 0,
            laneIndex: lane.index,
            cardIds: returning.map((c) => c.id),
          });
        }
        const routed = routeCardsToDiscard(
          discarding,
          updatedDiscard,
          updatedBmDiscard,
        );
        updatedDiscard = routed.discardPile;
        updatedBmDiscard = routed.blackMarketDiscard;
      }

      updatedLanes[laneIndex] = {
        ...lane,
        slotsByPlayer: {},
        ...(custodeReinforcement !== undefined ? { custodeReinforcement } : {}),
      };
    } else {
      const rankedGroups = rankNonFoldedContenders(baseScores, lane.currentLaw);
      const topGroup = rankedGroups[0] ?? [];
      winnerId = topGroup.length === 1 ? (topGroup[0] ?? null) : null;
      isTie = topGroup.length >= 2;

      if (winnerId !== null) {
        sigilliAwarded = sigilloValue;
        updatedPlayers = updatedPlayers.map((p) =>
          p.id === winnerId ? { ...p, sigilli: p.sigilli + sigilliAwarded } : p,
        );
        events.push({
          type: 'SIGILLO_AWARDED',
          playerId: winnerId,
          laneIndex: lane.index,
          amount: sigilliAwarded,
        });
      }

      // Alba reveal Vex
      for (const score of baseScores) {
        if (score.albaVex > 0) {
          updatedPlayers = updatedPlayers.map((p) =>
            p.id === score.playerId ? { ...p, vex: p.vex + score.albaVex } : p,
          );
        }
      }

      // Resolve previous Ora Raddoppio
      const raddoppioRes = resolvePreviousRaddoppio(lane, winnerId, topGroup);
      if (raddoppioRes.outcome !== null && raddoppioRes.ownerId !== null) {
        raddoppioPayout = raddoppioRes.payout;
        if (raddoppioRes.payout > 0) {
          updatedPlayers = updatedPlayers.map((p) =>
            p.id === raddoppioRes.ownerId
              ? { ...p, vex: p.vex + raddoppioRes.payout }
              : p,
          );
        }
        events.push({
          type: 'RADDOPPIO_RESOLVED',
          laneIndex: lane.index,
          ownerId: raddoppioRes.ownerId,
          outcome: raddoppioRes.outcome,
          payout: raddoppioRes.payout,
        });
      }

      // Settle this Ora's pot
      const potResult = settleLanePots(lane, rankedGroups);
      potAwarded = potResult.totalPotAwarded;
      for (const [pidStr, payout] of Object.entries(potResult.payoutByPlayer)) {
        const pid = Number(pidStr);
        if (
          pid === winnerId &&
          (working.rules?.enableRaddoppio ?? true) &&
          working.ora < working.totalOre &&
          payout > 0 &&
          potResult.contestedPot
        ) {
          pendingRaddoppio = {
            laneIndex: lane.index,
            playerId: pid,
            amount: payout,
          };
        } else if (payout > 0) {
          updatedPlayers = updatedPlayers.map((p) =>
            p.id === pid ? { ...p, vex: p.vex + payout } : p,
          );
        }
      }

      if (winnerId !== null && potResult.contestedPot) {
        let bonusVex = 0;
        if (lane.allInPlayers.includes(winnerId)) {
          bonusVex += lane.betsByPlayer[winnerId] ?? 0;
        }
        const winnerObj = updatedPlayers.find((p) => p.id === winnerId);
        if (winnerObj !== undefined && winnerObj.relics.some((r) => r.id === 'fiche_doro')) {
          bonusVex += 2;
        }
        if (bonusVex > 0) {
          updatedPlayers = updatedPlayers.map((p) =>
            p.id === winnerId ? { ...p, vex: p.vex + bonusVex } : p,
          );
        }
      }

      // Discard cards & handle Tramonto returns
      const order = clockwiseOrderFrom(working.firstPlayerId, updatedPlayers, true);
      for (const pid of order) {
        const slots = lane.slotsByPlayer[pid] ?? [];
        if (slots.length === 0) {
          continue;
        }
        const shouldReturnTramonto =
          lane.currentLaw !== 'silenzio' &&
          topGroup.length > 0 &&
          !topGroup.includes(pid);
        const returning: Card[] = [];
        const discarding: Card[] = [];
        for (const pc of slots) {
          if (shouldReturnTramonto && pc.card.house === 'tramonto') {
            returning.push(pc.card);
          } else {
            discarding.push(pc.card);
          }
        }
        if (returning.length > 0) {
          updatedPlayers = updatedPlayers.map((p) =>
            p.id === pid ? { ...p, hand: [...p.hand, ...returning] } : p,
          );
          tramontoCounts.set(pid, returning.length);
          events.push({
            type: 'TRAMONTO_RETURNED',
            playerId: pid,
            laneIndex: lane.index,
            cardIds: returning.map((c) => c.id),
          });
        }
        const routed = routeCardsToDiscard(
          discarding,
          updatedDiscard,
          updatedBmDiscard,
        );
        updatedDiscard = routed.discardPile;
        updatedBmDiscard = routed.blackMarketDiscard;
      }

      updatedLanes[laneIndex] = {
        ...lane,
        slotsByPlayer: {},
        raddoppio: null,
      };
    }

    const finalScores: readonly PlayerLaneScore[] = baseScores.map((s) => ({
      ...s,
      tramontoReturned: tramontoCounts.get(s.playerId) ?? 0,
    }));

    const breakdown: LaneRevealBreakdown = {
      laneIndex: lane.index,
      winnerId,
      isTie,
      potAwarded,
      sigilliAwarded,
      ...(custodeTotal !== undefined ? { custodeTotal } : {}),
      ...(custodeReinforcement !== undefined ? { custodeReinforcement } : {}),
      ...(raddoppioPayout !== undefined ? { raddoppioPayout } : {}),
      playerScores: finalScores,
    };
    events.push({
      type: 'LANE_REVEALED',
      laneIndex: lane.index,
      breakdown,
    });

    working = {
      ...working,
      players: updatedPlayers,
      lanes: updatedLanes,
      discardPile: updatedDiscard,
      blackMarketDiscard: updatedBmDiscard,
      custodeBag: updatedBag,
      rngState: updatedRng,
    };

    const overflowQueue = clockwiseOrderFrom(
      working.firstPlayerId,
      working.players,
      true,
    ).filter((pid) => {
      const p = working.players.find((pl) => pl.id === pid);
      return p !== undefined && p.hand.length > MAX_HAND_SIZE;
    });

    if (overflowQueue.length > 0) {
      const firstOverflow = overflowQueue[0] ?? working.firstPlayerId;
      events.push({
        type: 'PHASE_CHANGED',
        phase: 'discard_excess',
        ora: working.ora,
      });
      return {
        ...working,
        phase: 'discard_excess',
        activePlayerId: firstOverflow,
        excessDiscardQueue: overflowQueue,
        resumeAfterDiscard: {
          type: 'rivelazione_post_lane',
          laneIndex: lane.index,
          pendingRaddoppio,
        },
        pendingRaddoppio: null,
      };
    }

    if (pendingRaddoppio !== null) {
      events.push({
        type: 'PHASE_CHANGED',
        phase: 'raddoppio_choice',
        ora: working.ora,
      });
      return {
        ...working,
        phase: 'raddoppio_choice',
        activePlayerId: pendingRaddoppio.playerId,
        pendingRaddoppio,
      };
    }
  }

  if (working.ora >= working.totalOre) {
    return finalizeGameOver(working, events);
  }
  return advanceToNextOra(working, events);
}

export function createInitialGame(config: GameConfig): GameState {
  if (config.players.length < 1 || config.players.length > 4) {
    throw new RangeError('Meridiana requires 1 to 4 players');
  }
  const expectedCount =
    config.mode === 'solitaire'
      ? 1
      : config.mode === '2p'
        ? 2
        : config.mode === '3p'
          ? 3
          : 4;
  if (config.players.length !== expectedCount) {
    throw new RangeError(
      `Mode ${config.mode} requires ${expectedCount} players, got ${config.players.length}`,
    );
  }

  const totalOre = DURATION_TO_ORE[config.duration];
  const laneCount = config.laneCount ?? DEFAULT_LANES_BY_MODE[config.mode];
  const deckCount = config.mode === '3p' || config.mode === '4p' ? 2 : 1;
  const unlockedRelics =
    config.unlockedRelics ??
    (config.mode === 'solitaire' ? SOLITAIRE_INITIAL_RELICS : RELIC_IDS);
  const unlockedJokers =
    config.unlockedJokers ??
    (config.mode === 'solitaire'
      ? SOLITAIRE_INITIAL_JOKERS
      : (['jolly_eco', 'jolly_ladro'] as const));
  const solitaireCalibration =
    config.solitaireCalibration ?? DEFAULT_SOLITAIRE_CALIBRATION;

  let rng = normalizeSeed(config.seed);

  const [shuffledDeck, r1] = shuffle(createStandardDeck(deckCount), rng);
  rng = r1;

  const bmPool = createBlackMarketDeck(
    deckCount,
    config.mode === 'solitaire'
      ? unlockedJokers
      : (['jolly_eco', 'jolly_ladro'] as const),
  );
  const [shuffledBmDeck, r2] = shuffle(bmPool, rng);
  rng = r2;

  const [shuffledBag, r3] = shuffle(CUSTODE_BAG_TEMPLATE, rng);
  rng = r3;

  const [firstPlayerIdx, r4] = nextInt(rng, config.players.length);
  rng = r4;

  const players: PlayerState[] = config.players.map((cfg, idx) => ({
    id: idx,
    name: cfg.name,
    seatType: cfg.seatType,
    ...(cfg.aiTier !== undefined ? { aiTier: cfg.aiTier } : {}),
    vex: STARTING_VEX,
    sigilli: 0,
    hand: [],
    relics: [],
    usedFaceDownThisOra: false,
    usedScambioThisOra: false,
    usedLanternaThisOra: false,
    passedSchieramento: false,
  }));

  const enableEvents = config.rules?.enableEvents ?? true;
  const enableLaws = config.rules?.enableLaws ?? true;
  const enableRaddoppio = config.rules?.enableRaddoppio ?? true;

  const lanes: LaneState[] = [];
  for (let i = 0; i < laneCount; i++) {
    let currentLaw: LawId = 'quiete';
    let nextLaw: LawId | null = null;
    if (enableLaws) {
      const [cl, rLaw1] = drawRandomLaw(rng);
      currentLaw = cl;
      rng = rLaw1;
      if (totalOre > 1) {
        const [nl, rLaw2] = drawRandomLaw(rng);
        nextLaw = nl;
        rng = rLaw2;
      }
    }
    const baseLane: LaneState = {
      index: i,
      currentLaw,
      nextLaw,
      slotsByPlayer: {},
      betsByPlayer: {},
      foldedPlayers: [],
      allInPlayers: [],
      raiseCount: 0,
      bettingClosed: false,
      raddoppio: null,
    };
    if (config.mode === 'solitaire') {
      lanes.push({
        ...baseLane,
        custodeTarget: computeCustodeTarget(i, 1, solitaireCalibration),
      });
    } else {
      lanes.push(baseLane);
    }
  }

  let nextEvent: EventId | null = null;
  let nextZenitOroLane: number | null = null;
  if (enableEvents && totalOre > 1) {
    const [ev, zLane, rEv] = drawRandomEvent(rng, laneCount);
    nextEvent = ev;
    nextZenitOroLane = zLane;
    rng = rEv;
  }

  const initial: GameState = {
    mode: config.mode,
    duration: config.duration,
    ora: 1,
    totalOre,
    laneCount,
    phase: 'alba',
    rngState: rng,
    firstPlayerId: firstPlayerIdx,
    activePlayerId: firstPlayerIdx,
    currentEvent: 'calma',
    nextEvent,
    zenitOroLane: null,
    nextZenitOroLane,
    players,
    lanes,
    deck: shuffledDeck,
    discardPile: [],
    blackMarketDeck: shuffledBmDeck,
    blackMarketDiscard: [],
    draftMarket: [],
    draftQueue: [],
    blackMarketOffers: [],
    blackMarketQueue: [],
    relicOffers: [],
    relicDraftQueue: [],
    bettingSubPhase: 'outer',
    outerConsecutivePasses: 0,
    contestedLaneIndex: null,
    contestedOpenerId: null,
    contestQueue: [],
    excessDiscardQueue: [],
    resumeAfterDiscard: null,
    pendingRaddoppio: null,
    custodeBag: shuffledBag,
    solitaireGoal: computeSolitaireGoal(totalOre, solitaireCalibration),
    solitaireCalibration,
    unlockedRelics,
    unlockedJokers,
    winnerIds: null,
    isDraw: false,
    rules: {
      enableEvents,
      enableLaws,
      enableRaddoppio,
    },
  };

  const throwawayEvents: DomainEvent[] = [];
  return runAlbaAndStartDraft(initial, throwawayEvents);
}

export function stepGame(state: GameState, action: GameAction): StepResult {
  if (state.phase === 'game_over') {
    return fail(state, 'Game is already over');
  }
  if (action.playerId !== state.activePlayerId) {
    return fail(
      state,
      `Not player ${action.playerId}'s turn (active: ${state.activePlayerId})`,
    );
  }
  const actor = state.players.find((p) => p.id === action.playerId);
  if (actor === undefined) {
    return fail(state, `Unknown player ${action.playerId}`);
  }

  const events: DomainEvent[] = [];

  switch (action.type) {
    case 'PICK_RELIC': {
      if (state.phase !== 'relic_draft') {
        return fail(state, 'PICK_RELIC only allowed in relic_draft');
      }
      if (!state.relicOffers.includes(action.relicId)) {
        return fail(state, `Relic ${action.relicId} is not offered`);
      }
      if (actor.relics.some((r) => r.id === action.relicId)) {
        return fail(state, `Player already owns relic ${action.relicId}`);
      }
      if (action.relicId === 'corona') {
        if (
          action.coronaLane === undefined ||
          !Number.isInteger(action.coronaLane) ||
          action.coronaLane < 0 ||
          action.coronaLane >= state.laneCount
        ) {
          return fail(state, 'Corona relic requires a valid coronaLane');
        }
      }

      const newRelic =
        action.relicId === 'corona' && action.coronaLane !== undefined
          ? { id: action.relicId, coronaLane: action.coronaLane }
          : { id: action.relicId };

      const updatedPlayers = state.players.map((p) =>
        p.id === actor.id ? { ...p, relics: [...p.relics, newRelic] } : p,
      );
      const remainingOffers = state.relicOffers.filter((r) => r !== action.relicId);
      const remainingQueue = state.relicDraftQueue.slice(1);

      events.push({
        type: 'RELIC_PICKED',
        playerId: actor.id,
        relicId: action.relicId,
        ...(action.coronaLane !== undefined ? { coronaLane: action.coronaLane } : {}),
      });

      const nextState: GameState = {
        ...state,
        players: updatedPlayers,
        relicOffers: remainingOffers,
        relicDraftQueue: remainingQueue,
      };

      const nextPid = remainingQueue[0];
      if (nextPid !== undefined) {
        return {
          state: { ...nextState, activePlayerId: nextPid },
          events,
        };
      }
      return {
        state: runAlbaAndStartDraft(
          { ...nextState, relicOffers: [], relicDraftQueue: [] },
          events,
        ),
        events,
      };
    }

    case 'DRAFT_PICK': {
      if (state.phase !== 'draft') {
        return fail(state, 'DRAFT_PICK only allowed in draft');
      }
      const pickedCard = state.draftMarket.find((c) => c.id === action.cardId);
      if (pickedCard === undefined) {
        return fail(state, `Card ${action.cardId} not in draftMarket`);
      }

      const updatedPlayers = state.players.map((p) =>
        p.id === actor.id ? { ...p, hand: [...p.hand, pickedCard] } : p,
      );
      const remainingMarket = state.draftMarket.filter((c) => c.id !== action.cardId);
      const remainingQueue = state.draftQueue.slice(1);

      events.push({
        type: 'CARD_DRAFTED',
        playerId: actor.id,
        cardId: pickedCard.id,
      });

      const nextDrafter = remainingQueue[0];
      if (nextDrafter !== undefined) {
        return {
          state: {
            ...state,
            players: updatedPlayers,
            draftMarket: remainingMarket,
            draftQueue: remainingQueue,
            activePlayerId: nextDrafter,
          },
          events,
        };
      }

      const nextDiscard = [...state.discardPile, ...remainingMarket];
      const overflowQueue = clockwiseOrderFrom(
        state.firstPlayerId,
        updatedPlayers,
        true,
      ).filter((pid) => {
        const pl = updatedPlayers.find((p) => p.id === pid);
        return pl !== undefined && pl.hand.length > MAX_HAND_SIZE;
      });

      const postDraftState: GameState = {
        ...state,
        players: updatedPlayers,
        draftMarket: [],
        draftQueue: [],
        discardPile: nextDiscard,
      };

      if (overflowQueue.length > 0) {
        const firstOverflow = overflowQueue[0] ?? state.firstPlayerId;
        events.push({
          type: 'PHASE_CHANGED',
          phase: 'discard_excess',
          ora: state.ora,
        });
        return {
          state: {
            ...postDraftState,
            phase: 'discard_excess',
            activePlayerId: firstOverflow,
            excessDiscardQueue: overflowQueue,
            resumeAfterDiscard: { type: 'mercato_nero' },
          },
          events,
        };
      }

      return {
        state: startMercatoNero(postDraftState, events),
        events,
      };
    }

    case 'DISCARD_EXCESS': {
      if (state.phase !== 'discard_excess') {
        return fail(state, 'DISCARD_EXCESS only allowed in discard_excess');
      }
      const excess = actor.hand.length - MAX_HAND_SIZE;
      if (excess <= 0) {
        return fail(state, 'Player has no excess cards to discard');
      }
      if (action.cardIds.length !== excess) {
        return fail(
          state,
          `Must discard exactly ${excess} excess cards, got ${action.cardIds.length}`,
        );
      }
      const seen = new Set<string>();
      const discardedCards: Card[] = [];
      for (const id of action.cardIds) {
        if (seen.has(id)) {
          return fail(state, 'Duplicate card ID in DISCARD_EXCESS');
        }
        seen.add(id);
        const card = actor.hand.find((c) => c.id === id);
        if (card === undefined) {
          return fail(state, `Card ${id} not in player hand`);
        }
        discardedCards.push(card);
      }

      const updatedPlayers = state.players.map((p) =>
        p.id === actor.id
          ? { ...p, hand: p.hand.filter((c) => !seen.has(c.id)) }
          : p,
      );
      const routed = routeCardsToDiscard(
        discardedCards,
        state.discardPile,
        state.blackMarketDiscard,
      );
      const remainingQueue = state.excessDiscardQueue.slice(1);

      events.push({
        type: 'CARDS_DISCARDED',
        playerId: actor.id,
        cardIds: action.cardIds,
        reason: 'excess',
      });

      const updatedState: GameState = {
        ...state,
        players: updatedPlayers,
        discardPile: routed.discardPile,
        blackMarketDiscard: routed.blackMarketDiscard,
        excessDiscardQueue: remainingQueue,
      };

      const nextDiscardPid = remainingQueue[0];
      if (nextDiscardPid !== undefined) {
        return {
          state: { ...updatedState, activePlayerId: nextDiscardPid },
          events,
        };
      }

      const resume = state.resumeAfterDiscard;
      if (resume === null || resume.type === 'mercato_nero') {
        return {
          state: startMercatoNero(updatedState, events),
          events,
        };
      }
      if (resume.type === 'mercato_nero_continue') {
        const nextBmPid = updatedState.blackMarketQueue[0];
        if (nextBmPid !== undefined) {
          events.push({
            type: 'PHASE_CHANGED',
            phase: 'mercato_nero',
            ora: updatedState.ora,
          });
          return {
            state: {
              ...updatedState,
              phase: 'mercato_nero',
              activePlayerId: nextBmPid,
              resumeAfterDiscard: null,
            },
            events,
          };
        }
        return {
          state: finishMercatoNero(updatedState, events),
          events,
        };
      }

      if (resume.pendingRaddoppio !== null) {
        events.push({
          type: 'PHASE_CHANGED',
          phase: 'raddoppio_choice',
          ora: updatedState.ora,
        });
        return {
          state: {
            ...updatedState,
            phase: 'raddoppio_choice',
            activePlayerId: resume.pendingRaddoppio.playerId,
            pendingRaddoppio: resume.pendingRaddoppio,
            resumeAfterDiscard: null,
          },
          events,
        };
      }

      return {
        state: resolveLanesFrom(updatedState, resume.laneIndex + 1, events),
        events,
      };
    }

    case 'BUY_BLACK_MARKET': {
      if (state.phase !== 'mercato_nero') {
        return fail(state, 'BUY_BLACK_MARKET only allowed in mercato_nero');
      }
      let updatedPlayers = state.players;
      let updatedOffers = state.blackMarketOffers;
      let cost = 0;
      let boughtOverflow = false;

      if (action.cardId !== null) {
        const offer = state.blackMarketOffers.find((c) => c.id === action.cardId);
        if (offer === undefined) {
          return fail(state, `Card ${action.cardId} not in blackMarketOffers`);
        }
        if (actor.vex < offer.marketCost) {
          return fail(state, 'Insufficient Vex for Black Market card');
        }
        cost = offer.marketCost;
        const newHand = [...actor.hand, offer];
        boughtOverflow = newHand.length > MAX_HAND_SIZE;
        updatedPlayers = state.players.map((p) =>
          p.id === actor.id
            ? { ...p, vex: p.vex - cost, hand: newHand }
            : p,
        );
        updatedOffers = state.blackMarketOffers.filter((c) => c.id !== offer.id);
      }

      events.push({
        type: 'BLACK_MARKET_BOUGHT',
        playerId: actor.id,
        cardId: action.cardId,
        cost,
      });

      const remainingQueue = state.blackMarketQueue.slice(1);
      const nextState: GameState = {
        ...state,
        players: updatedPlayers,
        blackMarketOffers: updatedOffers,
        blackMarketQueue: remainingQueue,
      };

      if (boughtOverflow) {
        events.push({
          type: 'PHASE_CHANGED',
          phase: 'discard_excess',
          ora: state.ora,
        });
        return {
          state: {
            ...nextState,
            phase: 'discard_excess',
            activePlayerId: actor.id,
            excessDiscardQueue: [actor.id],
            resumeAfterDiscard: { type: 'mercato_nero_continue' },
          },
          events,
        };
      }

      const nextPid = remainingQueue[0];
      if (nextPid !== undefined) {
        return {
          state: { ...nextState, activePlayerId: nextPid },
          events,
        };
      }
      return {
        state: finishMercatoNero(nextState, events),
        events,
      };
    }

    case 'USE_LANTERNA': {
      if (state.phase !== 'schieramento' && state.phase !== 'scommesse') {
        return fail(state, 'USE_LANTERNA only allowed in schieramento or scommesse');
      }
      if (state.mode === 'solitaire') {
        return fail(state, 'Lanterna unavailable in Solitaire');
      }
      if (!actor.relics.some((r) => r.id === 'lanterna')) {
        return fail(state, 'Player does not own Lanterna');
      }
      if (actor.usedLanternaThisOra) {
        return fail(state, 'Lanterna already used this Ora');
      }
      if (action.targetPlayerId === actor.id) {
        return fail(state, 'Cannot use Lanterna on own card');
      }
      const lane = state.lanes[action.laneIndex];
      if (lane === undefined) {
        return fail(state, 'Invalid laneIndex');
      }
      const targetSlots = lane.slotsByPlayer[action.targetPlayerId] ?? [];
      const targetIdx = action.targetSlotIndex;
      const targetPc = targetIdx >= 0 ? targetSlots[targetIdx] : undefined;
      if (targetPc === undefined || !targetPc.faceDown) {
        return fail(state, 'Target slot is not a face-down card in that lane');
      }
      if (targetPc.peekedBy.includes(actor.id)) {
        return fail(state, 'Already peeked that card');
      }

      const updatedTargetSlots = targetSlots.map((pc, idx) =>
        idx === targetIdx
          ? { ...pc, peekedBy: [...pc.peekedBy, actor.id] }
          : pc,
      );
      const updatedLanes = state.lanes.map((l) =>
        l.index === lane.index
          ? {
              ...l,
              slotsByPlayer: {
                ...l.slotsByPlayer,
                [action.targetPlayerId]: updatedTargetSlots,
              },
            }
          : l,
      );
      const updatedPlayers = state.players.map((p) =>
        p.id === actor.id ? { ...p, usedLanternaThisOra: true } : p,
      );

      events.push({
        type: 'CARD_PEEKED',
        playerId: actor.id,
        laneIndex: lane.index,
        targetPlayerId: action.targetPlayerId,
        targetSlotIndex: targetIdx,
      });

      return {
        state: {
          ...state,
          lanes: updatedLanes,
          players: updatedPlayers,
        },
        events,
      };
    }

    case 'USE_SCAMBIO': {
      if (state.phase !== 'schieramento') {
        return fail(state, 'USE_SCAMBIO only allowed in schieramento');
      }
      if (actor.passedSchieramento) {
        return fail(state, 'Player already passed schieramento');
      }
      if (state.mode === 'solitaire') {
        return fail(state, 'Scambio unavailable in Solitaire');
      }
      if (!actor.relics.some((r) => r.id === 'scambio')) {
        return fail(state, 'Player does not own Scambio');
      }
      if (actor.usedScambioThisOra) {
        return fail(state, 'Scambio already used this Ora');
      }
      if (action.targetPlayerId === actor.id) {
        return fail(state, 'Cannot swap with self');
      }
      const lane = state.lanes[action.laneIndex];
      if (lane === undefined) {
        return fail(state, 'Invalid laneIndex');
      }
      const ownSlots = lane.slotsByPlayer[actor.id] ?? [];
      const oppSlots = lane.slotsByPlayer[action.targetPlayerId] ?? [];
      const ownIdx = ownSlots.findIndex(
        (pc) => pc.card.id === action.ownCardId && !pc.faceDown,
      );
      const oppIdx = oppSlots.findIndex(
        (pc) => pc.card.id === action.targetCardId && !pc.faceDown,
      );
      const ownPc = ownIdx >= 0 ? ownSlots[ownIdx] : undefined;
      const oppPc = oppIdx >= 0 ? oppSlots[oppIdx] : undefined;
      if (ownPc === undefined || oppPc === undefined) {
        return fail(state, 'Both cards must be face-up in the same lane');
      }

      const newOwnSlots = ownSlots.map((pc, idx) =>
        idx === ownIdx
          ? { card: oppPc.card, ownerId: actor.id, faceDown: false, peekedBy: [] }
          : pc,
      );
      const newOppSlots = oppSlots.map((pc, idx) =>
        idx === oppIdx
          ? {
              card: ownPc.card,
              ownerId: action.targetPlayerId,
              faceDown: false,
              peekedBy: [],
            }
          : pc,
      );

      const updatedLanes = state.lanes.map((l) =>
        l.index === lane.index
          ? {
              ...l,
              slotsByPlayer: {
                ...l.slotsByPlayer,
                [actor.id]: newOwnSlots,
                [action.targetPlayerId]: newOppSlots,
              },
            }
          : l,
      );
      const updatedPlayers = state.players.map((p) =>
        p.id === actor.id ? { ...p, usedScambioThisOra: true } : p,
      );

      events.push({
        type: 'CARD_SWAPPED',
        playerId: actor.id,
        laneIndex: lane.index,
        ownCardId: action.ownCardId,
        targetPlayerId: action.targetPlayerId,
        targetCardId: action.targetCardId,
      });

      const nextPid = nextClockwisePlayerId(
        actor.id,
        updatedPlayers,
        (p) => !p.passedSchieramento,
      );

      return {
        state: {
          ...state,
          lanes: updatedLanes,
          players: updatedPlayers,
          activePlayerId: nextPid,
        },
        events,
      };
    }

    case 'DEPLOY_CARD': {
      if (state.phase !== 'schieramento') {
        return fail(state, 'DEPLOY_CARD only allowed in schieramento');
      }
      if (actor.passedSchieramento) {
        return fail(state, 'Player already passed schieramento');
      }
      const lane = state.lanes[action.laneIndex];
      if (lane === undefined) {
        return fail(state, 'Invalid laneIndex');
      }
      const maxSlots =
        lane.currentLaw === 'strettoia' ? MAX_SLOTS_STRETTOIA : MAX_SLOTS_DEFAULT;
      const existingSlots = lane.slotsByPlayer[actor.id] ?? [];
      if (existingSlots.length >= maxSlots) {
        return fail(state, 'Lane slot limit reached for player');
      }
      const card = actor.hand.find((c) => c.id === action.cardId);
      if (card === undefined) {
        return fail(state, 'Card not in player hand');
      }
      if (action.faceDown) {
        if (actor.usedFaceDownThisOra) {
          return fail(state, 'Already deployed a face-down card this Ora');
        }
        if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
          return fail(state, 'Jokers cannot be deployed face-down');
        }
      }

      const cost = getDeployCost(card);
      const duCheck = validateDualUseIds(
        actor.hand,
        action.dualUseDiscardIds,
        card.id,
        cost,
      );
      if (duCheck.error !== undefined) {
        return fail(state, duCheck.error);
      }

      const chipsToPay = cost - duCheck.cards.length;
      if (actor.vex < chipsToPay) {
        return fail(state, 'Insufficient Vex to deploy card');
      }

      const removedSet = new Set([card.id, ...action.dualUseDiscardIds]);
      const updatedHand = actor.hand.filter((c) => !removedSet.has(c.id));
      const routed = routeCardsToDiscard(
        duCheck.cards,
        state.discardPile,
        state.blackMarketDiscard,
      );

      const newPlayedCard: PlayedCard = {
        card,
        ownerId: actor.id,
        faceDown: action.faceDown,
        peekedBy: [],
      };
      const updatedLanes = state.lanes.map((l) =>
        l.index === lane.index
          ? {
              ...l,
              slotsByPlayer: {
                ...l.slotsByPlayer,
                [actor.id]: [...existingSlots, newPlayedCard],
              },
            }
          : l,
      );
      const updatedPlayers = state.players.map((p) =>
        p.id === actor.id
          ? {
              ...p,
              vex: p.vex - chipsToPay,
              hand: updatedHand,
              usedFaceDownThisOra: p.usedFaceDownThisOra || action.faceDown,
            }
          : p,
      );

      if (duCheck.cards.length > 0) {
        events.push({
          type: 'CARDS_DISCARDED',
          playerId: actor.id,
          cardIds: action.dualUseDiscardIds,
          reason: 'dual_use',
        });
      }
      events.push({
        type: 'CARD_DEPLOYED',
        playerId: actor.id,
        laneIndex: lane.index,
        faceDown: action.faceDown,
        costPaid: chipsToPay,
      });

      const nextPid = nextClockwisePlayerId(
        actor.id,
        updatedPlayers,
        (p) => !p.passedSchieramento,
      );

      return {
        state: {
          ...state,
          lanes: updatedLanes,
          players: updatedPlayers,
          discardPile: routed.discardPile,
          blackMarketDiscard: routed.blackMarketDiscard,
          activePlayerId: nextPid,
        },
        events,
      };
    }

    case 'PASS_SCHIERAMENTO': {
      if (state.phase !== 'schieramento') {
        return fail(state, 'PASS_SCHIERAMENTO only allowed in schieramento');
      }
      if (actor.passedSchieramento) {
        return fail(state, 'Player already passed schieramento');
      }

      const updatedPlayers = state.players.map((p) =>
        p.id === actor.id ? { ...p, passedSchieramento: true } : p,
      );
      events.push({
        type: 'PLAYER_PASSED',
        playerId: actor.id,
        phase: 'schieramento',
      });

      const allPassed = updatedPlayers.every((p) => p.passedSchieramento);
      const updatedState: GameState = {
        ...state,
        players: updatedPlayers,
      };

      if (allPassed) {
        return {
          state: enterScommesse(updatedState, events),
          events,
        };
      }

      const nextPid = nextClockwisePlayerId(
        actor.id,
        updatedPlayers,
        (p) => !p.passedSchieramento,
      );

      return {
        state: {
          ...updatedState,
          activePlayerId: nextPid,
        },
        events,
      };
    }

    case 'BET_OPEN': {
      if (state.phase !== 'scommesse' || state.bettingSubPhase !== 'outer') {
        return fail(state, 'BET_OPEN only allowed in scommesse outer loop');
      }
      if (!canPlayerOpenLane(state, actor.id, action.laneIndex)) {
        return fail(state, 'Player cannot open betting on this lane');
      }
      const lane = state.lanes[action.laneIndex];
      if (lane === undefined) {
        return fail(state, 'Invalid laneIndex');
      }

      let totalBet = 0;
      let chipsToPay = 0;
      let duCards: readonly Card[] = [];

      if (action.allIn) {
        const duCheck = validateDualUseIds(
          actor.hand,
          action.dualUseDiscardIds,
          null,
          actor.hand.length,
        );
        if (duCheck.error !== undefined) {
          return fail(state, duCheck.error);
        }
        duCards = duCheck.cards;
        chipsToPay = actor.vex;
        totalBet = chipsToPay + duCards.length;
        if (totalBet < 1) {
          return fail(state, 'All-in open requires at least 1 Vex or dual-use card');
        }
      } else {
        if (
          !Number.isInteger(action.amount) ||
          action.amount < 1 ||
          action.amount > MAX_OPEN_BET
        ) {
          return fail(state, 'Open bet amount must be 1..5');
        }
        const duCheck = validateDualUseIds(
          actor.hand,
          action.dualUseDiscardIds,
          null,
          action.amount,
        );
        if (duCheck.error !== undefined) {
          return fail(state, duCheck.error);
        }
        duCards = duCheck.cards;
        chipsToPay = action.amount - duCards.length;
        if (actor.vex < chipsToPay) {
          return fail(state, 'Insufficient Vex for open bet');
        }
        totalBet = action.amount;
      }

      const removedSet = new Set(action.dualUseDiscardIds);
      const routed = routeCardsToDiscard(
        duCards,
        state.discardPile,
        state.blackMarketDiscard,
      );
      const updatedPlayers = state.players.map((p) =>
        p.id === actor.id
          ? {
              ...p,
              vex: p.vex - chipsToPay,
              hand: p.hand.filter((c) => !removedSet.has(c.id)),
            }
          : p,
      );

      if (duCards.length > 0) {
        events.push({
          type: 'CARDS_DISCARDED',
          playerId: actor.id,
          cardIds: action.dualUseDiscardIds,
          reason: 'dual_use',
        });
      }
      events.push({
        type: 'BET_PLACED',
        playerId: actor.id,
        laneIndex: lane.index,
        amount: totalBet,
        kind: action.allIn ? 'all_in' : 'open',
      });

      const updatedLane: LaneState = {
        ...lane,
        betsByPlayer: { ...lane.betsByPlayer, [actor.id]: totalBet },
        allInPlayers: action.allIn ? [actor.id] : lane.allInPlayers,
        bettingClosed: state.mode === 'solitaire',
      };
      const updatedLanes = state.lanes.map((l) =>
        l.index === lane.index ? updatedLane : l,
      );

      let nextState: GameState = {
        ...state,
        players: updatedPlayers,
        lanes: updatedLanes,
        discardPile: routed.discardPile,
        blackMarketDiscard: routed.blackMarketDiscard,
      };

      if (state.mode === 'solitaire') {
        if (!anyOpenableLaneExists(nextState)) {
          return {
            state: resolveLanesFrom(nextState, 0, events),
            events,
          };
        }
        return { state: nextState, events };
      }

      const contestQueue = clockwiseOrderFrom(actor.id, updatedPlayers, false).filter(
        (pid) =>
          (updatedLane.slotsByPlayer[pid]?.length ?? 0) >= 1 &&
          !updatedLane.foldedPlayers.includes(pid) &&
          !updatedLane.allInPlayers.includes(pid),
      );

      if (contestQueue.length === 0) {
        const refundRes = refundUncoveredExcess(
          { ...updatedLane, bettingClosed: true },
          updatedPlayers,
        );
        if (refundRes.refunded !== null) {
          events.push({
            type: 'EXCESS_REFUNDED',
            playerId: refundRes.refunded.playerId,
            laneIndex: lane.index,
            amount: refundRes.refunded.amount,
          });
        }
        nextState = {
          ...nextState,
          players: refundRes.players,
          lanes: nextState.lanes.map((l) =>
            l.index === lane.index ? refundRes.lane : l,
          ),
          bettingSubPhase: 'outer',
          outerConsecutivePasses: 0,
          contestedLaneIndex: null,
          contestedOpenerId: null,
          contestQueue: [],
          activePlayerId: nextClockwisePlayerId(actor.id, refundRes.players),
        };
        if (!anyOpenableLaneExists(nextState)) {
          return {
            state: resolveLanesFrom(nextState, 0, events),
            events,
          };
        }
        return { state: nextState, events };
      }

      return {
        state: {
          ...nextState,
          bettingSubPhase: 'contest',
          outerConsecutivePasses: 0,
          contestedLaneIndex: lane.index,
          contestedOpenerId: actor.id,
          contestQueue,
          activePlayerId: contestQueue[0] ?? actor.id,
        },
        events,
      };
    }

    case 'BET_PASS': {
      if (state.phase !== 'scommesse' || state.bettingSubPhase !== 'outer') {
        return fail(state, 'BET_PASS only allowed in scommesse outer loop');
      }
      events.push({
        type: 'PLAYER_PASSED',
        playerId: actor.id,
        phase: 'scommesse',
      });

      if (state.mode === 'solitaire') {
        return {
          state: resolveLanesFrom(state, 0, events),
          events,
        };
      }

      const nextPasses = state.outerConsecutivePasses + 1;
      if (nextPasses >= state.players.length) {
        return {
          state: resolveLanesFrom(state, 0, events),
          events,
        };
      }

      return {
        state: {
          ...state,
          outerConsecutivePasses: nextPasses,
          activePlayerId: nextClockwisePlayerId(actor.id, state.players),
        },
        events,
      };
    }

    case 'BET_CALL':
    case 'BET_RAISE':
    case 'BET_FOLD': {
      if (state.phase !== 'scommesse' || state.bettingSubPhase !== 'contest') {
        return fail(state, `${action.type} only allowed in scommesse contest`);
      }
      const laneIndex = state.contestedLaneIndex;
      if (laneIndex === null || action.laneIndex !== laneIndex) {
        return fail(state, 'Action laneIndex does not match contestedLaneIndex');
      }
      const lane = state.lanes[laneIndex];
      if (lane === undefined) {
        return fail(state, 'Invalid contested lane');
      }

      let workingPlayers = state.players;
      let workingLane = lane;
      let workingDiscard = state.discardPile;
      let workingBmDiscard = state.blackMarketDiscard;
      let remainingQueue = state.contestQueue.slice(1);

      if (action.type === 'BET_FOLD') {
        workingLane = {
          ...workingLane,
          foldedPlayers: [...workingLane.foldedPlayers, actor.id],
        };
        events.push({
          type: 'BET_PLACED',
          playerId: actor.id,
          laneIndex: workingLane.index,
          amount: 0,
          kind: 'fold',
        });
      } else if (action.type === 'BET_CALL') {
        const highestBet = getHighestBet(workingLane);
        const myBet = workingLane.betsByPlayer[actor.id] ?? 0;
        const toCall = Math.max(0, highestBet - myBet);
        const totalAvail = actor.vex + actor.hand.length;
        if (toCall > 0 && totalAvail < 1) {
          return fail(state, 'No Vex or cards to call with; must fold');
        }

        let paid = 0;
        let chipsToPay = 0;
        let duCards: readonly Card[] = [];
        let wentShortAllIn = false;

        if (totalAvail >= toCall) {
          const duCheck = validateDualUseIds(
            actor.hand,
            action.dualUseDiscardIds,
            null,
            toCall,
          );
          if (duCheck.error !== undefined) {
            return fail(state, duCheck.error);
          }
          duCards = duCheck.cards;
          chipsToPay = toCall - duCards.length;
          if (actor.vex < chipsToPay) {
            return fail(state, 'Insufficient Vex to cover call');
          }
          paid = toCall;
        } else {
          const duCheck = validateDualUseIds(
            actor.hand,
            action.dualUseDiscardIds,
            null,
            actor.hand.length,
          );
          if (duCheck.error !== undefined) {
            return fail(state, duCheck.error);
          }
          duCards = duCheck.cards;
          chipsToPay = actor.vex;
          paid = chipsToPay + duCards.length;
          if (paid < 1 || paid > toCall) {
            return fail(state, 'Invalid short all-in call amount');
          }
          wentShortAllIn = true;
        }

        const removedSet = new Set(action.dualUseDiscardIds);
        const routed = routeCardsToDiscard(
          duCards,
          workingDiscard,
          workingBmDiscard,
        );
        workingDiscard = routed.discardPile;
        workingBmDiscard = routed.blackMarketDiscard;
        workingPlayers = workingPlayers.map((p) =>
          p.id === actor.id
            ? {
                ...p,
                vex: p.vex - chipsToPay,
                hand: p.hand.filter((c) => !removedSet.has(c.id)),
              }
            : p,
        );
        workingLane = {
          ...workingLane,
          betsByPlayer: { ...workingLane.betsByPlayer, [actor.id]: myBet + paid },
          allInPlayers: wentShortAllIn
            ? [...workingLane.allInPlayers, actor.id]
            : workingLane.allInPlayers,
        };

        if (duCards.length > 0) {
          events.push({
            type: 'CARDS_DISCARDED',
            playerId: actor.id,
            cardIds: action.dualUseDiscardIds,
            reason: 'dual_use',
          });
        }
        events.push({
          type: 'BET_PLACED',
          playerId: actor.id,
          laneIndex: workingLane.index,
          amount: paid,
          kind: wentShortAllIn ? 'all_in' : 'call',
        });
      } else {
        // BET_RAISE
        if (workingLane.raiseCount !== 0) {
          return fail(state, 'Max 1 raise per lane');
        }
        const otherNonAllInExists = workingPlayers.some(
          (p) =>
            p.id !== actor.id &&
            (workingLane.slotsByPlayer[p.id]?.length ?? 0) >= 1 &&
            !workingLane.foldedPlayers.includes(p.id) &&
            !workingLane.allInPlayers.includes(p.id) &&
            p.vex + p.hand.length > 0,
        );
        if (!otherNonAllInExists) {
          return fail(state, 'No other non-all-in contender to raise against');
        }

        const highestBet = getHighestBet(workingLane);
        const myBet = workingLane.betsByPlayer[actor.id] ?? 0;
        const toCall = Math.max(0, highestBet - myBet);

        let totalPaid = 0;
        let chipsToPay = 0;
        let duCards: readonly Card[] = [];

        if (action.allIn) {
          const duCheck = validateDualUseIds(
            actor.hand,
            action.dualUseDiscardIds,
            null,
            actor.hand.length,
          );
          if (duCheck.error !== undefined) {
            return fail(state, duCheck.error);
          }
          duCards = duCheck.cards;
          chipsToPay = actor.vex;
          totalPaid = chipsToPay + duCards.length;
          if (totalPaid <= toCall) {
            return fail(state, 'All-in raise must strictly exceed current highest bet');
          }
        } else {
          if (
            !Number.isInteger(action.raiseBy) ||
            action.raiseBy < 1 ||
            action.raiseBy > MAX_RAISE_AMOUNT
          ) {
            return fail(state, 'Raise amount must be 1..3');
          }
          const needed = toCall + action.raiseBy;
          const duCheck = validateDualUseIds(
            actor.hand,
            action.dualUseDiscardIds,
            null,
            needed,
          );
          if (duCheck.error !== undefined) {
            return fail(state, duCheck.error);
          }
          duCards = duCheck.cards;
          chipsToPay = needed - duCards.length;
          if (actor.vex < chipsToPay) {
            return fail(state, 'Insufficient Vex to raise');
          }
          totalPaid = needed;
        }

        const removedSet = new Set(action.dualUseDiscardIds);
        const routed = routeCardsToDiscard(
          duCards,
          workingDiscard,
          workingBmDiscard,
        );
        workingDiscard = routed.discardPile;
        workingBmDiscard = routed.blackMarketDiscard;
        workingPlayers = workingPlayers.map((p) =>
          p.id === actor.id
            ? {
                ...p,
                vex: p.vex - chipsToPay,
                hand: p.hand.filter((c) => !removedSet.has(c.id)),
              }
            : p,
        );
        workingLane = {
          ...workingLane,
          betsByPlayer: { ...workingLane.betsByPlayer, [actor.id]: myBet + totalPaid },
          allInPlayers: action.allIn
            ? [...workingLane.allInPlayers, actor.id]
            : workingLane.allInPlayers,
          raiseCount: 1,
        };

        if (duCards.length > 0) {
          events.push({
            type: 'CARDS_DISCARDED',
            playerId: actor.id,
            cardIds: action.dualUseDiscardIds,
            reason: 'dual_use',
          });
        }
        events.push({
          type: 'BET_PLACED',
          playerId: actor.id,
          laneIndex: workingLane.index,
          amount: totalPaid,
          kind: action.allIn ? 'all_in' : 'raise',
        });

        remainingQueue = clockwiseOrderFrom(actor.id, workingPlayers, false).filter(
          (pid) => {
            if (
              (workingLane.slotsByPlayer[pid]?.length ?? 0) < 1 ||
              workingLane.foldedPlayers.includes(pid) ||
              workingLane.allInPlayers.includes(pid)
            ) {
              return false;
            }
            const contender = workingPlayers.find((p) => p.id === pid);
            if (contender === undefined) {
              return false;
            }
            if (
              contender.vex + contender.hand.length === 0 &&
              (workingLane.betsByPlayer[pid] ?? 0) > 0
            ) {
              return false;
            }
            return true;
          },
        );
      }

      const nonFolded = getNonFoldedContenders(workingLane, workingPlayers);
      const laneDone = remainingQueue.length === 0 || nonFolded.length <= 1;

      if (!laneDone) {
        const nextContender = remainingQueue[0] ?? actor.id;
        return {
          state: {
            ...state,
            players: workingPlayers,
            lanes: state.lanes.map((l) =>
              l.index === workingLane.index ? workingLane : l,
            ),
            discardPile: workingDiscard,
            blackMarketDiscard: workingBmDiscard,
            contestQueue: remainingQueue,
            activePlayerId: nextContender,
          },
          events,
        };
      }

      const refundRes = refundUncoveredExcess(
        { ...workingLane, bettingClosed: true },
        workingPlayers,
      );
      if (refundRes.refunded !== null) {
        events.push({
          type: 'EXCESS_REFUNDED',
          playerId: refundRes.refunded.playerId,
          laneIndex: workingLane.index,
          amount: refundRes.refunded.amount,
        });
      }

      const openerId = state.contestedOpenerId ?? state.firstPlayerId;
      const nextOuterPlayer = nextClockwisePlayerId(openerId, refundRes.players);
      const closedState: GameState = {
        ...state,
        players: refundRes.players,
        lanes: state.lanes.map((l) =>
          l.index === workingLane.index ? refundRes.lane : l,
        ),
        discardPile: workingDiscard,
        blackMarketDiscard: workingBmDiscard,
        bettingSubPhase: 'outer',
        outerConsecutivePasses: 0,
        contestedLaneIndex: null,
        contestedOpenerId: null,
        contestQueue: [],
        activePlayerId: nextOuterPlayer,
      };

      if (!anyOpenableLaneExists(closedState)) {
        return {
          state: resolveLanesFrom(closedState, 0, events),
          events,
        };
      }

      return { state: closedState, events };
    }

    case 'CHOOSE_RADDOPPIO': {
      if (state.phase !== 'raddoppio_choice' || state.pendingRaddoppio === null) {
        return fail(state, 'CHOOSE_RADDOPPIO only allowed in raddoppio_choice');
      }
      if (action.laneIndex !== state.pendingRaddoppio.laneIndex) {
        return fail(state, 'Action laneIndex does not match pendingRaddoppio');
      }
      const { laneIndex, playerId, amount } = state.pendingRaddoppio;

      let updatedPlayers = state.players;
      let updatedLanes = state.lanes;

      if (action.leaveOnLane) {
        updatedLanes = state.lanes.map((l) =>
          l.index === laneIndex
            ? { ...l, raddoppio: { ownerId: playerId, amount } }
            : l,
        );
      } else {
        updatedPlayers = state.players.map((p) =>
          p.id === playerId ? { ...p, vex: p.vex + amount } : p,
        );
      }

      events.push({
        type: 'RADDOPPIO_CHOSEN',
        playerId,
        laneIndex,
        leaveOnLane: action.leaveOnLane,
        amount,
      });

      const nextState: GameState = {
        ...state,
        players: updatedPlayers,
        lanes: updatedLanes,
        pendingRaddoppio: null,
      };

      return {
        state: resolveLanesFrom(nextState, laneIndex + 1, events),
        events,
      };
    }
  }
}
