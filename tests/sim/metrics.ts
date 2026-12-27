import { HOUSES, RELIC_IDS } from '../../src/engine/constants.ts';
import type {
  ComboName,
  DomainEvent,
  GameState,
  House,
  RelicId,
} from '../../src/engine/types.ts';

export interface HouseStats {
  plays: number;
  laneWins: number;
  laneAppearances: number;
}

export interface RelicStats {
  offers: number;
  picks: number;
  gamesOwned: number;
  gamesWon: number;
}

export interface BatchMetrics {
  readonly label: string;
  readonly games: number;
  readonly playerCount: number;
  readonly laneCount: number;
  readonly seatWins: number[];
  readonly seatWinShares: number[];
  readonly draws: number;
  readonly firstPlayerOra1Wins: number;
  readonly totalActions: number;
  readonly totalWinnerSigilli: number;
  readonly totalWinnerVex: number;
  readonly totalLanesRevealed: number;
  readonly tiedLanes: number;
  readonly uncontestedLanes: number;
  readonly comboCounts: Record<ComboName, number>;
  readonly ecoTriggers: number;
  readonly ladroTriggers: number;
  readonly bettingResponses: number;
  readonly foldResponses: number;
  readonly lanesWithBet: number;
  readonly lanesWithFold: number;
  readonly allInCount: number;
  readonly raddoppioOffered: number;
  readonly raddoppioLeft: number;
  readonly raddoppioWon: number;
  readonly houseStats: Record<House, HouseStats>;
  readonly relicStats: Record<RelicId, RelicStats>;
  readonly solitaireWinsByDuration: Record<'short' | 'medium' | 'long', { games: number; wins: number; totalSigilli: number; reachedGoal: number }>;
}

export function createBatchMetrics(
  label: string,
  playerCount: number,
  laneCount: number,
): BatchMetrics {
  const houseStats = {} as Record<House, HouseStats>;
  for (const h of HOUSES) {
    houseStats[h] = { plays: 0, laneWins: 0, laneAppearances: 0 };
  }
  const relicStats = {} as Record<RelicId, RelicStats>;
  for (const r of RELIC_IDS) {
    relicStats[r] = { offers: 0, picks: 0, gamesOwned: 0, gamesWon: 0 };
  }
  return {
    label,
    games: 0,
    playerCount,
    laneCount,
    seatWins: Array.from({ length: playerCount }, () => 0),
    seatWinShares: Array.from({ length: playerCount }, () => 0),
    draws: 0,
    firstPlayerOra1Wins: 0,
    totalActions: 0,
    totalWinnerSigilli: 0,
    totalWinnerVex: 0,
    totalLanesRevealed: 0,
    tiedLanes: 0,
    uncontestedLanes: 0,
    comboCounts: { coppia: 0, scala: 0, affinita: 0, dominio: 0 },
    ecoTriggers: 0,
    ladroTriggers: 0,
    bettingResponses: 0,
    foldResponses: 0,
    lanesWithBet: 0,
    lanesWithFold: 0,
    allInCount: 0,
    raddoppioOffered: 0,
    raddoppioLeft: 0,
    raddoppioWon: 0,
    houseStats,
    relicStats,
    solitaireWinsByDuration: {
      short: { games: 0, wins: 0, totalSigilli: 0, reachedGoal: 0 },
      medium: { games: 0, wins: 0, totalSigilli: 0, reachedGoal: 0 },
      long: { games: 0, wins: 0, totalSigilli: 0, reachedGoal: 0 },
    },
  };
}

export interface MutableGameAccumulator {
  actions: number;
  ora1FirstPlayerId: number;
  relicOffersSeen: Set<string>;
  laneHadBet: Set<string>;
  laneHadFold: Set<string>;
  laneHousesSeen: Map<string, Set<House>>;
}

export function createGameAccumulator(ora1FirstPlayerId: number): MutableGameAccumulator {
  return {
    actions: 0,
    ora1FirstPlayerId,
    relicOffersSeen: new Set(),
    laneHadBet: new Set(),
    laneHadFold: new Set(),
    laneHousesSeen: new Map(),
  };
}

