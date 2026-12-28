import { getDeployCost } from '../engine/constants.ts';
import type {
  Card,
  House,
  PublicGameView,
  PublicLaneView,
  PublicPlayerInfo,
  RelicId,
} from '../engine/types.ts';

export function hasPublicRelic(player: PublicPlayerInfo, id: RelicId): boolean {
  return player.relics.some((r) => r.id === id);
}

export function isNonJokerCard(card: Card): boolean {
  return card.kind !== 'jolly_eco' && card.kind !== 'jolly_ladro';
}

export function detectVisibleCombos(
  cards: readonly Card[],
  lane: PublicLaneView,
  player: PublicPlayerInfo,
): { readonly total: number; readonly bonuses: readonly number[] } {
  const nonJokers = cards.filter(isNonJokerCard);
  const mult = lane.currentLaw === 'risonanza' ? 2 : 1;
  const bonuses: number[] = [];

  const valCounts = new Map<number, number>();
  const houseCounts = new Map<House, number>();
  for (const c of nonJokers) {
    valCounts.set(c.value, (valCounts.get(c.value) ?? 0) + 1);
    if (c.house !== null) {
      houseCounts.set(c.house, (houseCounts.get(c.house) ?? 0) + 1);
    }
  }

  for (const cnt of valCounts.values()) {
    if (cnt >= 2) {
      bonuses.push((hasPublicRelic(player, 'specchio') ? 7 : 4) * mult);
      break;
    }
  }

  if (nonJokers.length >= 3) {
    const uniq = Array.from(new Set(nonJokers.map((c) => c.value))).sort((a, b) => a - b);
    const bussola = hasPublicRelic(player, 'bussola');
    for (let i = 0; i <= uniq.length - 3; i++) {
      const a = uniq[i];
      const b = uniq[i + 1];
      const c = uniq[i + 2];
      if (a === undefined || b === undefined || c === undefined) {
        continue;
      }
      if (bussola ? b - a <= 2 && c - b <= 2 && c - a <= 3 : b - a === 1 && c - b === 1) {
        bonuses.push(7 * mult);
        break;
      }
    }
  }

  let maxH = 0;
  for (const cnt of houseCounts.values()) {
    if (cnt > maxH) {
      maxH = cnt;
    }
  }
  if (maxH >= 3) {
    bonuses.push(8 * mult);
  } else if (maxH >= 2) {
    bonuses.push(3 * mult);
  }

  let total = 0;
  for (const b of bonuses) {
    total += b;
  }
  return { total, bonuses };
}

export function estimatePublicLaneForce(
  lane: PublicLaneView,
  player: PublicPlayerInfo,
  viewerId: number,
  hiddenGuessNormal = 5.5,
  hiddenGuessInversione = 4.5,
): number {
  const slots = lane.slotsByPlayer[player.id] ?? [];
  if (slots.length === 0) {
    return lane.currentLaw === 'inversione' ? 999 : -999;
  }

  const law = lane.currentLaw;
  const isViewer = player.id === viewerId;
  const knownCards: { readonly card: Card; readonly faceDown: boolean }[] = [];
  let hiddenCount = 0;

  for (const s of slots) {
    if (s.card !== null) {
      knownCards.push({ card: s.card, faceDown: s.faceDown });
    } else {
      hiddenCount += 1;
    }
  }

  let base = 0;
  let houseBonus = 0;
  let relicBonus = 0;

  for (const item of knownCards) {
    const c = item.card;
    base += c.value;
    if (law === 'umili' && isNonJokerCard(c) && c.value >= 1 && c.value <= 4) {
      base += 3;
    }
    if (law !== 'silenzio') {
      if (c.house === 'zenit' && !item.faceDown) {
        houseBonus += 2;
      } else if (c.house === 'notte' && item.faceDown) {
        houseBonus += 3;
      }
    }
    if (item.faceDown && hasPublicRelic(player, 'velo')) {
      relicBonus += 1;
    }
  }

  const corona = player.relics.find((r) => r.id === 'corona');
  if (corona !== undefined && corona.coronaLane === lane.index) {
    relicBonus += 4;
  }

  const { total: comboSum, bonuses: comboBonuses } = detectVisibleCombos(
    knownCards.map((k) => k.card),
    lane,
    player,
  );

  const ecoCount = knownCards.filter((k) => k.card.kind === 'jolly_eco').length;
  let ecoBonus = 0;
  if (ecoCount > 0 && comboBonuses.length > 0) {
    const sorted = comboBonuses.slice().sort((a, b) => b - a);
    const top = sorted[0] ?? 0;
    for (let i = 0; i < ecoCount; i++) {
      ecoBonus += sorted[i] ?? top;
    }
  }

  const hiddenGuess = law === 'inversione' ? hiddenGuessInversione : hiddenGuessNormal;
  const hiddenEstimate = isViewer
    ? 0
    : hiddenCount * (hiddenGuess + (hasPublicRelic(player, 'velo') ? 1 : 0));

  return base + houseBonus + relicBonus + comboSum + ecoBonus + hiddenEstimate;
}

export function getLaneSigilloValue(view: PublicGameView, laneIndex: number): number {
  if (view.ora === view.totalOre) {
    return 2;
  }
  if (view.currentEvent === 'zenit_doro' && view.zenitOroLane === laneIndex) {
    return 2;
  }
  return 1;
}

export function scoreCardSimple(
  card: Card,
  hand: readonly Card[],
  lanes: readonly PublicLaneView[],
  playerVex: number,
): number {
  if (card.kind === 'jolly_eco') {
    return 6.5;
  }
  if (card.kind === 'jolly_ladro') {
    return 5.5;
  }
  const invCount = lanes.filter((l) => l.currentLaw === 'inversione').length;
  const umiliCount = lanes.filter((l) => l.currentLaw === 'umili').length;
  const normalWeight = Math.max(0, lanes.length - invCount) / Math.max(1, lanes.length);
  const invWeight = invCount / Math.max(1, lanes.length);

  let score = card.value * normalWeight + (11 - card.value) * invWeight * 0.85;
  if (card.value <= 4 && umiliCount > 0) {
    score += 2.0 * (umiliCount / lanes.length);
  }
  const cost = getDeployCost(card);
  score -= cost * (playerVex <= 3 ? 1.5 : 0.8);

  for (const h of hand) {
    if (h.id === card.id || !isNonJokerCard(h)) {
      continue;
    }
    if (h.value === card.value) {
      score += 2.2;
    }
    if (h.house !== null && h.house === card.house) {
      score += 1.5;
    }
    if (Math.abs(h.value - card.value) === 1) {
      score += 1.3;
    }
  }
  return score;
}
