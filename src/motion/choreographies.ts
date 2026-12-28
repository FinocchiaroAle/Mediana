import { haptics } from '../audio/haptics.ts';
import { soundSynth } from '../audio/synth.ts';
import type { House } from '../engine/types.ts';
import { createPokerChipSvg } from '../ui/chips.ts';
import { createUiIconSvg } from '../ui/icons.ts';
import { ANIM_PRIORITY, isReducedMotionActive, motionEngine } from './motionEngine.ts';

const HOUSE_COLORS: Readonly<Record<House | 'jolly', string>> = {
  alba: '#e58f8a',
  zenit: '#e3ae6f',
  tramonto: '#80bf9a',
  notte: '#8fb0e0',
  jolly: '#d5b4ef',
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function spawnParticleBurst(
  fxOverlay: HTMLElement,
  cx: number,
  cy: number,
  color: string,
  count: number,
): void {
  if (isReducedMotionActive()) return;
  const capped = Math.min(14, count);
  for (let i = 0; i < capped; i++) {
    const dot = document.createElement('span');
    dot.className = 'fx-particle';
    dot.style.left = `${cx - 4}px`;
    dot.style.top = `${cy - 4}px`;
    dot.style.background = color;
    fxOverlay.append(dot);
    const angle = (Math.PI * 2 * i) / capped + (i % 2) * 0.18;
    const dist = 30 + (i % 4) * 12;
    const remove = () => dot.remove();
    const untrack = motionEngine.registerTransientCleanup(remove);
    motionEngine.spring(dot, {
      fromX: 0,
      fromY: 0,
      toX: Math.cos(angle) * dist,
      toY: Math.sin(angle) * dist,
      fromScale: 1.1,
      toScale: 0.15,
      fromOpacity: 1,
      toOpacity: 0,
      preset: 'soft',
      onFinish: () => {
        untrack();
        remove();
      },
    });
  }
}

/** 0. Cambio schermata / tab (300ms morph/fade respecting reduced motion). */
export function playScreenTransition(el: HTMLElement | null): void {
  if (el === null || typeof el.animate !== 'function') return;
  if (isReducedMotionActive()) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
    return;
  }
  el.animate(
    [
      { opacity: 0, transform: 'translate3d(0, 8px, 0) scale(0.985)' },
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
    ],
    { duration: 300, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
  );
}

/** 1. Distribuzione: cards fly from deck origin sequentially with shrinking non-uniform stagger + spin. */
export function playDealSequence(cardElements: readonly HTMLElement[], deckOriginEl?: HTMLElement | null): void {
  if (isReducedMotionActive() || cardElements.length === 0) return;
  const originRect = deckOriginEl?.getBoundingClientRect() ?? null;
  let accumDelay = 0;

  cardElements.forEach((el, idx) => {
    const r = el.getBoundingClientRect();
    const dx = originRect !== null ? originRect.left + originRect.width / 2 - (r.left + r.width / 2) : -60;
    const dy = originRect !== null ? originRect.top + originRect.height / 2 - (r.top + r.height / 2) : -140;
    motionEngine.spring(el, {
      fromX: dx,
      fromY: dy,
      toX: 0,
      toY: 0,
      fromRotate: (idx % 2 === 0 ? -1 : 1) * 18,
      toRotate: 0,
      fromScale: 0.65,
      toScale: 1,
      fromOpacity: 0,
      toOpacity: 1,
      preset: 'soft',
      priority: ANIM_PRIORITY.NORMAL,
      delayMs: accumDelay,
    });
    // Non-uniform shrinking stagger (Wave, not metronome)
    accumDelay += Math.max(24, 52 - idx * 4);
  });
}

/** 2. Selezione: brief anticipation dip -> spring lift + 3D shimmer inside reserved space. */
export function playCardSelect(cardEl: HTMLElement | null): void {
  if (cardEl === null || isReducedMotionActive()) return;
  motionEngine.spring(cardEl, {
    fromY: 4,
    toY: 0,
    fromScale: 0.96,
    toScale: 1,
    velocityY: -220,
    preset: 'snappy',
    priority: ANIM_PRIORITY.HIGH,
  });
}

/** 3. Posa: anticipation -> squash & stretch impact -> light wave & House particles. */
export function playDeployImpact(
  fxOverlay: HTMLElement,
  laneEl: HTMLElement | null,
  cardEl: HTMLElement | null,
  house: House | null,
): void {
  soundSynth.playCardSlam();
  haptics.tap();
  if (isReducedMotionActive()) return;

  if (cardEl !== null) {
    motionEngine.spring(cardEl, {
      fromScale: 1.24,
      fromScaleY: 0.78,
      toScale: 1,
      toScaleY: 1,
      preset: 'juicy',
      priority: ANIM_PRIORITY.HIGH,
    });
  }

  if (laneEl !== null) {
    const color = HOUSE_COLORS[house ?? 'jolly'];
    const r = laneEl.getBoundingClientRect();
    const wave = document.createElement('div');
    wave.className = 'fx-wave';
    wave.style.left = `${r.left}px`;
    wave.style.top = `${r.top}px`;
    wave.style.width = `${r.width}px`;
    wave.style.height = `${r.height}px`;
    wave.style.boxShadow = `inset 0 0 0 3px ${color}`;
    fxOverlay.append(wave);

    const removeWave = () => wave.remove();
    const untrack = motionEngine.registerTransientCleanup(removeWave);
    motionEngine.spring(wave, {
      fromScale: 0.94,
      toScale: 1.04,
      fromOpacity: 0.9,
      toOpacity: 0,
      preset: 'soft',
      onFinish: () => {
        untrack();
        removeWave();
      },
    });

    const cardRect = cardEl?.getBoundingClientRect();
    const px = cardRect ? cardRect.left + cardRect.width / 2 : r.left + r.width / 2;
    const py = cardRect ? cardRect.top + cardRect.height / 2 : r.top + r.height / 2;
    spawnParticleBurst(fxOverlay, px, py, color, 8);
  }
}

/** 4. Carta coperta: spins 180deg in flight before landing with sundial back. */
export function playFaceDownFlipDeploy(cardEl: HTMLElement | null): void {
  soundSynth.playFlip();
  if (cardEl === null || isReducedMotionActive() || typeof cardEl.animate !== 'function') return;
  cardEl.animate(
    [
      { transform: 'perspective(500px) translateY(-16px) rotateY(180deg) scale(1.12)' },
      { transform: 'perspective(500px) translateY(0) rotateY(0deg) scale(1)' },
    ],
    { duration: 360, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
  );
}

/** 5. Puntata: >= 28px poker chips fly along an arc into the lane pot with bounce & varied clinks. */
export function playBetChipsArc(
  fxOverlay: HTMLElement,
  fromEl: HTMLElement | null,
  toLaneEl: HTMLElement | null,
  amount: number,
): void {
  const count = Math.min(4, Math.max(1, Math.ceil(amount / 2)));
  for (let i = 0; i < count; i++) {
    window.setTimeout(() => soundSynth.playChip(i), i * 55);
  }
  haptics.confirm();
  if (isReducedMotionActive() || fromEl === null || toLaneEl === null) return;

  const r1 = fromEl.getBoundingClientRect();
  const r2 = toLaneEl.getBoundingClientRect();
  const den: 10 | 5 | 1 = amount >= 10 ? 10 : amount >= 5 ? 5 : 1;

  for (let i = 0; i < count; i++) {
    const chip = createPokerChipSvg(den, 28);
    chip.style.position = 'fixed';
    chip.style.left = `${r1.left + r1.width / 2 - 14}px`;
    chip.style.top = `${r1.top + r1.height / 2 - 14}px`;
    fxOverlay.append(chip);

    const dx = r2.left + r2.width - 42 - (r1.left + r1.width / 2) + (i - 1) * 4;
    const dy = r2.top + r2.height / 2 - (r1.top + r1.height / 2);
    const remove = () => chip.remove();
    const untrack = motionEngine.registerTransientCleanup(remove);

    if (typeof chip.animate === 'function') {
      const anim = chip.animate(
        [
          { transform: 'translate3d(0,0,0) scale(0.85)', opacity: 0.95 },
          { transform: `translate3d(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.5 - 44).toFixed(1)}px, 0) scale(1.16)`, opacity: 1, offset: 0.5 },
          { transform: `translate3d(${dx.toFixed(1)}px, ${(dy - 6).toFixed(1)}px, 0) scale(1.04)`, opacity: 1, offset: 0.85 },
          { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.95)`, opacity: 0 },
        ],
        { duration: 420, delay: i * 55, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
      anim.onfinish = () => {
        untrack();
        remove();
      };
    } else {
      untrack();
      remove();
    }
  }
}

/** 6. Rivelazione spotlight step on horizontal lane + score roll-up. */
export function playRevealLaneStep(laneEl: HTMLElement | null): void {
  soundSynth.playFlip();
  if (laneEl === null || isReducedMotionActive()) return;
  motionEngine.spring(laneEl, {
    fromScale: 0.97,
    toScale: 1,
    preset: 'juicy',
    priority: ANIM_PRIORITY.HIGH,
  });
}

/** 7. Combo: luminous SVG beam connecting cards + combo banner + hit-stop hop + stepped rollup. */
export function playComboLink(
  fxOverlay: HTMLElement,
  laneEl: HTMLElement | null,
  scoreEl: HTMLElement | null,
  comboLabel: string,
  targetScore: number,
  comboIndex: number,
): void {
  soundSynth.playCombo(comboIndex);
  haptics.tap();

  if (scoreEl !== null) {
    animateScoreRollup(scoreEl, targetScore, 280);
  }
  if (isReducedMotionActive() || laneEl === null) return;

  const cards = Array.from(laneEl.querySelectorAll<HTMLElement>('.lane-slots--self .m-card'));
  cards.forEach((c, idx) => {
    motionEngine.spring(c, {
      fromY: -10,
      toY: 0,
      fromScale: 1.12,
      toScale: 1,
      preset: 'snappy',
      priority: ANIM_PRIORITY.HIGH,
      delayMs: 60 + idx * 45, // 60ms combo hit-stop
    });
  });

  if (cards.length >= 2) {
    const lr = laneEl.getBoundingClientRect();
    const rFirst = cards[0]!.getBoundingClientRect();
    const rLast = cards[cards.length - 1]!.getBoundingClientRect();
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.style.position = 'fixed';
    svg.style.left = '0';
    svg.style.top = '0';
    svg.style.width = '100%';
    svg.style.height = '100%';
    svg.style.pointerEvents = 'none';
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(rFirst.left + rFirst.width / 2));
    line.setAttribute('y1', String(rFirst.top + rFirst.height / 2));
    line.setAttribute('x2', String(rLast.left + rLast.width / 2));
    line.setAttribute('y2', String(rLast.top + rLast.height / 2));
    line.setAttribute('stroke', '#f7e1a0');
    line.setAttribute('stroke-width', '3');
    line.setAttribute('stroke-linecap', 'round');
    svg.append(line);

    const badge = document.createElement('div');
    badge.className = 'fx-combo-badge';
    badge.style.left = `${lr.left + lr.width / 2}px`;
    badge.style.top = `${lr.top + lr.height / 2 - 14}px`;
    badge.textContent = comboLabel;

    fxOverlay.append(svg, badge);
    const cleanup = () => {
      svg.remove();
      badge.remove();
    };
    const untrack = motionEngine.registerTransientCleanup(cleanup);
    motionEngine.spring(badge, {
      fromY: 6,
      toY: -8,
      fromScale: 0.85,
      toScale: 1,
      fromOpacity: 1,
      toOpacity: 0,
      preset: 'juicy',
      delayMs: 360,
      onFinish: () => {
        untrack();
        cleanup();
      },
    });
  }
}

export function animateScoreRollup(el: HTMLElement, target: number, durationMs = 260): void {
  const startVal = Number.parseInt(el.textContent ?? '0', 10) || 0;
  if (isReducedMotionActive() || startVal === target) {
    el.textContent = String(target);
    return;
  }
  const t0 = performance.now();
  const tick = (now: number) => {
    const p = Math.min(1, (now - t0) / durationMs);
    el.textContent = String(Math.round(startVal + (target - startVal) * p));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** 8. Vittoria fascia: flood tint, particles burst, Sigillo flies along curved arc to winner score. */
export function playLaneVictory(
  fxOverlay: HTMLElement,
  laneEl: HTMLElement | null,
  winnerTargetEl: HTMLElement | null,
  winnerColor = '#e3ae6f',
): void {
  soundSynth.playSigillo();
  haptics.win();
  if (isReducedMotionActive() || laneEl === null) return;

  motionEngine.addTrauma(laneEl, 0.25);
  const r = laneEl.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  spawnParticleBurst(fxOverlay, cx, cy, winnerColor, 12);

  if (winnerTargetEl !== null) {
    const tr = winnerTargetEl.getBoundingClientRect();
    const sig = createUiIconSvg('sigillo', 26);
    sig.style.position = 'fixed';
    sig.style.left = `${cx - 13}px`;
    sig.style.top = `${cy - 13}px`;
    sig.style.color = '#e3ae6f';
    fxOverlay.append(sig);

    const dx = tr.left + tr.width / 2 - cx;
    const dy = tr.top + tr.height / 2 - cy;
    const remove = () => sig.remove();
    const untrack = motionEngine.registerTransientCleanup(remove);
    if (typeof sig.animate === 'function') {
      const anim = sig.animate(
        [
          { transform: 'translate3d(0,0,0) scale(1.2)', opacity: 1 },
          { transform: `translate3d(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.5 - 32).toFixed(1)}px, 0) scale(1.4)`, opacity: 1, offset: 0.45 },
          { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.75)`, opacity: 0 },
        ],
        { duration: 480, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
      anim.onfinish = () => {
        untrack();
        remove();
      };
    } else {
      untrack();
      remove();
    }
  }
}

/** 9. Sconfitta fascia: cards dim and glide smoothly downward/away. */
export function playLaneDefeat(laneEl: HTMLElement | null): void {
  soundSynth.playDefeat();
  if (laneEl === null || isReducedMotionActive()) return;
  const cards = Array.from(laneEl.querySelectorAll<HTMLElement>('.lane-slots--self .m-card'));
  cards.forEach((c, idx) => {
    c.classList.add('m-card--dimmed');
    motionEngine.spring(c, {
      fromY: 0,
      toY: 10,
      toOpacity: 0.42,
      preset: 'soft',
      delayMs: idx * 35,
      clearTransformOnFinish: false,
    });
  });
}

/** 10. Cambio Turno: golden sun sweeps an arc at the top while sky gradient changes tint. */
export function playTurnSunArc(fxOverlay: HTMLElement, turn: number, totalTurns: number): void {
  const skyEl = document.querySelector<HTMLElement>('.sky-wash');
  if (skyEl !== null) {
    const progress = totalTurns <= 1 ? 0 : (turn - 1) / (totalTurns - 1);
    const skyVar =
      progress < 0.3
        ? 'var(--sky-alba)'
        : progress < 0.65
          ? 'var(--sky-zenit)'
          : progress < 0.9
            ? 'var(--sky-tramonto)'
            : 'var(--sky-notte)';
    skyEl.style.setProperty('--sky-phase', skyVar);
  }

  if (isReducedMotionActive()) return;
  const width = Math.min(480, window.innerWidth || 360);
  const sun = document.createElement('div');
  sun.className = 'fx-sun-orb';
  fxOverlay.append(sun);

  const remove = () => sun.remove();
  const untrack = motionEngine.registerTransientCleanup(remove);
  if (typeof sun.animate === 'function') {
    const anim = sun.animate(
      [
        { transform: `translate3d(${Math.round(width * 0.12)}px, 68px, 0) scale(0.75)`, opacity: 0 },
        { transform: `translate3d(${Math.round(width * 0.5)}px, 34px, 0) scale(1.15)`, opacity: 0.95, offset: 0.5 },
        { transform: `translate3d(${Math.round(width * 0.88)}px, 68px, 0) scale(0.75)`, opacity: 0 },
      ],
      { duration: 680, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    );
    anim.onfinish = () => {
      untrack();
      remove();
    };
  } else {
    untrack();
    remove();
  }
}

/** 11. Fine partita: celebratory poker chip rain. */
export function playEndGameRain(fxOverlay: HTMLElement): void {
  soundSynth.playFanfare();
  if (isReducedMotionActive()) return;
  const width = Math.min(480, window.innerWidth || 360);
  const height = window.innerHeight || 640;

  for (let i = 0; i < 12; i++) {
    const den: 10 | 5 | 1 = i % 3 === 0 ? 10 : i % 3 === 1 ? 5 : 1;
    const chip = createPokerChipSvg(den, 28);
    chip.style.position = 'fixed';
    chip.style.left = `${16 + ((i * 39) % Math.max(120, width - 56))}px`;
    chip.style.top = '-34px';
    fxOverlay.append(chip);
    const remove = () => chip.remove();
    const untrack = motionEngine.registerTransientCleanup(remove);
    if (typeof chip.animate === 'function') {
      const anim = chip.animate(
        [
          { transform: 'translate3d(0,0,0) rotate(0deg)', opacity: 1 },
          { transform: `translate3d(${i % 2 === 0 ? 24 : -24}px, ${height + 40}px, 0) rotate(${i % 2 === 0 ? 240 : -240}deg)`, opacity: 0.2 },
        ],
        { duration: 1150 + (i % 4) * 130, delay: i * 55, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
      anim.onfinish = () => {
        untrack();
        remove();
      };
    } else {
      untrack();
      remove();
    }
  }
}
