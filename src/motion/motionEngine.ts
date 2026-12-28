// Unified Spring Physics Engine, Priority Queue, FLIP Tracker, Trauma Shake, & Tap-to-Skip.

export type SpringPreset = 'snappy' | 'soft' | 'juicy';

export const ANIM_PRIORITY = {
  AMBIENT: 0,
  NORMAL: 1,
  HIGH: 2,
  CRITICAL: 3,
} as const;

export type AnimPriority = (typeof ANIM_PRIORITY)[keyof typeof ANIM_PRIORITY];

interface SpringConfig {
  readonly stiffness: number;
  readonly damping: number;
}

const SPRING_CONFIGS: Readonly<Record<SpringPreset, SpringConfig>> = {
  snappy: { stiffness: 520, damping: 36 },
  soft: { stiffness: 250, damping: 31 },
  juicy: { stiffness: 330, damping: 18 },
};

export interface SpringTransformOpts {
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
  readonly velocityX?: number;
  readonly velocityY?: number;
  readonly preset?: SpringPreset;
  readonly priority?: AnimPriority;
  readonly delayMs?: number;
  readonly baseTransform?: string;
  readonly clearTransformOnFinish?: boolean;
  readonly onFinish?: () => void;
}

interface ActiveSpringTask {
  readonly el: HTMLElement;
  readonly priority: AnimPriority;
  readonly startTime: number;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotate: number;
  opacity: number;
  vx: number;
  vy: number;
  vsx: number;
  vsy: number;
  vr: number;
  readonly tx: number;
  readonly ty: number;
  readonly tsx: number;
  readonly tsy: number;
  readonly tr: number;
  readonly toOpacity: number;
  readonly config: SpringConfig;
  readonly baseTransform: string;
  readonly clearTransformOnFinish: boolean;
  readonly onFinish?: () => void;
}

interface ActiveTrauma {
  readonly el: HTMLElement;
  trauma: number;
  t: number;
}

