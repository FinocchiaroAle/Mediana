import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createInitialGame,
  getLegalActions,
  nextUint32,
  normalizeSeed,
  stepGame,
} from '../../../src/engine/index.ts';
import type { DurationPreset, GameAction, GameConfig, GameMode, GameState } from '../../../src/engine/index.ts';

function makePrng(seed: number): () => number {
  let s = normalizeSeed(seed);
  return () => {
    const [val, next] = nextUint32(s);
    s = next;
    return val / 4294967296;
  };
}

function deepFreeze<T>(obj: T): T {
  if (obj !== null && typeof obj === 'object') {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

function playRandomLegalPlayout(config: GameConfig): {
  finalState: GameState;
  actionCount: number;
} {
  let state = createInitialGame(config);
  const rng = makePrng(config.seed ^ 0x9e3779b9);
  let actionCount = 0;

  while (state.phase !== 'game_over') {
    const actions = getLegalActions(state);
    expect(actions.length).toBeGreaterThan(0);
    const chosen = actions[Math.floor(rng() * actions.length)] ?? actions[0]!;
    const res = stepGame(state, chosen);
    expect(res.error).toBeUndefined();
    state = res.state;
    actionCount += 1;
    expect(actionCount).toBeLessThan(2000);
  }

  expect(getLegalActions(state)).toEqual([]);
  return { finalState: state, actionCount };
}

describe('Engine purity, determinism, immutability & deadlock-free playouts', () => {
  it('contains zero forbidden UI/AI/DOM/non-deterministic imports or tokens in src/engine/', () => {
    const engineDir = resolve(process.cwd(), 'src/engine');
    const files = readdirSync(engineDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(10);

    const forbiddenPatterns = [
      /src\/ui/,
      /src\/ai/,
      /src\/audio/,
      /src\/storage/,
      /src\/pwa/,
      /\bMath\.random\b/,
      /\bDate\.now\b/,
      /\bwindow\b/,
      /\bdocument\b/,
      /\blocalStorage\b/,
      /\bindexedDB\b/,
      /\bWorker\b/,
      /node:/,
    ];

    for (const file of files) {
      const src = readFileSync(resolve(engineDir, file), 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(src, `${file} matched forbidden pattern ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it('produces identical GameState and DomainEvent streams for identical seeds and actions across 1p–4p', () => {
    const configs: readonly GameConfig[] = [
      {
        mode: 'solitaire',
        duration: 'short',
        seed: 101,
        players: [{ name: 'Solo', seatType: 'human' }],
      },
      {
        mode: '2p',
        duration: 'medium',
        seed: 202,
        players: [
          { name: 'P0', seatType: 'human' },
          { name: 'P1', seatType: 'ai', aiTier: 'stratega' },
        ],
      },
      {
        mode: '3p',
        duration: 'long',
        seed: 303,
        laneCount: 3,
        players: [
          { name: 'P0', seatType: 'human' },
          { name: 'P1', seatType: 'ai', aiTier: 'novizio' },
          { name: 'P2', seatType: 'ai', aiTier: 'oracolo' },
        ],
      },
      {
        mode: '4p',
        duration: 'short',
        seed: 404,
        players: [
          { name: 'P0', seatType: 'human' },
          { name: 'P1', seatType: 'human' },
          { name: 'P2', seatType: 'ai', aiTier: 'novizio' },
          { name: 'P3', seatType: 'ai', aiTier: 'stratega' },
        ],
      },
    ];

    for (const cfg of configs) {
      const rng1 = makePrng(cfg.seed + 17);
      const rng2 = makePrng(cfg.seed + 17);
      let s1 = createInitialGame(cfg);
      let s2 = createInitialGame(cfg);
      expect(s1).toEqual(s2);

      while (s1.phase !== 'game_over') {
        const a1List = getLegalActions(s1);
        const a2List = getLegalActions(s2);
        expect(a1List).toEqual(a2List);

        const a1 = a1List[Math.floor(rng1() * a1List.length)]!;
        const a2 = a2List[Math.floor(rng2() * a2List.length)]!;
        const r1 = stepGame(s1, a1);
        const r2 = stepGame(s2, a2);
        expect(r1.events).toEqual(r2.events);
        expect(r1.state).toEqual(r2.state);
        s1 = r1.state;
        s2 = r2.state;
      }
    }
  });

  it('never mutates deep-frozen input GameState and rejects illegal actions cleanly', () => {
    const initial = deepFreeze(
      createInitialGame({
        mode: '2p',
        duration: 'short',
        seed: 777,
        players: [
          { name: 'A', seatType: 'human' },
          { name: 'B', seatType: 'human' },
        ],
      }),
    );

    const legal = getLegalActions(initial);
    const firstAction = legal[0]!;
    const ok = stepGame(initial, firstAction);
    expect(ok.error).toBeUndefined();
    expect(ok.state).not.toBe(initial);

    const wrongPlayerAction: GameAction = {
      type: 'DRAFT_PICK',
      playerId: initial.activePlayerId === 0 ? 1 : 0,
      cardId: initial.draftMarket[0]!.id,
    };
    const err1 = stepGame(initial, wrongPlayerAction);
    expect(err1.error).toBeDefined();
    expect(err1.state).toBe(initial);
    expect(err1.events).toEqual([]);

    const wrongPhaseAction: GameAction = {
      type: 'PASS_SCHIERAMENTO',
      playerId: initial.activePlayerId,
    };
    const err2 = stepGame(initial, wrongPhaseAction);
    expect(err2.error).toBeDefined();
    expect(err2.state).toBe(initial);
  });

  it('completes 1,000+ random legal-action playouts across 1p, 2p, 3p (3 & 4 lanes), and 4p with zero deadlocks', () => {
    const modes: readonly { mode: GameMode; count: number; laneCount?: 3 | 4; runs: number }[] = [
      { mode: 'solitaire', count: 1, runs: 220 },
      { mode: '2p', count: 2, runs: 220 },
      { mode: '3p', count: 3, laneCount: 3, runs: 200 },
      { mode: '3p', count: 3, laneCount: 4, runs: 200 },
      { mode: '4p', count: 4, runs: 200 },
    ];
    const durations: readonly DurationPreset[] = ['short', 'medium', 'long'];

    let totalPlayouts = 0;
    for (const m of modes) {
      const players = Array.from({ length: m.count }, (_, i) => ({
        name: `P${i}`,
        seatType: 'ai' as const,
        aiTier: 'novizio' as const,
      }));
      for (let i = 0; i < m.runs; i++) {
        const duration = durations[i % durations.length]!;
        const { finalState } = playRandomLegalPlayout({
          mode: m.mode,
          duration,
          seed: 5000 + totalPlayouts * 37,
          ...(m.laneCount !== undefined ? { laneCount: m.laneCount } : {}),
          players,
        });
        expect(finalState.phase).toBe('game_over');
        expect(finalState.winnerIds).not.toBeNull();
        for (const p of finalState.players) {
          expect(p.vex).toBeGreaterThanOrEqual(0);
          expect(p.sigilli).toBeGreaterThanOrEqual(0);
        }
        totalPlayouts += 1;
      }
    }
    expect(totalPlayouts).toBe(1040);
  });

  it('ranks end-of-game winners by Sigilli, then Vex tiebreaker, else shared draw', () => {
    const base = createInitialGame({
      mode: '3p',
      duration: 'short',
      seed: 99,
      players: [
        { name: 'P0', seatType: 'human' },
        { name: 'P1', seatType: 'human' },
        { name: 'P2', seatType: 'human' },
      ],
    });

    // Advance fast by forcing final ora end through empty schieramento
    const finalOraState: GameState = {
      ...base,
      ora: base.totalOre,
      phase: 'scommesse',
      bettingSubPhase: 'outer',
      outerConsecutivePasses: 2,
      activePlayerId: base.players[2]!.id,
      players: [
        { ...base.players[0]!, sigilli: 4, vex: 12 },
        { ...base.players[1]!, sigilli: 4, vex: 15 },
        { ...base.players[2]!, sigilli: 3, vex: 30 },
      ],
      lanes: base.lanes.map((l) => ({ ...l, slotsByPlayer: {} })),
    };

    const res1 = stepGame(finalOraState, {
      type: 'BET_PASS',
      playerId: finalOraState.activePlayerId,
    });
    expect(res1.state.phase).toBe('game_over');
    expect(res1.state.winnerIds).toEqual([1]);
    expect(res1.state.isDraw).toBe(false);

    const tieState: GameState = {
      ...finalOraState,
      players: [
        { ...base.players[0]!, sigilli: 5, vex: 15 },
        { ...base.players[1]!, sigilli: 5, vex: 15 },
        { ...base.players[2]!, sigilli: 2, vex: 20 },
      ],
    };
    const res2 = stepGame(tieState, {
      type: 'BET_PASS',
      playerId: tieState.activePlayerId,
    });
    expect(res2.state.phase).toBe('game_over');
    expect(res2.state.winnerIds).toEqual([0, 1]);
    expect(res2.state.isDraw).toBe(true);
  });
});
