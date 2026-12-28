import type { Card } from '../engine/types.ts';
import { updateCardElement } from './cardComponent.ts';

export interface HandFanCallbacks {
  readonly getCardNode: (card: Card) => HTMLButtonElement;
  readonly onSelectCard: (cardId: string) => void;
  readonly onAttachGestures?: (btn: HTMLButtonElement, card: Card, allowDrag: boolean) => void;
}

/**
 * Straight 4-column grid hand matching docs/meridiana-prototipo.html (#hand).
 * Zero arc, zero rotation, wraps cleanly to row 2 for 5–8 cards (max 4 per row).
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
  fan.className = cards.length > 4 ? 'hand-fan hand-fan--two-rows' : 'hand-fan';
  fan.setAttribute('data-testid', 'hand-fan');
  fan.setAttribute('data-card-count', String(cards.length));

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
