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

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'm-card';
  if (compact) {
    btn.classList.add('m-card--compact');
  }
  if (selected) {
    btn.classList.add('m-card--selected');
  }
  if (dualUseSelected) {
    btn.classList.add('m-card--dual-use');
  }
  if (!interactive) {
    btn.disabled = true;
    btn.setAttribute('aria-disabled', 'true');
  }
  if (testId !== undefined) {
    btn.setAttribute('data-testid', testId);
  }

  // Hidden face-down card back
  if (card === null) {
    btn.classList.add('m-card--back');
    btn.setAttribute('data-face-down', 'true');
    btn.setAttribute('aria-label', 'Carta coperta');

    const backWrap = document.createElement('span');
    backWrap.className = 'm-card__back-pattern';
    backWrap.append(createCardBackSvg(compact ? 18 : 26));
    btn.append(backWrap);
    return btn;
  }

  if (card.house !== null) {
    btn.setAttribute('data-house', card.house);
    btn.classList.add(`m-card--${card.house}`);
  }
  if (card.kind === 'black_market') {
    btn.classList.add('m-card--black-market');
  } else if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
    btn.classList.add('m-card--jolly');
    btn.setAttribute('data-jolly', card.kind);
  }
  if (faceDown) {
    btn.setAttribute('data-face-down', 'true');
    btn.classList.add('m-card--owner-facedown');
  }

  btn.setAttribute('aria-label', describeCardItalian(card, faceDown));

  const topRow = document.createElement('span');
  topRow.className = 'm-card__top';

  const valueEl = document.createElement('span');
  valueEl.className = 'm-card__value';
  valueEl.textContent =
    card.kind === 'jolly_eco'
      ? 'E'
      : card.kind === 'jolly_ladro'
        ? 'L'
        : String(card.value);
  topRow.append(valueEl);

  const deployCost = getDeployCost(card);
  if (deployCost > 0) {
    const costEl = document.createElement('span');
    costEl.className = 'm-card__cost';
    costEl.textContent = `${deployCost}V`;
    costEl.title = `Costo schieramento: ${deployCost} Vex`;
    topRow.append(costEl);
  }

  const centerEl = document.createElement('span');
  centerEl.className = 'm-card__center';
  if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
    centerEl.append(createJokerSvg(card.kind, compact ? 16 : 22));
    const badge = document.createElement('span');
    badge.className = 'm-card__badge m-card__badge--jolly';
    badge.textContent = card.kind === 'jolly_eco' ? 'ECO' : 'LADRO';
    centerEl.append(badge);
  } else if (card.house !== null) {
    centerEl.append(createHouseSvg(card.house, compact ? 16 : 22));
    const badge = document.createElement('span');
    badge.className = 'm-card__badge';
    badge.textContent = compact
      ? HOUSE_POWERS[card.house].badge
      : `${HOUSE_LABELS[card.house]} ${HOUSE_POWERS[card.house].badge}`;
    centerEl.append(badge);
  }

  btn.append(topRow, centerEl);

  if (faceDown && showFaceDownBadge) {
    const hiddenTag = document.createElement('span');
    hiddenTag.className = 'm-card__hidden-tag';
    hiddenTag.textContent = 'COPERTA';
    btn.append(hiddenTag);
  }

  return btn;
}
