import {
  HOUSES,
  MAX_SLOTS_DEFAULT,
  MAX_SLOTS_STRETTOIA,
  getDeployCost,
} from '../engine/constants.ts';
import { evaluateLaneForce, rankNonFoldedContenders } from '../engine/force.ts';
import type {
  Card,
  GameAction,
  LaneState,
  PlayerState,
  PublicGameView,
  PublicLaneView,
  PublicPlayerInfo,
} from '../engine/types.ts';
import { chooseStrategaAction, scoreStrategaDeploy } from './stratega.ts';
import {
  detectVisibleCombos,
  getLaneSigilloValue,
  hasPublicRelic,
  isNonJokerCard,
} from './shared.ts';

const ORACOLO_TIME_BUDGET_MS = 280;

interface BetPrior {
  readonly minBias: number;
  readonly expectedMean: number;
}

function getOpponentBetPrior(
  lane: PublicLaneView,
  oppId: number,
): BetPrior {
  const bet = lane.betsByPlayer[oppId] ?? 0;
  const isAllIn = lane.allInPlayers.includes(oppId);
  const isInv = lane.currentLaw === 'inversione';
  if (bet === 0) {
    return { minBias: 0, expectedMean: isInv ? 4.2 : 5.5 };
  }
  if (isInv) {
    // High bet in Inversione indicates low cards
    const shift = Math.min(3.5, bet * 0.55 + (isAllIn ? 1.5 : 0));
    return { minBias: -shift, expectedMean: Math.max(1.5, 4.5 - shift) };
  }
  const shift = Math.min(4.2, bet * 0.6 + (isAllIn ? 1.8 : 0));
  return { minBias: shift, expectedMean: Math.min(10, 5.5 + shift) };
}

function buildUnseenCardPool(view: PublicGameView): Card[] {
  const deckCount = view.mode === '3p' || view.mode === '4p' ? 2 : 1;
  const seenIds = new Set<string>();

  for (const c of view.discardPile) seenIds.add(c.id);
  for (const c of view.blackMarketDiscard) seenIds.add(c.id);
  for (const c of view.draftMarket) seenIds.add(c.id);
  for (const c of view.blackMarketOffers) seenIds.add(c.id);
  for (const c of view.viewerHand) seenIds.add(c.id);
  for (const lane of view.lanes) {
    for (const pcs of Object.values(lane.slotsByPlayer)) {
      for (const pc of pcs) {
        if (pc.card !== null) {
          seenIds.add(pc.card.id);
        }
      }
    }
  }

  const unseen: Card[] = [];
  for (let d = 0; d < deckCount; d++) {
    for (const house of HOUSES) {
      for (let value = 1; value <= 10; value++) {
        const id = `std-d${d}-${house}-${value}`;
        if (!seenIds.has(id)) {
          unseen.push({ id, kind: 'standard', house, value, marketCost: 0 });
        }
      }
    }
  }
  return unseen;
}

function sampleWeightedCard(
  pool: Card[],
  rng: () => number,
  faceDown: boolean,
  lane: PublicLaneView,
  prior: BetPrior,
): Card {
  if (pool.length === 0) {
    return {
      id: `sim-fallback-${Math.floor(rng() * 1e6)}`,
      kind: 'standard',
      house: HOUSES[Math.floor(rng() * 4)] ?? 'alba',
      value: 5,
      marketCost: 0,
    };
  }

  // Sample up to 6 candidates and pick weighted by Notte / bet-reading prior
  const probes = Math.min(6, pool.length);
  let bestIdx = Math.floor(rng() * pool.length);
  let bestWeight = -1;
  const isInv = lane.currentLaw === 'inversione';
  const silenzio = lane.currentLaw === 'silenzio';

  for (let p = 0; p < probes; p++) {
    const idx = Math.floor(rng() * pool.length);
    const c = pool[idx];
    if (c === undefined) {
      continue;
    }
    let w = 1.0;
    if (faceDown && !silenzio && c.house === 'notte') {
      w += 1.6;
    } else if (!faceDown && !silenzio && c.house === 'zenit') {
      w += 0.8;
    }
    const dist = Math.abs(c.value - prior.expectedMean);
    w += Math.max(0.1, 2.2 - dist * 0.28);
    if (isInv && c.value <= 4) {
      w += 0.9;
    }
    const score = w * (0.4 + rng());
    if (score > bestWeight) {
      bestWeight = score;
      bestIdx = idx;
    }
  }

  const picked = pool[bestIdx]!;
  pool[bestIdx] = pool[pool.length - 1]!;
  pool.pop();
  return picked;
}

