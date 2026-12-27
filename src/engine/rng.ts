export function normalizeSeed(seed: number): number {
  const s = seed >>> 0;
  return s === 0 ? 0x6d2b79f5 : s;
}

export function nextUint32(rngState: number): readonly [number, number] {
  let state = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = (t ^ (t >>> 14)) >>> 0;
  return [value, state] as const;
}

export function nextInt(rngState: number, maxExclusive: number): readonly [number, number] {
  if (maxExclusive <= 0 || !Number.isInteger(maxExclusive)) {
    throw new RangeError(`maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
  const [raw, nextState] = nextUint32(rngState);
  return [raw % maxExclusive, nextState] as const;
}

export function shuffle<T>(
  items: readonly T[],
  rngState: number,
): readonly [readonly T[], number] {
  const arr = items.slice();
  let state = rngState >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    const [j, nextState] = nextInt(state, i + 1);
    state = nextState;
    const temp = arr[i];
    const swapVal = arr[j];
    if (temp !== undefined && swapVal !== undefined) {
      arr[i] = swapVal;
      arr[j] = temp;
    }
  }
  return [arr, state] as const;
}
