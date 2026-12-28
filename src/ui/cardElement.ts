import { getDeployCost } from '../engine/constants.ts';
import type { Card } from '../engine/types.ts';
import { HOUSE_LABELS, HOUSE_POWERS, describeCardItalian } from './i18n.ts';
import { createCardBackSvg, createHouseSvg, createJokerSvg } from './svg.ts';

export interface CardElementOptions {
  readonly card: Card | null;
  readonly faceDown?: boolean;
  readonly selected?: boolean;
  readonly dualUseSelected?: boolean;
  readonly compact?: boolean;
  readonly interactive?: boolean;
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
    faceDown = false,
    selected = false,
    dualUseSelected = false,
    compact = false,
    interactive = true,
    testId,
    showFaceDownBadge = false,
  } = options;

  btn.className = 'm-card';
  if (compact) btn.classList.add('m-card--compact');
  if (selected) btn.classList.add('m-card--selected');
  if (dualUseSelected) btn.classList.add('m-card--dual-use');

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
    btn.append(createCardBackSvg(compact ? 18 : 26));
    return;
  }

  if (card.house !== null) {
    btn.setAttribute('data-house', card.house);
    btn.classList.add(`m-card--${card.house}`);
  } else {
    btn.removeAttribute('data-house');
  }

  if (card.kind === 'black_market') {
    btn.classList.add('m-card--black-market');
  } else if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
    btn.classList.add('m-card--jolly');
    btn.setAttribute('data-jolly', card.kind);
  }

  if (faceDown) {
    btn.setAttribute('data-face-down', 'true');
  } else {
    btn.removeAttribute('data-face-down');
  }

  btn.setAttribute('aria-label', describeCardItalian(card, faceDown));

  const topRow = document.createElement('span');
  topRow.className = 'm-card__top';

  const valueEl = document.createElement('span');
  valueEl.className = 'm-card__value';
  valueEl.textContent =
    card.kind === 'jolly_eco' ? 'E' : card.kind === 'jolly_ladro' ? 'L' : String(card.value);
  topRow.append(valueEl);

  const deployCost = getDeployCost(card);
  if (deployCost > 0) {
    const costEl = document.createElement('span');
    costEl.className = 'm-card__cost';
    costEl.textContent = `${deployCost}`;
    costEl.setAttribute('aria-label', `Costo ${deployCost} Vex`);
    topRow.append(costEl);
  }

  const centerEl = document.createElement('span');
  centerEl.className = 'm-card__center';
  if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
    centerEl.append(createJokerSvg(card.kind, compact ? 14 : 22));
    const badge = document.createElement('span');
    badge.className = 'm-card__badge';
    badge.textContent = card.kind === 'jolly_eco' ? 'ECO' : 'LADRO';
    centerEl.append(badge);
  } else if (card.house !== null) {
    centerEl.append(createHouseSvg(card.house, compact ? 14 : 20));
    const badge = document.createElement('span');
    badge.className = 'm-card__badge';
    badge.textContent = compact ? HOUSE_POWERS[card.house].short : HOUSE_LABELS[card.house];
    centerEl.append(badge);
  }

  btn.append(topRow, centerEl);

  if (faceDown && showFaceDownBadge) {
    const hiddenTag = document.createElement('span');
    hiddenTag.className = 'm-card__hidden-tag';
    hiddenTag.textContent = 'COPERTA';
    btn.append(hiddenTag);
  }
}