function toMockPlayers(view: PublicGameView, sampledHands: Map<number, Card[]>): PlayerState[] {
  return view.players.map((p) => ({
    id: p.id,
    name: p.name,
    seatType: p.seatType,
    ...(p.aiTier !== undefined ? { aiTier: p.aiTier } : {}),
    vex: p.vex,
    sigilli: p.sigilli,
    hand: p.id === view.viewerId ? view.viewerHand : (sampledHands.get(p.id) ?? []),
    relics: p.relics,
    usedFaceDownThisOra: p.usedFaceDownThisOra,
    usedScambioThisOra: p.usedScambioThisOra,
    usedLanternaThisOra: p.usedLanternaThisOra,
    passedSchieramento: p.passedSchieramento,
  }));
}

function materializeLanesForSample(
  view: PublicGameView,
  unseenPool: readonly Card[],
  rng: () => number,
): { readonly lanes: LaneState[]; readonly hands: Map<number, Card[]> } {
  const pool = unseenPool.slice();
  const lanes: LaneState[] = [];

  for (const lane of view.lanes) {
    const slotsByPlayer: Record<number, {
      readonly card: Card;
      readonly ownerId: number;
      readonly faceDown: boolean;
      readonly peekedBy: readonly number[];
    }[]> = {};

    for (const p of view.players) {
      const pcs = lane.slotsByPlayer[p.id] ?? [];
      const prior = getOpponentBetPrior(lane, p.id);
      slotsByPlayer[p.id] = pcs.map((pc) => ({
        card:
          pc.card !== null
            ? pc.card
            : sampleWeightedCard(pool, rng, pc.faceDown, lane, prior),
        ownerId: pc.ownerId,
        faceDown: pc.faceDown,
        peekedBy: [],
      }));
    }

    lanes.push({
      index: lane.index,
      currentLaw: lane.currentLaw,
      nextLaw: lane.nextLaw,
      slotsByPlayer,
      betsByPlayer: lane.betsByPlayer,
      foldedPlayers: lane.foldedPlayers,
      allInPlayers: lane.allInPlayers,
      raiseCount: lane.raiseCount,
      bettingClosed: lane.bettingClosed,
      raddoppio: lane.raddoppio,
      ...(lane.custodeTarget !== undefined ? { custodeTarget: lane.custodeTarget } : {}),
    });
  }

  const hands = new Map<number, Card[]>();
  for (const p of view.players) {
    if (p.id === view.viewerId) {
      continue;
    }
    const h: Card[] = [];
    for (let i = 0; i < p.handCount; i++) {
      const fallbackLane = view.lanes[0]!;
      h.push(
        sampleWeightedCard(pool, rng, false, fallbackLane, {
          minBias: 0,
          expectedMean: 5.5,
        }),
      );
    }
    hands.set(p.id, h);
  }

  return { lanes, hands };
}

function greedyCompleteOpponentDeploys(
  lanes: LaneState[],
  players: readonly PlayerState[],
  _view: PublicGameView,
  excludePlayerId: number,
  rng: () => number,
): LaneState[] {
  const workingLanes = lanes.map((l) => ({
    ...l,
    slotsByPlayer: { ...l.slotsByPlayer },
  }));

  for (const p of players) {
    if (p.id === excludePlayerId || p.passedSchieramento) {
      continue;
    }
    let vex = p.vex;
    const hand = p.hand.slice().sort((a, b) => b.value - a.value);
    let maxPlays = Math.min(2, hand.length);
    for (const c of hand) {
      if (maxPlays <= 0) break;
      const cost = getDeployCost(c);
      if (cost > vex) continue;

      // Pick best lane for opponent
      let targetLaneIdx = -1;
      let bestVal = -Infinity;
      for (const l of workingLanes) {
        const cap = l.currentLaw === 'strettoia' ? MAX_SLOTS_STRETTOIA : MAX_SLOTS_DEFAULT;
        const count = l.slotsByPlayer[p.id]?.length ?? 0;
        if (count >= cap) continue;
        let score = l.currentLaw === 'inversione' ? 11 - c.value : c.value;
        if (l.currentLaw === 'umili' && c.value <= 4) score += 3;
        if (count === 0) score += 2.5;
        score += rng() * 1.5;
        if (score > bestVal) {
          bestVal = score;
          targetLaneIdx = l.index;
        }
      }
      if (targetLaneIdx !== -1) {
        const tl = workingLanes[targetLaneIdx]!;
        const prev = tl.slotsByPlayer[p.id] ?? [];
        tl.slotsByPlayer = {
          ...tl.slotsByPlayer,
          [p.id]: [
            ...prev,
            {
              card: c,
              ownerId: p.id,
              faceDown: c.house === 'notte' && !p.usedFaceDownThisOra,
              peekedBy: [],
            },
          ],
        };
        vex -= cost;
        maxPlays -= 1;
      }
    }
  }
  return workingLanes;
}

