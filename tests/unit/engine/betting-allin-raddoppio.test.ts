import { describe, expect, it } from 'vitest';
import {
  createInitialGame,
  getLegalActions,
  stepGame,
} from '../../../src/engine/index.ts';
import type { Card, GameState, PlayedCard } from '../../../src/engine/index.ts';

function card(id: string, value: number, house: 'alba' | 'zenit' | 'tramonto' | 'notte' = 'zenit'): Card {
  return { id, kind: 'standard', house, value, marketCost: 0 };
}

function played(c: Card, ownerId: number): PlayedCard {
  return { card: c, ownerId, faceDown: false, peekedBy: [] };
}

function makeScommesseState(playerCount: 2 | 3, seed = 10): GameState {
  const playersCfg = Array.from({ length: playerCount }, (_, i) => ({
    name: `P${i}`,
    seatType: 'human' as const,
  }));
  const base = createInitialGame({
    mode: playerCount === 2 ? '2p' : '3p',
    duration: 'medium',
    seed,
    laneCount: 3,
    players: playersCfg,
  });

  return {
    ...base,
    ora: 1,
    totalOre: 6,
    phase: 'scommesse',
    firstPlayerId: 0,
    activePlayerId: 0,
    bettingSubPhase: 'outer',
    outerConsecutivePasses: 0,
    contestedLaneIndex: null,
    contestedOpenerId: null,
    contestQueue: [],
    players: base.players.map((p) => ({
      ...p,
      vex: 10,
      sigilli: 0,
      hand: [],
      relics: [],
      passedSchieramento: true,
    })),
    lanes: base.lanes.map((l) => ({
      ...l,
      currentLaw: 'quiete',
      nextLaw: 'quiete',
      slotsByPlayer: {},
      betsByPlayer: {},
      foldedPlayers: [],
      allInPlayers: [],
      raiseCount: 0,
      bettingClosed: false,
      raddoppio: null,
    })),
  };
}

