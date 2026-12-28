export type SpringPreset = 'snappy' | 'soft' | 'juicy';

interface SpringParams {
  readonly stiffness: number;
  readonly damping: number;
  readonly durationMs: number;
}

const PRESETS: Readonly<Record<SpringPreset, SpringParams>> = {
  snappy: { stiffness: 520, damping: 34, durationMs: 190 },
  soft: { stiffness: 240, damping: 25, durationMs: 310 },
  juicy: { stiffness: 340, damping: 19, durationMs: 380 },
};

const activeAnims = new WeakMap<HTMLElement, Animation[]>();

export function isReducedMotionActive(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-reduced-motion') === 'true') {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

export function cancelElementAnimations(el: HTMLElement): void {
  const list = activeAnims.get(el);
  if (list !== undefined) {
    for (const anim of list) {
      anim.cancel();
    }
    activeAnims.delete(el);
  }
}

function trackAnim(el: HTMLElement, anim: Animation): Animation {
  const list = activeAnims.get(el) ?? [];
  list.push(anim);
  activeAnims.set(el, list);
  anim.addEventListener('finish', () => {
    const cur = activeAnims.get(el);
    if (cur !== undefined) {
      activeAnims.set(
        el,
        cur.filter((a) => a !== anim),
      );
    }
  });
  return anim;
}

/** Numerically integrates a damped spring from 0 -> 1 to sample smooth WAAPI frames. */
function sampleSpringProgress(preset: SpringPreset, steps = 14): readonly number[] {
  const { stiffness, damping } = PRESETS[preset];
  const dt = 0.016;
  let pos = 0;
  let vel = 0;
  const values: number[] = [0];
  for (let i = 1; i < steps; i++) {
    const force = stiffness * (1 - pos) - damping * vel;
    vel += force * dt;
    pos += vel * dt;
    values.push(pos);
  }
  values.push(1);
  return values;
}

export function springAnimate(
  el: HTMLElement,
  opts: {
    readonly fromX?: number;
    readonly fromY?: number;
    readonly toX?: number;
    readonly toY?: number;
    readonly fromScale?: number;
    readonly toScale?: number;
    readonly fromScaleY?: number;
    readonly toScaleY?: number;
    readonly fromRotate?: number;
    readonly toRotate?: number;
    readonly fromOpacity?: number;
    readonly toOpacity?: number;
    readonly preset?: SpringPreset;
    readonly delayMs?: number;
  },
): Animation | null {
  if (typeof el.animate !== 'function') return null;

  cancelElementAnimations(el);
  const preset = opts.preset ?? 'snappy';

  if (isReducedMotionActive()) {
    const anim = el.animate(
      [
        { opacity: opts.fromOpacity ?? 0.6 },
        { opacity: opts.toOpacity ?? 1 },
      ],
      { duration: 90, easing: 'ease-out', fill: 'none' },
    );
    return trackAnim(el, anim);
  }

  const samples = sampleSpringProgress(preset, 14);
  const fx = opts.fromX ?? 0;
  const tx = opts.toX ?? 0;
  const fy = opts.fromY ?? 0;
  const ty = opts.toY ?? 0;
  const fs = opts.fromScale ?? 1;
  const ts = opts.toScale ?? 1;
  const fsy = opts.fromScaleY ?? fs;
  const tsy = opts.toScaleY ?? ts;
  const fr = opts.fromRotate ?? 0;
  const tr = opts.toRotate ?? 0;
  const fo = opts.fromOpacity ?? 1;
  const to = opts.toOpacity ?? 1;

  const frames: Keyframe[] = samples.map((t) => {
    const x = fx + (tx - fx) * t;
    const y = fy + (ty - fy) * t;
    const sx = fs + (ts - fs) * t;
    const sy = fsy + (tsy - fsy) * t;
    const r = fr + (tr - fr) * t;
    const op = Math.max(0, Math.min(1, fo + (to - fo) * Math.min(1, t * 1.15)));
    return {
      transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${r.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
      opacity: op,
    };
  });

  const anim = el.animate(frames, {
    duration: PRESETS[preset].durationMs,
    delay: opts.delayMs ?? 0,
    easing: 'linear',
    fill: opts.delayMs && opts.delayMs > 0 ? 'backwards' : 'none',
  });
  return trackAnim(el, anim);
}

export function shakeHorizontal(el: HTMLElement): void {
  if (typeof el.animate !== 'function' || isReducedMotionActive()) return;
  cancelElementAnimations(el);
  const anim = el.animate(
    [
      { transform: 'translate3d(0,0,0)' },
      { transform: 'translate3d(-7px,0,0)' },
      { transform: 'translate3d(6px,0,0)' },
      { transform: 'translate3d(-4px,0,0)' },
      { transform: 'translate3d(0,0,0)' },
    ],
    { duration: 240, easing: 'ease-out' },
  );
  trackAnim(el, anim);
}

export function captureCardRects(registry: ReadonlyMap<string, HTMLElement>): Map<string, DOMRect> {
  const rects = new Map<string, DOMRect>();
  for (const [id, el] of registry.entries()) {
    if (el.isConnected) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rects.set(id, r);
      }
    }
  }
  return rects;
}

export function flipAnimateCards(
  registry: ReadonlyMap<string, HTMLElement>,
  prevRects: ReadonlyMap<string, DOMRect>,
  preset: SpringPreset = 'soft',
): void {
  if (isReducedMotionActive()) return;
  for (const [id, el] of registry.entries()) {
    if (!el.isConnected) continue;
    const prev = prevRects.get(id);
    if (prev === undefined) continue;
    const next = el.getBoundingClientRect();
    if (next.width <= 0 || next.height <= 0) continue;

    const dx = prev.left + prev.width / 2 - (next.left + next.width / 2);
    const dy = prev.top + prev.height / 2 - (next.top + next.height / 2);
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue;

    const scaleRatio = Math.max(0.55, Math.min(1.4, prev.width / next.width));
    springAnimate(el, {
      fromX: dx,
      fromY: dy,
      toX: 0,
      toY: 0,
      fromScale: scaleRatio,
      toScale: 1,
      preset,
    });
  }
}
