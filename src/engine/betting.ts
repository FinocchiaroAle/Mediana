import type { GameState, LaneState, PlayerState } from './types.ts';

export function canPlayerOpenLane(
  state: GameState,
  playerId: number,
  laneIndex: number,
): boolean {
  const lane = state.lanes[laneIndex];
  if (lane === undefined || lane.bettingClosed) {
    return false;
  }
  if (Object.keys(lane.betsByPlayer).length > 0) {
    return false;
  }
  if ((lane.slotsByPlayer[playerId]?.length ?? 0) === 0) {
    return false;
  }
  const player = state.players.find((p) => p.id === playerId);
  if (player === undefined || player.vex + player.hand.length < 1) {
    return false;
  }
  if (state.mode === 'solitaire') {
    return true;
  }
  return state.players.some(
    (opp) => opp.id !== playerId && (lane.slotsByPlayer[opp.id]?.length ?? 0) >= 1,
  );
}

export function anyOpenableLaneExists(state: GameState): boolean {
  for (const lane of state.lanes) {
    for (const player of state.players) {
      if (canPlayerOpenLane(state, player.id, lane.index)) {
        return true;
      }
    }
  }
  return false;
}

export function getHighestBet(lane: LaneState): number {
  let highest = 0;
  for (const amount of Object.values(lane.betsByPlayer)) {
    if (amount > highest) {
      highest = amount;
    }
  }
  return highest;
}

export function getNonFoldedContenders(
  lane: LaneState,
  players: readonly PlayerState[],
): readonly number[] {
  const result: number[] = [];
  for (const player of players) {
    if (
      (lane.slotsByPlayer[player.id]?.length ?? 0) >= 1 &&
      !lane.foldedPlayers.includes(player.id)
    ) {
      result.push(player.id);
    }
  }
  return result;
}

export interface RefundResult {
  readonly lane: LaneState;
  readonly players: readonly PlayerState[];
  readonly refunded: { readonly playerId: number; readonly amount: number } | null;
}

export function refundUncoveredExcess(
  lane: LaneState,
  players: readonly PlayerState[],
): RefundResult {
  const entries = Object.entries(lane.betsByPlayer)
    .map(([pidStr, amount]) => ({ playerId: Number(pidStr), amount }))
    .filter((e) => e.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const top = entries[0];
  if (top === undefined) {
    return { lane, players, refunded: null };
  }

  const secondAmount = entries[1]?.amount ?? 0;
  const excess = top.amount - secondAmount;
  if (excess <= 0) {
    return { lane, players, refunded: null };
  }

  const updatedBets: Record<number, number> = {};
  for (const entry of entries) {
    const adjusted = entry.playerId === top.playerId ? entry.amount - excess : entry.amount;
    if (adjusted > 0) {
      updatedBets[entry.playerId] = adjusted;
    }
  }

  const updatedPlayers = players.map((p) =>
    p.id === top.playerId ? { ...p, vex: p.vex + excess } : p,
  );

  return {
    lane: { ...lane, betsByPlayer: updatedBets },
    players: updatedPlayers,
    refunded: { playerId: top.playerId, amount: excess },
  };
}

export interface PotSettlement {
  readonly payoutByPlayer: Readonly<Record<number, number>>;
  readonly totalPotAwarded: number;
  readonly bankRemainder: number;
  readonly contestedPot: boolean;
}

export function settleLanePots(
  lane: LaneState,
  rankedNonFoldedGroups: readonly (readonly number[])[],
): PotSettlement {
  const positiveBets: readonly (readonly [number, number])[] = Object.entries(
    lane.betsByPlayer,
  )
    .map(([pidStr, amt]) => [Number(pidStr), amt] as const)
    .filter(([, amt]) => amt > 0);

  if (positiveBets.length === 0) {
    return {
      payoutByPlayer: {},
      totalPotAwarded: 0,
      bankRemainder: 0,
      contestedPot: false,
    };
  }

  const contestedPot = positiveBets.length >= 2;
  const levels = Array.from(new Set(positiveBets.map(([, amt]) => amt))).sort(
    (a, b) => a - b,
  );

  const payoutByPlayer: Record<number, number> = {};
  let totalPotAwarded = 0;
  let bankRemainder = 0;
  let prevLevel = 0;

  for (const level of levels) {
    const delta = level - prevLevel;
    prevLevel = level;
    if (delta <= 0) {
      continue;
    }

    const contributors = positiveBets
      .filter(([, amt]) => amt >= level)
      .map(([pid]) => pid);
    const tierPot = contributors.length * delta;
    const eligibleSet = new Set(
      contributors.filter((pid) => !lane.foldedPlayers.includes(pid)),
    );

    let tierWinners: readonly number[] = [];
    for (const group of rankedNonFoldedGroups) {
      const matching = group.filter((pid) => eligibleSet.has(pid));
      if (matching.length > 0) {
        tierWinners = matching;
        break;
      }
    }

    if (tierWinners.length === 1) {
      const winner = tierWinners[0];
      if (winner !== undefined) {
        payoutByPlayer[winner] = (payoutByPlayer[winner] ?? 0) + tierPot;
        totalPotAwarded += tierPot;
      }
    } else if (tierWinners.length >= 2) {
      const surplus = tierPot - tierWinners.length * delta;
      const share = Math.floor(surplus / tierWinners.length);
      const rem = surplus % tierWinners.length;
      for (const w of tierWinners) {
        payoutByPlayer[w] = (payoutByPlayer[w] ?? 0) + delta + share;
      }
      totalPotAwarded += tierPot - rem;
      bankRemainder += rem;
    } else {
      for (const c of contributors) {
        payoutByPlayer[c] = (payoutByPlayer[c] ?? 0) + delta;
      }
      totalPotAwarded += tierPot;
    }
  }

  return {
    payoutByPlayer,
    totalPotAwarded,
    bankRemainder,
    contestedPot,
  };
}

export interface RaddoppioResolution {
  readonly outcome: 'won' | 'tie' | 'forfeit' | null;
  readonly ownerId: number | null;
  readonly payout: number;
}

export function resolvePreviousRaddoppio(
  lane: LaneState,
  winnerId: number | null,
  topGroup: readonly number[],
): RaddoppioResolution {
  if (lane.raddoppio === null) {
    return { outcome: null, ownerId: null, payout: 0 };
  }
  const { ownerId, amount } = lane.raddoppio;
  const hasCards = (lane.slotsByPlayer[ownerId]?.length ?? 0) >= 1;
  const folded = lane.foldedPlayers.includes(ownerId);
  if (!hasCards || folded) {
    return { outcome: 'forfeit', ownerId, payout: 0 };
  }
  if (winnerId === ownerId) {
    return { outcome: 'won', ownerId, payout: 2 * amount };
  }
  if (topGroup.length >= 2 && topGroup.includes(ownerId)) {
    return { outcome: 'tie', ownerId, payout: amount };
  }
  return { outcome: 'forfeit', ownerId, payout: 0 };
}
