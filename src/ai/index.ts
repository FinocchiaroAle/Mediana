import { nextUint32, normalizeSeed } from '../engine/rng.ts';
import type { AITier, GameAction, PublicGameView } from '../engine/types.ts';
import { chooseNovizioAction } from './novizio.ts';
import { chooseOracoloAction } from './oracolo.ts';
import { chooseStrategaAction } from './stratega.ts';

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

  switch (tier) {
    case 'novizio':
      return chooseNovizioAction(view, rng);
    case 'stratega':
      return chooseStrategaAction(view, rng);
    case 'oracolo':
      return chooseOracoloAction(view, rng);
  }
}
