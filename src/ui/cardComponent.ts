import { getDeployCost } from '../engine/constants.ts';
import type { Card } from '../engine/types.ts';
import { motionEngine } from '../motion/motionEngine.ts';
import { spring } from '../motion/spring.ts';
import { artForCard, createSundialBackSvg } from './cardArt.ts';
import { HOUSE_LABELS, describeCardItalian } from './i18n.ts';

export type CardVisualSize = 'hand' | 'lane' | 'draft' | 'inspect';

export interface CardElementOptions {
  readonly card: Card | null;
  readonly size?: CardVisualSize;
  readonly faceDown?: boolean;
  readonly selected?: boolean;
  readonly dualUseSelected?: boolean;
  readonly interactive?: boolean;
  readonly dimmed?: boolean;
  readonly testId?: string;
  readonly showFaceDownBadge?: boolean;
}

export interface CardSelectionPatch {
  readonly selected: boolean;
  readonly dualUseSelected?: boolean;
  readonly interactive?: boolean;
  readonly dimmed?: boolean;
}

interface CardMotionState {
  lift: number;
  rx: number;
  ry: number;
  selected: boolean;
  tiltEnabled: boolean;
  size: CardVisualSize;
  cancelSpring: (() => void) | null;
  downX: number;
  downY: number;
  activeTouchId: number | null;
  swipingHoriz: boolean;
}

const cardStateMap = new WeakMap<HTMLButtonElement, CardMotionState>();

function isHandScrolling(btn: HTMLButtonElement): boolean {
  const fan = btn.closest<HTMLElement>('.hand-fan');
  return fan !== null && fan.dataset.scrolling === 'true';
}

function drawCardTransform(btn: HTMLButtonElement, st: CardMotionState): void {
  if (btn.classList.contains('m-card--dragging') || btn.dataset.dealing === 'true') return;
  if (st.lift === 0 && st.rx === 0 && st.ry === 0) {
    btn.style.transform = '';
    return;
  }
  const liftY = -14 * st.lift;
  const sc = 1 + 0.06 * st.lift;
  btn.style.transform = `translate3d(0, ${liftY.toFixed(2)}px, 0) scale(${sc.toFixed(4)}) rotateX(${st.rx.toFixed(2)}deg) rotateY(${st.ry.toFixed(2)}deg)`;
}

function bindCardTilt(btn: HTMLButtonElement): CardMotionState {
  let st = cardStateMap.get(btn);
  if (st !== undefined) return st;

  st = {
    lift: 0,
    rx: 0,
    ry: 0,
    selected: false,
    tiltEnabled: false,
    size: 'hand',
    cancelSpring: null,
    downX: 0,
    downY: 0,
    activeTouchId: null,
    swipingHoriz: false,
  };
  cardStateMap.set(btn, st);

  btn.addEventListener(
    'pointerdown',
    (e: PointerEvent) => {
      const cur = cardStateMap.get(btn);
      if (cur === undefined) return;
      cur.downX = e.clientX;
      cur.downY = e.clientY;
      cur.swipingHoriz = false;
      if (e.pointerType !== 'mouse') {
        cur.activeTouchId = e.pointerId;
      }
    },
    { passive: true },
  );

  btn.addEventListener(
    'pointermove',
    (e: PointerEvent) => {
      const cur = cardStateMap.get(btn);
      if (
        cur === undefined ||
        !cur.tiltEnabled ||
        btn.disabled ||
        btn.classList.contains('m-card--dragging') ||
        btn.dataset.dealing === 'true'
      ) {
        return;
      }

      if (isHandScrolling(btn)) {
        if (cur.rx !== 0 || cur.ry !== 0) {
          cur.rx = 0;
          cur.ry = 0;
          drawCardTransform(btn, cur);
        }
        return;
      }

      if (e.pointerType !== 'mouse') {
        if (cur.activeTouchId !== e.pointerId) return;
        const dx = Math.abs(e.clientX - cur.downX);
        const dy = Math.abs(e.clientY - cur.downY);
        // Horizontal swipe belongs to carousel scroll: disable 3D tilt immediately
        if (cur.swipingHoriz || (dx > 6 && dx >= dy)) {
          cur.swipingHoriz = true;
          if (cur.rx !== 0 || cur.ry !== 0) {
            cur.rx = 0;
            cur.ry = 0;
            drawCardTransform(btn, cur);
          }
          return;
        }
      }

      const r = btn.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      cur.ry = ((e.clientX - r.left) / r.width - 0.5) * 24;
      cur.rx = -((e.clientY - r.top) / r.height - 0.5) * 24;
      drawCardTransform(btn, cur);
    },
    { passive: true },
  );

  const resetTilt = () => {
    const cur = cardStateMap.get(btn);
    if (cur === undefined) return;
    cur.activeTouchId = null;
    cur.swipingHoriz = false;
    if (cur.rx !== 0 || cur.ry !== 0) {
      cur.rx = 0;
      cur.ry = 0;
      drawCardTransform(btn, cur);
    }
  };

  btn.addEventListener('pointerleave', resetTilt, { passive: true });
  btn.addEventListener('pointerup', resetTilt, { passive: true });
  btn.addEventListener('pointercancel', resetTilt, { passive: true });

  return st;
}

