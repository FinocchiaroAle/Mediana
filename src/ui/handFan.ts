import type { Card } from '../engine/types.ts';
import { updateCardElement } from './cardComponent.ts';

export interface FanSlotGeometry {
  readonly leftPx: number;
  readonly liftPx: number;
  readonly angleDeg: number;
  readonly scale: number;
  readonly zIndex: number;
}

/**
 * Computes exact, zero-clipping fan geometry for 1..8 cards of identical size:
 * - Bounded horizontally inside [edgePad, containerWidth - cardW - edgePad].
 * - Top 16px+ reserved solely for selection lift so no container ever clips a raised card.
 * - Selected card rises smoothly while parting adjacent neighbors symmetrically.
 */
export function computeHandFanGeometry(
  count: number,
  containerWidth: number,
  cardW: number,
  selectedIndex: number | null,
): readonly FanSlotGeometry[] {
  if (count <= 0) return [];
  const safeWidth = Math.max(cardW + 24, containerWidth);
  const edgePad = count >= 6 ? 10 : 8;
  const minLeft = edgePad;
  const maxRight = safeWidth - cardW - edgePad;
  const usableSpan = Math.max(0, maxRight - minLeft);

  const naturalStep = cardW + 8;
  const step = count === 1 ? 0 : Math.min(naturalStep, usableSpan / (count - 1));
  const totalSpan = step * (count - 1);
  const startLeft = (safeWidth - cardW - totalSpan) / 2;

  const mid = (count - 1) / 2;
  const maxAngle = count <= 1 ? 0 : Math.min(5.5, 1.4 + count * 0.55);

  const result: FanSlotGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const offset = i - mid;
    const norm = mid === 0 ? 0 : offset / mid;

    let leftPx = startLeft + i * step;
    // Asymmetric neighbor parting (right neighbor cleared extra for top-left 2-digit corner numerals)
    if (selectedIndex !== null && count >= 3 && i !== selectedIndex) {
      const dist = i - selectedIndex;
      const basePush = count >= 6 ? (dist > 0 ? 18 : -11) : (dist > 0 ? 14 : -12);
      const falloff = Math.max(0.35, 1 - (Math.abs(dist) - 1) * 0.28);
      leftPx += basePush * falloff;
    }
    leftPx = Math.max(4, Math.min(safeWidth - cardW - 4, leftPx));

    const isSelected = selectedIndex === i;
    const arcDrop = Math.round(norm * norm * 3.5);
    const liftPx = isSelected ? -14 : arcDrop;
    const angleDeg = isSelected ? 0 : norm * maxAngle;
    const scale = isSelected ? 1.04 : 1;
    const zIndex = isSelected ? 30 : 10 + i;

    result.push({ leftPx, liftPx, angleDeg, scale, zIndex });
  }

  return result;
}

export interface HandFanCallbacks {
  readonly getCardNode: (card: Card) => HTMLButtonElement;
  readonly onSelectCard: (cardId: string) => void;
  readonly onAttachGestures?: (btn: HTMLButtonElement, card: Card, allowDrag: boolean) => void;
}

export function renderHandFan(options: {
  readonly cards: readonly Card[];
  readonly selectedCardId: string | null;
  readonly dualUseSelectedIds: readonly string[];
  readonly dualUseMode: boolean;
  readonly interactive: boolean;
  readonly containerWidth: number;
  readonly cardW: number;
  readonly cardH: number;
  readonly testIdPrefix?: string;
  readonly callbacks: HandFanCallbacks;
}): HTMLElement {
  const {
    cards,
    selectedCardId,
    dualUseSelectedIds,
    dualUseMode,
    interactive,
    containerWidth,
    cardW,
    cardH,
    testIdPrefix = 'hand-card-',
    callbacks,
  } = options;

  const fan = document.createElement('div');
  fan.className = 'hand-fan';
  fan.setAttribute('data-testid', 'hand-fan');
  fan.style.setProperty('--fan-card-w', `${cardW}px`);
  fan.style.setProperty('--fan-card-h', `${cardH}px`);

  const selIdx =
    selectedCardId !== null ? cards.findIndex((c) => c.id === selectedCardId) : -1;
  const geom = computeHandFanGeometry(
    cards.length,
    containerWidth,
    cardW,
    selIdx >= 0 ? selIdx : null,
  );

  cards.forEach((card, idx) => {
    const g = geom[idx]!;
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

    const slot = document.createElement('div');
    slot.className = 'hand-slot';
    slot.style.left = `${g.leftPx.toFixed(1)}px`;
    slot.style.zIndex = String(g.zIndex);
    slot.style.transform = `translate3d(0, ${g.liftPx.toFixed(1)}px, 0) rotate(${g.angleDeg.toFixed(2)}deg) scale(${g.scale})`;

    slot.append(cardEl);
    fan.append(slot);
  });

  return fan;
}