export function isReducedMotionActive(): boolean {
  if (
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-reduced-motion') === 'true'
  ) {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

class MotionEngine {
  private readonly tasks = new Map<HTMLElement, ActiveSpringTask>();
  private readonly traumas = new Map<HTMLElement, ActiveTrauma>();
  private readonly transientCleanups = new Set<() => void>();
  private rafId = 0;
  private lastTickTime = 0;

  private applyTaskTransform(task: ActiveSpringTask): void {
    const tStr = `translate3d(${task.x.toFixed(2)}px, ${task.y.toFixed(2)}px, 0) rotate(${task.rotate.toFixed(2)}deg) scale(${task.scaleX.toFixed(3)}, ${task.scaleY.toFixed(3)})`;
    task.el.style.transform = task.baseTransform ? `${task.baseTransform} ${tStr}` : tStr;
    task.el.style.opacity = task.opacity.toFixed(3);
  }

  private finalizeTask(task: ActiveSpringTask): void {
    this.tasks.delete(task.el);
    if (task.clearTransformOnFinish) {
      task.el.style.transform = task.baseTransform;
    } else {
      task.x = task.tx;
      task.y = task.ty;
      task.scaleX = task.tsx;
      task.scaleY = task.tsy;
      task.rotate = task.tr;
      task.opacity = task.toOpacity;
      this.applyTaskTransform(task);
    }
    task.el.style.opacity = task.toOpacity === 1 ? '' : String(task.toOpacity);
    task.onFinish?.();
  }

  public spring(el: HTMLElement, opts: SpringTransformOpts): void {
    const priority = opts.priority ?? ANIM_PRIORITY.NORMAL;
    const existing = this.tasks.get(el);
    if (existing !== undefined && existing.priority > priority) {
      return;
    }

    if (isReducedMotionActive() || typeof window === 'undefined') {
      el.style.transform = opts.baseTransform ?? '';
      el.style.opacity = opts.toOpacity !== undefined && opts.toOpacity !== 1 ? String(opts.toOpacity) : '';
      opts.onFinish?.();
      return;
    }

    const hasExplicitFrom = opts.fromX !== undefined || opts.fromY !== undefined;
    const x0 = existing !== undefined && opts.fromX === undefined ? existing.x : (opts.fromX ?? 0);
    const y0 = existing !== undefined && opts.fromY === undefined ? existing.y : (opts.fromY ?? 0);
    const sx0 = existing !== undefined && opts.fromScale === undefined ? existing.scaleX : (opts.fromScale ?? 1);
    const sy0 =
      existing !== undefined && opts.fromScaleY === undefined && opts.fromScale === undefined
        ? existing.scaleY
        : (opts.fromScaleY ?? opts.fromScale ?? 1);
    const r0 = existing !== undefined && opts.fromRotate === undefined ? existing.rotate : (opts.fromRotate ?? 0);
    const o0 = opts.fromOpacity ?? (hasExplicitFrom ? 1 : (existing !== undefined ? existing.opacity : 1));

    const task: ActiveSpringTask = {
      el,
      priority,
      startTime: performance.now() + (opts.delayMs ?? 0),
      x: x0,
      y: y0,
      scaleX: sx0,
      scaleY: sy0,
      rotate: r0,
      opacity: o0,
      vx: opts.velocityX ?? (hasExplicitFrom ? 0 : (existing?.vx ?? 0)),
      vy: opts.velocityY ?? (hasExplicitFrom ? 0 : (existing?.vy ?? 0)),
      vsx: hasExplicitFrom ? 0 : (existing?.vsx ?? 0),
      vsy: hasExplicitFrom ? 0 : (existing?.vsy ?? 0),
      vr: hasExplicitFrom ? 0 : (existing?.vr ?? 0),
      tx: opts.toX ?? 0,
      ty: opts.toY ?? 0,
      tsx: opts.toScale ?? 1,
      tsy: opts.toScaleY ?? opts.toScale ?? 1,
      tr: opts.toRotate ?? 0,
      toOpacity: opts.toOpacity ?? 1,
      config: SPRING_CONFIGS[opts.preset ?? 'snappy'],
      baseTransform: opts.baseTransform ?? '',
      clearTransformOnFinish: opts.clearTransformOnFinish ?? true,
      ...(opts.onFinish !== undefined ? { onFinish: opts.onFinish } : {}),
    };

    if ((opts.delayMs ?? 0) > 0 && o0 < 1) {
      el.style.opacity = String(o0);
    }
    this.tasks.set(el, task);
    this.ensureLoop();
  }

  public addTrauma(el: HTMLElement, amount: number): void {
    if (isReducedMotionActive() || typeof window === 'undefined') return;
    const prev = this.traumas.get(el);
    this.traumas.set(el, {
      el,
      trauma: Math.min(1, (prev?.trauma ?? 0) + Math.max(0, amount)),
      t: prev?.t ?? 0,
    });
    this.ensureLoop();
  }

  public registerTransientCleanup(fn: () => void): () => void {
    this.transientCleanups.add(fn);
    return () => this.transientCleanups.delete(fn);
  }

  /** Interrupts and snaps all active animations cleanly so game state and UI stay in exact sync. */
  public skipAll(): void {
    for (const task of Array.from(this.tasks.values())) {
      this.finalizeTask(task);
    }
    for (const tr of Array.from(this.traumas.values())) {
      tr.el.style.transform = '';
    }
    this.traumas.clear();
    for (const fn of Array.from(this.transientCleanups)) {
      fn();
    }
    this.transientCleanups.clear();
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  public cancelElement(el: HTMLElement): void {
    this.tasks.delete(el);
    const tr = this.traumas.get(el);
    if (tr !== undefined) {
      tr.el.style.transform = '';
      this.traumas.delete(el);
    }
  }

  private ensureLoop(): void {
    if (this.rafId !== 0) return;
    this.lastTickTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    const rawDt = Math.min(0.05, Math.max(0.004, (now - this.lastTickTime) / 1000));
    this.lastTickTime = now;

    // 2 fixed substeps preserve spring stability even under 4x CPU throttling
    const subDt = rawDt / 2;

    for (const task of Array.from(this.tasks.values())) {
      if (!task.el.isConnected) {
        this.tasks.delete(task.el);
        continue;
      }
      if (now < task.startTime) continue;

      const { stiffness, damping } = task.config;
      for (let s = 0; s < 2; s++) {
        const ax = stiffness * (task.tx - task.x) - damping * task.vx;
        const ay = stiffness * (task.ty - task.y) - damping * task.vy;
        const asx = stiffness * (task.tsx - task.scaleX) - damping * task.vsx;
        const asy = stiffness * (task.tsy - task.scaleY) - damping * task.vsy;
        const ar = stiffness * (task.tr - task.rotate) - damping * task.vr;

        task.vx += ax * subDt;
        task.vy += ay * subDt;
        task.vsx += asx * subDt;
        task.vsy += asy * subDt;
        task.vr += ar * subDt;

        task.x += task.vx * subDt;
        task.y += task.vy * subDt;
        task.scaleX += task.vsx * subDt;
        task.scaleY += task.vsy * subDt;
        task.rotate += task.vr * subDt;
      }
      task.opacity += (task.toOpacity - task.opacity) * Math.min(1, rawDt * 18);

      const settled =
        Math.abs(task.tx - task.x) < 0.25 &&
        Math.abs(task.ty - task.y) < 0.25 &&
        Math.abs(task.tsx - task.scaleX) < 0.004 &&
        Math.abs(task.tsy - task.scaleY) < 0.004 &&
        Math.abs(task.tr - task.rotate) < 0.15 &&
        Math.abs(task.vx) < 3 &&
        Math.abs(task.vy) < 3 &&
        Math.abs(task.toOpacity - task.opacity) < 0.02;

      if (settled) {
        this.finalizeTask(task);
      } else {
        this.applyTaskTransform(task);
      }
    }

    for (const tr of Array.from(this.traumas.values())) {
      if (!tr.el.isConnected) {
        this.traumas.delete(tr.el);
        continue;
      }
      tr.trauma = Math.max(0, tr.trauma - 2.8 * rawDt);
      tr.t += rawDt * 36;
      if (tr.trauma <= 0.01) {
        tr.el.style.transform = '';
        this.traumas.delete(tr.el);
      } else {
        const mag = tr.trauma * tr.trauma;
        const ox = Math.sin(tr.t * 1.7) * 5 * mag;
        const oy = Math.sin(tr.t * 2.3) * 3.5 * mag;
        const rot = Math.sin(tr.t * 1.1) * 0.9 * mag;
        tr.el.style.transform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
      }
    }

    if (this.tasks.size > 0 || this.traumas.size > 0) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.rafId = 0;
    }
  };
}

export const motionEngine = new MotionEngine();

export function captureRects(registry: ReadonlyMap<string, HTMLElement>): Map<string, DOMRect> {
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

export function animateFlip(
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

    const scaleRatio = Math.max(0.58, Math.min(1.38, prev.width / next.width));
    motionEngine.spring(el, {
      fromX: dx,
      fromY: dy,
      toX: 0,
      toY: 0,
      fromScale: scaleRatio,
      toScale: 1,
      preset,
      priority: ANIM_PRIORITY.HIGH,
      clearTransformOnFinish: true,
    });
  }
}

export function horizontalErrorShake(el: HTMLElement): void {
  motionEngine.spring(el, {
    fromX: -10,
    toX: 0,
    velocityX: 480,
    preset: 'juicy',
    priority: ANIM_PRIORITY.HIGH,
  });
}
