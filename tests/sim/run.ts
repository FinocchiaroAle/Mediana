import {
  BASELINE_SOLITAIRE_CALIBRATION,
  DEFAULT_SOLITAIRE_CALIBRATION,
  RELIC_IDS,
} from '../../src/engine/constants.ts';
import { nextUint32, normalizeSeed } from '../../src/engine/rng.ts';
import { createInitialGame, stepGame } from '../../src/engine/reducer.ts';
import { toPublicView } from '../../src/engine/publicView.ts';
import type {
  DurationPreset,
  GameConfig,
  GameMode,
  SolitaireCalibration,
} from '../../src/engine/types.ts';
import { planningBot, randomBot, type SimBot } from './bots.ts';
import {
  createBatchMetrics,
  createGameAccumulator,
  formatMetricsReport,
  pct,
  recordGameEnd,
  recordStepEvents,
  type BatchMetrics,
} from './metrics.ts';

function makeRng(seed: number): () => number {
  let state = normalizeSeed(seed);
  return () => {
    const [val, next] = nextUint32(state);
    state = next;
    return val / 4294967296;
  };
}

function playSingleGame(
  config: GameConfig,
  bots: readonly SimBot[],
  metrics: BatchMetrics,
  botRngSeed: number,
): { winnerIds: readonly number[]; isDraw: boolean } {
  let state = createInitialGame(config);
  const acc = createGameAccumulator(state.firstPlayerId);
  const rng = makeRng(botRngSeed);

  let steps = 0;
  while (state.phase !== 'game_over') {
    steps += 1;
    if (steps > 2000) {
      throw new Error(`Game exceeded 2000 steps in phase ${state.phase}`);
    }
    const actorId = state.activePlayerId;
    const view = toPublicView(state, actorId);
    const bot = bots[actorId] ?? planningBot;
    const action = bot(view, rng);
    const res = stepGame(state, action);
    if (res.error !== undefined) {
      throw new Error(`Illegal action in sim: ${res.error} (${action.type})`);
    }
    recordStepEvents(metrics, acc, state, res.state, res.events);
    state = res.state;
  }

  recordGameEnd(metrics, acc, state);
  return {
    winnerIds: state.winnerIds ?? [],
    isDraw: state.isDraw,
  };
}

function runMultiplayerBatch(
  label: string,
  mode: Exclude<GameMode, 'solitaire'>,
  games: number,
  laneCount: 3 | 4,
  baseSeed: number,
): BatchMetrics {
  const playerCount = mode === '2p' ? 2 : mode === '3p' ? 3 : 4;
  const metrics = createBatchMetrics(label, playerCount, laneCount);
  const bots: SimBot[] = Array.from({ length: playerCount }, () => planningBot);
  const players = Array.from({ length: playerCount }, (_, i) => ({
    name: `Bot ${i}`,
    seatType: 'ai' as const,
    aiTier: 'stratega' as const,
  }));

  for (let g = 0; g < games; g++) {
    playSingleGame(
      {
        mode,
        duration: 'medium',
        seed: baseSeed + g * 97 + 1,
        laneCount,
        players,
      },
      bots,
      metrics,
      baseSeed + g * 131 + 7,
    );
  }
  return metrics;
}

function runSolitaireBatch(
  label: string,
  gamesPerDuration: number,
  calibration: SolitaireCalibration,
  baseSeed: number,
): BatchMetrics {
  const metrics = createBatchMetrics(label, 1, 3);
  const durations: readonly DurationPreset[] = ['short', 'medium', 'long'];
  const players = [{ name: 'Solitario', seatType: 'ai' as const, aiTier: 'stratega' as const }];

  let idx = 0;
  for (const duration of durations) {
    for (let g = 0; g < gamesPerDuration; g++) {
      idx += 1;
      playSingleGame(
        {
          mode: 'solitaire',
          duration,
          seed: baseSeed + idx * 101 + 3,
          players,
          unlockedRelics: RELIC_IDS.filter((r) => r !== 'lanterna' && r !== 'scambio'),
          unlockedJokers: ['jolly_eco', 'jolly_ladro'],
          solitaireCalibration: calibration,
        },
        [planningBot],
        metrics,
        baseSeed + idx * 149 + 11,
      );
    }
  }
  return metrics;
}

