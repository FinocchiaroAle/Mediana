import type {
  Card,
  ComboScore,
  House,
  LaneState,
  LawId,
  PlayedCard,
  PlayerLaneScore,
  PlayerState,
} from './types.ts';

function hasRelic(player: PlayerState, relicId: string): boolean {
  return player.relics.some((r) => r.id === relicId);
}

function isNonJoker(card: Card): boolean {
  return card.kind !== 'jolly_eco' && card.kind !== 'jolly_ladro';
}

function detectCombos(
  slots: readonly PlayedCard[],
  law: LawId,
  player: PlayerState,
): readonly ComboScore[] {
  const nonJokers = slots.map((s) => s.card).filter(isNonJoker);
  const multiplier = law === 'risonanza' ? 2 : 1;
  const combos: ComboScore[] = [];

  // 1. Coppia: at least 2 cards with identical numeric value (counts once per lane)
  const valueCounts = new Map<number, number>();
  for (const card of nonJokers) {
    valueCounts.set(card.value, (valueCounts.get(card.value) ?? 0) + 1);
  }
  let hasCoppia = false;
  for (const count of valueCounts.values()) {
    if (count >= 2) {
      hasCoppia = true;
      break;
    }
  }
  if (hasCoppia) {
    const base = hasRelic(player, 'specchio') ? 7 : 4;
    combos.push({ name: 'coppia', bonus: base * multiplier });
  }

  // 2. Scala: 3 distinct sorted values consecutive (or max 1 gap of 1 with Bussola)
  if (nonJokers.length >= 3) {
    const uniqueSorted = Array.from(new Set(nonJokers.map((c) => c.value))).sort(
      (a, b) => a - b,
    );
    const hasBussola = hasRelic(player, 'bussola');
    let hasScala = false;
    for (let i = 0; i <= uniqueSorted.length - 3; i++) {
      const a = uniqueSorted[i];
      const b = uniqueSorted[i + 1];
      const c = uniqueSorted[i + 2];
      if (a === undefined || b === undefined || c === undefined) {
        continue;
      }
      if (hasBussola) {
        if (b - a <= 2 && c - b <= 2 && c - a <= 3) {
          hasScala = true;
          break;
        }
      } else if (b - a === 1 && c - b === 1) {
        hasScala = true;
        break;
      }
    }
    if (hasScala) {
      combos.push({ name: 'scala', bonus: 7 * multiplier });
    }
  }

  // 3. Dominio (3 same house, replaces Affinita) / Affinita (2 same house)
  const houseCounts = new Map<House, number>();
  for (const card of nonJokers) {
    if (card.house !== null) {
      houseCounts.set(card.house, (houseCounts.get(card.house) ?? 0) + 1);
    }
  }
  let maxSameHouse = 0;
  for (const count of houseCounts.values()) {
    if (count > maxSameHouse) {
      maxSameHouse = count;
    }
  }
  if (maxSameHouse >= 3) {
    combos.push({ name: 'dominio', bonus: 8 * multiplier });
  } else if (maxSameHouse >= 2) {
    combos.push({ name: 'affinita', bonus: 3 * multiplier });
  }

  return combos;
}

interface PreliminaryPlayerScore {
  readonly playerId: number;
  readonly baseAndUmili: number;
  readonly houseBonus: number;
  readonly albaVex: number;
  readonly relicBonus: number;
  readonly combos: readonly ComboScore[];
  readonly comboTotal: number;
  readonly ecoBonus: number;
  readonly postEcoComboTotal: number;
  readonly ladroCount: number;
  readonly folded: boolean;
}

