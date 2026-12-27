import { CUSTODE_BAG_TEMPLATE, SOLITAIRE_UNLOCK_ORDER } from './constants.ts';
import { shuffle } from './rng.ts';
import type { JokerId, LawId, RelicId, SolitaireCalibration } from './types.ts';

export function computeCustodeTarget(
  laneIndex: number,
  ora: number,
  calibration: SolitaireCalibration,
): number {
  const offset = calibration.laneOffsets[laneIndex] ?? 0;
  const raw = calibration.baseTarget + calibration.oraSlope * (ora - 1) + offset;
  return Math.max(1, Math.round(raw));
}

export function computeSolitaireGoal(
  totalOre: number,
  calibration: SolitaireCalibration,
): number {
  return Math.max(1, Math.round(totalOre * calibration.goalMultiplier));
}

export function drawCustodeReinforcement(
  bag: readonly number[],
  rngState: number,
): readonly [number, readonly number[], number] {
  let workingBag = bag;
  let nextRng = rngState;

  if (workingBag.length === 0) {
    const [shuffled, updatedRng] = shuffle(CUSTODE_BAG_TEMPLATE, nextRng);
    workingBag = shuffled;
    nextRng = updatedRng;
  }

  const drawn = workingBag[0] ?? 0;
  const remaining = workingBag.slice(1);
  return [drawn, remaining, nextRng] as const;
}

export function computeCustodeTotal(
  target: number,
  reinforcement: number,
  law: LawId,
): number {
  if (law === 'inversione') {
    return Math.max(1, target - reinforcement);
  }
  return target + reinforcement;
}

export function didBeatCustode(
  playerForce: number,
  target: number,
  reinforcement: number,
  law: LawId,
): boolean {
  const custodeTotal = computeCustodeTotal(target, reinforcement, law);
  if (law === 'inversione') {
    return playerForce < custodeTotal;
  }
  return playerForce > custodeTotal;
}

export function getNextSolitaireUnlock(
  unlockedRelics: readonly RelicId[],
  unlockedJokers: readonly JokerId[],
): RelicId | 'jolly_ladro' | null {
  for (const item of SOLITAIRE_UNLOCK_ORDER) {
    if (item === 'jolly_ladro') {
      if (!unlockedJokers.includes('jolly_ladro')) {
        return item;
      }
    } else if (!unlockedRelics.includes(item)) {
      return item;
    }
  }
  return null;
}
