import { getDeployCost } from '../engine/constants.ts';
import type {
  Card,
  GameAction,
  PublicGameView,
  PublicLaneView,
  PublicPlayerInfo,
  RelicId,
} from '../engine/types.ts';
import {
  estimatePublicLaneForce,
  getLaneSigilloValue,
  scoreCardSimple,
} from './shared.ts';

function scoreStrategaLaneEdge(
  view: PublicGameView,
  lane: PublicLaneView,
  viewer: PublicPlayerInfo,
): number {
  const law = lane.currentLaw;
  const ownForce = estimatePublicLaneForce(lane, viewer, viewer.id, 5.5, 4.5);

  if (view.mode === 'solitaire') {
    const target = lane.custodeTarget ?? 8;
    return law === 'inversione' ? target - 2 - ownForce : ownForce - (target + 2);
  }

  let bestOpp = law === 'inversione' ? 999 : -999;
  for (const opp of view.players) {
    if (opp.id === viewer.id || lane.foldedPlayers.includes(opp.id)) {
      continue;
    }
    if ((lane.slotsByPlayer[opp.id]?.length ?? 0) === 0) {
      continue;
    }
    const est = estimatePublicLaneForce(lane, opp, viewer.id, 5.2, 4.4);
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

function scoreStrategaRelic(
  view: PublicGameView,
  relicId: RelicId,
  coronaLane?: number,
): number {
  const remainingOre = view.totalOre - view.ora + 1;
  switch (relicId) {
    case 'clessidra':
      return remainingOre * 2.3;
    case 'specchio':
      return 6.6;
    case 'bussola':
      return 5.3;
    case 'fiche_doro':
      return view.mode === 'solitaire' ? 5.6 : 5.0;
    case 'corona': {
      const lane = coronaLane !== undefined ? view.lanes[coronaLane] : undefined;
      if (lane === undefined) {
        return 4.0;
      }
      if (lane.currentLaw === 'inversione' || lane.nextLaw === 'inversione') {
        return 0.8;
      }
      return 5.6 + (view.zenitOroLane === coronaLane ? 1.5 : 0);
    }
    case 'velo':
      return 4.5;
    case 'scambio':
      return 4.0;
    case 'lanterna':
      return 2.9;
  }
}

export function scoreStrategaDeploy(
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
    existingSlots.length === 0 ? -8 : scoreStrategaLaneEdge(view, lane, viewer);
  const afterEdge = scoreStrategaLaneEdge(view, simulatedLane, viewer);
  const sigilloWorth = getLaneSigilloValue(view, laneIndex);

  let score = 0;

  const cappedBefore = Math.min(beforeEdge, 6);
  const cappedAfter = Math.min(afterEdge, 6);
  score += (cappedAfter - cappedBefore) * 1.15;

  if (beforeEdge <= 0 && afterEdge > 0) {
    score += 8.2 * sigilloWorth;
  } else if (beforeEdge > 0 && beforeEdge < 4 && afterEdge >= 4) {
    score += 3.6 * sigilloWorth;
  } else if (beforeEdge >= 6) {
    score -= 3.8;
  }

  if (
    lane.raddoppio !== null &&
    lane.raddoppio.ownerId === viewer.id &&
    existingSlots.length === 0
  ) {
    score += lane.raddoppio.amount * 1.35;
  }

  if (view.mode === 'solitaire') {
    const target = lane.custodeTarget ?? 8;
    const afterForce = estimatePublicLaneForce(simulatedLane, viewer, viewer.id);
    const isInv = lane.currentLaw === 'inversione';
    const beatsMax = isInv ? afterForce < target - 4 : afterForce > target + 4;
    const beatsMean = isInv ? afterForce < target - 2 : afterForce > target + 2;
    if (beatsMax) {
      score += 6.2 * sigilloWorth;
    } else if (beatsMean) {
      score += 3.6 * sigilloWorth;
    } else if (isInv ? afterForce >= target : afterForce <= target) {
      score -= 4.0;
    }
  }

  if (lane.currentLaw !== 'silenzio') {
    if (card.house === 'alba') {
      score += 1.4;
    } else if (card.house === 'tramonto' && afterEdge <= 0) {
      score += 1.5;
    }
  }

  if (lane.currentLaw === 'inversione' && card.value >= 7) {
    score -= 8.5;
  }

  const cost = getDeployCost(card);
  const chipsPaid = Math.max(0, cost - dualUseCount);
  const chipWeight = view.ora === view.totalOre ? 0.5 : 1.15;
  score -= chipsPaid * chipWeight;
  score -= dualUseCount * 2.2;

  if (view.ora < view.totalOre && viewer.handCount <= 2) {
    score -= 0.75;
  }

  if (view.mode === '3p' || view.mode === '4p') {
    const oppCount = view.players.filter(
      (p) => p.id !== viewer.id && (lane.slotsByPlayer[p.id]?.length ?? 0) > 0,
    ).length;
    if (oppCount === 0 && existingSlots.length === 0) {
      score += 1.6 * sigilloWorth;
    }
  }

  return score;
}

export function chooseStrategaAction(
  view: PublicGameView,
  _rng: () => number,
): GameAction {
  const actions = view.legalActions;
  if (actions.length === 0) {
    throw new Error(`Stratega AI called with 0 legalActions in phase ${view.phase}`);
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
        const s = scoreStrategaRelic(view, a.relicId, a.coronaLane);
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
        const s = scoreCardSimple(card, view.viewerHand, view.lanes, viewer.vex);
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'discard_excess': {
      let best = actions[0]!;
      let bestKeep = -Infinity;
      for (const a of actions) {
        if (a.type !== 'DISCARD_EXCESS') {
          continue;
        }
        const dropSet = new Set(a.cardIds);
        const kept = view.viewerHand.filter((c) => !dropSet.has(c.id));
        let keepScore = 0;
        for (const c of kept) {
          keepScore += scoreCardSimple(c, kept, view.lanes, viewer.vex);
        }
        if (keepScore > bestKeep) {
          bestKeep = keepScore;
          best = a;
        }
      }
      return best;
    }

    case 'mercato_nero': {
      let best =
        actions.find((a) => a.type === 'BUY_BLACK_MARKET' && a.cardId === null) ??
        actions[0]!;
      let bestScore = 0;
      for (const a of actions) {
        if (a.type !== 'BUY_BLACK_MARKET' || a.cardId === null) {
          continue;
        }
        const card = view.blackMarketOffers.find((c) => c.id === a.cardId);
        if (card === undefined) {
          continue;
        }
        if (viewer.vex - card.marketCost < 1 && view.ora < view.totalOre - 1) {
          continue;
        }
        let s = 0;
        const nonInvLanes = view.lanes.filter((l) => l.currentLaw !== 'inversione').length;
        if (card.kind === 'black_market') {
          s = (card.value - 5) * (nonInvLanes / view.laneCount) - card.marketCost * 0.45;
          for (const h of view.viewerHand) {
            if (h.house === card.house || Math.abs(h.value - card.value) === 1) {
              s += 2.3;
            }
          }
        } else if (card.kind === 'jolly_eco') {
          const comboPot =
            view.viewerHand.length >= 2 &&
            view.viewerHand.some((aC, i) =>
              view.viewerHand.some(
                (bC, j) => i !== j && (aC.value === bC.value || aC.house === bC.house),
              ),
            );
          s = (comboPot ? 7.0 : 1.5) - card.marketCost * 0.45;
        } else if (card.kind === 'jolly_ladro') {
          s = view.mode === 'solitaire' ? -10 : 5.6 - card.marketCost * 0.45;
        }
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'schieramento': {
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
      let bestScore = 0.25;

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
          if (swing >= 3 && swing * 1.45 > bestScore) {
            bestScore = swing * 1.45;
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
        const s = scoreStrategaDeploy(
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
          const edge = scoreStrategaLaneEdge(view, lane, viewer);
          const effectiveBet = a.allIn ? viewer.vex + a.dualUseDiscardIds.length : a.amount;
          const duPenalty = a.dualUseDiscardIds.length * 2.2;
          let s = -999;

          if (view.mode === 'solitaire') {
            const target = lane.custodeTarget ?? 8;
            const ownF = estimatePublicLaneForce(lane, viewer, viewer.id);
            const isInv = lane.currentLaw === 'inversione';
            const guaranteed = isInv ? ownF < target - 4 : ownF > target + 4;
            const likely = isInv ? ownF < target - 2 : ownF > target + 2;
            const coinflip = isInv ? ownF < target : ownF > target;
            if (guaranteed) {
              s = effectiveBet * 1.15 - duPenalty + 4;
            } else if (likely && !a.allIn && effectiveBet <= 4) {
              s = effectiveBet * 0.7 - duPenalty + 2;
            } else if (coinflip && !a.allIn && effectiveBet <= 2) {
              s = effectiveBet * 0.3 - duPenalty + 0.5;
            }
          } else if (a.allIn) {
            if (edge >= 10 && effectiveBet <= 10) {
              s = edge - duPenalty;
            }
          } else if (edge >= 2) {
            const targetBet = Math.min(5, Math.max(1, Math.floor(edge / 2)));
            s = edge * 0.8 + effectiveBet * 0.5 - Math.abs(effectiveBet - targetBet) * 0.9 - duPenalty;
          }

          if (s > bestScore) {
            bestScore = s;
            best = a;
          }
        }
        return best;
      }

      const laneIdx = view.contestedLaneIndex;
      const lane = laneIdx !== null ? view.lanes[laneIdx] : undefined;
      if (lane === undefined) {
        return actions[0]!;
      }

      const edge = scoreStrategaLaneEdge(view, lane, viewer);
      let highestBet = 0;
      for (const amt of Object.values(lane.betsByPlayer)) {
        if (amt > highestBet) {
          highestBet = amt;
        }
      }
      const myBet = lane.betsByPlayer[viewer.id] ?? 0;
      const toCall = Math.max(0, highestBet - myBet);

      let best = actions.find((a) => a.type === 'BET_FOLD') ?? actions[0]!;
      let bestScore = 0;

      for (const a of actions) {
        if (a.type === 'BET_CALL') {
          const duPenalty = a.dualUseDiscardIds.length * 2.2;
          const threshold = toCall <= 2 ? -1.5 : toCall <= 4 ? 0 : 0.8;
          const s = (edge - threshold) * 1.5 - duPenalty + 1.0;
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
        const shouldLeave = pending.amount >= 4 && viewer.vex >= 4 && !nextIsInv;
        return shouldLeave ? leave : (collect ?? leave);
      }
      return collect ?? actions[0]!;
    }

    default:
      return actions[0]!;
  }
}