let artUidCounter = 0;

/**
 * Lightweight zero-flicker selection updater:
 * toggles ONLY classes, aria-selected, disabled state, and spring transform.
 * Never touches innerHTML, SVG nodes, or .face:after shine animation.
 */
export function setCardSelectionState(
  btn: HTMLButtonElement,
  patch: CardSelectionPatch,
): void {
  const st = bindCardTilt(btn);
  const wasSelected = st.selected;
  st.selected = patch.selected;

  btn.classList.toggle('m-card--selected', patch.selected);
  btn.setAttribute('aria-selected', patch.selected ? 'true' : 'false');

  if (patch.dualUseSelected !== undefined) {
    btn.classList.toggle('m-card--dual-use', patch.dualUseSelected);
  }
  if (patch.dimmed !== undefined) {
    btn.classList.toggle('m-card--dimmed', patch.dimmed);
  }
  if (patch.interactive !== undefined) {
    btn.disabled = !patch.interactive;
    st.tiltEnabled = patch.interactive && btn.dataset.cardId !== undefined && st.size !== 'lane';
    if (!patch.interactive) {
      btn.setAttribute('aria-disabled', 'true');
    } else {
      btn.removeAttribute('aria-disabled');
    }
  }

  if (st.size === 'hand' || st.size === 'draft') {
    if (patch.selected && !wasSelected) {
      st.cancelSpring?.();
      st.cancelSpring = spring(
        (p) => {
          st.lift = p;
          drawCardTransform(btn, st);
        },
        st.lift,
        1,
        300,
        15,
      );
    } else if (!patch.selected && wasSelected) {
      st.cancelSpring?.();
      st.cancelSpring = spring(
        (p) => {
          st.lift = p;
          drawCardTransform(btn, st);
        },
        st.lift,
        0,
        190,
        17,
      );
    }
  }
}

export function createCardElement(options: CardElementOptions): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  updateCardElement(btn, options);
  return btn;
}