function scoreSimulatedWorld(
  view: PublicGameView,
  lanes: readonly LaneState[],
  players: readonly PlayerState[],
  viewerId: number,
  extraVexDelta: number,
  extraHandLoss: number,
): number {
  let utility = 0;
  const viewer = players.find((p) => p.id === viewerId)!;
  const isFinal = view.ora === view.totalOre;

  for (const lane of lanes) {
    const sigWorth = getLaneSigilloValue(view, lane.index);
    const scores = evaluateLaneForce(lane, players);
    const ranked = rankNonFoldedContenders(scores, lane.currentLaw);
    const topGroup = ranked[0] ?? [];
    const viewerWon = topGroup.length === 1 && topGroup[0] === viewerId;
    const viewerTied = topGroup.length >= 2 && topGroup.includes(viewerId);
    const myScore = scores.find((s) => s.playerId === viewerId);

    if (view.mode === 'solitaire') {
      const target = lane.custodeTarget ?? 8;
      const myForce = myScore?.totalForce ?? (lane.currentLaw === 'inversione' ? 999 : -999);
      if (myScore !== undefined) {
        // Expected win against custode bag {0,0,2,2,4,4}
        const diffs = [0, 0, 2, 2, 4, 4];
        let wins = 0;
        for (const r of diffs) {
          const ok =
            lane.currentLaw === 'inversione'
              ? myForce < Math.max(1, target - r)
              : myForce > target + r;
          if (ok) wins++;
        }
        const winProb = wins / diffs.length;
        utility += winProb * sigWorth * 12;
        if (myForce > 0 && lane.currentLaw !== 'silenzio') {
          utility += (myScore.albaVex ?? 0) * 1.3;
        }
      }
    } else {
      if (viewerWon) {
        utility += sigWorth * 12;
        if (lane.raddoppio !== null && lane.raddoppio.ownerId === viewerId) {
          utility += lane.raddoppio.amount * 2.2;
        }
      } else if (viewerTied) {
        utility += sigWorth * 2.5;
        if (lane.raddoppio !== null && lane.raddoppio.ownerId === viewerId) {
          utility += lane.raddoppio.amount * 1.0;
        }
      } else if (myScore !== undefined) {
        // Tramonto card recovery keeps card equity
        const ownCards = lane.slotsByPlayer[viewerId] ?? [];
        if (lane.currentLaw !== 'silenzio') {
          const tramontoCount = ownCards.filter((pc) => pc.card.house === 'tramonto').length;
          utility += tramontoCount * 2.1;
        }
      }
      if (myScore !== undefined && lane.currentLaw !== 'silenzio') {
        const mult = view.currentEvent === 'marea_alta' ? 2 : 1;
        utility += myScore.albaVex * 1.25 * mult;
      }
    }
  }

  const finalVex = Math.max(0, viewer.vex + extraVexDelta);
  utility += finalVex * (isFinal ? 0.65 : 1.15);
  if (!isFinal) {
    utility -= extraHandLoss * 2.4;
  } else {
    utility -= extraHandLoss * 0.6;
  }
  return utility;
}

