import { describe, expect, it } from 'vitest';
import {
  BASELINE_SOLITAIRE_CALIBRATION,
  CUSTODE_BAG_TEMPLATE,
  DEFAULT_SOLITAIRE_CALIBRATION,
  SOLITAIRE_INITIAL_JOKERS,
  SOLITAIRE_INITIAL_RELICS,
  computeCustodeTarget,
  computeSolitaireGoal,
  createInitialGame,
  didBeatCustode,
  drawCustodeReinforcement,
  getLegalActions,
  stepGame,
} from '../../../src/engine/index.ts';
import type { Card, GameState } from '../../../src/engine/index.ts';

function card(id: string, value: number, house: 'alba' | 'zenit' | 'tramonto' | 'notte' = 'zenit'): Card {
  return { id, kind: 'standard', house, value, marketCost: 0 };
}

describe('Solitaire vs Custode rules, bag, unlocks & calibration', () => {
  it('computes baseline and calibrated Custode target curves and goals across Ore 1..8', () => {
    expect(computeCustodeTarget(0, 1, BASELINE_SOLITAIRE_CALIBRATION)).toBe(4);
    expect(computeCustodeTarget(1, 1, BASELINE_SOLITAIRE_CALIBRATION)).toBe(6);
    expect(computeCustodeTarget(2, 1, BASELINE_SOLITAIRE_CALIBRATION)).toBe(8);
    expect(computeCustodeTarget(2, 8, BASELINE_SOLITAIRE_CALIBRATION)).toBe(22);
    expect(computeSolitaireGoal(4, BASELINE_SOLITAIRE_CALIBRATION)).toBe(8);
    expect(computeSolitaireGoal(6, BASELINE_SOLITAIRE_CALIBRATION)).toBe(12);
    expect(computeSolitaireGoal(8, BASELINE_SOLITAIRE_CALIBRATION)).toBe(16);

    // Calibrated defaults (baseTarget: 7, oraSlope: 1, goalMultiplier: 2)
    expect(computeCustodeTarget(0, 1, DEFAULT_SOLITAIRE_CALIBRATION)).toBe(5);
    expect(computeCustodeTarget(1, 1, DEFAULT_SOLITAIRE_CALIBRATION)).toBe(7);
    expect(computeCustodeTarget(2, 1, DEFAULT_SOLITAIRE_CALIBRATION)).toBe(9);
    expect(computeCustodeTarget(2, 8, DEFAULT_SOLITAIRE_CALIBRATION)).toBe(16);
    expect(computeSolitaireGoal(4, DEFAULT_SOLITAIRE_CALIBRATION)).toBe(8);
    expect(computeSolitaireGoal(6, DEFAULT_SOLITAIRE_CALIBRATION)).toBe(12);
    expect(computeSolitaireGoal(8, DEFAULT_SOLITAIRE_CALIBRATION)).toBe(16);
  });

  it('exhausts all 6 items from {0,0,2,2,4,4} bag before refilling and rejects exact ties', () => {
    let bag: readonly number[] = [];
    let rng = 42;
    const firstSix: number[] = [];
    for (let i = 0; i < 6; i++) {
      const [drawn, nextBag, nextRng] = drawCustodeReinforcement(bag, rng);
      firstSix.push(drawn);
      bag = nextBag;
      rng = nextRng;
    }
    expect(bag).toHaveLength(0);
    expect(firstSix.slice().sort((a, b) => a - b)).toEqual(
      CUSTODE_BAG_TEMPLATE.slice().sort((a, b) => a - b),
    );

    // 7th draw refills the 6-item bag
    const [, afterRefill] = drawCustodeReinforcement(bag, rng);
    expect(afterRefill).toHaveLength(5);

    // Normal: strict >, tie loses
    expect(didBeatCustode(8, 6, 2, 'quiete')).toBe(false);
    expect(didBeatCustode(9, 6, 2, 'quiete')).toBe(true);

    // Inversione: target - reinforcement (min 1), strict <, tie loses
    expect(didBeatCustode(4, 6, 2, 'inversione')).toBe(false);
    expect(didBeatCustode(3, 6, 2, 'inversione')).toBe(true);
    expect(didBeatCustode(1, 2, 4, 'inversione')).toBe(false); // max(1, 2-4)=1 -> 1 < 1 false
  });

  it('initializes with 4 Relics + 1 Jolly Eco, excludes Lanterna & Scambio, and unlocks sequentially on wins', () => {
    const g1 = createInitialGame({
      mode: 'solitaire',
      duration: 'short',
      seed: 1001,
      players: [{ name: 'Solo', seatType: 'human' }],
    });
    expect(g1.unlockedRelics).toEqual(SOLITAIRE_INITIAL_RELICS);
    expect(g1.unlockedJokers).toEqual(SOLITAIRE_INITIAL_JOKERS);
    expect(g1.draftMarket).toHaveLength(7); // 5 + 2 in Ora 1

    // Verify Ora 2 Relic draft excludes lanterna & scambio
    let s = g1;
    while (s.ora === 1) {
      const a =
        getLegalActions(s).find((x) => x.type === 'PASS_SCHIERAMENTO') ??
        getLegalActions(s).find((x) => x.type === 'BET_PASS') ??
        getLegalActions(s).find((x) => x.type === 'BUY_BLACK_MARKET' && x.cardId === null) ??
        getLegalActions(s)[0]!;
      s = stepGame(s, a).state;
    }
    expect(s.phase).toBe('relic_draft');
    expect(s.relicOffers).not.toContain('lanterna');
    expect(s.relicOffers).not.toContain('scambio');

    // Verify 2x payout + Fiche d'oro + sequential unlock on Solitaire win
    const nearWin: GameState = {
      ...g1,
      ora: g1.totalOre,
      phase: 'scommesse',
      bettingSubPhase: 'outer',
      activePlayerId: 0,
      custodeBag: [0],
      players: [
        {
          ...g1.players[0]!,
          vex: 10,
          sigilli: g1.solitaireGoal - 1,
          relics: [{ id: 'fiche_doro' }],
          passedSchieramento: true,
        },
      ],
      lanes: [
        {
          ...g1.lanes[0]!,
          currentLaw: 'quiete',
          custodeTarget: 6,
          slotsByPlayer: {
            0: [{ card: card('win-10', 10), ownerId: 0, faceDown: false, peekedBy: [] }],
          },
          betsByPlayer: {},
          bettingClosed: false,
        },
        ...g1.lanes.slice(1).map((l) => ({ ...l, slotsByPlayer: {}, bettingClosed: true })),
      ],
    };

    const betRes = stepGame(nearWin, {
      type: 'BET_OPEN',
      playerId: 0,
      laneIndex: 0,
      amount: 5,
      allIn: false,
      dualUseDiscardIds: [],
    });
    expect(betRes.state.phase).toBe('game_over');
    expect(betRes.state.winnerIds).toEqual([0]);
    // 10 - 5 + (2 * 5) + 2 (Fiche d'oro) = 17
    expect(betRes.state.players[0]!.vex).toBe(17);
    expect(
      betRes.events.some((e) => e.type === 'CUSTODE_UNLOCKED' && e.item === 'bussola'),
    ).toBe(true);
    expect(betRes.state.unlockedRelics).toContain('bussola');
  });
});
