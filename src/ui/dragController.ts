import { soundSynth } from '../audio/synth.ts';
import type { Card } from '../engine/types.ts';
import { createCardElement } from './cardElement.ts';

export interface DragHandlerOptions {
  readonly fxOverlay: HTMLElement;
  readonly getHoveredLane: (clientX: number, clientY: number) => number | null;
  readonly onDropOnLane: (cardId: string, laneIndex: number) => boolean;
  readonly onLongPressInspect: (card: Card) => void;
}

export function attachCardGestures(
  btn: HTMLButtonElement,
  card: Card,
  allowDrag: boolean,
  opts: DragHandlerOptions,
): void {
  // Replace listener safely via marker property on persistent node
  const marker = '__meridianaDragAttached';
  const typedBtn = btn as HTMLButtonElement & {
    [marker]?: {
      card: Card;
      allowDrag: boolean;
      opts: DragHandlerOptions;
    };
  };
  typedBtn[marker] = { card, allowDrag, opts };
  if (btn.dataset.gestureBound === 'true') {
    return;
  }
  btn.dataset.gestureBound = 'true';

  btn.addEventListener('pointerdown', (e: PointerEvent) => {
    const cur = typedBtn[marker];
    if (cur === undefined || btn.disabled) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const startX = e.clientX;
    const startY = e.clientY;
    let lastX = startX;
    let lastTime = performance.now();
    let tilt = 0;
    let isDragging = false;
    let ghost: HTMLElement | null = null;
    let rafId = 0;
    let curX = startX;
    let curY = startY;
    let activeDropLane: number | null = null;

    const clearHighlights = () => {
      document.querySelectorAll('.lane-pod--drop-hover').forEach((el) => {
        el.classList.remove('lane-pod--drop-hover');
      });
    };

    const longPressTimer = window.setTimeout(() => {
      if (!isDragging) {
        cleanup();
        btn.dataset.suppressNextClick = 'true';
        cur.opts.onLongPressInspect(cur.card);
      }
    }, 400);

    const updateGhost = () => {
      rafId = 0;
      if (ghost !== null) {
        ghost.style.transform = `translate3d(${(curX - ghost.offsetWidth / 2).toFixed(1)}px, ${(curY - ghost.offsetHeight / 2 - 14).toFixed(1)}px, 0) scale(1.12) rotate(${tilt.toFixed(1)}deg)`;
      }
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const dist = Math.hypot(dx, dy);

      if (!isDragging && dist > 10) {
        window.clearTimeout(longPressTimer);
        if (!cur.allowDrag) {
          cleanup();
          return;
        }
        isDragging = true;
        btn.dataset.suppressNextClick = 'true';
        soundSynth.playCardLift();
        const rect = btn.getBoundingClientRect();
        ghost = createCardElement({ card: cur.card, interactive: false });
        ghost.classList.add('card-dragging');
        ghost.style.left = '0px';
        ghost.style.top = '0px';
        ghost.style.width = `${Math.max(64, rect.width)}px`;
        cur.opts.fxOverlay.append(ghost);
        btn.style.opacity = '0.22';
      }

      if (isDragging) {
        const now = performance.now();
        const dt = Math.max(8, now - lastTime);
        const vx = (ev.clientX - lastX) / dt; // px/ms
        tilt = Math.max(-18, Math.min(18, tilt * 0.65 + vx * 14));
        lastX = ev.clientX;
        lastTime = now;
        curX = ev.clientX;
        curY = ev.clientY;
        if (rafId === 0) rafId = requestAnimationFrame(updateGhost);

        const hovered = cur.opts.getHoveredLane(ev.clientX, ev.clientY);
        if (hovered !== activeDropLane) {
          clearHighlights();
          activeDropLane = hovered;
          if (hovered !== null) {
            document
              .querySelector(`[data-testid="lane-${hovered}"]`)
              ?.classList.add('lane-pod--drop-hover');
          }
        }
      }
    };

    const cleanup = () => {
      window.clearTimeout(longPressTimer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (rafId !== 0) cancelAnimationFrame(rafId);
      clearHighlights();
      btn.style.opacity = '';
      ghost?.remove();
      ghost = null;
    };

    const onUp = (ev: PointerEvent) => {
      const wasDragging = isDragging;
      cleanup();
      if (wasDragging) {
        const laneIdx = cur.opts.getHoveredLane(ev.clientX, ev.clientY);
        if (laneIdx !== null) {
          cur.opts.onDropOnLane(cur.card.id, laneIdx);
        }
      }
    };

    const onCancel = () => {
      cleanup();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });

  // Suppress synthetic click immediately following a drag or long-press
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
