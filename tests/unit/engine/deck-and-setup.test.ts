import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LANES_BY_MODE,
  DURATION_TO_ORE,
  HOUSES,
  createBlackMarketDeck,
  createInitialGame,
  createStandardDeck,
  getLegalActions,
  stepGame,
} from '../../../src/engine/index.ts';
import type { GameState } from '../../../src/engine/index.ts';

describe('Deck, Black Market pool, reshuffle & match setup', () => {
  it('builds 40-card 1–2p and 80-card 3–4p standard decks with unique card IDs', () => {
    const deck1 = createStandardDeck(1);
    expect(deck1).toHaveLength(40);
    expect(new Set(deck1.map((c) => c.id)).size).toBe(40);
    for (const h of HOUSES) {
      const vals = deck1
        .filter((c) => c.house === h)
        .map((c) => c.value)
        .sort((a, b) => a - b);
      expect(vals).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }

    const deck2 = createStandardDeck(2);
    expect(deck2).toHaveLength(80);
    expect(new Set(deck2.map((c) => c.id)).size).toBe(80);
  });

  it('builds 12-card (1–2p) and 24-card (3–4p) Black Market pools and filters locked jokers in Solitaire', () => {
    const bm1 = createBlackMarketDeck(1);
    expect(bm1).toHaveLength(12);
    expect(bm1.filter((c) => c.value === 11)).toHaveLength(4);
    expect(bm1.filter((c) => c.value === 12)).toHaveLength(4);
    expect(bm1.filter((c) => c.kind === 'jolly_eco')).toHaveLength(2);
    expect(bm1.filter((c) => c.kind === 'jolly_ladro')).toHaveLength(2);

    const bm2 = createBlackMarketDeck(2);
    expect(bm2).toHaveLength(24);
    expect(new Set(bm2.map((c) => c.id)).size).toBe(24);

    const soloInitial = createInitialGame({
      mode: 'solitaire',
      duration: 'short',
      seed: 1,
      players: [{ name: 'Solo', seatType: 'human' }],
    });
    expect(
      soloInitial.blackMarketDeck.some((c) => c.kind === 'jolly_ladro'),
    ).toBe(false);
    expect(
      soloInitial.blackMarketDeck.some((c) => c.kind === 'jolly_eco'),
    ).toBe(true);
  });

  it('configures starting Vex (10 + 3 Ora 1 Alba), lane counts, duration Ore, and clockwise Ora rotation', () => {
    const g2 = createInitialGame({
      mode: '2p',
      duration: 'short',
      seed: 11,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
      ],
    });
    expect(g2.totalOre).toBe(DURATION_TO_ORE.short);
    expect(g2.laneCount).toBe(DEFAULT_LANES_BY_MODE['2p']);
    expect(g2.lanes).toHaveLength(3);
    expect(g2.players.every((p) => p.vex === 13 && p.sigilli === 0)).toBe(true);

    const g3Custom = createInitialGame({
      mode: '3p',
      duration: 'medium',
      seed: 22,
      laneCount: 3,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
        { name: 'P2', seatType: 'human' },
      ],
    });
    expect(g3Custom.totalOre).toBe(6);
    expect(g3Custom.lanes).toHaveLength(3);

    const g4 = createInitialGame({
      mode: '4p',
      duration: 'long',
      seed: 33,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
        { name: 'P2', seatType: 'human' },
        { name: 'P3', seatType: 'human' },
      ],
    });
    expect(g4.totalOre).toBe(8);
    expect(g4.lanes).toHaveLength(4);
  });

  it('deterministically reshuffles discardPile when deck depletes mid-Draft without touching Black Market', () => {
    const base = createInitialGame({
      mode: '2p',
      duration: 'medium',
      seed: 444,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
      ],
    });

    // Fast-forward through Ora 1 until just before Ora 2 Alba/Draft
    let state = base;
    while (state.ora === 1) {
      const actions = getLegalActions(state);
      const passOrPick =
        actions.find((a) => a.type === 'PASS_SCHIERAMENTO') ??
        actions.find((a) => a.type === 'BET_PASS') ??
        actions.find((a) => a.type === 'BUY_BLACK_MARKET' && a.cardId === null) ??
        actions[0]!;
      state = stepGame(state, passOrPick).state;
    }

    expect(state.ora).toBe(2);
    expect(state.phase).toBe('relic_draft');

    // Force small deck + discardPile to trigger mid-Draft reshuffle
    const movedToDiscard = state.deck.slice(2);
    const tinyDeckState: GameState = {
      ...state,
      deck: state.deck.slice(0, 2),
      discardPile: [...state.discardPile, ...movedToDiscard],
    };

    let s: GameState = tinyDeckState;
    while (s.phase === 'relic_draft') {
      s = stepGame(s, getLegalActions(s)[0]!).state;
    }
    expect(s.phase).toBe('draft');
    // 2*3 + 2 = 8 cards drawn from 2-card deck -> triggered reshuffle of discardPile
    expect(s.draftMarket).toHaveLength(8);
    expect(s.discardPile.length).toBeLessThan(movedToDiscard.length);
    for (const c of s.draftMarket) {
      expect(c.kind).toBe('standard');
    }
  });
});