describe('Scommesse: Open, Call, Raise, Fold, All-In, Side Pots, Raddoppio & Fiche d oro', () => {
  it('enforces max 1 raise per lane and gives prior callers a chance to call/fold after raise', () => {
    let state = makeScommesseState(3);
    state = {
      ...state,
      lanes: state.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              slotsByPlayer: {
                0: [played(card('p0-a', 8), 0)],
                1: [played(card('p1-a', 5), 1)],
                2: [played(card('p2-a', 6), 2)],
              },
            }
          : l,
      ),
    };

    // P0 opens 2 on lane 0
    state = stepGame(state, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 2,
      allIn: false,
      dualUseDiscardIds: [],
    }).state;
    expect(state.bettingSubPhase).toBe('contest');
    expect(state.activePlayerId).toBe(1);

    // P1 calls 2
    state = stepGame(state, {
      type: 'BET_CALL',
      playerId: 1,
      laneIndex: 0,
      dualUseDiscardIds: [],
    }).state;
    expect(state.activePlayerId).toBe(2);

    // P2 raises +3 (total 5)
    state = stepGame(state, {
      type: 'BET_RAISE',
      playerId: 2,
      laneIndex: 0,
      raiseBy: 3,
      allIn: false,
      dualUseDiscardIds: [],
    }).state;
    expect(state.lanes[0]!.raiseCount).toBe(1);
    expect(state.activePlayerId).toBe(0);

    // P0 cannot raise again (max 1 raise per lane)
    expect(
      getLegalActions(state).some((a) => a.type === 'BET_RAISE'),
    ).toBe(false);

    // P0 calls +3 (now 5), then P1 gets a chance to call or fold
    state = stepGame(state, {
      type: 'BET_CALL',
      playerId: 0,
      laneIndex: 0,
      dualUseDiscardIds: [],
    }).state;
    expect(state.activePlayerId).toBe(1);

    // P1 folds (forfeiting their 2 Vex)
    state = stepGame(state, {
      type: 'BET_FOLD',
      playerId: 1,
      laneIndex: 0,
    }).state;

    // Lane 0 closes, outer loop resumes after opener (P0 -> P1)
    expect(state.lanes[0]!.bettingClosed).toBe(true);
    expect(state.lanes[0]!.foldedPlayers).toEqual([1]);
    expect(state.lanes[0]!.betsByPlayer).toEqual({ 0: 5, 1: 2, 2: 5 });
    // No more openable lanes -> jumps straight to rivelazione -> P0 wins lane 0 pot (12) -> raddoppio_choice!
    expect(state.phase).toBe('raddoppio_choice');
    expect(state.pendingRaddoppio).toEqual({ laneIndex: 0, playerId: 0, amount: 12 });
  });

  it('refunds all-in when opponent folds with 0 (no bank bonus, no Fiche d oro) and grants bank bonus when called', () => {
    // (a) Opponent folds with 0 -> opener recovers stake, no bank bonus, no Fiche d'oro
    let sFold = makeScommesseState(2);
    sFold = {
      ...sFold,
      players: sFold.players.map((p) =>
        p.id === 0 ? { ...p, vex: 10, relics: [{ id: 'fiche_doro' }] } : p,
      ),
      lanes: sFold.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              slotsByPlayer: {
                0: [played(card('p0-a', 9), 0)],
                1: [played(card('p1-a', 2), 1)],
              },
            }
          : l,
      ),
    };
    sFold = stepGame(sFold, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 10,
      allIn: true,
      dualUseDiscardIds: [],
    }).state;
    expect(sFold.players[0]!.vex).toBe(0);

    sFold = stepGame(sFold, {
      type: 'BET_FOLD',
      playerId: 1,
      laneIndex: 0,
    }).state;
    // All 10 refunded, no Fiche (+2), no bank bonus (+10), skipped raddoppio since pot=0 -> moves to Ora 2 relic_draft (before Alba)
    expect(sFold.ora).toBe(2);
    expect(sFold.phase).toBe('relic_draft');
    expect(sFold.players[0]!.vex).toBe(10);

    // (b) 2p All-in 12 vs Call 7 -> 5 uncovered excess immediately refunded, winner gets 14 pot + 7 bank bonus + 2 Fiche
    let sCall = makeScommesseState(2);
    sCall = {
      ...sCall,
      ora: sCall.totalOre, // final Ora so pot goes straight to winner without Raddoppio escrow
      players: sCall.players.map((p) =>
        p.id === 0
          ? { ...p, vex: 12, relics: [{ id: 'fiche_doro' }] }
          : { ...p, vex: 7 },
      ),
      lanes: sCall.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              slotsByPlayer: {
                0: [played(card('p0-a', 9), 0)],
                1: [played(card('p1-a', 4), 1)],
              },
            }
          : l,
      ),
    };
    sCall = stepGame(sCall, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 12,
      allIn: true,
      dualUseDiscardIds: [],
    }).state;
    expect(sCall.players[0]!.vex).toBe(0);

    const afterCall = stepGame(sCall, {
      type: 'BET_CALL',
      playerId: 1,
      laneIndex: 0,
      dualUseDiscardIds: [],
    });
    expect(afterCall.events.some((e) => e.type === 'EXCESS_REFUNDED' && e.amount === 5)).toBe(
      true,
    );
    expect(afterCall.state.phase).toBe('game_over');
    // P0: 5 (uncovered refund) + 14 (pot) + 7 (all-in bank bonus) + 2 (Fiche d'oro) = 28 Vex
    expect(afterCall.state.players[0]!.vex).toBe(28);
    expect(afterCall.state.players[1]!.vex).toBe(0);
  });

  it('resolves 3p multi-tier side pots independently (GAP-07)', () => {
    let state = makeScommesseState(3);
    state = {
      ...state,
      ora: state.totalOre, // final Ora
      players: state.players.map((p) =>
        p.id === 0
          ? { ...p, vex: 3 }
          : p.id === 1
            ? { ...p, vex: 7 }
            : { ...p, vex: 7 },
      ),
      lanes: state.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              slotsByPlayer: {
                0: [played(card('p0', 10), 0)], // highest Force
                1: [played(card('p1', 8), 1)],  // second Force
                2: [played(card('p2', 4), 2)],  // lowest Force
              },
            }
          : l,
      ),
    };

    // P0 all-in 3
    state = stepGame(state, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 3,
      allIn: true,
      dualUseDiscardIds: [],
    }).state;

    // P1 all-in raise to 7 (GAP-06: raiseBy = 4 > 3)
    state = stepGame(state, {
      type: 'BET_RAISE',
      playerId: 1,
      laneIndex: 0,
      raiseBy: 4,
      allIn: true,
      dualUseDiscardIds: [],
    }).state;

    // P2 calls 7
    state = stepGame(state, {
      type: 'BET_CALL',
      playerId: 2,
      laneIndex: 0,
      dualUseDiscardIds: [],
    }).state;

    expect(state.phase).toBe('game_over');
    // Main pot (3*3 = 9) + All-in bank bonus (+3) = 12 for P0
    expect(state.players[0]!.vex).toBe(12);
    // Side pot (4*2 = 8) won by P1
    expect(state.players[1]!.vex).toBe(8);
    expect(state.players[2]!.vex).toBe(0);
  });

  it('resolves Raddoppio 2x payout on win, 1x recovery on tie, and forfeit on 0 cards or loss', () => {
    let state = makeScommesseState(2);
    state = {
      ...state,
      lanes: state.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              slotsByPlayer: {
                0: [played(card('p0', 8), 0)],
                1: [played(card('p1', 3), 1)],
              },
            }
          : l,
      ),
    };

    state = stepGame(state, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 4,
      allIn: false,
      dualUseDiscardIds: [],
    }).state;
    state = stepGame(state, {
      type: 'BET_CALL',
      playerId: 1,
      laneIndex: 0,
      dualUseDiscardIds: [],
    }).state;

    expect(state.phase).toBe('raddoppio_choice');
    expect(state.pendingRaddoppio).toEqual({ laneIndex: 0, playerId: 0, amount: 8 });

    // Leave 8 Vex on lane 0 as Raddoppio
    state = stepGame(state, {
      type: 'CHOOSE_RADDOPPIO',
      playerId: 0,
      laneIndex: 0,
      leaveOnLane: true,
    }).state;

    expect(state.ora).toBe(2);
    expect(state.lanes[0]!.raddoppio).toEqual({ ownerId: 0, amount: 8 });

    // Test win in Ora 2 -> 2 * 8 = 16 Vex
    const winOra2: GameState = {
      ...state,
      phase: 'scommesse',
      bettingSubPhase: 'outer',
      outerConsecutivePasses: 1,
      activePlayerId: 1,
      lanes: state.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              currentLaw: 'quiete',
              slotsByPlayer: {
                0: [played(card('p0-w', 7), 0)],
                1: [played(card('p1-l', 2), 1)],
              },
            }
          : l,
      ),
    };
    const p0VexBefore = winOra2.players[0]!.vex;
    const afterWin = stepGame(winOra2, { type: 'BET_PASS', playerId: 1 });
    expect(
      afterWin.events.some(
        (e) =>
          e.type === 'RADDOPPIO_RESOLVED' && e.outcome === 'won' && e.payout === 16,
      ),
    ).toBe(true);
    // +16 Raddoppio + 3 Alba Ora 3 = +19
    expect(afterWin.state.players[0]!.vex).toBe(p0VexBefore + 19);

    // Test tie recovery -> 1 * 8 = 8 Vex
    const tieOra2: GameState = {
      ...state,
      phase: 'scommesse',
      bettingSubPhase: 'outer',
      outerConsecutivePasses: 1,
      activePlayerId: 1,
      lanes: state.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              currentLaw: 'quiete',
              slotsByPlayer: {
                0: [played(card('p0-t', 5), 0)],
                1: [played(card('p1-t', 5), 1)],
              },
            }
          : l,
      ),
    };
    const afterTie = stepGame(tieOra2, { type: 'BET_PASS', playerId: 1 });
    expect(
      afterTie.events.some(
        (e) =>
          e.type === 'RADDOPPIO_RESOLVED' && e.outcome === 'tie' && e.payout === 8,
      ),
    ).toBe(true);

    // Test forfeit with 0 cards deployed
    const forfeitOra2: GameState = {
      ...state,
      phase: 'scommesse',
      bettingSubPhase: 'outer',
      outerConsecutivePasses: 1,
      activePlayerId: 1,
      lanes: state.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              currentLaw: 'quiete',
              slotsByPlayer: {
                1: [played(card('p1-solo', 5), 1)],
              },
            }
          : l,
      ),
    };
    const afterForfeit = stepGame(forfeitOra2, { type: 'BET_PASS', playerId: 1 });
    expect(
      afterForfeit.events.some(
        (e) =>
          e.type === 'RADDOPPIO_RESOLVED' && e.outcome === 'forfeit' && e.payout === 0,
      ),
    ).toBe(true);
  });

  it('keeps exact-depletion BET_CALL eligible for main pot & Sigillo without re-queueing to fold after raise', () => {
    // (a) 3p: P0 opens 4 -> P1 (4 Vex, 0 cards) calls 4 -> P2 raises +3 -> P1 is NOT re-queued/forced to fold
    let state = makeScommesseState(3);
    state = {
      ...state,
      ora: state.totalOre,
      players: state.players.map((p) =>
        p.id === 1 ? { ...p, vex: 4, hand: [] } : { ...p, vex: 10, hand: [] },
      ),
      lanes: state.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              slotsByPlayer: {
                0: [played(card('p0-a', 8), 0)],
                1: [played(card('p1-a', 10), 1)],
                2: [played(card('p2-a', 5), 2)],
              },
            }
          : l,
      ),
    };

    state = stepGame(state, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 4,
      allIn: false,
      dualUseDiscardIds: [],
    }).state;
    expect(state.activePlayerId).toBe(1);

    state = stepGame(state, {
      type: 'BET_CALL',
      playerId: 1,
      laneIndex: 0,
      dualUseDiscardIds: [],
    }).state;
    expect(state.players[1]!.vex).toBe(0);
    expect(state.lanes[0]!.allInPlayers).toEqual([]);
    expect(state.activePlayerId).toBe(2);

    // P2 raises +3: P1 has 0 Vex & 0 cards after calling 4, so remainingQueue skips P1 and goes directly to P0
    state = stepGame(state, {
      type: 'BET_RAISE',
      playerId: 2,
      laneIndex: 0,
      raiseBy: 3,
      allIn: false,
      dualUseDiscardIds: [],
    }).state;
    expect(state.contestQueue).toEqual([0]);
    expect(state.activePlayerId).toBe(0);

    // P0 calls +3 -> lane settles: P1 stays non-folded, wins 12-Vex main pot (no bank bonus) & 2 Sigilli; P0 wins 6-Vex side pot
    const settled = stepGame(state, {
      type: 'BET_CALL',
      playerId: 0,
      laneIndex: 0,
      dualUseDiscardIds: [],
    });
    expect(settled.error).toBeUndefined();
    expect(settled.state.phase).toBe('game_over');
    expect(settled.state.lanes[0]!.foldedPlayers).toEqual([]);
    expect(settled.state.players[1]!.sigilli).toBe(2);
    expect(settled.state.players[1]!.vex).toBe(12);
    expect(settled.state.players[0]!.vex).toBe(9);
    expect(settled.state.players[2]!.vex).toBe(3);

    // (b) 3p: P0 opens 4 All-in -> P1 (4 Vex, 0 cards) calls 4 -> P2 cannot BET_RAISE into two zero-resource contenders
    let allInBase = makeScommesseState(3);
    allInBase = {
      ...allInBase,
      ora: allInBase.totalOre,
      players: allInBase.players.map((p) =>
        p.id === 2 ? { ...p, vex: 10, hand: [] } : { ...p, vex: 4, hand: [] },
      ),
      lanes: allInBase.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              slotsByPlayer: {
                0: [played(card('p0-b', 6), 0)],
                1: [played(card('p1-b', 9), 1)],
                2: [played(card('p2-b', 4), 2)],
              },
            }
          : l,
      ),
    };

    allInBase = stepGame(allInBase, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 4,
      allIn: true,
      dualUseDiscardIds: [],
    }).state;
    allInBase = stepGame(allInBase, {
      type: 'BET_CALL',
      playerId: 1,
      laneIndex: 0,
      dualUseDiscardIds: [],
    }).state;
    expect(allInBase.activePlayerId).toBe(2);

    const p2Legal = getLegalActions(allInBase);
    expect(p2Legal.some((a) => a.type === 'BET_RAISE')).toBe(false);
    const illegalRaise = stepGame(allInBase, {
      type: 'BET_RAISE',
      playerId: 2,
      laneIndex: 0,
      raiseBy: 1,
      allIn: false,
      dualUseDiscardIds: [],
    });
    expect(illegalRaise.error).toBeDefined();
  });

  it('emits canonical dual-use options for short all-in BET_CALL in getLegalActions', () => {
    let state = makeScommesseState(2);
    state = {
      ...state,
      players: state.players.map((p) =>
        p.id === 1
          ? {
              ...p,
              vex: 2,
              hand: [card('du-1', 2), card('du-2', 3)],
            }
          : { ...p, vex: 10, hand: [] },
      ),
      lanes: state.lanes.map((l) =>
        l.index === 0
          ? {
              ...l,
              slotsByPlayer: {
                0: [played(card('p0-s', 8), 0)],
                1: [played(card('p1-s', 4), 1)],
              },
            }
          : l,
      ),
    };

    state = stepGame(state, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 5,
      allIn: false,
      dualUseDiscardIds: [],
    }).state;
    expect(state.activePlayerId).toBe(1);

    // totalAvail = 4 < toCall = 5, vex = 2 >= 1 -> 0, 1, or 2 dual-use cards allowed
    const shortCalls = getLegalActions(state).filter((a) => a.type === 'BET_CALL');
    expect(shortCalls).toHaveLength(3);
    expect(shortCalls.map((a) => a.dualUseDiscardIds.length)).toEqual([0, 1, 2]);

    const res = stepGame(state, shortCalls[2]!);
    expect(res.error).toBeUndefined();
    expect(res.events.some((e) => e.type === 'EXCESS_REFUNDED' && e.amount === 1)).toBe(true);
  });
});
