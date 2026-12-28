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

interface CardMotionState {
  lift: number;
  rx: number;
  ry: number;
  selected: boolean;
  tiltEnabled: boolean;
  cancelSpring: (() => void) | null;
}

const cardStateMap = new WeakMap<HTMLButtonElement, CardMotionState>();

function drawCardTransform(btn: HTMLButtonElement, st: CardMotionState): void {
  if (btn.classList.contains('m-card--dragging')) return;
  if (st.lift === 0 && st.rx === 0 && st.ry === 0) {
    btn.style.transform = '';
    return;
  }
  btn.style.transform = `translateY(${(-16 * st.lift).toFixed(2)}px) scale(${(1 + 0.08 * st.lift).toFixed(4)}) rotateX(${st.rx.toFixed(2)}deg) rotateY(${st.ry.toFixed(2)}deg)`;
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
    cancelSpring: null,
  };
  cardStateMap.set(btn, st);

  btn.addEventListener('pointermove', (e: PointerEvent) => {
    const cur = cardStateMap.get(btn);
    if (cur === undefined || !cur.tiltEnabled || btn.disabled || btn.classList.contains('m-card--dragging')) {
      return;
    }
    const r = btn.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    cur.ry = ((e.clientX - r.left) / r.width - 0.5) * 24;
    cur.rx = -((e.clientY - r.top) / r.height - 0.5) * 24;
    drawCardTransform(btn, cur);
  });

  btn.addEventListener('pointerleave', () => {
    const cur = cardStateMap.get(btn);
    if (cur === undefined) return;
    cur.rx = 0;
    cur.ry = 0;
    drawCardTransform(btn, cur);
  });

  return st;
}

let artUidCounter = 0;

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
  st.tiltEnabled = interactive && card !== null && size !== 'lane';

  btn.className = `card m-card m-card--${size}`;
  motionEngine.cancelElement(btn);
  btn.style.visibility = 'visible';
  btn.style.opacity = '';
  if (selected) btn.classList.add('m-card--selected');
  if (dualUseSelected) btn.classList.add('m-card--dual-use');
  if (dimmed) btn.classList.add('m-card--dimmed');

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

  btn.replaceChildren();

  if (card === null) {
    btn.classList.add('m-card--back');
    btn.setAttribute('data-face-down', 'true');
    btn.setAttribute('aria-label', 'Carta coperta');
    const face = document.createElement('div');
    face.className = 'face face--back';
    face.append(createSundialBackSvg());
    btn.append(face);
    return;
  }

  if (card.house !== null) {
    btn.setAttribute('data-house', card.house);
    btn.classList.add(`m-card--${card.house}`);
  } else {
    btn.removeAttribute('data-house');
  }

  if (card.kind === 'black_market') {
    btn.classList.add('m-card--gold');
  } else if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
    btn.classList.add('m-card--holo');
    btn.setAttribute('data-jolly', card.kind);
  }

  if (faceDown) {
    btn.setAttribute('data-face-down', 'true');
  } else {
    btn.removeAttribute('data-face-down');
  }

  btn.setAttribute('aria-label', describeCardItalian(card, faceDown));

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
  const deployCost = getDeployCost(card);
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
