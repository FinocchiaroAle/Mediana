import type { AITier, GameAction, PublicGameView } from '../engine/types.ts';
import type { AiWorkerRequest, AiWorkerResponse } from './ai.worker.ts';
import { chooseAiAction } from './index.ts';

class AiWorkerClient {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private readonly pending = new Map<
    number,
    {
      readonly resolve: (action: GameAction) => void;
      readonly fallbackTimer: number;
      readonly view: PublicGameView;
      readonly tier: AITier;
      readonly seed: number;
    }
  >();

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') {
      return null;
    }
    if (this.worker === null) {
      try {
        this.worker = new Worker(new URL('./ai.worker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker.addEventListener('message', (event: MessageEvent<AiWorkerResponse>) => {
          const entry = this.pending.get(event.data.requestId);
          if (entry === undefined) {
            return;
          }
          window.clearTimeout(entry.fallbackTimer);
          this.pending.delete(event.data.requestId);
          entry.resolve(event.data.action);
        });
        this.worker.addEventListener('error', () => {
          this.flushWithFallback();
        });
      } catch {
        this.worker = null;
      }
    }
    return this.worker;
  }

  private flushWithFallback(): void {
    for (const [reqId, entry] of this.pending.entries()) {
      window.clearTimeout(entry.fallbackTimer);
      this.pending.delete(reqId);
      entry.resolve(chooseAiAction(entry.view, entry.tier, entry.seed));
    }
  }

  public chooseActionAsync(
    view: PublicGameView,
    tier: AITier,
    seed: number,
  ): Promise<GameAction> {
    const worker = this.ensureWorker();
    if (worker === null) {
      return Promise.resolve(chooseAiAction(view, tier, seed));
    }

    const requestId = this.nextRequestId++;
    return new Promise<GameAction>((resolve) => {
      // Enforce <= 900ms hard guard so UI never stalls past 1s
      const fallbackTimer = window.setTimeout(() => {
        const entry = this.pending.get(requestId);
        if (entry === undefined) {
          return;
        }
        this.pending.delete(requestId);
        resolve(chooseAiAction(view, tier, seed));
      }, 900);

      this.pending.set(requestId, {
        resolve,
        fallbackTimer,
        view,
        tier,
        seed,
      });

      const msg: AiWorkerRequest = { requestId, view, tier, seed };
      worker.postMessage(msg);
    });
  }
}

export const aiWorkerClient = new AiWorkerClient();
