import { nextUint32, normalizeSeed } from '../engine/rng.ts';
import type { AITier, GameAction, PublicGameView } from '../engine/types.ts';
import { chooseNovizioAction } from './novizio.ts';

export function chooseAiAction(
  view: PublicGameView,
  tier: AITier,
  seed: number,
): GameAction {
  let rngState = normalizeSeed(seed);
  const rng = (): number => {
    const [u, next] = nextUint32(rngState);
    rngState = next;
    return u / 0x100000000;
  };

  // M2 ships Novizio; M5 adds Stratega and Oracolo in dedicated modules + Web Worker.
  switch (tier) {
    case 'novizio':
    case 'stratega':
    case 'oracolo':
      return chooseNovizioAction(view, rng);
  }
}