function estimateBetWinProbabilities(
  view: PublicGameView,
  lane: PublicLaneView,
  viewer: PublicPlayerInfo,
  unseenPool: readonly Card[],
  rng: () => number,
  samples: number,
  startMs: number,
): { readonly winProb: number; readonly tieProb: number } {
  let wins = 0;
  let ties = 0;
  let completed = 0;

  for (let i = 0; i < samples; i++) {
    if (i > 4 && Date.now() - startMs > ORACOLO_TIME_BUDGET_MS) {
      break;
    }
    const { lanes, hands } = materializeLanesForSample(view, unseenPool, rng);
    const players = toMockPlayers(view, hands);
    const targetLane = lanes[lane.index]!;
    const scores = evaluateLaneForce(targetLane, players);
    const ranked = rankNonFoldedContenders(scores, targetLane.currentLaw);
    const top = ranked[0] ?? [];
    if (top.length === 1 && top[0] === viewer.id) {
      wins++;
    } else if (top.length >= 2 && top.includes(viewer.id)) {
      ties++;
    }
    completed++;
  }

  if (completed === 0) {
    return { winProb: 0.5, tieProb: 0 };
  }
  return {
    winProb: wins / completed,
    tieProb: ties / completed,
  };
}

function scoreOracoloDraftCard(
  view: PublicGameView,
  viewer: PublicPlayerInfo,
  card: Card,
): number {
  let score = 0;
  const invCount = view.lanes.filter((l) => l.currentLaw === 'inversione').length;
  const umiliCount = view.lanes.filter((l) => l.currentLaw === 'umili').length;
  const risonanzaCount = view.lanes.filter((l) => l.currentLaw === 'risonanza').length;

  const normalWeight = Math.max(0, view.lanes.length - invCount) / view.lanes.length;
  const invWeight = invCount / view.lanes.length;

  score += card.value * normalWeight + (11 - card.value) * invWeight * 0.95;
  if (card.value <= 4 && umiliCount > 0) {
    score += 2.6 * (umiliCount / view.lanes.length);
  }

  const cost = getDeployCost(card);
  const vexTight = viewer.vex <= 4 && view.ora < view.totalOre;
  score -= cost * (vexTight ? 1.7 : 0.75);

  if (card.house === 'alba') score += view.nextEvent === 'marea_alta' ? 2.2 : 1.3;
  if (card.house === 'zenit') score += 1.4;
  if (card.house === 'notte') score += hasPublicRelic(viewer, 'velo') ? 2.0 : 1.35;
  if (card.house === 'tramonto') score += 1.25;

  // Hand combo completion value (Specchio / Bussola / Risonanza aware)
  const mult = risonanzaCount > 0 ? 1.45 : 1.0;
  const pairBonus = hasPublicRelic(viewer, 'specchio') ? 3.8 : 2.6;
  const hasBussola = hasPublicRelic(viewer, 'bussola');
  let sameHouseCount = 0;
  for (const h of view.viewerHand) {
    if (!isNonJokerCard(h)) continue;
    if (h.value === card.value) score += pairBonus * mult;
    if (h.house !== null && h.house === card.house) {
      sameHouseCount++;
      score += (sameHouseCount === 2 ? 2.6 : 1.7) * mult;
    }
    const diff = Math.abs(h.value - card.value);
    if (diff === 1 || (hasBussola && diff === 2)) {
      score += 1.8 * mult;
    }
  }

  // Next-Ora Law lookahead
  for (const l of view.lanes) {
    if (l.nextLaw === 'umili' && card.value <= 4) score += 0.7;
    if (l.nextLaw === 'inversione' && card.value <= 3) score += 0.6;
    if (l.nextLaw === 'risonanza') score += 0.3;
  }

  // Hate-draft denial in 2p (block opponent's visible partial combo on board or obvious synergy)
  if (view.mode === '2p') {
    const opp = view.players.find((p) => p.id !== viewer.id);
    if (opp !== undefined) {
      for (const l of view.lanes) {
        const oppCards = (l.slotsByPlayer[opp.id] ?? [])
          .map((s) => s.card)
          .filter((c): c is Card => c !== null);
        for (const oc of oppCards) {
          if (oc.value === card.value) score += 0.6;
          if (oc.house === card.house) score += 0.4;
        }
      }
    }
  }

  return score;
}

