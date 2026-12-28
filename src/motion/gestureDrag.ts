import { soundSynth } from '../audio/synth.ts';
import type { Card } from '../engine/types.ts';
import { ANIM_PRIORITY, motionEngine } from './motionEngine.ts';

export interface DragHandlerOptions {
  readonly getValidDropTarget: (clientX: number, clientY: number) => {
    laneIndex: number;
    targetRect: DOMRect | null;
  } | null;
  readonly onDropOnLane: (cardId: string, laneIndex: number) => boolean;
  readonly onLongPressInspect: (card: Card) => void;
}

interface AttachedData {
  readonly card: Card;
  readonly allowDrag: boolean;
  readonly opts: DragHandlerOptions;
}

const MARKER = '__meridianaGestureData';

/**
 * Direct-manipulation gesture controller:
 * - TRACK phase: strict 1:1 pointer translation + velocity tilt + holo sheen + magnetic slot snap.
 * - RELEASE phase: velocity-seeded spring settle or smooth snap-back; safe on pointercancel.
 * - Asymmetric hold (~400ms) opens card inspector without selecting button text.
 */
export function attachCardGestures(
  btn: HTMLButtonElement,
  card: Card,
  allowDrag: boolean,
  opts: DragHandlerOptions,
): void {
  const typedBtn = btn as HTMLButtonElement & { [MARKER]?: AttachedData };
  typedBtn[MARKER] = { card, allowDrag, opts };
  if (btn.dataset.gestureBound === 'true') return;
  btn.dataset.gestureBound = 'true';

  btn.addEventListener('pointerdown', (e: PointerEvent) => {
    const data = typedBtn[MARKER];
    if (data === undefined || btn.disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let lastX = startX;
    let lastY = startY;
    let lastMoveTime = performance.now();
    let vxPxSec = 0;
    let vyPxSec = 0;
    let tilt = 0;
    let isDragging = false;
    let startRect: DOMRect | null = null;
    let activeLane: number | null = null;
    let curDx = 0;
    let curDy = 0;

    const clearHighlights = () => {
      document.querySelectorAll('.lane-row--drop-hover').forEach((el) => {
        el.classList.remove('lane-row--drop-hover');
      });
    };

    const longPressTimer = window.setTimeout(() => {
      if (!isDragging) {
        cleanupListeners();
        btn.dataset.suppressNextClick = 'true';
        data.opts.onLongPressInspect(data.card);
      }
    }, 400);

    const applyDirectTrackTransform = (dx: number, dy: number, deg: number, holoX: number, holoY: number) => {
      btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.08) rotate(${deg.toFixed(1)}deg)`;
      btn.style.setProperty('--holo-x', `${holoX.toFixed(0)}%`);
      btn.style.setProperty('--holo-y', `${holoY.toFixed(0)}%`);
    };

    const onMove = (ev: PointerEvent) => {
      const dxRaw = ev.clientX - startX;
      const dyRaw = ev.clientY - startY;
      const dist = Math.hypot(dxRaw, dyRaw);

      if (!isDragging && dist > 8) {
        window.clearTimeout(longPressTimer);
        if (!data.allowDrag) {
          cleanupListeners();
          return;
        }
        isDragging = true;
        btn.dataset.suppressNextClick = 'true';
        startRect = btn.getBoundingClientRect();
        motionEngine.cancelElement(btn);
        btn.classList.add('m-card--dragging');
        const parentSlot = btn.closest<HTMLElement>('.hand-slot');
        if (parentSlot !== null) parentSlot.style.zIndex = '40';
        soundSynth.playCardLift();
      }

      if (!isDragging || startRect === null) return;

      const now = performance.now();
      const dt = Math.max(6, now - lastMoveTime) / 1000;
      const instantVx = (ev.clientX - lastX) / dt;
      const instantVy = (ev.clientY - lastY) / dt;
      vxPxSec = vxPxSec * 0.55 + instantVx * 0.45;
      vyPxSec = vyPxSec * 0.55 + instantVy * 0.45;
      tilt = Math.max(-16, Math.min(16, tilt * 0.65 + (instantVx / 1000) * 13));

      lastX = ev.clientX;
      lastY = ev.clientY;
      lastMoveTime = now;

      let targetDx = dxRaw;
      let targetDy = dyRaw - 10;

      const drop = data.opts.getValidDropTarget(ev.clientX, ev.clientY);
      if (drop?.laneIndex !== activeLane) {
        clearHighlights();
        activeLane = drop?.laneIndex ?? null;
        if (activeLane !== null) {
          document.querySelector(`[data-testid="lane-${activeLane}"]`)?.classList.add('lane-row--drop-hover');
        }
      }

      // Gentle magnetic pull toward target slot center while keeping finger responsiveness
      if (drop?.targetRect !== null && drop?.targetRect !== undefined) {
        const slotCx = drop.targetRect.left + drop.targetRect.width / 2;
        const slotCy = drop.targetRect.top + drop.targetRect.height / 2;
        const cardCx = startRect.left + startRect.width / 2 + targetDx;
        const cardCy = startRect.top + startRect.height / 2 + targetDy;
        targetDx += (slotCx - cardCx) * 0.32;
        targetDy += (slotCy - cardCy) * 0.32;
      }

      curDx = targetDx;
      curDy = targetDy;
      const holoX = Math.max(10, Math.min(90, 50 + tilt * 2.2));
      const holoY = Math.max(10, Math.min(90, 50 + Math.max(-20, Math.min(20, targetDy * 0.15))));
      applyDirectTrackTransform(curDx, curDy, tilt, holoX, holoY);
    };

    const cleanupListeners = () => {
      window.clearTimeout(longPressTimer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      clearHighlights();
    };

    const resetVisualDrag = () => {
      btn.classList.remove('m-card--dragging');
      const parentSlot = btn.closest<HTMLElement>('.hand-slot');
      if (parentSlot !== null) parentSlot.style.zIndex = '';
    };

    const onUp = (ev: PointerEvent) => {
      const wasDragging = isDragging;
      cleanupListeners();
      if (!wasDragging) return;

      const rested = performance.now() - lastMoveTime > 55;
      const relVx = rested ? 0 : Math.max(-1400, Math.min(1400, vxPxSec));
      const relVy = rested ? 0 : Math.max(-1400, Math.min(1400, vyPxSec));
      const drop = data.opts.getValidDropTarget(ev.clientX, ev.clientY);

      resetVisualDrag();
      if (drop !== null && data.opts.onDropOnLane(data.card.id, drop.laneIndex)) {
        return;
      }

      // Snap-back with velocity-seeded snappy spring
      motionEngine.spring(btn, {
        fromX: curDx,
        fromY: curDy,
        toX: 0,
        toY: 0,
        fromRotate: tilt,
        toRotate: 0,
        fromScale: 1.08,
        toScale: 1,
        velocityX: relVx,
        velocityY: relVy,
        preset: 'snappy',
        priority: ANIM_PRIORITY.HIGH,
      });
    };

    const onCancel = () => {
      const wasDragging = isDragging;
      cleanupListeners();
      if (!wasDragging) return;
      resetVisualDrag();
      motionEngine.spring(btn, {
        fromX: curDx,
        fromY: curDy,
        toX: 0,
        toY: 0,
        fromRotate: tilt,
        toRotate: 0,
        preset: 'snappy',
        priority: ANIM_PRIORITY.HIGH,
      });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });

  btn.addEventListener(
    'click',
    (e) => {
      if (btn.dataset.suppressNextClick === 'true') {
        delete btn.dataset.suppressNextClick;
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true,
  );
}

/** Shared accessible long-press (~400ms) helper for horizontal lanes, Custode target, etc. */
export function attachLongPressExplain(el: HTMLElement, onExplain: () => void): void {
  if (el.dataset.longPressBound === 'true') return;
  el.dataset.longPressBound = 'true';

  el.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button') !== null) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;

    const timer = window.setTimeout(() => {
      if (!moved) {
        cleanup();
        el.dataset.suppressNextClick = 'true';
        onExplain();
      }
    }, 400);

    const onMove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
        moved = true;
        cleanup();
      }
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  });

  el.addEventListener(
    'click',
    (e) => {
      if (el.dataset.suppressNextClick === 'true') {
        delete el.dataset.suppressNextClick;
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true,
  );
}
