import { chooseAiAction } from '../../src/ai/index.ts';
import { createInitialGame, stepGame, toPublicView } from '../../src/engine/index.ts';
import type { AITier, DurationPreset } from '../../src/engine/types.ts';

interface MatchupResult {
  readonly games: number;
  readonly p0Wins: number;
  readonly p1Wins: number;
  readonly draws: number;
  readonly p0ScoreRate: number;
  readonly p0MaxMs: number;
  readonly p0P95Ms: number;
}

function runHeadToHead(
  tierA: AITier,
  tierB: AITier,
  games: number,
  duration: DurationPreset,
  baseSeed: number,
): MatchupResult {
  let p0Wins = 0;
  let p1Wins = 0;
  let draws = 0;
  const latenciesA: number[] = [];

  for (let g = 0; g < games; g++) {
    // Alternate seats every game for fairness
    const swap = g % 2 === 1;
    const seat0Tier = swap ? tierB : tierA;
    const seat1Tier = swap ? tierA : tierB;

    let state = createInitialGame({
      mode: '2p',
      duration,
      seed: (baseSeed + g * 7919) >>> 0,
      players: [
        { name: 'S0', seatType: 'ai', aiTier: seat0Tier },
        { name: 'S1', seatType: 'ai', aiTier: seat1Tier },
      ],
    });

    let steps = 0;
    while (state.phase !== 'game_over' && steps < 600) {
      const p = state.players.find((pl) => pl.id === state.activePlayerId)!;
      const tier = p.aiTier ?? 'novizio';
      const view = toPublicView(state, p.id);
      const t0 = performance.now();
      const action = chooseAiAction(view, tier, (baseSeed + g * 31 + steps) >>> 0);
      const dt = performance.now() - t0;
      if (tier === tierA) {
        latenciesA.push(dt);
      }
      const res = stepGame(state, action);
      if (res.error !== undefined) {
        throw new Error(`Illegal AI move (${tier}) in game ${g}: ${res.error}`);
      }
      state = res.state;
      steps++;
    }

    if (state.isDraw || state.winnerIds === null || state.winnerIds.length !== 1) {
      draws++;
    } else {
      const winnerSeat = state.winnerIds[0];
      const aWon = swap ? winnerSeat === 1 : winnerSeat === 0;
      if (aWon) {
        p0Wins++;
      } else {
        p1Wins++;
      }
    }
  }

  latenciesA.sort((a, b) => a - b);
  const p95Idx = Math.min(latenciesA.length - 1, Math.floor(latenciesA.length * 0.95));
  const p0MaxMs = latenciesA[latenciesA.length - 1] ?? 0;
  const p0P95Ms = latenciesA[p95Idx] ?? 0;
  const p0ScoreRate = (p0Wins + draws * 0.5) / games;

  return { games, p0Wins, p1Wins, draws, p0ScoreRate, p0MaxMs, p0P95Ms };
}

function main(): void {
  const tStart = performance.now();
  const stratVsNov = runHeadToHead('stratega', 'novizio', 500, 'medium', 202601);
  const oracVsStrat = runHeadToHead('oracolo', 'stratega', 400, 'medium', 202699);
  const totalSec = ((performance.now() - tStart) / 1000).toFixed(2);

  console.log('=== M5 AI Benchmark Results ===');
  console.log(
    `Stratega vs Novizio (${stratVsNov.games} games): Stratega=${stratVsNov.p0Wins}, Novizio=${stratVsNov.p1Wins}, Draws=${stratVsNov.draws}, WinScore=${(stratVsNov.p0ScoreRate * 100).toFixed(2)}% (P95=${stratVsNov.p0P95Ms.toFixed(2)}ms, Max=${stratVsNov.p0MaxMs.toFixed(2)}ms)`,
  );
  console.log(
    `Oracolo vs Stratega (${oracVsStrat.games} games): Oracolo=${oracVsStrat.p0Wins}, Stratega=${oracVsStrat.p1Wins}, Draws=${oracVsStrat.draws}, WinScore=${(oracVsStrat.p0ScoreRate * 100).toFixed(2)}% (P95=${oracVsStrat.p0P95Ms.toFixed(2)}ms, Max=${oracVsStrat.p0MaxMs.toFixed(2)}ms)`,
  );
  console.log(`Elapsed: ${totalSec}s`);
}

main();
