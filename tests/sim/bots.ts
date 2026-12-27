import { getDeployCost } from '../../src/engine/constants.ts';
import type {
  Card,
  GameAction,
  House,
  PublicGameView,
  PublicLaneView,
  PublicPlayerInfo,
  RelicId,
} from '../../src/engine/types.ts';

export type SimBot = (view: PublicGameView, rng: () => number) => GameAction;

export function randomBot(view: PublicGameView, rng: () => number): GameAction {
  const actions = view.legalActions;
  if (actions.length === 0) {
    throw new Error(`randomBot called with 0 legalActions in phase ${view.phase}`);
  }
  const idx = Math.floor(rng() * actions.length);
  const picked = actions[idx] ?? actions[0];
  if (picked === undefined) {
    throw new Error('Failed to pick legal action');
  }
  return picked;
}

function hasRelic(player: PublicPlayerInfo, id: RelicId): boolean {
  return player.relics.some((r) => r.id === id);
}

function estimateVisibleLaneForce(
  lane: PublicLaneView,
  player: PublicPlayerInfo,
  viewerId: number,
  hiddenGuessNormal: number,
  hiddenGuessInversione: number,
): number {
  const slots = lane.slotsByPlayer[player.id] ?? [];
  if (slots.length === 0) {
    return lane.currentLaw === 'inversione' ? 999 : -999;
  }

  const law = lane.currentLaw;
  const isViewer = player.id === viewerId;
  const knownCards: { card: Card; faceDown: boolean }[] = [];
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
    if (law === 'umili' && c.kind !== 'jolly_eco' && c.kind !== 'jolly_ladro' && c.value <= 4) {
      base += 3;
    }
    if (law !== 'silenzio') {
      if (c.house === 'zenit' && !item.faceDown) {
        houseBonus += 2;
      } else if (c.house === 'notte' && item.faceDown) {
        houseBonus += 3;
      }
    }
    if (item.faceDown && hasRelic(player, 'velo')) {
      relicBonus += 1;
    }
  }

  const corona = player.relics.find((r) => r.id === 'corona');
  if (corona !== undefined && corona.coronaLane === lane.index) {
    relicBonus += 4;
  }

  // Known combos
  const nonJokers = knownCards
    .map((k) => k.card)
    .filter((c) => c.kind !== 'jolly_eco' && c.kind !== 'jolly_ladro');
  const mult = law === 'risonanza' ? 2 : 1;
  const comboBonuses: number[] = [];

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
      comboBonuses.push((hasRelic(player, 'specchio') ? 7 : 4) * mult);
      break;
    }
  }
  if (nonJokers.length >= 3) {
    const uniq = Array.from(new Set(nonJokers.map((c) => c.value))).sort((a, b) => a - b);
    const bussola = hasRelic(player, 'bussola');
    for (let i = 0; i <= uniq.length - 3; i++) {
      const a = uniq[i];
      const b = uniq[i + 1];
      const c = uniq[i + 2];
      if (a === undefined || b === undefined || c === undefined) {
        continue;
      }
      if (bussola ? b - a <= 2 && c - b <= 2 && c - a <= 3 : b - a === 1 && c - b === 1) {
        comboBonuses.push(7 * mult);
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
    comboBonuses.push(8 * mult);
  } else if (maxH >= 2) {
    comboBonuses.push(3 * mult);
  }

  let comboSum = 0;
  for (const b of comboBonuses) {
    comboSum += b;
  }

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
    : hiddenCount * (hiddenGuess + (hasRelic(player, 'velo') ? 1 : 0));

  return base + houseBonus + relicBonus + comboSum + ecoBonus + hiddenEstimate;
}

function scoreCardUtility(
  card: Card,
  hand: readonly Card[],
  lanes: readonly PublicLaneView[],
  playerVex: number,
  ora: number,
  totalOre: number,
): number {
  let score = 0;
  const invCount = lanes.filter((l) => l.currentLaw === 'inversione').length;
  const umiliCount = lanes.filter((l) => l.currentLaw === 'umili').length;
  const risonanzaCount = lanes.filter((l) => l.currentLaw === 'risonanza').length;

  const normalWeight = Math.max(0, lanes.length - invCount) / lanes.length;
  const invWeight = invCount / lanes.length;

  if (card.kind === 'jolly_eco') {
    score += 7 + risonanzaCount * 2;
  } else if (card.kind === 'jolly_ladro') {
    score += 6 + risonanzaCount * 2;
  } else {
    score += card.value * normalWeight + (11 - card.value) * invWeight * 0.9;
    if (card.value <= 4 && umiliCount > 0) {
      score += 2.2 * (umiliCount / lanes.length);
    }
    const cost = getDeployCost(card);
    const vexPenalty = playerVex <= 3 && ora < totalOre ? 1.6 : 0.85;
    score -= cost * vexPenalty;
    if (card.house === 'alba') {
      score += 1.2;
    } else if (card.house === 'zenit') {
      score += 1.4;
    } else if (card.house === 'tramonto') {
      score += 1.1;
    } else if (card.house === 'notte') {
      score += 1.3;
    }
  }

  // Synergy with current hand
  for (const h of hand) {
    if (h.id === card.id || h.kind === 'jolly_eco' || h.kind === 'jolly_ladro') {
      continue;
    }
    if (h.value === card.value) {
      score += 2.5 + risonanzaCount * 0.8;
    }
    if (h.house !== null && h.house === card.house) {
      score += 1.8 + risonanzaCount * 0.6;
    }
    if (Math.abs(h.value - card.value) === 1) {
      score += 1.6;
    }
  }

  return score;
}

function scoreLaneEdge(
  view: PublicGameView,
  lane: PublicLaneView,
  viewer: PublicPlayerInfo,
): number {
  const law = lane.currentLaw;
  const ownForce = estimateVisibleLaneForce(lane, viewer, viewer.id, 5.5, 4.5);

  if (view.mode === 'solitaire') {
    const target = lane.custodeTarget ?? 8;
    if (law === 'inversione') {
      return target - 2 - ownForce;
    }
    return ownForce - (target + 2);
  }

  let bestOpp = law === 'inversione' ? 999 : -999;
  for (const opp of view.players) {
    if (opp.id === viewer.id || lane.foldedPlayers.includes(opp.id)) {
      continue;
    }
    if ((lane.slotsByPlayer[opp.id]?.length ?? 0) === 0) {
      continue;
    }
    const est = estimateVisibleLaneForce(lane, opp, viewer.id, 5.0, 4.5);
    if (law === 'inversione') {
      if (est < bestOpp) {
        bestOpp = est;
      }
    } else if (est > bestOpp) {
      bestOpp = est;
    }
  }

  if (bestOpp === 999 || bestOpp === -999) {
    return 10;
  }
  return law === 'inversione' ? bestOpp - ownForce : ownForce - bestOpp;
}

function scoreRelic(view: PublicGameView, relicId: RelicId, coronaLane?: number): number {
  const remainingOre = view.totalOre - view.ora + 1;
  switch (relicId) {
    case 'clessidra':
      return remainingOre * 2.2;
    case 'specchio':
      return 6.5;
    case 'bussola':
      return 5.2;
    case 'fiche_doro':
      return view.mode === 'solitaire' ? 5.5 : 4.8;
    case 'corona': {
      const lane = coronaLane !== undefined ? view.lanes[coronaLane] : undefined;
      if (lane === undefined) {
        return 4.0;
      }
      if (lane.currentLaw === 'inversione' || lane.nextLaw === 'inversione') {
        return 1.0;
      }
      return 5.4 + (view.zenitOroLane === coronaLane ? 1.5 : 0);
    }
    case 'velo':
      return 4.4;
    case 'scambio':
      return 3.8;
    case 'lanterna':
      return 2.8;
  }
}

function evaluateBoardWithDeploy(
  view: PublicGameView,
  viewer: PublicPlayerInfo,
  laneIndex: number,
  card: Card,
  faceDown: boolean,
  dualUseCount: number,
): number {
  const lane = view.lanes[laneIndex];
  if (lane === undefined) {
    return -999;
  }
  const existingSlots = lane.slotsByPlayer[viewer.id] ?? [];
  const simulatedLane: PublicLaneView = {
    ...lane,
    slotsByPlayer: {
      ...lane.slotsByPlayer,
      [viewer.id]: [
        ...existingSlots,
        {
          ownerId: viewer.id,
          faceDown,
          peekedByViewer: true,
          card,
        },
      ],
    },
  };

  const beforeEdge =
    existingSlots.length === 0 ? -8 : scoreLaneEdge(view, lane, viewer);
  const afterEdge = scoreLaneEdge(view, simulatedLane, viewer);
  const sigilloWorth =
    view.ora === view.totalOre ||
    (view.currentEvent === 'zenit_doro' && view.zenitOroLane === laneIndex)
      ? 2.0
      : 1.0;

  let score = 0;

  // Lane swing & winning threshold bonus (diminishing returns once comfortably ahead)
  const cappedBefore = Math.min(beforeEdge, 6);
  const cappedAfter = Math.min(afterEdge, 6);
  const edgeGain = cappedAfter - cappedBefore;
  score += edgeGain * 1.1;
  if (beforeEdge <= 0 && afterEdge > 0) {
    score += 8.0 * sigilloWorth;
  } else if (beforeEdge > 0 && beforeEdge < 4 && afterEdge >= 4) {
    score += 3.5 * sigilloWorth;
  } else if (beforeEdge >= 6) {
    score -= 3.5;
  }

  // Raddoppio protection
  if (lane.raddoppio !== null && lane.raddoppio.ownerId === viewer.id && existingSlots.length === 0) {
    score += lane.raddoppio.amount * 1.3;
  }

  // Solitaire target awareness
  if (view.mode === 'solitaire') {
    const target = lane.custodeTarget ?? 8;
    const afterForce = estimateVisibleLaneForce(simulatedLane, viewer, viewer.id, 5.5, 4.5);
    const isInv = lane.currentLaw === 'inversione';
    const beatsMean = isInv ? afterForce < target - 2 : afterForce > target + 2;
    const beatsMax = isInv ? afterForce < target - 4 : afterForce > target + 4;
    if (beatsMax) {
      score += 6.0 * sigilloWorth;
    } else if (beatsMean) {
      score += 3.5 * sigilloWorth;
    } else if (isInv ? afterForce >= target : afterForce <= target) {
      score -= 4.0;
    }
  } else {
    // Recompute edge for house/tramonto checks below
    const afterEdge = scoreLaneEdge(view, simulatedLane, viewer);
    if (lane.currentLaw !== 'silenzio') {
      if (card.house === 'alba') {
        score += 1.3;
      } else if (card.house === 'tramonto' && afterEdge <= 0) {
        score += 1.5;
      }
    }
  }

  // House reveal utility for solitaire
  if (view.mode === 'solitaire' && lane.currentLaw !== 'silenzio') {
    if (card.house === 'alba') {
      score += 1.3;
    } else if (card.house === 'tramonto') {
      score += 1.1;
    }
  }

  // Inversione safeguard: avoid wasting strong high cards or playing into inversione badly
  if (lane.currentLaw === 'inversione' && card.value >= 7) {
    score -= 8.0;
  }

  // Cost & dual-use penalty
  const cost = getDeployCost(card);
  const chipsPaid = Math.max(0, cost - dualUseCount);
  const chipWeight = view.ora === view.totalOre ? 0.5 : 1.15;
  score -= chipsPaid * chipWeight;
  score -= dualUseCount * 2.2;

  // Slightly prefer saving cards for next Ora only if hand is small
  if (view.ora < view.totalOre && viewer.handCount <= 2) {
    score -= 0.75;
  }

  // In 3p/4p, focus on lanes with fewer opponents or higher Sigillo payoff
  if (view.mode === '3p' || view.mode === '4p') {
    const oppCount = view.players.filter(
      (p) => p.id !== viewer.id && (lane.slotsByPlayer[p.id]?.length ?? 0) > 0,
    ).length;
    if (oppCount === 0 && existingSlots.length === 0) {
      score += 1.5 * sigilloWorth;
    }
  }

  return score;
}

export function planningBot(view: PublicGameView, _rng: () => number): GameAction {
  const actions = view.legalActions;
  if (actions.length === 0) {
    throw new Error(`planningBot called with 0 legalActions in phase ${view.phase}`);
  }
  const viewer = view.players.find((p) => p.id === view.viewerId);
  if (viewer === undefined) {
    return actions[0]!;
  }

  switch (view.phase) {
    case 'relic_draft': {
      let best = actions[0]!;
      let bestScore = -Infinity;
      for (const a of actions) {
        if (a.type !== 'PICK_RELIC') {
          continue;
        }
        const s = scoreRelic(view, a.relicId, a.coronaLane);
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'draft': {
      let best = actions[0]!;
      let bestScore = -Infinity;
      for (const a of actions) {
        if (a.type !== 'DRAFT_PICK') {
          continue;
        }
        const card = view.draftMarket.find((c) => c.id === a.cardId);
        if (card === undefined) {
          continue;
        }
        const s = scoreCardUtility(
          card,
          view.viewerHand,
          view.lanes,
          viewer.vex,
          view.ora,
          view.totalOre,
        );
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'discard_excess': {
      let best = actions[0]!;
      let bestKeepScore = -Infinity;
      for (const a of actions) {
        if (a.type !== 'DISCARD_EXCESS') {
          continue;
        }
        const dropSet = new Set(a.cardIds);
        const kept = view.viewerHand.filter((c) => !dropSet.has(c.id));
        let keepScore = 0;
        for (const c of kept) {
          keepScore += scoreCardUtility(
            c,
            kept,
            view.lanes,
            viewer.vex,
            view.ora,
            view.totalOre,
          );
        }
        if (keepScore > bestKeepScore) {
          bestKeepScore = keepScore;
          best = a;
        }
      }
      return best;
    }

    case 'mercato_nero': {
      let best = actions[0]!;
      let bestScore = 0; // pass = 0
      for (const a of actions) {
        if (a.type !== 'BUY_BLACK_MARKET' || a.cardId === null) {
          continue;
        }
        const card = view.blackMarketOffers.find((c) => c.id === a.cardId);
        if (card === undefined) {
          continue;
        }
        const leftoverVex = viewer.vex - card.marketCost;
        if (leftoverVex < 1 && view.ora < view.totalOre - 1) {
          continue;
        }
        let s = 0;
        const nonInvLanes = view.lanes.filter((l) => l.currentLaw !== 'inversione').length;
        if (card.kind === 'black_market') {
          s = (card.value - 5) * (nonInvLanes / view.laneCount) - card.marketCost * 0.45;
          for (const h of view.viewerHand) {
            if (h.house === card.house || Math.abs(h.value - card.value) === 1) {
              s += 2.2;
            }
          }
        } else if (card.kind === 'jolly_eco') {
          const hasComboPotential =
            view.viewerHand.length >= 2 &&
            view.viewerHand.some((aCard, i) =>
              view.viewerHand.some(
                (bCard, j) =>
                  i !== j &&
                  (aCard.value === bCard.value || aCard.house === bCard.house),
              ),
            );
          s = (hasComboPotential ? 6.8 : 1.5) - card.marketCost * 0.45;
        } else if (card.kind === 'jolly_ladro') {
          s = view.mode === 'solitaire' ? -10 : 5.4 - card.marketCost * 0.45;
        }
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'schieramento': {
      // Peek first with Lanterna if available on a contested lane
      const lanterna = actions.find((a) => {
        if (a.type !== 'USE_LANTERNA') {
          return false;
        }
        const lane = view.lanes[a.laneIndex];
        return lane !== undefined && (lane.slotsByPlayer[viewer.id]?.length ?? 0) >= 1;
      });
      if (lanterna !== undefined) {
        return lanterna;
      }

      let best = actions.find((a) => a.type === 'PASS_SCHIERAMENTO') ?? actions[0]!;
      let bestScore = 0.25; // slight threshold so clearly bad deploys pass

      for (const a of actions) {
        if (a.type === 'USE_SCAMBIO') {
          const lane = view.lanes[a.laneIndex];
          if (lane === undefined) {
            continue;
          }
          const ownVal =
            (lane.slotsByPlayer[viewer.id] ?? []).find((s) => s.card?.id === a.ownCardId)
              ?.card?.value ?? 0;
          const oppVal =
            (lane.slotsByPlayer[a.targetPlayerId] ?? []).find(
              (s) => s.card?.id === a.targetCardId,
            )?.card?.value ?? 0;
          const rawDiff = oppVal - ownVal;
          const swing = lane.currentLaw === 'inversione' ? -rawDiff : rawDiff;
          if (swing >= 3 && swing * 1.4 > bestScore) {
            bestScore = swing * 1.4;
            best = a;
          }
          continue;
        }

        if (a.type !== 'DEPLOY_CARD') {
          continue;
        }
        const card = view.viewerHand.find((c) => c.id === a.cardId);
        if (card === undefined) {
          continue;
        }
        const s = evaluateBoardWithDeploy(
          view,
          viewer,
          a.laneIndex,
          card,
          a.faceDown,
          a.dualUseDiscardIds.length,
        );
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'scommesse': {
      const lanterna = actions.find((a) => {
        if (a.type !== 'USE_LANTERNA') {
          return false;
        }
        const lane = view.lanes[a.laneIndex];
        return lane !== undefined && (lane.slotsByPlayer[viewer.id]?.length ?? 0) >= 1;
      });
      if (lanterna !== undefined) {
        return lanterna;
      }

      if (view.bettingSubPhase === 'outer') {
        let best = actions.find((a) => a.type === 'BET_PASS') ?? actions[0]!;
        let bestScore = 0;

        for (const a of actions) {
          if (a.type !== 'BET_OPEN') {
            continue;
          }
          const lane = view.lanes[a.laneIndex];
          if (lane === undefined) {
            continue;
          }
          const edge = scoreLaneEdge(view, lane, viewer);
          const effectiveBet = a.allIn ? viewer.vex + a.dualUseDiscardIds.length : a.amount;
          const duPenalty = a.dualUseDiscardIds.length * 2.2;

          let s = -999;
          if (view.mode === 'solitaire') {
            const target = lane.custodeTarget ?? 8;
            const ownF = estimateVisibleLaneForce(lane, viewer, viewer.id, 5.5, 4.5);
            const isInv = lane.currentLaw === 'inversione';
            const guaranteed = isInv ? ownF < target - 4 : ownF > target + 4;
            const likely = isInv ? ownF < target - 2 : ownF > target + 2;
            const coinflip = isInv ? ownF < target : ownF > target;
            if (guaranteed) {
              s = effectiveBet * 1.1 - duPenalty + 4;
            } else if (likely && !a.allIn && effectiveBet <= 4) {
              s = effectiveBet * 0.7 - duPenalty + 2;
            } else if (coinflip && !a.allIn && effectiveBet <= 2) {
              s = effectiveBet * 0.3 - duPenalty + 0.5;
            }
          } else {
            if (a.allIn) {
              if (edge >= 10 && effectiveBet <= 10) {
                s = edge - duPenalty;
              }
            } else if (edge >= 2) {
              const targetBet = Math.min(5, Math.max(1, Math.floor(edge / 2)));
              const diff = Math.abs(effectiveBet - targetBet);
              s = edge * 0.8 + effectiveBet * 0.5 - diff * 0.9 - duPenalty;
            }
          }

          if (s > bestScore) {
            bestScore = s;
            best = a;
          }
        }
        return best;
      }

      // Contest sub-phase
      const laneIdx = view.contestedLaneIndex;
      const lane = laneIdx !== null ? view.lanes[laneIdx] : undefined;
      if (lane === undefined) {
        return actions[0]!;
      }

      const edge = scoreLaneEdge(view, lane, viewer);
      let highestBet = 0;
      for (const amt of Object.values(lane.betsByPlayer)) {
        if (amt > highestBet) {
          highestBet = amt;
        }
      }
      const myBet = lane.betsByPlayer[viewer.id] ?? 0;
      const toCall = Math.max(0, highestBet - myBet);
      let potTotal = 0;
      for (const amt of Object.values(lane.betsByPlayer)) {
        potTotal += amt;
      }

      let best = actions.find((a) => a.type === 'BET_FOLD') ?? actions[0]!;
      let bestScore = 0;

      for (const a of actions) {
        if (a.type === 'BET_CALL') {
          const duPenalty = a.dualUseDiscardIds.length * 2.2;
          const callThreshold = toCall <= 2 ? -1.5 : toCall <= 4 ? 0 : 0.75;
          const s = (edge - callThreshold) * 1.5 - duPenalty + 1.0;
          if (s > bestScore) {
            bestScore = s;
            best = a;
          }
        } else if (a.type === 'BET_RAISE') {
          const duPenalty = a.dualUseDiscardIds.length * 2.2;
          if (!a.allIn && edge >= 4 + a.raiseBy) {
            const s = (edge - 2) * 1.6 - duPenalty;
            if (s > bestScore) {
              bestScore = s;
              best = a;
            }
          } else if (a.allIn && edge >= 11 && viewer.vex <= 10) {
            const s = edge * 1.2 - duPenalty;
            if (s > bestScore) {
              bestScore = s;
              best = a;
            }
          }
        }
      }

      return best;
    }

    case 'raddoppio_choice': {
      const pending = view.pendingRaddoppio;
      const leave = actions.find((a) => a.type === 'CHOOSE_RADDOPPIO' && a.leaveOnLane);
      const collect = actions.find((a) => a.type === 'CHOOSE_RADDOPPIO' && !a.leaveOnLane);
      if (pending !== null && leave !== undefined && view.ora < view.totalOre) {
        const lane = view.lanes[pending.laneIndex];
        const nextIsInv = lane?.nextLaw === 'inversione';
        const shouldLeave =
          pending.amount >= 4 &&
          viewer.vex >= 4 &&
          !nextIsInv;
        return shouldLeave ? leave : (collect ?? leave);
      }
      return collect ?? actions[0]!;
    }

    default:
      return actions[0]!;
  }
}
