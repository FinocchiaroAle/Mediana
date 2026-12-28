import { isReducedMotionActive } from './motionEngine.ts';

/**
 * Damped harmonic spring ported verbatim from docs/meridiana-prototipo.html.
 * Returns a cancel function so re-renders or new gestures never fight each other.
 */
export function spring(
  set: (value: number) => void,
  from: number,
  to: number,
  k = 190,
  d = 17,
  onDone?: () => void,
): () => void {
  if (isReducedMotionActive() || typeof requestAnimationFrame !== 'function') {
    set(to);
    onDone?.();
    return () => {};
  }

  let x = from;
  let v = 0;
  let t = performance.now();
  let rafId = 0;
  let cancelled = false;

  const step = (n: number): void => {
    if (cancelled) return;
    const dt = Math.min((n - t) / 1000, 0.033);
    t = n;
    v += (-k * (x - to) - d * v) * dt;
    x += v * dt;
    if (Math.abs(v) + Math.abs(x - to) > 0.002) {
      set(x);
      rafId = requestAnimationFrame(step);
    } else {
      set(to);
      onDone?.();
    }
  };

  step(t);

  return () => {
    cancelled = true;
    if (rafId !== 0) cancelAnimationFrame(rafId);
  };
}