export function recordStepEvents(
  metrics: BatchMetrics,
  acc: MutableGameAccumulator,
  stateBefore: GameState,
  stateAfter: GameState,
  events: readonly DomainEvent[],
): void {
  acc.actions += 1;

  if (stateAfter.phase === 'relic_draft' && stateAfter.relicOffers.length > 0) {
    const key = `${stateAfter.ora}:${stateAfter.relicOffers.join(',')}`;
    if (!acc.relicOffersSeen.has(key)) {
      acc.relicOffersSeen.add(key);
      for (const r of stateAfter.relicOffers) {
        metrics.relicStats[r].offers += 1;
      }
    }
  }

  for (const ev of events) {
    if (ev.type === 'RELIC_PICKED') {
      metrics.relicStats[ev.relicId].picks += 1;
    } else if (ev.type === 'BET_PLACED') {
      const laneKey = `${stateBefore.ora}:${ev.laneIndex}`;
      acc.laneHadBet.add(laneKey);
      if (ev.kind === 'call' || ev.kind === 'raise' || ev.kind === 'fold') {
        (metrics as { bettingResponses: number }).bettingResponses += 1;
      }
      if (ev.kind === 'fold') {
        (metrics as { foldResponses: number }).foldResponses += 1;
        acc.laneHadFold.add(laneKey);
      }
      if (ev.kind === 'all_in') {
        (metrics as { allInCount: number }).allInCount += 1;
      }
    } else if (ev.type === 'RADDOPPIO_CHOSEN') {
      (metrics as { raddoppioOffered: number }).raddoppioOffered += 1;
      if (ev.leaveOnLane) {
        (metrics as { raddoppioLeft: number }).raddoppioLeft += 1;
      }
    } else if (ev.type === 'RADDOPPIO_RESOLVED') {
      if (ev.outcome === 'won') {
        (metrics as { raddoppioWon: number }).raddoppioWon += 1;
      }
    } else if (ev.type === 'LANE_REVEALED') {
      (metrics as { totalLanesRevealed: number }).totalLanesRevealed += 1;
      const bd = ev.breakdown;
      if (bd.isTie) {
        (metrics as { tiedLanes: number }).tiedLanes += 1;
      }
      if (bd.playerScores.length <= 1) {
        (metrics as { uncontestedLanes: number }).uncontestedLanes += 1;
      }
      for (const ps of bd.playerScores) {
        for (const c of ps.combos) {
          metrics.comboCounts[c.name] += 1;
        }
        if (ps.ecoBonus > 0) {
          (metrics as { ecoTriggers: number }).ecoTriggers += 1;
        }
        if (ps.ladroBonus > 0) {
          (metrics as { ladroTriggers: number }).ladroTriggers += 1;
        }
      }

      // Track house play & lane win on pre-reveal lane slots
      const laneBefore = stateBefore.lanes[ev.laneIndex];
      if (laneBefore !== undefined) {
        for (const [pidStr, pcs] of Object.entries(laneBefore.slotsByPlayer)) {
          const pid = Number(pidStr);
          const seenForPlayer = new Set<House>();
          for (const pc of pcs) {
            if (pc.card.house !== null) {
              metrics.houseStats[pc.card.house].plays += 1;
              seenForPlayer.add(pc.card.house);
            }
          }
          for (const h of seenForPlayer) {
            metrics.houseStats[h].laneAppearances += 1;
            if (bd.winnerId === pid) {
              metrics.houseStats[h].laneWins += 1;
            }
          }
        }
      }
    }
  }
}

export function recordGameEnd(
  metrics: BatchMetrics,
  acc: MutableGameAccumulator,
  finalState: GameState,
): void {
  const m = metrics as {
    games: number;
    draws: number;
    firstPlayerOra1Wins: number;
    totalActions: number;
    totalWinnerSigilli: number;
    totalWinnerVex: number;
    lanesWithBet: number;
    lanesWithFold: number;
  };
  m.games += 1;
  m.totalActions += acc.actions;
  m.lanesWithBet += acc.laneHadBet.size;
  m.lanesWithFold += acc.laneHadFold.size;

  const winners = finalState.winnerIds ?? [];
  if (finalState.isDraw) {
    m.draws += 1;
  }

  if (finalState.mode === 'solitaire') {
    const p0 = finalState.players[0];
    const bucket = metrics.solitaireWinsByDuration[finalState.duration];
    bucket.games += 1;
    if (p0 !== undefined) {
      bucket.totalSigilli += p0.sigilli;
      if (winners.includes(0)) {
        bucket.wins += 1;
        bucket.reachedGoal += 1;
        metrics.seatWins[0] = (metrics.seatWins[0] ?? 0) + 1;
        metrics.seatWinShares[0] = (metrics.seatWinShares[0] ?? 0) + 1;
      }
    }
  } else {
    if (winners.length > 0) {
      const share = 1 / winners.length;
      for (const w of winners) {
        metrics.seatWinShares[w] = (metrics.seatWinShares[w] ?? 0) + share;
        if (!finalState.isDraw) {
          metrics.seatWins[w] = (metrics.seatWins[w] ?? 0) + 1;
        }
      }
      if (winners.includes(acc.ora1FirstPlayerId)) {
        m.firstPlayerOra1Wins += share;
      }
      const firstW = finalState.players.find((p) => p.id === winners[0]);
      if (firstW !== undefined) {
        m.totalWinnerSigilli += firstW.sigilli;
        m.totalWinnerVex += firstW.vex;
      }
    }
  }

  for (const p of finalState.players) {
    const won = winners.includes(p.id) ? 1 / Math.max(1, winners.length) : 0;
    for (const r of p.relics) {
      metrics.relicStats[r.id].gamesOwned += 1;
      metrics.relicStats[r.id].gamesWon += won;
    }
  }
}

