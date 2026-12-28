import { haptics } from '../audio/haptics.ts';
import { soundSynth } from '../audio/synth.ts';
import type { House } from '../engine/types.ts';
import { isReducedMotionActive, springAnimate } from './animEngine.ts';
import { createPokerChipSvg, createUiIconSvg } from './svg.ts';

const HOUSE_COLORS: Readonly<Record<House | 'jolly', string>> = {
  alba: '#e58f8a',
  zenit: '#e3ae6f',
  tramonto: '#80bf9a',
  notte: '#8fb0e0',
  jolly: '#d5b4ef',
};

export function playDealStagger(cardElements: readonly HTMLElement[]): void {
  if (isReducedMotionActive()) return;
  cardElements.forEach((el, idx) => {
    springAnimate(el, {
      fromY: 42,
      toY: 0,
      fromScale: 0.72,
      toScale: 1,
      fromOpacity: 0,
      toOpacity: 1,
      preset: 'soft',
      delayMs: idx * 45,
    });
  });
}

export function playDeploySlam(
  fxOverlay: HTMLElement,
  laneEl: HTMLElement | null,
  cardEl: HTMLElement | null,
  house: House | null,
): void {
  if (isReducedMotionActive()) return;
  if (cardEl !== null) {
    springAnimate(cardEl, {
      fromScale: 1.18,
      toScale: 1,
      fromScaleY: 0.86,
      toScaleY: 1,
      preset: 'juicy',
    });
  }
  if (laneEl !== null && typeof laneEl.getBoundingClientRect === 'function') {
    const r = laneEl.getBoundingClientRect();
    const wave = document.createElement('div');
    wave.className = 'fx-wave';
    wave.style.left = `${r.left}px`;
    wave.style.top = `${r.top}px`;
    wave.style.width = `${r.width}px`;
    wave.style.height = `${r.height}px`;
    wave.style.boxShadow = `inset 0 0 0 3px ${HOUSE_COLORS[house ?? 'jolly']}`;
    fxOverlay.append(wave);
    const anim = wave.animate?.(
      [
        { transform: 'scale(0.92)', opacity: 0.9 },
        { transform: 'scale(1.06)', opacity: 0 },
      ],
      { duration: 360, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    );
    if (anim) anim.onfinish = () => wave.remove();
    else wave.remove();
  }
}

export function flyPokerChipsToLane(
  fxOverlay: HTMLElement,
  fromEl: HTMLElement | null,
  toLaneEl: HTMLElement | null,
  amount: number,
): void {
  if (isReducedMotionActive() || fromEl === null || toLaneEl === null) return;
  const r1 = fromEl.getBoundingClientRect();
  const r2 = toLaneEl.getBoundingClientRect();
  const count = Math.min(3, Math.max(1, Math.ceil(amount / 2)));

  for (let i = 0; i < count; i++) {
    const den: 10 | 5 | 1 = amount >= 10 ? 10 : amount >= 5 ? 5 : 1;
    const chip = createPokerChipSvg(den, 22);
    chip.style.position = 'fixed';
    chip.style.left = `${r1.left + r1.width / 2 - 11}px`;
    chip.style.top = `${r1.top + r1.height / 2 - 11}px`;
    fxOverlay.append(chip);

    const dx = r2.left + r2.width / 2 - (r1.left + r1.width / 2) + (i - 1) * 6;
    const dy = r2.top + r2.height / 2 - (r1.top + r1.height / 2);
    const anim = chip.animate?.(
      [
        { transform: 'translate3d(0,0,0) scale(0.8)', opacity: 0.9 },
        { transform: `translate3d(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.5 - 38).toFixed(1)}px, 0) scale(1.18)`, opacity: 1 },
        { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.95)`, opacity: 0 },
      ],
      { duration: 380, delay: i * 55, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    );
    if (anim) anim.onfinish = () => chip.remove();
    else chip.remove();
  }
}

export function playComboHopAndRollup(
  laneEl: HTMLElement | null,
  scoreEl: HTMLElement | null,
  targetScore: number,
  comboIndex: number,
): void {
  soundSynth.playCombo(comboIndex);
  haptics.tap();

  if (!isReducedMotionActive() && laneEl !== null) {
    const cards = Array.from(laneEl.querySelectorAll<HTMLElement>('.lane-self-zone .m-card'));
    cards.forEach((c, idx) => {
      springAnimate(c, {
        fromY: -12,
        toY: 0,
        fromScale: 1.1,
        toScale: 1,
        preset: 'snappy',
        delayMs: 70 + idx * 45, // 70ms combo hit-stop
      });
    });
  }

  if (scoreEl !== null) {
    animateScoreRollup(scoreEl, targetScore, 240);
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
    const val = Math.round(startVal + (target - startVal) * p);
    el.textContent = String(val);
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function playLaneWinBurst(
  fxOverlay: HTMLElement,
  laneEl: HTMLElement | null,
  winnerTargetEl: HTMLElement | null,
  accentColor = '#e3ae6f',
): void {
  soundSynth.playSigillo();
  haptics.win();
  if (isReducedMotionActive() || laneEl === null) return;

  const r = laneEl.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;

  for (let i = 0; i < 10; i++) {
    const dot = document.createElement('span');
    dot.className = 'fx-particle';
    dot.style.left = `${cx}px`;
    dot.style.top = `${cy}px`;
    dot.style.background = accentColor;
    fxOverlay.append(dot);
    const angle = (Math.PI * 2 * i) / 10;
    const dist = 36 + (i % 3) * 14;
    const anim = dot.animate?.(
      [
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
        {
          transform: `translate3d(${(Math.cos(angle) * dist).toFixed(1)}px, ${(Math.sin(angle) * dist).toFixed(1)}px, 0) scale(0.2)`,
          opacity: 0,
        },
      ],
      { duration: 420, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    );
    if (anim) anim.onfinish = () => dot.remove();
    else dot.remove();
  }

  if (winnerTargetEl !== null) {
    const tr = winnerTargetEl.getBoundingClientRect();
    const sig = createUiIconSvg('sigillo', 22);
    sig.style.position = 'fixed';
    sig.style.left = `${cx - 11}px`;
    sig.style.top = `${cy - 11}px`;
    sig.style.color = '#e3ae6f';
    fxOverlay.append(sig);
    const dx = tr.left + tr.width / 2 - cx;
    const dy = tr.top + tr.height / 2 - cy;
    const anim = sig.animate?.(
      [
        { transform: 'translate3d(0,0,0) scale(1.2)', opacity: 1 },
        { transform: `translate3d(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.5 - 28).toFixed(1)}px, 0) scale(1.35)`, opacity: 1 },
        { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.75)`, opacity: 0 },
      ],
      { duration: 460, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    );
    if (anim) anim.onfinish = () => sig.remove();
    else sig.remove();
  }
}

