import { getDeployCost } from '../engine/constants.ts';
import type { Card } from '../engine/types.ts';
import { motionEngine } from '../motion/motionEngine.ts';
import { createCardCenterArtSvg, createSundialBackSvg } from './cardArt.ts';
import { HOUSE_LABELS, HOUSE_POWERS, describeCardItalian } from './i18n.ts';
import { createHouseGlyphSvg } from './icons.ts';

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

  btn.className = `m-card m-card--${size}`;
  motionEngine.cancelElement(btn);
  btn.style.transform = '';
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

  btn.replaceChildren();

  if (card === null) {
    btn.classList.add('m-card--back');
    btn.setAttribute('data-face-down', 'true');
    btn.setAttribute('aria-label', 'Carta coperta');
    btn.append(createSundialBackSvg());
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

  // Top-left corner stack: huge numeral (>= 30% card height) + uniform house glyph directly beneath
  const corner = document.createElement('span');
  corner.className = 'm-card__corner';

  const valEl = document.createElement('span');
  valEl.className = 'm-card__val tabular';
  valEl.textContent =
    card.kind === 'jolly_eco' ? 'E' : card.kind === 'jolly_ladro' ? 'L' : String(card.value);
  corner.append(valEl);

  const glyphKind =
    card.kind === 'jolly_eco' || card.kind === 'jolly_ladro' ? card.kind : card.house;
  if (glyphKind !== null) {
    const glyphSize = size === 'lane' ? 12 : size === 'inspect' ? 18 : 14;
    const glyphEl = document.createElement('span');
    glyphEl.className = 'm-card__glyph';
    glyphEl.append(createHouseGlyphSvg(glyphKind, glyphSize));
    corner.append(glyphEl);
  }

  btn.append(corner);

  // Top-right cost token (distinct circular badge, shown only when deploy cost > 0)
  const deployCost = getDeployCost(card);
  if (deployCost > 0) {
    const costEl = document.createElement('span');
    costEl.className = 'm-card__cost tabular';
    costEl.textContent = String(deployCost);
    costEl.setAttribute('aria-label', `Costo ${deployCost} Vex`);
    btn.append(costEl);
  }

  // Center progressive geometric illustration
  const artWrap = document.createElement('span');
  artWrap.className = 'm-card__art';
  artWrap.append(createCardCenterArtSvg(card));
  btn.append(artWrap);

  // High-contrast label only on Jolly, Draft, or Inspect cards (never cramped/clipped at bottom of lane/hand cards)
  if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
    const tag = document.createElement('span');
    tag.className = 'm-card__tag';
    tag.textContent = card.kind === 'jolly_eco' ? 'ECO' : 'LADRO';
    btn.append(tag);
  } else if ((size === 'draft' || size === 'inspect') && card.house !== null) {
    const tag = document.createElement('span');
    tag.className = 'm-card__tag';
    tag.textContent = size === 'inspect' ? `${HOUSE_LABELS[card.house]} · ${HOUSE_POWERS[card.house].short}` : HOUSE_LABELS[card.house];
    btn.append(tag);
  }

  if (faceDown && showFaceDownBadge) {
    const hidden = document.createElement('span');
    hidden.className = 'm-card__facedown-pill';
    hidden.textContent = 'COP';
    btn.append(hidden);
  }
}
