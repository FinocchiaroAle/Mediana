import { getLegalActions } from './legalActions.ts';
import type {
  GameState,
  PublicGameView,
  PublicLaneView,
  PublicPlayedCard,
  PublicPlayerInfo,
} from './types.ts';

export function toPublicView(state: GameState, viewerId: number): PublicGameView {
  const viewer = state.players.find((p) => p.id === viewerId);

  const players: readonly PublicPlayerInfo[] = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    seatType: p.seatType,
    ...(p.aiTier !== undefined ? { aiTier: p.aiTier } : {}),
    vex: p.vex,
    sigilli: p.sigilli,
    handCount: p.hand.length,
    relics: p.relics,
    usedFaceDownThisOra: p.usedFaceDownThisOra,
    usedScambioThisOra: p.usedScambioThisOra,
    usedLanternaThisOra: p.usedLanternaThisOra,
    passedSchieramento: p.passedSchieramento,
  }));

  const lanes: readonly PublicLaneView[] = state.lanes.map((lane) => {
    const publicSlots: Record<number, readonly PublicPlayedCard[]> = {};
    for (const [pidStr, pcs] of Object.entries(lane.slotsByPlayer)) {
      const pid = Number(pidStr);
      publicSlots[pid] = pcs.map((pc) => {
        const peekedByViewer = pc.peekedBy.includes(viewerId);
        const visible = !pc.faceDown || pc.ownerId === viewerId || peekedByViewer;
        return {
          ownerId: pc.ownerId,
          faceDown: pc.faceDown,
          peekedByViewer,
          card: visible ? pc.card : null,
        };
      });
    }

    return {
      index: lane.index,
      currentLaw: lane.currentLaw,
      nextLaw: lane.nextLaw,
      slotsByPlayer: publicSlots,
      betsByPlayer: lane.betsByPlayer,
      foldedPlayers: lane.foldedPlayers,
      allInPlayers: lane.allInPlayers,
      raiseCount: lane.raiseCount,
      bettingClosed: lane.bettingClosed,
      raddoppio: lane.raddoppio,
      ...(lane.custodeTarget !== undefined
        ? { custodeTarget: lane.custodeTarget }
        : {}),
    };
  });

  return {
    viewerId,
    mode: state.mode,
    duration: state.duration,
    ora: state.ora,
    totalOre: state.totalOre,
    laneCount: state.laneCount,
    phase: state.phase,
    firstPlayerId: state.firstPlayerId,
    activePlayerId: state.activePlayerId,
    currentEvent: state.currentEvent,
    nextEvent: state.nextEvent,
    zenitOroLane: state.zenitOroLane,
    nextZenitOroLane: state.nextZenitOroLane,
    deckCount: state.deck.length,
    discardPile: state.discardPile,
    blackMarketDeckCount: state.blackMarketDeck.length,
    blackMarketDiscard: state.blackMarketDiscard,
    draftMarket: state.draftMarket,
    blackMarketOffers: state.blackMarketOffers,
    relicOffers: state.relicOffers,
    viewerHand: viewer !== undefined ? viewer.hand : [],
    players,
    lanes,
    bettingSubPhase: state.bettingSubPhase,
    contestedLaneIndex: state.contestedLaneIndex,
    pendingRaddoppio: state.pendingRaddoppio,
    custodeBagCount: state.custodeBag.length,
    solitaireGoal: state.solitaireGoal,
    winnerIds: state.winnerIds,
    isDraw: state.isDraw,
    ...(state.rules !== undefined ? { rules: state.rules } : {}),
    legalActions:
      state.activePlayerId === viewerId ? getLegalActions(state) : [],
  };
}