export function playPhaseBanner(fxOverlay: HTMLElement, text: string): void {
  if (isReducedMotionActive()) return;
  const banner = document.createElement('div');
  banner.className = 'micro-toast';
  banner.style.bottom = 'auto';
  banner.style.top = '72px';
  banner.textContent = text;
  fxOverlay.append(banner);
  const anim = banner.animate?.(
    [
      { transform: 'translate3d(-50%, -14px, 0) scale(0.92)', opacity: 0 },
      { transform: 'translate3d(-50%, 0px, 0) scale(1.03)', opacity: 1, offset: 0.25 },
      { transform: 'translate3d(-50%, 0px, 0) scale(1)', opacity: 1, offset: 0.78 },
      { transform: 'translate3d(-50%, -10px, 0) scale(0.96)', opacity: 0 },
    ],
    { duration: 920, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
  );
  if (anim) anim.onfinish = () => banner.remove();
  else banner.remove();
}

export function playEndGameCascade(fxOverlay: HTMLElement): void {
  soundSynth.playFanfare();
  if (isReducedMotionActive()) return;
  const width = Math.min(480, window.innerWidth);
  const height = window.innerHeight;
  for (let i = 0; i < 10; i++) {
    const den: 10 | 5 | 1 = i % 3 === 0 ? 10 : i % 3 === 1 ? 5 : 1;
    const chip = createPokerChipSvg(den, 22);
    chip.style.position = 'fixed';
    chip.style.left = `${20 + ((i * 41) % Math.max(100, width - 60))}px`;
    chip.style.top = '-28px';
    fxOverlay.append(chip);
    const anim = chip.animate?.(
      [
        { transform: 'translate3d(0,0,0) rotate(0deg)', opacity: 1 },
        { transform: `translate3d(${(i % 2 === 0 ? 22 : -22)}px, ${height + 40}px, 0) rotate(${i % 2 === 0 ? 220 : -220}deg)`, opacity: 0.2 },
      ],
      { duration: 1100 + (i % 4) * 140, delay: i * 60, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    );
    if (anim) anim.onfinish = () => chip.remove();
    else chip.remove();
  }
}
