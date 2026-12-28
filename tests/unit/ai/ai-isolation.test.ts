import { describe, expect, it } from 'vitest';
import { chooseAiAction } from '../../../src/ai/index.ts';
import { createInitialGame, stepGame, toPublicView } from '../../../src/engine/index.ts';
import type { AITier, GameState } from '../../../src/engine/types.ts';

function advanceUntilPhase(
  initial: GameState,
  targetPhase: GameState['phase'],
  maxSteps = 80,
): GameState {
  let state = initial;
  for (let i = 0; i < maxSteps && state.phase !== targetPhase; i++) {
    const view = toPublicView(state, state.activePlayerId);
    const action = chooseAiAction(view, 'novizio', 1234 + i);
    const res = stepGame(state, action);
    if (res.error !== undefined) {
      throw new Error(res.error);
    }
    state = res.state;
  }
  return state;
}

describe('AI Information Isolation & Latency', () => {
  const tiers: readonly AITier[] = ['novizio', 'stratega', 'oracolo'];

  it.each(tiers)('%s AI produces identical decisions when deck order and opponent hidden cards change', (tier) => {
    let base = createInitialGame({
      mode: '2p',
      duration: 'short',
      seed: 987654,
      players: [
        { name: 'AI 0', seatType: 'ai', aiTier: tier },
        { name: 'AI 1', seatType: 'ai', aiTier: tier },
      ],
    });
    base = advanceUntilPhase(base, 'schieramento');

    const activeId = base.activePlayerId;
    const oppId = activeId === 0 ? 1 : 0;

    // Mutate hidden state that must NEVER leak into PublicGameView:
    // 1. Reverse deck order
    // 2. Replace opponent hand cards with swapped copies (same count)
    // 3. Alter rngState
    const mutated: GameState = {
      ...base,
      rngState: 0xdeadbeef,
      deck: base.deck.slice().reverse(),
      players: base.players.map((p) =>
        p.id === oppId ? { ...p, hand: p.hand.slice().reverse() } : p,
      ),
    };

    const viewA = toPublicView(base, activeId);
    const viewB = toPublicView(mutated, activeId);
    expect(viewA).toEqual(viewB);

    const actionA = chooseAiAction(viewA, tier, 424242);
    const actionB = chooseAiAction(viewB, tier, 424242);
    expect(actionA).toEqual(actionB);
  });

  it('all 3 AI tiers always return legal actions across 1p, 2p, 3p, 4p within <= 1000ms', () => {
    const configs = [
      {
        mode: 'solitaire' as const,
        players: [{ name: 'AI 0', seatType: 'ai' as const, aiTier: 'oracolo' as const }],
      },
      {
        mode: '2p' as const,
        players: [
          { name: 'AI 0', seatType: 'ai' as const, aiTier: 'oracolo' as const },
          { name: 'AI 1', seatType: 'ai' as const, aiTier: 'stratega' as const },
        ],
      },
      {
        mode: '3p' as const,
        players: [
          { name: 'AI 0', seatType: 'ai' as const, aiTier: 'oracolo' as const },
          { name: 'AI 1', seatType: 'ai' as const, aiTier: 'stratega' as const },
          { name: 'AI 2', seatType: 'ai' as const, aiTier: 'novizio' as const },
        ],
      },
      {
        mode: '4p' as const,
        players: [
          { name: 'AI 0', seatType: 'ai' as const, aiTier: 'oracolo' as const },
          { name: 'AI 1', seatType: 'ai' as const, aiTier: 'stratega' as const },
          { name: 'AI 2', seatType: 'ai' as const, aiTier: 'novizio' as const },
          { name: 'AI 3', seatType: 'ai' as const, aiTier: 'oracolo' as const },
        ],
      },
    ];

    for (const cfg of configs) {
      let state = createInitialGame({
        mode: cfg.mode,
        duration: 'short',
        seed: 20261228,
        players: cfg.players,
      });

      let steps = 0;
      while (state.phase !== 'game_over' && steps < 400) {
        const active = state.players.find((p) => p.id === state.activePlayerId)!;
        const view = toPublicView(state, active.id);
        const t0 = performance.now();
        const action = chooseAiAction(view, active.aiTier ?? 'novizio', 7000 + steps);
        const elapsed = performance.now() - t0;
        expect(elapsed).toBeLessThanOrEqual(1000);

        const res = stepGame(state, action);
        expect(res.error).toBeUndefined();
        state = res.state;
        steps++;
      }
      expect(state.phase).toBe('game_over');
    }
  });
});
