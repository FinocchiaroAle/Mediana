import type { Card } from '../engine/types.ts';
import { setCardSelectionState, updateCardElement } from './cardComponent.ts';

export interface HandFanCallbacks {
  readonly getCardNode: (card: Card) => HTMLButtonElement;
  readonly onSelectCard: (cardId: string) => void;
  readonly onAttachGestures?: (btn: HTMLButtonElement, card: Card, allowDrag: boolean) => void;
}

/**
 * Single-row horizontal scrollable hand with scroll-snap & edge peek.
 * - Zero wrapping to 2 rows, zero vertical overflow.
 * - Tracks horizontal scroll state so 3D tilt is suppressed while swiping.
 * - Supports in-place selection updates without rebuilding DOM or restarting shine.
 */
export function renderHandFan(options: {
  readonly cards: readonly Card[];
  readonly selectedCardId: string | null;
  readonly dualUseSelectedIds: readonly string[];
  readonly dualUseMode: boolean;
  readonly interactive: boolean;
  readonly containerWidth?: number;
  readonly cardW?: number;
  readonly cardH?: number;
  readonly testIdPrefix?: string;
  readonly callbacks: HandFanCallbacks;
}): HTMLElement {
  const {
    cards,
    selectedCardId,
    dualUseSelectedIds,
    dualUseMode,
    interactive,
    testIdPrefix = 'hand-card-',
    callbacks,
  } = options;

  const fan = document.createElement('div');
  fan.className = 'hand-fan';
  fan.setAttribute('data-testid', 'hand-fan');
  fan.setAttribute('data-card-count', String(cards.length));

  // Track active horizontal scroll so card 3D tilt stays disabled during swipe
  let scrollIdleTimer: number | null = null;
  fan.addEventListener(
    'scroll',
    () => {
      fan.dataset.scrolling = 'true';
      if (scrollIdleTimer !== null) window.clearTimeout(scrollIdleTimer);
      scrollIdleTimer = window.setTimeout(() => {
        delete fan.dataset.scrolling;
        scrollIdleTimer = null;
      }, 140);
    },
    { passive: true },
  );

  for (const card of cards) {
    const isSel = card.id === selectedCardId;
    const isDual = dualUseSelectedIds.includes(card.id);
    const cardInteractive = interactive && !(dualUseMode && isSel);

    const cardEl = callbacks.getCardNode(card);
    updateCardElement(cardEl, {
      card,
      size: 'hand',
      selected: isSel,
      dualUseSelected: isDual,
      interactive: cardInteractive,
      testId: `${testIdPrefix}${card.id}`,
    });

    if (cardInteractive) {
      cardEl.onclick = () => callbacks.onSelectCard(card.id);
    } else {
      cardEl.onclick = null;
    }
    callbacks.onAttachGestures?.(cardEl, card, cardInteractive && !dualUseMode);

    fan.append(cardEl);
  }

  return fan;
}

/**
 * In-place zero-flicker update of selection/dual-use classes & aria-selected
 * for every card currently mounted inside `.hand-fan`.
 */
export function syncHandSelectionInPlace(
  fanEl: HTMLElement | null,
  options: {
    readonly selectedCardId: string | null;
    readonly dualUseSelectedIds: readonly string[];
    readonly dualUseMode: boolean;
    readonly interactive: boolean;
  },
): void {
  if (fanEl === null) return;
  const { selectedCardId, dualUseSelectedIds, dualUseMode, interactive } = options;
  const buttons = fanEl.querySelectorAll<HTMLButtonElement>('.m-card--hand');
  buttons.forEach((btn) => {
    const cid = btn.dataset.cardId;
    if (cid === undefined) return;
    const isSel = cid === selectedCardId;
    const isDual = dualUseSelectedIds.includes(cid);
    const cardInteractive = interactive && !(dualUseMode && isSel);
    setCardSelectionState(btn, {
      selected: isSel,
      dualUseSelected: isDual,
      interactive: cardInteractive,
    });
  });
}
