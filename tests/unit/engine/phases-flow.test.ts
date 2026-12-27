import { describe, expect, it } from 'vitest';
import {
  MAX_HAND_SIZE,
  createInitialGame,
  getDeployCost,
  getLegalActions,
  stepGame,
} from '../../../src/engine/index.ts';
import type { Card, GameState } from '../../../src/engine/index.ts';

function advanceThroughDraft(state: GameState): GameState {
  let curr = state;
  while (curr.phase === 'draft') {
    curr = stepGame(curr, getLegalActions(curr)[0]!).state;
  }
  return curr;
}

describe('Alba, Draft, Mercato Nero, Schieramento & Dual-Use economy', () => {
  it('applies Alba +3 Vex, cap 30 on Alba only, Marea alta/bassa + Clessidra, and Law/Event reveal', () => {
    const base = createInitialGame({
      mode: '2p',
      duration: 'medium',
      seed: 123,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
      ],
    });
    expect(base.currentEvent).toBe('calma');
    expect(base.nextEvent).not.toBeNull();
    expect(base.lanes.every((l) => l.nextLaw !== null)).toBe(true);
    expect(base.players.every((p) => p.vex === 13)).toBe(true);

    // Advance to Ora 2 relic_draft, give P0 clessidra and test cap 30 + marea_alta + marea_bassa
    let s = base;
    while (s.ora === 1) {
      const a =
        getLegalActions(s).find((x) => x.type === 'PASS_SCHIERAMENTO') ??
        getLegalActions(s).find((x) => x.type === 'BET_PASS') ??
        getLegalActions(s).find((x) => x.type === 'BUY_BLACK_MARKET' && x.cardId === null) ??
        getLegalActions(s)[0]!;
      s = stepGame(s, a).state;
    }
    expect(s.ora).toBe(2);
    expect(s.phase).toBe('relic_draft');

    // Configure P0 with 28 Vex + clessidra, P1 with 33 Vex (from pots > 30) under marea_alta
    const testAlta: GameState = {
      ...s,
      currentEvent: 'marea_alta',
      relicDraftQueue: [s.activePlayerId],
      relicOffers: ['velo', 'bussola'],
      players: s.players.map((p) =>
        p.id === 0
          ? { ...p, vex: 28, relics: [{ id: 'clessidra' }] }
          : { ...p, vex: 33, relics: [] },
      ),
    };
    const pick = getLegalActions(testAlta).find(
      (a) => a.type === 'PICK_RELIC' && a.relicId === 'velo',
    )!;
    const afterAlta = stepGame(testAlta, pick);
    expect(afterAlta.error).toBeUndefined();
    // P0: 28 + (3*2 + 1) = 35 -> capped at 30 on Alba income (AMB-04, AMB-05)
    expect(afterAlta.state.players[0]!.vex).toBe(30);
    // P1: already 33 > 30, Alba does NOT reduce or raise above 33
    expect(afterAlta.state.players[1]!.vex).toBe(33);

    // Marea bassa: ceil(3/2)=2, +1 Clessidra = 3
    const testBassa: GameState = {
      ...s,
      currentEvent: 'marea_bassa',
      relicDraftQueue: [s.activePlayerId],
      relicOffers: ['velo', 'bussola'],
      players: s.players.map((p) =>
        p.id === 0
          ? { ...p, vex: 10, relics: [{ id: 'clessidra' }] }
          : { ...p, vex: 10, relics: [] },
      ),
    };
    const pickBassa = getLegalActions(testBassa).find(
      (a) => a.type === 'PICK_RELIC' && a.relicId === 'velo',
    )!;
    const afterBassa = stepGame(testBassa, pickBassa).state;
    expect(afterBassa.players[0]!.vex).toBe(13); // 10 + 2 + 1
    expect(afterBassa.players[1]!.vex).toBe(12); // 10 + 2
  });

  it('executes snake-draft (5*N+2 in Ora 1, 3*N+2 in Ore 2+) and enforces max hand 8 via DISCARD_EXCESS', () => {
    const g3 = createInitialGame({
      mode: '3p',
      duration: 'short',
      seed: 55,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
        { name: 'P2', seatType: 'human' },
      ],
    });

    // Ora 1: 3*5 + 2 = 17 cards in draftMarket
    expect(g3.draftMarket).toHaveLength(17);
    const f = g3.firstPlayerId;
    const c1 = (f + 1) % 3;
    const c2 = (f + 2) % 3;
    // Snake draft round 1: f -> c1 -> c2, round 2: c2 -> c1 -> f
    expect(g3.draftQueue.slice(0, 6)).toEqual([f, c1, c2, c2, c1, f]);

    // Pre-fill P0's hand with 6 cards so drafting 5 -> 11 triggers discard_excess (3 cards)
    const extraCards = g3.deck.slice(0, 6);
    const prefilled: GameState = {
      ...g3,
      deck: g3.deck.slice(6),
      players: g3.players.map((p) =>
        p.id === 0 ? { ...p, hand: extraCards } : p,
      ),
    };

    const afterDraft = advanceThroughDraft(prefilled);
    expect(afterDraft.phase).toBe('discard_excess');
    expect(afterDraft.activePlayerId).toBe(0);
    expect(afterDraft.players[0]!.hand).toHaveLength(11);

    const excessAction = getLegalActions(afterDraft).find(
      (a) => a.type === 'DISCARD_EXCESS',
    )!;
    expect(excessAction.type).toBe('DISCARD_EXCESS');
    if (excessAction.type === 'DISCARD_EXCESS') {
      expect(excessAction.cardIds).toHaveLength(3);
    }
    const vexBefore = afterDraft.players[0]!.vex;
    const afterDiscard = stepGame(afterDraft, excessAction).state;
    expect(afterDiscard.players[0]!.hand).toHaveLength(MAX_HAND_SIZE);
    // Discarding excess grants zero Vex
    expect(afterDiscard.players[0]!.vex).toBe(vexBefore);
    expect(afterDiscard.phase).toBe('mercato_nero');
  });

  it('handles Mercato Nero 3 offers, max 1 buy, no mid-Ora refill, pre-paid deploy, and unsold discard', () => {
    const g2 = createInitialGame({
      mode: '2p',
      duration: 'short',
      seed: 77,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
      ],
    });
    const bmState = advanceThroughDraft(g2);
    expect(bmState.phase).toBe('mercato_nero');
    expect(bmState.blackMarketOffers).toHaveLength(3);

    const firstOffer = bmState.blackMarketOffers[0]!;
    const p0Id = bmState.activePlayerId;
    const p0VexBefore = bmState.players[p0Id]!.vex;
    const bmDiscardBefore = bmState.blackMarketDiscard.length;

    const afterBuy = stepGame(bmState, {
      type: 'BUY_BLACK_MARKET',
      playerId: p0Id,
      cardId: firstOffer.id,
    }).state;
    expect(afterBuy.players[p0Id]!.vex).toBe(p0VexBefore - firstOffer.marketCost);
    expect(afterBuy.blackMarketOffers).toHaveLength(2); // No mid-Ora refill

    const p1Id = afterBuy.activePlayerId;
    const afterPass = stepGame(afterBuy, {
      type: 'BUY_BLACK_MARKET',
      playerId: p1Id,
      cardId: null,
    }).state;
    expect(afterPass.phase).toBe('schieramento');
    expect(afterPass.blackMarketOffers).toHaveLength(0);
    expect(afterPass.blackMarketDiscard).toHaveLength(bmDiscardBefore + 2);

    // Pre-paid deploy: deploy cost of any Black Market / Joker card is 0
    expect(getDeployCost(firstOffer)).toBe(0);
  });

  it('enforces Schieramento tiers, face-down rules (no Jokers, still pays Vex), dual-use, Strettoia, and permanent pass', () => {
    const g2 = createInitialGame({
      mode: '2p',
      duration: 'short',
      seed: 101,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
      ],
    });
    let s = advanceThroughDraft(g2);
    while (s.phase === 'mercato_nero') {
      s = stepGame(s, {
        type: 'BUY_BLACK_MARKET',
        playerId: s.activePlayerId,
        cardId: null,
      }).state;
    }
    expect(s.phase).toBe('schieramento');

    const p0Id = s.activePlayerId;
    const p1Id = p0Id === 0 ? 1 : 0;

    const card9: Card = {
      id: 'test-9',
      kind: 'standard',
      house: 'notte',
      value: 9,
      marketCost: 0,
    };
    const card2: Card = {
      id: 'test-2',
      kind: 'standard',
      house: 'alba',
      value: 2,
      marketCost: 0,
    };
    const card1: Card = {
      id: 'test-1',
      kind: 'standard',
      house: 'zenit',
      value: 1,
      marketCost: 0,
    };
    const joker: Card = {
      id: 'test-eco',
      kind: 'jolly_eco',
      house: null,
      value: 0,
      marketCost: 7,
    };

    expect(getDeployCost(card1)).toBe(0);
    expect(getDeployCost({ ...card1, value: 4 })).toBe(1);
    expect(getDeployCost({ ...card1, value: 7 })).toBe(2);
    expect(getDeployCost(card9)).toBe(3);

    const customState: GameState = {
      ...s,
      lanes: s.lanes.map((l, idx) =>
        idx === 0 ? { ...l, currentLaw: 'strettoia' } : l,
      ),
      players: s.players.map((p) =>
        p.id === p0Id
          ? { ...p, vex: 2, hand: [card9, card2, card1, joker] }
          : { ...p, vex: 10, hand: [card1] },
      ),
    };

    // Cannot deploy Joker face-down (AMB-03)
    const jokerFd = stepGame(customState, {
      type: 'DEPLOY_CARD',
      playerId: p0Id,
      laneIndex: 0,
      cardId: joker.id,
      faceDown: true,
      dualUseDiscardIds: [],
    });
    expect(jokerFd.error).toBeDefined();

    // Cannot dual-use discard the deployed card itself (AMB-08)
    const selfDu = stepGame(customState, {
      type: 'DEPLOY_CARD',
      playerId: p0Id,
      laneIndex: 0,
      cardId: card9.id,
      faceDown: true,
      dualUseDiscardIds: [card9.id],
    });
    expect(selfDu.error).toBeDefined();

    // Deploy 9 face-down on Strettoia lane 0 using 1 dual-use discard (cost 3 - 1 = 2 Vex) (AMB-09)
    const fdRes = stepGame(customState, {
      type: 'DEPLOY_CARD',
      playerId: p0Id,
      laneIndex: 0,
      cardId: card9.id,
      faceDown: true,
      dualUseDiscardIds: [card2.id],
    });
    expect(fdRes.error).toBeUndefined();
    expect(fdRes.state.players[p0Id]!.vex).toBe(0);
    expect(fdRes.state.players[p0Id]!.usedFaceDownThisOra).toBe(true);
    expect(fdRes.state.activePlayerId).toBe(p1Id);

    // P1 passes permanently for this Ora
    const p1Pass = stepGame(fdRes.state, {
      type: 'PASS_SCHIERAMENTO',
      playerId: p1Id,
    }).state;
    expect(p1Pass.players[p1Id]!.passedSchieramento).toBe(true);
    expect(p1Pass.activePlayerId).toBe(p0Id);

    // P0 cannot deploy a second face-down card this Ora
    const secondFd = stepGame(p1Pass, {
      type: 'DEPLOY_CARD',
      playerId: p0Id,
      laneIndex: 0,
      cardId: card1.id,
      faceDown: true,
      dualUseDiscardIds: [],
    });
    expect(secondFd.error).toBeDefined();

    // P0 deploys card1 face-up into lane 0 (2nd slot under Strettoia)
    const slot2 = stepGame(p1Pass, {
      type: 'DEPLOY_CARD',
      playerId: p0Id,
      laneIndex: 0,
      cardId: card1.id,
      faceDown: false,
      dualUseDiscardIds: [],
    }).state;
    // P1 already passed, so turn stays with P0
    expect(slot2.activePlayerId).toBe(p0Id);

    // Strettoia caps lane 0 at 2 slots -> 3rd deploy fails
    const slot3 = stepGame(slot2, {
      type: 'DEPLOY_CARD',
      playerId: p0Id,
      laneIndex: 0,
      cardId: joker.id,
      faceDown: false,
      dualUseDiscardIds: [],
    });
    expect(slot3.error).toBeDefined();
  });
});