export function evaluateLaneForce(
  lane: LaneState,
  players: readonly PlayerState[],
): readonly PlayerLaneScore[] {
  const law = lane.currentLaw;
  const prelims: PreliminaryPlayerScore[] = [];

  for (const player of players) {
    const slots = lane.slotsByPlayer[player.id] ?? [];
    if (slots.length === 0) {
      continue;
    }

    const folded = lane.foldedPlayers.includes(player.id);

    // Step 1: Base values + Umili (+3 to cards with value 1..4, not Jokers)
    let baseAndUmili = 0;
    for (const pc of slots) {
      const card = pc.card;
      baseAndUmili += card.value;
      if (law === 'umili' && isNonJoker(card) && card.value >= 1 && card.value <= 4) {
        baseAndUmili += 3;
      }
    }

    // Step 2: House powers (disabled under Silenzio)
    let houseBonus = 0;
    let albaVex = 0;
    if (law !== 'silenzio') {
      for (const pc of slots) {
        const house = pc.card.house;
        if (house === 'alba') {
          albaVex += 1;
        } else if (house === 'zenit' && !pc.faceDown) {
          houseBonus += 2;
        } else if (house === 'notte' && pc.faceDown) {
          houseBonus += 3;
        }
      }
    }

    // Step 3: Player Relics (Velo +1 per own face-down card; Corona +4 on chosen lane)
    let relicBonus = 0;
    if (hasRelic(player, 'velo')) {
      for (const pc of slots) {
        if (pc.faceDown) {
          relicBonus += 1;
        }
      }
    }
    const corona = player.relics.find((r) => r.id === 'corona');
    if (corona !== undefined && corona.coronaLane === lane.index) {
      relicBonus += 4;
    }

    // Step 4: Combos (doubled under Risonanza, modified by Specchio & Bussola)
    const combos = detectCombos(slots, law, player);
    let comboTotal = 0;
    for (const combo of combos) {
      comboTotal += combo.bonus;
    }

    // Step 5a: Jolly Eco (doubles highest combo(s); additive if multiple Ecos on 1 combo)
    let ecoCount = 0;
    let ladroCount = 0;
    for (const pc of slots) {
      if (pc.card.kind === 'jolly_eco') {
        ecoCount += 1;
      } else if (pc.card.kind === 'jolly_ladro') {
        ladroCount += 1;
      }
    }

    let ecoBonus = 0;
    if (ecoCount > 0 && combos.length > 0) {
      const sortedBonuses = combos.map((c) => c.bonus).sort((a, b) => b - a);
      const topBonus = sortedBonuses[0] ?? 0;
      for (let i = 0; i < ecoCount; i++) {
        ecoBonus += sortedBonuses[i] ?? topBonus;
      }
    }

    prelims.push({
      playerId: player.id,
      baseAndUmili,
      houseBonus,
      albaVex,
      relicBonus,
      combos,
      comboTotal,
      ecoBonus,
      postEcoComboTotal: comboTotal + ecoBonus,
      ladroCount,
      folded,
    });
  }

  // Step 5b: Jolly Ladro (copies highest non-folded opponent combo bonus post-Eco)
  return prelims.map((p) => {
    let ladroBonus = 0;
    if (p.ladroCount > 0) {
      let maxOppCombo = 0;
      for (const other of prelims) {
        if (other.playerId !== p.playerId && !other.folded) {
          if (other.postEcoComboTotal > maxOppCombo) {
            maxOppCombo = other.postEcoComboTotal;
          }
        }
      }
      ladroBonus = p.ladroCount * maxOppCombo;
    }
    const jokerBonus = p.ecoBonus + ladroBonus;
    const totalForce =
      p.baseAndUmili + p.houseBonus + p.relicBonus + p.comboTotal + jokerBonus;

    return {
      playerId: p.playerId,
      baseAndUmili: p.baseAndUmili,
      houseBonus: p.houseBonus,
      albaVex: p.albaVex,
      relicBonus: p.relicBonus,
      combos: p.combos,
      comboTotal: p.comboTotal,
      ecoBonus: p.ecoBonus,
      ladroBonus,
      jokerBonus,
      totalForce,
      folded: p.folded,
      tramontoReturned: 0,
    };
  });
}

export function rankNonFoldedContenders(
  scores: readonly PlayerLaneScore[],
  law: LawId,
): readonly (readonly number[])[] {
  const active = scores.filter((s) => !s.folded);
  if (active.length === 0) {
    return [];
  }
  const sorted = active.slice().sort((a, b) => {
    if (law === 'inversione') {
      return a.totalForce - b.totalForce;
    }
    return b.totalForce - a.totalForce;
  });

  const groups: number[][] = [];
  let currentForce: number | null = null;
  for (const score of sorted) {
    if (currentForce === null || score.totalForce !== currentForce) {
      groups.push([score.playerId]);
      currentForce = score.totalForce;
    } else {
      const lastGroup = groups[groups.length - 1];
      if (lastGroup !== undefined) {
        lastGroup.push(score.playerId);
      }
    }
  }
  return groups;
}
