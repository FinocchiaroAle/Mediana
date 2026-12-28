import { getDeployCost } from '../engine/constants.ts';
import type { GameAction, PublicGameView } from '../engine/types.ts';
import { estimatePublicLaneForce } from './shared.ts';

export function chooseNovizioAction(
  view: PublicGameView,
  rng: () => number,
): GameAction {
  const actions = view.legalActions;
  if (actions.length === 0) {
    throw new Error(`Novizio AI called with 0 legalActions in phase ${view.phase}`);
  }
  const viewer = view.players.find((p) => p.id === view.viewerId);
  if (viewer === undefined) {
    return actions[0]!;
  }

  switch (view.phase) {
    case 'relic_draft': {
      // Pick randomly among non-duplicated relic choices with slight preference for simple passive relics
      const nonCorona = actions.filter((a) => a.type === 'PICK_RELIC' && a.relicId !== 'lanterna');
      const pool = nonCorona.length > 0 ? nonCorona : actions;
      return pool[Math.floor(rng() * pool.length)] ?? actions[0]!;
    }

    case 'draft': {
      // Light heuristic: highest value card (or lowest if mostly inversione), with small noise
      const invRatio =
        view.lanes.filter((l) => l.currentLaw === 'inversione').length /
        Math.max(1, view.lanes.length);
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
        const s =
          card.value * (1 - invRatio) +
          (11 - card.value) * invRatio -
          getDeployCost(card) * 0.6 +
          rng() * 2.5;
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'discard_excess': {
      return actions[0]!;
    }

    case 'mercato_nero': {
      const skip = actions.find((a) => a.type === 'BUY_BLACK_MARKET' && a.cardId === null);
      if (viewer.vex >= 11 && rng() < 0.45) {
        const buys = actions.filter((a) => a.type === 'BUY_BLACK_MARKET' && a.cardId !== null);
        if (buys.length > 0) {
          return buys[Math.floor(rng() * buys.length)] ?? actions[0]!;
        }
      }
      return skip ?? actions[0]!;
    }

    case 'schieramento': {
      const pass = actions.find((a) => a.type === 'PASS_SCHIERAMENTO') ?? actions[0]!;
      const deploys = actions.filter(
        (a) => a.type === 'DEPLOY_CARD' && a.dualUseDiscardIds.length === 0,
      );
      if (deploys.length === 0) {
        return pass;
      }

      // Light heuristic: pick a valid deploy with moderate affinity for lane law, or pass if already full enough
      const candidates = deploys.filter((a) => {
        if (a.type !== 'DEPLOY_CARD') {
          return false;
        }
        const lane = view.lanes[a.laneIndex];
        const card = view.viewerHand.find((c) => c.id === a.cardId);
        if (lane === undefined || card === undefined) {
          return false;
        }
        if (lane.currentLaw === 'inversione' && card.value >= 8) {
          return false;
        }
        return true;
      });
      const pool = candidates.length > 0 ? candidates : deploys;
      let best = pass;
      let bestScore = -1.5;
      for (const a of pool) {
        if (a.type !== 'DEPLOY_CARD') {
          continue;
        }
        const lane = view.lanes[a.laneIndex];
        const card = view.viewerHand.find((c) => c.id === a.cardId);
        if (lane === undefined || card === undefined) {
          continue;
        }
        const ownCount = lane.slotsByPlayer[viewer.id]?.length ?? 0;
        const valScore =
          lane.currentLaw === 'inversione' ? 10 - card.value : card.value;
        const s =
          valScore * 0.6 -
          getDeployCost(card) * 1.1 +
          (ownCount === 0 ? 3.5 : -ownCount * 1.2) +
          (a.faceDown ? 0.4 : 0) +
          rng() * 3.0;
        if (s > bestScore) {
          bestScore = s;
          best = a;
        }
      }
      return best;
    }

    case 'scommesse': {
      if (view.bettingSubPhase === 'outer') {
        const pass = actions.find((a) => a.type === 'BET_PASS') ?? actions[0]!;
        if (viewer.vex < 3 || rng() < 0.55) {
          return pass;
        }
        const smallOpens = actions.filter(
          (a) =>
            a.type === 'BET_OPEN' &&
            !a.allIn &&
            a.amount <= 2 &&
            a.dualUseDiscardIds.length === 0,
        );
        if (smallOpens.length === 0) {
          return pass;
        }
        // Only open if own visible force looks reasonable
        const goodOpens = smallOpens.filter((a) => {
          if (a.type !== 'BET_OPEN') {
            return false;
          }
          const lane = view.lanes[a.laneIndex];
          if (lane === undefined) {
            return false;
          }
          const ownF = estimatePublicLaneForce(lane, viewer, viewer.id);
          return lane.currentLaw === 'inversione' ? ownF <= 8 : ownF >= 8;
        });
        if (goodOpens.length === 0) {
          return pass;
        }
        return goodOpens[Math.floor(rng() * goodOpens.length)] ?? pass;
      }

      const call = actions.find(
        (a) => a.type === 'BET_CALL' && a.dualUseDiscardIds.length === 0,
      );
      const fold = actions.find((a) => a.type === 'BET_FOLD') ?? actions[0]!;
      const laneIdx = view.contestedLaneIndex;
      const lane = laneIdx !== null ? view.lanes[laneIdx] : undefined;
      if (lane !== undefined && call !== undefined) {
        const ownF = estimatePublicLaneForce(lane, viewer, viewer.id);
        const looksOkay = lane.currentLaw === 'inversione' ? ownF <= 10 : ownF >= 7;
        if (looksOkay && rng() < 0.65) {
          return call;
        }
      }
      return fold;
    }

    case 'raddoppio_choice': {
      const collect = actions.find((a) => a.type === 'CHOOSE_RADDOPPIO' && !a.leaveOnLane);
      return collect ?? actions[0]!;
    }

    default:
      return actions[0]!;
  }
}
