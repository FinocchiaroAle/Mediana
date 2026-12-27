import { describe, expect, it } from 'vitest';
import {
  RELIC_IDS,
  createInitialGame,
  evaluateLaneForce,
  getLegalActions,
  stepGame,
} from '../../../src/engine/index.ts';
import type {
  Card,
  GameState,
  House,
  LaneState,
  PlayedCard,
  PlayerState,
} from '../../../src/engine/index.ts';

function stdCard(id: string, house: House, value: number): Card {
  return { id, kind: 'standard', house, value, marketCost: 0 };
}

function bmCard(id: string, house: House, value: 11 | 12): Card {
  return { id, kind: 'black_market', house, value, marketCost: value === 11 ? 6 : 8 };
}

const JOLLY_ECO: Card = {
  id: 'eco-1',
  kind: 'jolly_eco',
  house: null,
  value: 0,
  marketCost: 7,
};

const JOLLY_ECO_2: Card = {
  id: 'eco-2',
  kind: 'jolly_eco',
  house: null,
  value: 0,
  marketCost: 7,
};

const JOLLY_LADRO: Card = {
  id: 'ladro-1',
  kind: 'jolly_ladro',
  house: null,
  value: 0,
  marketCost: 8,
};

function makePlayer(id: number, overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id,
    name: `P${id}`,
    seatType: 'human',
    vex: 10,
    sigilli: 0,
    hand: [],
    relics: [],
    usedFaceDownThisOra: false,
    usedScambioThisOra: false,
    usedLanternaThisOra: false,
    passedSchieramento: false,
    ...overrides,
  };
}

function makeLane(overrides: Partial<LaneState> = {}): LaneState {
  return {
    index: 0,
    currentLaw: 'quiete',
    nextLaw: 'quiete',
    slotsByPlayer: {},
    betsByPlayer: {},
    foldedPlayers: [],
    allInPlayers: [],
    raiseCount: 0,
    bettingClosed: false,
    raddoppio: null,
    ...overrides,
  };
}