function runPlanningVsRandomBatch(
  games2p: number,
  games3p: number,
  games4p: number,
  baseSeed: number,
): {
  readonly totalGames: number;
  readonly planningShare2p: number;
  readonly planningShare3p: number;
  readonly planningShare4p: number;
  readonly overallPlanningWinRate: number;
} {
  let wins2p = 0;
  const dummy2p = createBatchMetrics('PvR-2p', 2, 3);
  for (let g = 0; g < games2p; g++) {
    const planningSeat = g % 2;
    const bots: SimBot[] = [0, 1].map((s) => (s === planningSeat ? planningBot : randomBot));
    const res = playSingleGame(
      {
        mode: '2p',
        duration: 'medium',
        seed: baseSeed + g * 83 + 5,
        players: [
          { name: 'P0', seatType: 'ai', aiTier: 'stratega' },
          { name: 'P1', seatType: 'ai', aiTier: 'novizio' },
        ],
      },
      bots,
      dummy2p,
      baseSeed + g * 193 + 9,
    );
    if (res.winnerIds.includes(planningSeat)) {
      wins2p += 1 / res.winnerIds.length;
    }
  }

  let wins3p = 0;
  const dummy3p = createBatchMetrics('PvR-3p', 3, 3);
  for (let g = 0; g < games3p; g++) {
    const planningSeat = g % 3;
    const bots: SimBot[] = [0, 1, 2].map((s) =>
      s === planningSeat ? planningBot : randomBot,
    );
    const res = playSingleGame(
      {
        mode: '3p',
        duration: 'medium',
        seed: baseSeed + 250000 + g * 87 + 5,
        laneCount: 3,
        players: [
          { name: 'P0', seatType: 'ai', aiTier: 'stratega' },
          { name: 'P1', seatType: 'ai', aiTier: 'novizio' },
          { name: 'P2', seatType: 'ai', aiTier: 'novizio' },
        ],
      },
      bots,
      dummy3p,
      baseSeed + 250000 + g * 197 + 9,
    );
    if (res.winnerIds.includes(planningSeat)) {
      wins3p += 1 / res.winnerIds.length;
    }
  }

  let wins4p = 0;
  const dummy4p = createBatchMetrics('PvR-4p', 4, 4);
  for (let g = 0; g < games4p; g++) {
    const planningSeat = g % 4;
    const bots: SimBot[] = [0, 1, 2, 3].map((s) =>
      s === planningSeat ? planningBot : randomBot,
    );
    const res = playSingleGame(
      {
        mode: '4p',
        duration: 'medium',
        seed: baseSeed + 500000 + g * 89 + 5,
        players: [
          { name: 'P0', seatType: 'ai', aiTier: 'stratega' },
          { name: 'P1', seatType: 'ai', aiTier: 'novizio' },
          { name: 'P2', seatType: 'ai', aiTier: 'novizio' },
          { name: 'P3', seatType: 'ai', aiTier: 'novizio' },
        ],
      },
      bots,
      dummy4p,
      baseSeed + 500000 + g * 199 + 9,
    );
    if (res.winnerIds.includes(planningSeat)) {
      wins4p += 1 / res.winnerIds.length;
    }
  }

  const totalGames = games2p + games3p + games4p;
  return {
    totalGames,
    planningShare2p: wins2p / games2p,
    planningShare3p: wins3p / games3p,
    planningShare4p: wins4p / games4p,
    overallPlanningWinRate: (wins2p + wins3p + wins4p) / totalGames,
  };
}

function main(): void {
  const startMs = Date.now();
  const baseSeed = 20261227;

  const batch2p = runMultiplayerBatch('Batch A: 2p (3 lanes)', '2p', 2500, 3, baseSeed + 10000);
  const batch3p3L = runMultiplayerBatch('Batch B: 3p (3 lanes)', '3p', 2000, 3, baseSeed + 200000);
  const batch3p4L = runMultiplayerBatch('Batch C: 3p (4 lanes)', '3p', 2000, 4, baseSeed + 400000);
  const batch4p = runMultiplayerBatch('Batch D: 4p (4 lanes)', '4p', 2500, 4, baseSeed + 600000);

  const solBaseline = runSolitaireBatch(
    'Batch E: Solitaire BASELINE',
    500,
    BASELINE_SOLITAIRE_CALIBRATION,
    baseSeed + 800000,
  );
  const solCalibrated = runSolitaireBatch(
    'Batch F: Solitaire CALIBRATED (DEFAULT)',
    500,
    DEFAULT_SOLITAIRE_CALIBRATION,
    baseSeed + 900000,
  );

  const pvr = runPlanningVsRandomBatch(1000, 250, 250, baseSeed + 1000000);

  const totalGames =
    batch2p.games +
    batch3p3L.games +
    batch3p4L.games +
    batch4p.games +
    solBaseline.games +
    solCalibrated.games +
    pvr.totalGames;
  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(2);

  console.log(`MERIDIANA M1 HEADLESS SIMULATION — Total Games: ${totalGames} (${elapsedSec}s)`);
  console.log('');
  console.log(formatMetricsReport(batch2p));
  console.log('');
  console.log(formatMetricsReport(batch3p3L));
  console.log('');
  console.log(formatMetricsReport(batch3p4L));
  console.log('');
  console.log(formatMetricsReport(batch4p));
  console.log('');
  console.log(formatMetricsReport(solBaseline));
  console.log('');
  console.log(formatMetricsReport(solCalibrated));
  console.log('');
  console.log(
    `Batch G: Planning vs Random (${pvr.totalGames} games): 2p=${pct(pvr.planningShare2p, 1)}, 3p=${pct(pvr.planningShare3p, 1)}, 4p=${pct(pvr.planningShare4p, 1)}, overall=${pct(pvr.overallPlanningWinRate, 1)}`,
  );
}

main();
