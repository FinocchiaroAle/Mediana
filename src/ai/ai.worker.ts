import type { AITier, GameAction, PublicGameView } from '../engine/types.ts';
import { chooseAiAction } from './index.ts';

export interface AiWorkerRequest {
  readonly requestId: number;
  readonly view: PublicGameView;
  readonly tier: AITier;
  readonly seed: number;
}

export interface AiWorkerResponse {
  readonly requestId: number;
  readonly action: GameAction;
  readonly durationMs: number;
}

self.addEventListener('message', (event: MessageEvent<AiWorkerRequest>) => {
  const start = performance.now();
  const { requestId, view, tier, seed } = event.data;
  const action = chooseAiAction(view, tier, seed);
  const durationMs = performance.now() - start;
  const response: AiWorkerResponse = { requestId, action, durationMs };
  self.postMessage(response);
});