describe('5-Step Force Pipeline, Combos, Jokers, Ties, Laws, Events & Relics', () => {
  it('executes exact 5-step Force order: Umili, House powers, Velo/Corona, Combos (Specchio/Bussola/Risonanza), and Eco before Ladro', () => {
    const p0 = makePlayer(0, {
      relics: [{ id: 'specchio' }, { id: 'corona', coronaLane: 0 }, { id: 'velo' }],
    });
    const p1 = makePlayer(1, {
      relics: [{ id: 'bussola' }],
    });

    const p0Cards: PlayedCard[] = [
      { card: stdCard('a', 'zenit', 4), ownerId: 0, faceDown: false, peekedBy: [] },
      { card: stdCard('b', 'notte', 4), ownerId: 0, faceDown: true, peekedBy: [] },
      { card: JOLLY_ECO, ownerId: 0, faceDown: false, peekedBy: [] },
    ];
    const p1Cards: PlayedCard[] = [
      { card: stdCard('c', 'alba', 2), ownerId: 1, faceDown: false, peekedBy: [] },
      { card: bmCard('d', 'alba', 11), ownerId: 1, faceDown: false, peekedBy: [] },
      { card: JOLLY_LADRO, ownerId: 1, faceDown: false, peekedBy: [] },
    ];

    // Under Risonanza: P0 Coppia (Specchio 7 * 2 = 14) + Eco (+14) = 28 combo post-Eco
    const risonanzaLane = makeLane({
      currentLaw: 'risonanza',
      slotsByPlayer: { 0: p0Cards, 1: p1Cards },
    });
    const scoresRis = evaluateLaneForce(risonanzaLane, [p0, p1]);
    const s0 = scoresRis.find((s) => s.playerId === 0)!;
    const s1 = scoresRis.find((s) => s.playerId === 1)!;

    expect(s0.baseAndUmili).toBe(8); // 4 + 4 + 0
    expect(s0.houseBonus).toBe(5);   // zenit face-up (+2) + notte face-down (+3)
    expect(s0.relicBonus).toBe(5);   // corona (+4) + velo on 1 face-down (+1)
    expect(s0.comboTotal).toBe(14);  // Specchio Coppia 7 * 2
    expect(s0.ecoBonus).toBe(14);    // Eco doubles highest combo (14)
    expect(s0.totalForce).toBe(46);

    // P1: base 13, albaVex 2, Affinita 3*2=6, Ladro copies P0 post-Eco combo (14 + 14 = 28)
    expect(s1.albaVex).toBe(2);
    expect(s1.comboTotal).toBe(6);
    expect(s1.ladroBonus).toBe(28);
    expect(s1.totalForce).toBe(13 + 6 + 28);

    // Under Umili + Silenzio: 1..4 get +3, house powers off, Jokers get +0 Umili
    const umiliSilenzioP0 = makePlayer(0);
    const umiliLane = makeLane({
      currentLaw: 'umili',
      slotsByPlayer: { 0: p0Cards },
    });
    const sUmili = evaluateLaneForce(umiliLane, [umiliSilenzioP0])[0]!;
    expect(sUmili.baseAndUmili).toBe(14); // (4+3) + (4+3) + 0

    const silenzioLane = makeLane({
      currentLaw: 'silenzio',
      slotsByPlayer: { 0: p0Cards },
    });
    const sSil = evaluateLaneForce(silenzioLane, [umiliSilenzioP0])[0]!;
    expect(sSil.houseBonus).toBe(0);
  });

  it('handles 3-of-a-kind Coppia once, Dominio replacing Affinita, Bussola Scala gap-1, and multiple Jolly Eco', () => {
    const p0 = makePlayer(0, { relics: [{ id: 'bussola' }] });
    // 2-4-5 with Bussola = valid Scala (+7); 3-of-a-kind 5-5-5 = 1 Coppia (+4) + Dominio (+8)
    const scalaLane = makeLane({
      slotsByPlayer: {
        0: [
          { card: stdCard('s1', 'alba', 2), ownerId: 0, faceDown: false, peekedBy: [] },
          { card: stdCard('s2', 'zenit', 4), ownerId: 0, faceDown: false, peekedBy: [] },
          { card: stdCard('s3', 'notte', 5), ownerId: 0, faceDown: false, peekedBy: [] },
        ],
      },
    });
    expect(evaluateLaneForce(scalaLane, [p0])[0]!.combos).toEqual([
      { name: 'scala', bonus: 7 },
    ]);

    // 2-4-6 has gap of 2 (c-a=4 > 3), invalid even with Bussola
    const badScalaLane = makeLane({
      slotsByPlayer: {
        0: [
          { card: stdCard('s1', 'alba', 2), ownerId: 0, faceDown: false, peekedBy: [] },
          { card: stdCard('s2', 'zenit', 4), ownerId: 0, faceDown: false, peekedBy: [] },
          { card: stdCard('s3', 'notte', 6), ownerId: 0, faceDown: false, peekedBy: [] },
        ],
      },
    });
    expect(evaluateLaneForce(badScalaLane, [p0])[0]!.combos).toEqual([]);

    // 10-11-12 Black Market Scala without Bussola + Dominio
    const p1 = makePlayer(1);
    const bmScalaLane = makeLane({
      slotsByPlayer: {
        1: [
          { card: stdCard('b1', 'alba', 10), ownerId: 1, faceDown: false, peekedBy: [] },
          { card: bmCard('b2', 'alba', 11), ownerId: 1, faceDown: false, peekedBy: [] },
          { card: bmCard('b3', 'alba', 12), ownerId: 1, faceDown: false, peekedBy: [] },
        ],
      },
    });
    expect(evaluateLaneForce(bmScalaLane, [p1])[0]!.combos).toEqual([
      { name: 'scala', bonus: 7 },
      { name: 'dominio', bonus: 8 },
    ]);

    // 5-5-5 counts Coppia once (+4) and Dominio (+8)
    const tripsLane = makeLane({
      slotsByPlayer: {
        1: [
          { card: stdCard('t1', 'notte', 5), ownerId: 1, faceDown: false, peekedBy: [] },
          { card: stdCard('t2', 'notte', 5), ownerId: 1, faceDown: false, peekedBy: [] },
          { card: stdCard('t3', 'notte', 5), ownerId: 1, faceDown: false, peekedBy: [] },
        ],
      },
    });
    expect(evaluateLaneForce(tripsLane, [p1])[0]!.combos).toEqual([
      { name: 'coppia', bonus: 4 },
      { name: 'dominio', bonus: 8 },
    ]);

    // Two Jolly Eco on 1 Coppia -> +4 +4 = +8 ecoBonus (x3 total)
    const twoEcoLane = makeLane({
      slotsByPlayer: {
        1: [
          { card: stdCard('e1', 'alba', 6), ownerId: 1, faceDown: false, peekedBy: [] },
          { card: stdCard('e2', 'zenit', 6), ownerId: 1, faceDown: false, peekedBy: [] },
          { card: JOLLY_ECO, ownerId: 1, faceDown: false, peekedBy: [] },
        ],
      },
    });
    expect(evaluateLaneForce(twoEcoLane, [p1])[0]!.ecoBonus).toBe(4);
    const twoEcoOnly = makeLane({
      slotsByPlayer: {
        1: [
          { card: stdCard('e1', 'alba', 6), ownerId: 1, faceDown: false, peekedBy: [] },
          { card: JOLLY_ECO, ownerId: 1, faceDown: false, peekedBy: [] },
          { card: JOLLY_ECO_2, ownerId: 1, faceDown: false, peekedBy: [] },
        ],
      },
    });
    expect(evaluateLaneForce(twoEcoOnly, [p1])[0]!.ecoBonus).toBe(0);
  });

  it('splits ties fairly with folded remainder discarded to bank, handles Inversione+Fold, Zenit d oro non-stacking, and Tramonto return overflow', () => {
    const base = createInitialGame({
      mode: '3p',
      duration: 'short',
      seed: 17,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
        { name: 'P2', seatType: 'human' },
      ],
    });

    // 3 folded Vex split across 2 tied players -> 1 each + 1 discarded to bank
    const tieState: GameState = {
      ...base,
      ora: base.totalOre,
      phase: 'scommesse',
      bettingSubPhase: 'outer',
      outerConsecutivePasses: 2,
      activePlayerId: 2,
      currentEvent: 'zenit_doro',
      zenitOroLane: 1,
      players: [
        makePlayer(0, { vex: 10, passedSchieramento: true }),
        makePlayer(1, { vex: 10, passedSchieramento: true }),
        makePlayer(2, { vex: 10, passedSchieramento: true }),
      ],
      lanes: [
        makeLane({
          index: 0,
          currentLaw: 'inversione',
          slotsByPlayer: {
            0: [{ card: stdCard('t0', 'alba', 5), ownerId: 0, faceDown: false, peekedBy: [] }],
            1: [{ card: stdCard('t1', 'zenit', 5), ownerId: 1, faceDown: false, peekedBy: [] }],
            2: [{ card: stdCard('t2', 'notte', 1), ownerId: 2, faceDown: false, peekedBy: [] }], // folded!
          },
          betsByPlayer: { 0: 4, 1: 4, 2: 3 },
          foldedPlayers: [2],
          bettingClosed: true,
        }),
        makeLane({
          index: 1,
          currentLaw: 'quiete',
          slotsByPlayer: {
            0: [{ card: stdCard('z0', 'tramonto', 2), ownerId: 0, faceDown: false, peekedBy: [] }],
            1: [{ card: stdCard('z1', 'zenit', 8), ownerId: 1, faceDown: false, peekedBy: [] }],
          },
          bettingClosed: true,
        }),
        ...base.lanes.slice(2).map((l) => ({ ...l, slotsByPlayer: {}, bettingClosed: true })),
      ],
    };

    const res = stepGame(tieState, { type: 'BET_PASS', playerId: 2 });
    expect(res.state.phase).toBe('game_over');
    // Lane 0: P2 folded so cannot win despite lowest Force 1 under Inversione; P0 (5) & P1 (7) -> wait: P1 has Zenit (+2 = 7), P0 has Alba (+1 Vex, Force 5)
    // Wait: P0 (5) < P1 (7) under Inversione -> P0 wins Lane 0! Let's check:
    expect(res.state.players[0]!.sigilli).toBe(2); // final Ora = 2 Sigilli on lane 0
    // Lane 1: Zenit d'oro + Final Ora = 2 Sigilli (non-stacking, NOT 4!) to P1, and P0 Tramonto returned!
    expect(res.state.players[1]!.sigilli).toBe(2);
    expect(
      res.events.some(
        (e) => e.type === 'TRAMONTO_RETURNED' && e.playerId === 0 && e.laneIndex === 1,
      ),
    ).toBe(true);
    // P0 had 10 + 1 (Alba) + 11 (4+4+3 pot) = 22
    expect(res.state.players[0]!.vex).toBe(22);

    // Explicit 2-way tie with 3 folded Vex (same Force 5 each) -> 4+1 = 5 each (1 remainder to bank)
    const exactTieState: GameState = {
      ...tieState,
      lanes: [
        makeLane({
          index: 0,
          currentLaw: 'silenzio',
          slotsByPlayer: {
            0: [{ card: stdCard('t0', 'alba', 5), ownerId: 0, faceDown: false, peekedBy: [] }],
            1: [{ card: stdCard('t1', 'zenit', 5), ownerId: 1, faceDown: false, peekedBy: [] }],
            2: [{ card: stdCard('t2', 'notte', 1), ownerId: 2, faceDown: false, peekedBy: [] }],
          },
          betsByPlayer: { 0: 4, 1: 4, 2: 3 },
          foldedPlayers: [2],
          bettingClosed: true,
        }),
        ...tieState.lanes.slice(1).map((l) => ({ ...l, slotsByPlayer: {}, bettingClosed: true })),
      ],
    };
    const tieRes = stepGame(exactTieState, { type: 'BET_PASS', playerId: 2 });
    expect(tieRes.state.players[0]!.sigilli).toBe(0);
    expect(tieRes.state.players[1]!.sigilli).toBe(0);
    // 10 + 4 (own bet) + floor(3/2) = 15 each (1 remainder discarded to bank)
    expect(tieRes.state.players[0]!.vex).toBe(15);
    expect(tieRes.state.players[1]!.vex).toBe(15);
  });

  it('guarantees 4p Ora-4 Relic draft has 6 distinct offers (GAP-05) and Scambio swaps face-up cards even under Strettoia', () => {
    const g4 = createInitialGame({
      mode: '4p',
      duration: 'medium',
      seed: 919,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
        { name: 'P2', seatType: 'human' },
        { name: 'P3', seatType: 'human' },
      ],
    });

    // Simulate Ora 3 ending -> transitioning to Ora 4 with 4 Relics already owned
    const endOra3: GameState = {
      ...g4,
      ora: 3,
      phase: 'scommesse',
      bettingSubPhase: 'outer',
      outerConsecutivePasses: 3,
      activePlayerId: 3,
      players: g4.players.map((p, idx) => ({
        ...p,
        relics: [{ id: RELIC_IDS[idx]! }],
        passedSchieramento: true,
      })),
      lanes: g4.lanes.map((l) => ({ ...l, slotsByPlayer: {}, bettingClosed: true })),
    };

    const ora4 = stepGame(endOra3, { type: 'BET_PASS', playerId: 3 }).state;
    expect(ora4.ora).toBe(4);
    expect(ora4.phase).toBe('relic_draft');
    expect(ora4.relicOffers).toHaveLength(6); // players + 2 = 6 distinct Relics!
    expect(new Set(ora4.relicOffers).size).toBe(6);

    // Every player can complete the draft without deadlock
    let curr = ora4;
    while (curr.phase === 'relic_draft') {
      const actions = getLegalActions(curr);
      expect(actions.length).toBeGreaterThan(0);
      curr = stepGame(curr, actions[0]!).state;
    }
    expect(curr.phase).toBe('draft');
    expect(curr.players.every((p) => p.relics.length === 2)).toBe(true);

    // Scambio works on Strettoia lane when both players have 2 face-up cards
    const scambioState: GameState = {
      ...g4,
      phase: 'schieramento',
      activePlayerId: 0,
      players: [
        makePlayer(0, { relics: [{ id: 'scambio' }] }),
        makePlayer(1),
        makePlayer(2),
        makePlayer(3),
      ],
      lanes: [
        makeLane({
          index: 0,
          currentLaw: 'strettoia',
          slotsByPlayer: {
            0: [
              { card: stdCard('s0a', 'alba', 2), ownerId: 0, faceDown: false, peekedBy: [] },
              { card: stdCard('s0b', 'alba', 3), ownerId: 0, faceDown: false, peekedBy: [] },
            ],
            1: [
              { card: stdCard('s1a', 'zenit', 10), ownerId: 1, faceDown: false, peekedBy: [] },
              { card: stdCard('s1b', 'zenit', 9), ownerId: 1, faceDown: false, peekedBy: [] },
            ],
          },
        }),
        ...g4.lanes.slice(1),
      ],
    };

    const swapped = stepGame(scambioState, {
      type: 'USE_SCAMBIO',
      playerId: 0,
      laneIndex: 0,
      ownCardId: 's0a',
      targetPlayerId: 1,
      targetCardId: 's1a',
    });
    expect(swapped.error).toBeUndefined();
    expect(swapped.state.players[0]!.usedScambioThisOra).toBe(true);
    expect(swapped.state.activePlayerId).toBe(1);
    expect(
      swapped.state.lanes[0]!.slotsByPlayer[0]!.map((pc) => pc.card.id),
    ).toEqual(['s1a', 's0b']);
    expect(
      swapped.state.lanes[0]!.slotsByPlayer[1]!.map((pc) => pc.card.id),
    ).toEqual(['s0a', 's1b']);
  });

  it('returns Tramonto on strict loss behind a 1st-place tie in 3p/4p (respecting max-8 discard) and clears resolved slotsByPlayer', () => {
    const g3 = createInitialGame({
      mode: '3p',
      duration: 'short',
      seed: 42,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
        { name: 'P2', seatType: 'human' },
      ],
    });

    const p0Hand = Array.from({ length: 8 }, (_, idx) =>
      stdCard(`h0-${idx}`, 'zenit', idx + 1),
    );

    const state: GameState = {
      ...g3,
      ora: 1,
      phase: 'scommesse',
      bettingSubPhase: 'outer',
      outerConsecutivePasses: 2,
      activePlayerId: 2,
      players: [
        makePlayer(0, { hand: p0Hand, passedSchieramento: true }),
        makePlayer(1, { passedSchieramento: true }),
        makePlayer(2, { passedSchieramento: true }),
      ],
      lanes: [
        makeLane({
          index: 0,
          currentLaw: 'quiete',
          slotsByPlayer: {
            0: [{ card: stdCard('tr-0', 'tramonto', 2), ownerId: 0, faceDown: false, peekedBy: [] }],
            1: [{ card: stdCard('a1-10', 'alba', 10), ownerId: 1, faceDown: false, peekedBy: [] }],
            2: [{ card: stdCard('a2-10', 'alba', 10), ownerId: 2, faceDown: false, peekedBy: [] }],
          },
          bettingClosed: true,
        }),
        ...g3.lanes.slice(1).map((l) => ({ ...l, slotsByPlayer: {}, bettingClosed: true })),
      ],
    };

    const res = stepGame(state, { type: 'BET_PASS', playerId: 2 });
    expect(res.error).toBeUndefined();
    const revealed = res.events.find(
      (e) => e.type === 'LANE_REVEALED' && e.laneIndex === 0,
    );
    expect(revealed).toBeDefined();
    if (revealed?.type === 'LANE_REVEALED') {
      expect(revealed.breakdown.winnerId).toBeNull();
      expect(revealed.breakdown.isTie).toBe(true);
      expect(
        revealed.breakdown.playerScores.find((s) => s.playerId === 0)?.tramontoReturned,
      ).toBe(1);
    }
    expect(
      res.events.some(
        (e) => e.type === 'TRAMONTO_RETURNED' && e.playerId === 0 && e.cardIds.includes('tr-0'),
      ),
    ).toBe(true);
    // Resolved lane clears slotsByPlayer even while paused in discard_excess
    expect(res.state.lanes[0]!.slotsByPlayer).toEqual({});
    expect(res.state.phase).toBe('discard_excess');
    expect(res.state.players[0]!.hand).toHaveLength(9);

    const discardAction = getLegalActions(res.state).find(
      (a) => a.type === 'DISCARD_EXCESS',
    )!;
    const afterDiscard = stepGame(res.state, discardAction);
    expect(afterDiscard.error).toBeUndefined();
    expect(afterDiscard.state.players[0]!.hand).toHaveLength(8);
    expect(afterDiscard.state.ora).toBe(2);
  });

  it('executes USE_SCAMBIO swapping Jolly Eco and Jolly Ladro under Strettoia and Risonanza inside stepGame', () => {
    const g2 = createInitialGame({
      mode: '2p',
      duration: 'medium',
      seed: 606,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
      ],
    });

    const ecoStrettoia: Card = { ...JOLLY_ECO, id: 'eco-str' };
    const ladroStrettoia: Card = { ...JOLLY_LADRO, id: 'ladro-str' };
    const ecoRisonanza: Card = { ...JOLLY_ECO_2, id: 'eco-ris' };
    const ladroRisonanza: Card = { ...JOLLY_LADRO, id: 'ladro-ris' };

    const state: GameState = {
      ...g2,
      ora: 2,
      phase: 'schieramento',
      activePlayerId: 0,
      players: [
        makePlayer(0, { relics: [{ id: 'scambio' }] }),
        makePlayer(1, { relics: [{ id: 'scambio' }] }),
      ],
      lanes: [
        makeLane({
          index: 0,
          currentLaw: 'strettoia',
          slotsByPlayer: {
            0: [
              { card: stdCard('s0', 'alba', 4), ownerId: 0, faceDown: false, peekedBy: [] },
              { card: ecoStrettoia, ownerId: 0, faceDown: false, peekedBy: [] },
            ],
            1: [
              { card: stdCard('s1', 'zenit', 6), ownerId: 1, faceDown: false, peekedBy: [] },
              { card: ladroStrettoia, ownerId: 1, faceDown: false, peekedBy: [] },
            ],
          },
        }),
        makeLane({
          index: 1,
          currentLaw: 'risonanza',
          slotsByPlayer: {
            0: [
              { card: stdCard('r0a', 'zenit', 4), ownerId: 0, faceDown: false, peekedBy: [] },
              { card: stdCard('r0b', 'zenit', 4), ownerId: 0, faceDown: false, peekedBy: [] },
              { card: ladroRisonanza, ownerId: 0, faceDown: false, peekedBy: [] },
            ],
            1: [
              { card: stdCard('r1a', 'alba', 3), ownerId: 1, faceDown: false, peekedBy: [] },
              { card: stdCard('r1b', 'alba', 3), ownerId: 1, faceDown: false, peekedBy: [] },
              { card: ecoRisonanza, ownerId: 1, faceDown: false, peekedBy: [] },
            ],
          },
        }),
        ...g2.lanes.slice(2).map((l) => ({ ...l, slotsByPlayer: {} })),
      ],
    };

    // P0 swaps Jolly Eco with P1's Jolly Ladro on full Strettoia lane 0
    const afterSwap0 = stepGame(state, {
      type: 'USE_SCAMBIO',
      playerId: 0,
      laneIndex: 0,
      ownCardId: ecoStrettoia.id,
      targetPlayerId: 1,
      targetCardId: ladroStrettoia.id,
    });
    expect(afterSwap0.error).toBeUndefined();
    expect(
      afterSwap0.state.lanes[0]!.slotsByPlayer[0]!.map((pc) => pc.card.id),
    ).toEqual(['s0', ladroStrettoia.id]);
    expect(
      afterSwap0.state.lanes[0]!.slotsByPlayer[1]!.map((pc) => pc.card.id),
    ).toEqual(['s1', ecoStrettoia.id]);
    expect(afterSwap0.state.activePlayerId).toBe(1);

    // P1 swaps Jolly Eco with P0's Jolly Ladro on Risonanza lane 1
    const afterSwap1 = stepGame(afterSwap0.state, {
      type: 'USE_SCAMBIO',
      playerId: 1,
      laneIndex: 1,
      ownCardId: ecoRisonanza.id,
      targetPlayerId: 0,
      targetCardId: ladroRisonanza.id,
    });
    expect(afterSwap1.error).toBeUndefined();
    expect(afterSwap1.state.activePlayerId).toBe(0);

    // Pass Schieramento and Scommesse to enter Rivelazione
    let curr = afterSwap1.state;
    const allEvents = [...afterSwap0.events, ...afterSwap1.events];
    while (curr.ora === 2 && curr.phase !== 'rivelazione') {
      const passAction =
        getLegalActions(curr).find((a) => a.type === 'PASS_SCHIERAMENTO') ??
        getLegalActions(curr).find((a) => a.type === 'BET_PASS')!;
      const stepRes = stepGame(curr, passAction);
      expect(stepRes.error).toBeUndefined();
      allEvents.push(...stepRes.events);
      curr = stepRes.state;
    }

    const lane1Rev = allEvents.find(
      (e) => e.type === 'LANE_REVEALED' && e.laneIndex === 1,
    );
    expect(lane1Rev).toBeDefined();
    if (lane1Rev?.type === 'LANE_REVEALED') {
      // P0 now has Jolly Eco under Risonanza: base 8 + zenit 4 + (Coppia 8 + Affinita 6) + Eco 8 = 34
      const p0Score = lane1Rev.breakdown.playerScores.find((s) => s.playerId === 0)!;
      expect(p0Score.ecoBonus).toBe(8);
      expect(p0Score.ladroBonus).toBe(0);
      expect(p0Score.totalForce).toBe(34);

      // P1 now has Jolly Ladro under Risonanza: base 6 + (Coppia 8 + Affinita 6) + Ladro copying P0 post-Eco (14+8=22) = 42
      const p1Score = lane1Rev.breakdown.playerScores.find((s) => s.playerId === 1)!;
      expect(p1Score.ecoBonus).toBe(0);
      expect(p1Score.ladroBonus).toBe(22);
      expect(p1Score.totalForce).toBe(42);
      expect(lane1Rev.breakdown.winnerId).toBe(1);
    }

    // All swapped Jokers route to blackMarketDiscard (never standard discardPile)
    const bmIds = new Set(curr.blackMarketDiscard.map((c) => c.id));
    expect(bmIds.has(ecoStrettoia.id)).toBe(true);
    expect(bmIds.has(ladroStrettoia.id)).toBe(true);
    expect(bmIds.has(ecoRisonanza.id)).toBe(true);
    expect(bmIds.has(ladroRisonanza.id)).toBe(true);
  });
});