export function pct(num: number, den: number): string {
  if (den <= 0) {
    return '0.00%';
  }
  return `${((num / den) * 100).toFixed(2)}%`;
}

export function formatMetricsReport(m: BatchMetrics): string {
  const lines: string[] = [];
  lines.push(`=== ${m.label} (${m.games} games, ${m.playerCount}p, ${m.laneCount} lanes) ===`);
  if (m.playerCount === 1) {
    const totalWins = m.seatWinShares[0] ?? 0;
    lines.push(`Solitaire overall win rate: ${pct(totalWins, m.games)} (${totalWins}/${m.games})`);
    for (const dur of ['short', 'medium', 'long'] as const) {
      const b = m.solitaireWinsByDuration[dur];
      lines.push(
        `  - ${dur}: ${pct(b.wins, b.games)} (${b.wins}/${b.games}), avg Sigilli=${(b.totalSigilli / Math.max(1, b.games)).toFixed(2)}`,
      );
    }
  } else {
    const shares = m.seatWinShares.map((s, i) => `S${i}=${pct(s, m.games)}`).join(', ');
    const minShare = Math.min(...m.seatWinShares.map((s) => (s / m.games) * 100));
    const maxShare = Math.max(...m.seatWinShares.map((s) => (s / m.games) * 100));
    lines.push(
      `Seats: ${shares} | spread=${(maxShare - minShare).toFixed(2)}pp | Ora1-FirstPlayer=${pct(m.firstPlayerOra1Wins, m.games)} | Draws=${m.draws}`,
    );
  }
  lines.push(
    `Avg actions/game=${(m.totalActions / Math.max(1, m.games)).toFixed(1)} | Avg winner Sigilli=${(m.totalWinnerSigilli / Math.max(1, m.games)).toFixed(2)} | Avg winner Vex=${(m.totalWinnerVex / Math.max(1, m.games)).toFixed(2)}`,
  );
  lines.push(
    `Lanes=${m.totalLanesRevealed} | Tied=${pct(m.tiedLanes, m.totalLanesRevealed)} | Uncontested=${pct(m.uncontestedLanes, m.totalLanesRevealed)} | Fold/Response=${pct(m.foldResponses, m.bettingResponses)} | LanesWithFold/BetLanes=${pct(m.lanesWithFold, m.lanesWithBet)} | AllIn=${m.allInCount} | Raddoppio(left/offered=${pct(m.raddoppioLeft, m.raddoppioOffered)}, won=${m.raddoppioWon})`,
  );
  lines.push(
    `Combos/game: Coppia=${(m.comboCounts.coppia / m.games).toFixed(2)}, Scala=${(m.comboCounts.scala / m.games).toFixed(2)}, Affinita=${(m.comboCounts.affinita / m.games).toFixed(2)}, Dominio=${(m.comboCounts.dominio / m.games).toFixed(2)}, Eco=${(m.ecoTriggers / m.games).toFixed(2)}, Ladro=${(m.ladroTriggers / m.games).toFixed(2)}`,
  );
  const houseStr = HOUSES.map((h) => {
    const hs = m.houseStats[h];
    return `${h}:plays=${hs.plays},win=${pct(hs.laneWins, hs.laneAppearances)}`;
  }).join(' | ');
  lines.push(`Houses: ${houseStr}`);

  const baselineWin =
    m.playerCount === 1
      ? (m.seatWinShares[0] ?? 0) / Math.max(1, m.games)
      : 1 / m.playerCount;
  const relicStr = RELIC_IDS.map((r) => {
    const rs = m.relicStats[r];
    if (rs.gamesOwned === 0) {
      return `${r}:0`;
    }
    const wr = rs.gamesWon / rs.gamesOwned;
    const delta = ((wr - baselineWin) * 100).toFixed(2);
    return `${r}:${(wr * 100).toFixed(1)}%(${Number(delta) >= 0 ? '+' : ''}${delta}pp,n=${rs.gamesOwned})`;
  }).join(' | ');
  lines.push(`Relics: ${relicStr}`);
  return lines.join('\n');
}