export function updateCardElement(btn: HTMLButtonElement, options: CardElementOptions): void {
  const {
    card,
    size = 'hand',
    faceDown = false,
    selected = false,
    dualUseSelected = false,
    interactive = true,
    dimmed = false,
    testId,
    showFaceDownBadge = false,
  } = options;

  const st = bindCardTilt(btn);
  const wasSelected = st.selected;
  st.selected = selected;
  st.size = size;
  st.tiltEnabled = interactive && card !== null && size !== 'lane';

  motionEngine.cancelElement(btn);
  btn.style.visibility = 'visible';
  btn.style.opacity = '';

  // Update classes in-place via classList (never wipes unrelated transient classes)
  btn.classList.add('card', 'm-card');
  btn.classList.toggle('m-card--hand', size === 'hand');
  btn.classList.toggle('m-card--lane', size === 'lane');
  btn.classList.toggle('m-card--draft', size === 'draft');
  btn.classList.toggle('m-card--inspect', size === 'inspect');
  btn.classList.toggle('m-card--selected', selected);
  btn.classList.toggle('m-card--dual-use', dualUseSelected);
  btn.classList.toggle('m-card--dimmed', dimmed);
  btn.setAttribute('aria-selected', selected ? 'true' : 'false');

  btn.disabled = !interactive;
  if (!interactive) {
    btn.setAttribute('aria-disabled', 'true');
  } else {
    btn.removeAttribute('aria-disabled');
  }

  if (testId !== undefined) {
    btn.setAttribute('data-testid', testId);
  }
  if (card !== null) {
    btn.setAttribute('data-card-id', card.id);
  } else {
    btn.removeAttribute('data-card-id');
  }

  // Prototype spring lift on selection toggle (k=300, d=15 on select; drop back with k=190, d=17)
  if (size === 'hand' || size === 'draft') {
    if (selected && !wasSelected) {
      st.cancelSpring?.();
      st.cancelSpring = spring(
        (p) => {
          st.lift = p;
          drawCardTransform(btn, st);
        },
        st.lift,
        1,
        300,
        15,
      );
    } else if (!selected && wasSelected) {
      st.cancelSpring?.();
      st.cancelSpring = spring(
        (p) => {
          st.lift = p;
          drawCardTransform(btn, st);
        },
        st.lift,
        0,
        190,
        17,
      );
    } else {
      st.lift = selected ? 1 : 0;
      drawCardTransform(btn, st);
    }
  } else {
    st.cancelSpring?.();
    st.cancelSpring = null;
    st.lift = 0;
    st.rx = 0;
    st.ry = 0;
    btn.style.transform = '';
  }

  // Compute immutable face signature: if unchanged, preserve existing DOM & SVG (zero flicker / shine never restarts!)
  const deployCost = card !== null ? getDeployCost(card) : 0;
  const faceKey =
    card === null
      ? 'back'
      : `${card.id}|${card.kind}|${card.house ?? ''}|${card.value}|${deployCost}|${faceDown && showFaceDownBadge ? 1 : 0}`;

  if (card === null) {
    btn.classList.add('m-card--back');
    btn.classList.remove('m-card--alba', 'm-card--zenit', 'm-card--tramonto', 'm-card--notte', 'm-card--gold', 'm-card--holo');
    btn.setAttribute('data-face-down', 'true');
    btn.setAttribute('aria-label', 'Carta coperta');
  } else {
    btn.classList.remove('m-card--back');
    btn.classList.toggle('m-card--alba', card.house === 'alba');
    btn.classList.toggle('m-card--zenit', card.house === 'zenit');
    btn.classList.toggle('m-card--tramonto', card.house === 'tramonto');
    btn.classList.toggle('m-card--notte', card.house === 'notte');
    btn.classList.toggle('m-card--gold', card.kind === 'black_market');
    btn.classList.toggle('m-card--holo', card.kind === 'jolly_eco' || card.kind === 'jolly_ladro');

    if (card.house !== null) {
      btn.setAttribute('data-house', card.house);
    } else {
      btn.removeAttribute('data-house');
    }
    if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
      btn.setAttribute('data-jolly', card.kind);
    } else {
      btn.removeAttribute('data-jolly');
    }
    if (faceDown) {
      btn.setAttribute('data-face-down', 'true');
    } else {
      btn.removeAttribute('data-face-down');
    }
    btn.setAttribute('aria-label', describeCardItalian(card, faceDown));
  }

  if (btn.dataset.renderedFaceKey === faceKey && btn.childElementCount > 0) {
    return;
  }
  btn.dataset.renderedFaceKey = faceKey;

  btn.replaceChildren();

  if (card === null) {
    const face = document.createElement('div');
    face.className = 'face face--back';
    face.append(createSundialBackSvg());
    btn.append(face);
    return;
  }

  // Prototype DOM: .face (full-bleed SVG art + shine sweep) + <b> value + <small> house name
  const face = document.createElement('div');
  face.className = 'face';
  const uid = `${card.id}_${++artUidCounter}`;
  face.innerHTML = artForCard(card, uid);
  btn.append(face);

  const valEl = document.createElement('b');
  valEl.className = 'tabular';
  valEl.textContent =
    card.kind === 'jolly_eco' ? 'E' : card.kind === 'jolly_ladro' ? 'L' : String(card.value);
  btn.append(valEl);

  const labelEl = document.createElement('small');
  labelEl.textContent =
    card.kind === 'jolly_eco'
      ? 'Jolly Eco'
      : card.kind === 'jolly_ladro'
        ? 'Jolly Ladro'
        : card.house !== null
          ? HOUSE_LABELS[card.house]
          : '';
  btn.append(labelEl);

  // Top-right cost pill shown only when deploy cost > 0
  if (deployCost > 0) {
    const costEl = document.createElement('span');
    costEl.className = 'm-card__cost tabular';
    costEl.textContent = String(deployCost);
    costEl.setAttribute('aria-label', `Costo ${deployCost} Vex`);
    btn.append(costEl);
  }

  if (faceDown && showFaceDownBadge) {
    const hidden = document.createElement('span');
    hidden.className = 'm-card__facedown-pill';
    hidden.textContent = 'COP';
    btn.append(hidden);
  }
}
