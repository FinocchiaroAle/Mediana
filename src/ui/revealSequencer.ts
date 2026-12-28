import type { LaneRevealBreakdown } from '../engine/types.ts';
import { haptics } from '../audio/haptics.ts';
import { soundSynth } from '../audio/synth.ts';

export type RevealStage = 'flip' | 'suspense' | 'combo' | 'verdict';

export interface RevealProgress {
  readonly laneStepIndex: number;
  readonly stage: RevealStage;
  readonly comboStep: number;
}

export interface RevealCallbacks {
  readonly onUpdate: (progress: RevealProgress) => void;
  readonly onComplete: () => void;
}

export function prefersReducedMotion(userReducedMotion: boolean): boolean {
  if (userReducedMotion) {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

export class RevealSequencer {
  private timerId: number | null = null;
  private active = false;
  private readonly breakdowns: readonly LaneRevealBreakdown[];
  private readonly callbacks: RevealCallbacks;
  private readonly reduced: boolean;

  constructor(
    breakdowns: readonly LaneRevealBreakdown[],
    userReducedMotion: boolean,
    callbacks: RevealCallbacks,
  ) {
    this.breakdowns = breakdowns;
    this.reduced = prefersReducedMotion(userReducedMotion);
    this.callbacks = callbacks;
  }

  public start(): void {
    if (this.breakdowns.length === 0) {
      this.callbacks.onComplete();
      return;
    }
    this.active = true;
    if (this.reduced) {
      this.callbacks.onUpdate({
        laneStepIndex: this.breakdowns.length - 1,
        stage: 'verdict',
        comboStep: 99,
      });
      this.timerId = window.setTimeout(() => {
        this.finish();
      }, 20);
      return;
    }
    this.runLaneStep(0);
  }

  private runLaneStep(laneIdx: number): void {
    if (!this.active) {
      return;
    }
    const bd = this.breakdowns[laneIdx];
    if (bd === undefined) {
      this.finish();
      return;
    }

    // 1. Flip (420ms)
    this.callbacks.onUpdate({ laneStepIndex: laneIdx, stage: 'flip', comboStep: 0 });
    soundSynth.playDeploy();

    this.timerId = window.setTimeout(() => {
      if (!this.active) {
        return;
      }
      // 2. Suspense pause (280ms)
      this.callbacks.onUpdate({ laneStepIndex: laneIdx, stage: 'suspense', comboStep: 0 });

      this.timerId = window.setTimeout(() => {
        if (!this.active) {
          return;
        }
        const totalCombos = bd.playerScores.reduce(
          (acc, ps) => acc + ps.combos.length,
          0,
        );
        this.runCombos(laneIdx, 0, totalCombos, bd.winnerId !== null);
      }, 280);
    }, 420);
  }

  private runCombos(
    laneIdx: number,
    comboIdx: number,
    totalCombos: number,
    hasWinner: boolean,
  ): void {
    if (!this.active) {
      return;
    }
    if (comboIdx < totalCombos) {
      this.callbacks.onUpdate({
        laneStepIndex: laneIdx,
        stage: 'combo',
        comboStep: comboIdx + 1,
      });
      soundSynth.playCombo(comboIdx);
      this.timerId = window.setTimeout(() => {
        this.runCombos(laneIdx, comboIdx + 1, totalCombos, hasWinner);
      }, 180);
      return;
    }

    // Verdict
    this.callbacks.onUpdate({
      laneStepIndex: laneIdx,
      stage: 'verdict',
      comboStep: totalCombos,
    });
    if (hasWinner) {
      soundSynth.playWin();
      haptics.win();
    }

    this.timerId = window.setTimeout(() => {
      if (!this.active) {
        return;
      }
      if (laneIdx + 1 < this.breakdowns.length) {
        this.runLaneStep(laneIdx + 1);
      } else {
        this.finish();
      }
    }, 260);
  }

  public skip(): void {
    this.finish();
  }

  private finish(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.callbacks.onComplete();
  }
}