export function chooseOracoloAction(
  view: PublicGameView,
  rng: () => number,
): GameAction {
  const startMs = Date.now();
  const actions = view.legalActions;
  if (actions.length === 0) {
    throw new Error(`Oracolo AI called with 0 legalActions in phase ${view.phase}`);
  }
  const viewer = view.players.find((p) => p.id === view.viewerId);
  if (viewer === undefined) {
    return actions[0]!;
  }

  switch (view.phase) {
    case 'draft': {
      let best = actions[0]!;
      let bestScore = -Infinity;
      for (const a of actions) {
        if (a.type !== 'DRAFT_PICK') continue;
        const card = view.draftMarket.find((c) => c.id === a.cardId);
        if (card === undefined) continue;
        const s = scoreOracoloDraftCard(view, viewer, card);
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'relic_draft': {
      // Relic selection tuned with next-Ora lookahead & hand composition
      let best = actions[0]!;
      let bestScore = -Infinity;
      const remainingOre = view.totalOre - view.ora + 1;
      for (const a of actions) {
        if (a.type !== 'PICK_RELIC') continue;
        let s = 0;
        switch (a.relicId) {
          case 'clessidra':
            s = remainingOre * 2.45;
            break;
          case 'specchio':
            s = 7.2 + (view.lanes.some((l) => l.currentLaw === 'risonanza') ? 1.5 : 0);
            break;
          case 'bussola':
            s = 5.6;
            break;
          case 'fiche_doro':
            s = view.mode === 'solitaire' ? 6.0 : 5.4;
            break;
          case 'corona': {
            const lane = a.coronaLane !== undefined ? view.lanes[a.coronaLane] : undefined;
            if (lane === undefined || lane.currentLaw === 'inversione' || lane.nextLaw === 'inversione') {
              s = 0.5;
            } else {
              s = 6.2 + (view.zenitOroLane === a.coronaLane ? 1.8 : 0);
            }
            break;
          }
          case 'velo':
            s = 4.9 + view.viewerHand.filter((c) => c.house === 'notte').length * 0.8;
            break;
          case 'scambio':
            s = 4.3;
            break;
          case 'lanterna':
            s = 3.1;
            break;
        }
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'schieramento': {
      // Use Lanterna first if it reveals an unknown opponent face-down card in a contested lane
      const lanterna = actions.find((a) => {
        if (a.type !== 'USE_LANTERNA') return false;
        const lane = view.lanes[a.laneIndex];
        return lane !== undefined && (lane.slotsByPlayer[viewer.id]?.length ?? 0) >= 1;
      });
      if (lanterna !== undefined) {
        return lanterna;
      }

      const passAction = actions.find((a) => a.type === 'PASS_SCHIERAMENTO') ?? actions[0]!;
      const scoredCandidates: { readonly action: GameAction; readonly heuristic: number }[] = [];

      for (const a of actions) {
        if (a.type === 'USE_SCAMBIO') {
          const lane = view.lanes[a.laneIndex];
          if (lane === undefined) continue;
          const ownVal =
            (lane.slotsByPlayer[viewer.id] ?? []).find((s) => s.card?.id === a.ownCardId)
              ?.card?.value ?? 0;
          const oppVal =
            (lane.slotsByPlayer[a.targetPlayerId] ?? []).find(
              (s) => s.card?.id === a.targetCardId,
            )?.card?.value ?? 0;
          const swing = lane.currentLaw === 'inversione' ? ownVal - oppVal : oppVal - ownVal;
          if (swing >= 2) {
            scoredCandidates.push({ action: a, heuristic: swing * 1.6 });
          }
        } else if (a.type === 'DEPLOY_CARD') {
          const card = view.viewerHand.find((c) => c.id === a.cardId);
          if (card === undefined) continue;
          const h = scoreStrategaDeploy(
            view,
            viewer,
            a.laneIndex,
            card,
            a.faceDown,
            a.dualUseDiscardIds.length,
          );
          scoredCandidates.push({ action: a, heuristic: h });
        }
      }

      scoredCandidates.sort((a, b) => b.heuristic - a.heuristic);
      const topCandidates = [
        passAction,
        ...scoredCandidates.slice(0, 7).map((c) => c.action),
      ];

      const unseenPool = buildUnseenCardPool(view);
      const rolloutCount = 24;
      const totals = new Array<number>(topCandidates.length).fill(0);
      let completedRollouts = 0;

      for (let r = 0; r < rolloutCount; r++) {
        if (r >= 6 && Date.now() - startMs > ORACOLO_TIME_BUDGET_MS) {
          break;
        }
        const { lanes: baseLanes, hands } = materializeLanesForSample(view, unseenPool, rng);
        const players = toMockPlayers(view, hands);
        const completedLanes = greedyCompleteOpponentDeploys(
          baseLanes,
          players,
          view,
          viewer.id,
          rng,
        );

        for (let cIdx = 0; cIdx < topCandidates.length; cIdx++) {
          const cand = topCandidates[cIdx]!;
          const simLanes = completedLanes.map((l) => ({
            ...l,
            slotsByPlayer: { ...l.slotsByPlayer },
          }));
          let vexDelta = 0;
          let handLoss = 0;

          if (cand.type === 'DEPLOY_CARD') {
            const card = view.viewerHand.find((c) => c.id === cand.cardId);
            const tl = simLanes[cand.laneIndex];
            if (card !== undefined && tl !== undefined) {
              const prev = tl.slotsByPlayer[viewer.id] ?? [];
              tl.slotsByPlayer = {
                ...tl.slotsByPlayer,
                [viewer.id]: [
                  ...prev,
                  { card, ownerId: viewer.id, faceDown: cand.faceDown, peekedBy: [] },
                ],
              };
              const cost = getDeployCost(card);
              vexDelta = -Math.max(0, cost - cand.dualUseDiscardIds.length);
              handLoss = 1 + cand.dualUseDiscardIds.length;
              // Slight bluff/concealment bonus for face-down plays when legal
              if (cand.faceDown && card.house === 'notte' && tl.currentLaw !== 'silenzio') {
                vexDelta += 0.25;
              }
            }
          } else if (cand.type === 'USE_SCAMBIO') {
            const tl = simLanes[cand.laneIndex];
            if (tl !== undefined) {
              const ownSlots = (tl.slotsByPlayer[viewer.id] ?? []).slice();
              const oppSlots = (tl.slotsByPlayer[cand.targetPlayerId] ?? []).slice();
              const oi = ownSlots.findIndex((s) => s.card.id === cand.ownCardId);
              const ti = oppSlots.findIndex((s) => s.card.id === cand.targetCardId);
              if (oi !== -1 && ti !== -1) {
                const ownPc = ownSlots[oi]!;
                const oppPc = oppSlots[ti]!;
                ownSlots[oi] = { ...oppPc, ownerId: viewer.id };
                oppSlots[ti] = { ...ownPc, ownerId: cand.targetPlayerId };
                tl.slotsByPlayer = {
                  ...tl.slotsByPlayer,
                  [viewer.id]: ownSlots,
                  [cand.targetPlayerId]: oppSlots,
                };
              }
            }
          }

          totals[cIdx] =
            (totals[cIdx] ?? 0) +
            scoreSimulatedWorld(view, simLanes, players, viewer.id, vexDelta, handLoss);
        }
        completedRollouts++;
      }

      if (completedRollouts === 0) {
        return chooseStrategaAction(view, rng);
      }

      let bestIdx = 0;
      let bestAvg = -Infinity;
      for (let i = 0; i < topCandidates.length; i++) {
        const avg = (totals[i] ?? -Infinity) / completedRollouts;
        if (avg > bestAvg) {
          bestAvg = avg;
          bestIdx = i;
        }
      }
      return topCandidates[bestIdx] ?? passAction;
    }

    case 'scommesse': {
      const lanterna = actions.find((a) => {
        if (a.type !== 'USE_LANTERNA') return false;
        const lane = view.lanes[a.laneIndex];
        return lane !== undefined && (lane.slotsByPlayer[viewer.id]?.length ?? 0) >= 1;
      });
      if (lanterna !== undefined) {
        return lanterna;
      }

      const unseenPool = buildUnseenCardPool(view);

      if (view.bettingSubPhase === 'outer') {
        const pass = actions.find((a) => a.type === 'BET_PASS') ?? actions[0]!;
        let best = pass;
        let bestEv = 0.05;

        const openLanes = new Set(
          actions.filter((a) => a.type === 'BET_OPEN').map((a) => a.laneIndex),
        );
        const laneWinCache = new Map<number, { readonly winProb: number; readonly tieProb: number }>();

        for (const lIdx of openLanes) {
          const lane = view.lanes[lIdx];
          if (lane === undefined) continue;
          if (view.mode === 'solitaire') {
            const target = lane.custodeTarget ?? 8;
            const myCards = (lane.slotsByPlayer[viewer.id] ?? [])
              .map((s) => s.card)
              .filter((c): c is Card => c !== null);
            const { total } = detectVisibleCombos(myCards, lane, viewer);
            const baseSum = myCards.reduce((acc, c) => acc + c.value, 0) + total;
            const diffs = [0, 0, 2, 2, 4, 4];
            let wins = 0;
            for (const r of diffs) {
              if (
                lane.currentLaw === 'inversione'
                  ? baseSum < Math.max(1, target - r)
                  : baseSum > target + r
              ) {
                wins++;
              }
            }
            laneWinCache.set(lIdx, { winProb: wins / diffs.length, tieProb: 0 });
          } else {
            laneWinCache.set(
              lIdx,
              estimateBetWinProbabilities(view, lane, viewer, unseenPool, rng, 36, startMs),
            );
          }
        }

        const ficheBonus = hasPublicRelic(viewer, 'fiche_doro') ? 2 : 0;
        for (const a of actions) {
          if (a.type !== 'BET_OPEN') continue;
          const probs = laneWinCache.get(a.laneIndex);
          if (probs === undefined) continue;
          const stake = a.allIn ? viewer.vex + a.dualUseDiscardIds.length : a.amount;
          const duCost = a.dualUseDiscardIds.length * 2.1;

          // Expected Vex return when opponent calls or folds
          const oppCount = Math.max(1, view.players.length - 1);
          const expectedReturn =
            probs.winProb * (stake + ficheBonus + (a.allIn ? stake * 0.5 : 0)) -
            (1 - probs.winProb - probs.tieProb) * stake -
            duCost;

          // Fold equity bluff when opponent is short-stacked or lane has hidden cards
          const lane = view.lanes[a.laneIndex]!;
          const hasHiddenOwn = (lane.slotsByPlayer[viewer.id] ?? []).some((s) => s.faceDown);
          const bluffBonus = hasHiddenOwn && stake <= 3 ? 0.25 * oppCount : 0;
          const ev = expectedReturn + bluffBonus;

          if (ev > bestEv) {
            bestEv = ev;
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
      const probs = estimateBetWinProbabilities(
        view,
        lane,
        viewer,
        unseenPool,
        rng,
        44,
        startMs,
      );

      let highestBet = 0;
      let potTotal = 0;
      for (const amt of Object.values(lane.betsByPlayer)) {
        potTotal += amt;
        if (amt > highestBet) highestBet = amt;
      }
      const myBet = lane.betsByPlayer[viewer.id] ?? 0;
      const toCall = Math.max(0, highestBet - myBet);
      const ficheBonus = hasPublicRelic(viewer, 'fiche_doro') ? 2 : 0;

      let best = actions.find((a) => a.type === 'BET_FOLD') ?? actions[0]!;
      let bestEv = 0; // Fold EV relative to already-committed pot

      for (const a of actions) {
        if (a.type === 'BET_CALL') {
          const paid = Math.min(toCall, viewer.vex + a.dualUseDiscardIds.length);
          const duPenalty = a.dualUseDiscardIds.length * 2.1;
          const winGain = potTotal + ficheBonus;
          const ev =
            probs.winProb * winGain +
            probs.tieProb * myBet -
            (1 - probs.winProb - probs.tieProb) * paid -
            duPenalty;
          if (ev > bestEv) {
            bestEv = ev;
            best = a;
          }
        } else if (a.type === 'BET_RAISE') {
          const extra = toCall + a.raiseBy;
          const paid = a.allIn ? viewer.vex + a.dualUseDiscardIds.length : extra;
          const duPenalty = a.dualUseDiscardIds.length * 2.1;
          const expectedMatchedPot = potTotal + paid + Math.min(paid, 4);
          const ev =
            probs.winProb * (expectedMatchedPot + ficheBonus + (a.allIn ? paid * 0.45 : 0)) -
            (1 - probs.winProb - probs.tieProb) * paid -
            duPenalty;
          // Only raise if genuinely strong or calculated semi-bluff
          if (probs.winProb >= 0.62 && ev > bestEv) {
            bestEv = ev;
            best = a;
          }
        }
      }
      return best;
    }

    default:
      return chooseStrategaAction(view, rng);
  }
}
