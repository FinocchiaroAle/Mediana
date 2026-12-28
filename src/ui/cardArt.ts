import type { Card } from '../engine/types.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function tierOf(value: number): 1 | 2 | 3 | 4 {
  if (value <= 3) return 1;
  if (value <= 6) return 2;
  if (value <= 9) return 3;
  return 4;
}

/** Progressive geometric artwork unique to each House and scaled in complexity by card value. */
export function createCardCenterArtSvg(card: Card): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('m-card__art-svg');

  const ink = 'currentColor';
  const tier = tierOf(card.value);

  if (card.kind === 'jolly_eco') {
    svg.append(
      el('circle', { cx: 26, cy: 32, r: 15, fill: 'none', stroke: ink, 'stroke-width': 2 }),
      el('circle', { cx: 38, cy: 32, r: 15, fill: 'none', stroke: ink, 'stroke-width': 2 }),
      el('circle', { cx: 26, cy: 32, r: 8, fill: 'none', stroke: ink, 'stroke-width': 1.4, opacity: 0.65 }),
      el('circle', { cx: 38, cy: 32, r: 8, fill: 'none', stroke: ink, 'stroke-width': 1.4, opacity: 0.65 }),
      el('path', { d: 'M32 14v36', stroke: ink, 'stroke-width': 1.4, 'stroke-dasharray': '2 3', opacity: 0.55 }),
    );
    return svg;
  }

  if (card.kind === 'jolly_ladro') {
    svg.append(
      el('polygon', { points: '32,10 52,32 32,54 12,32', fill: 'none', stroke: ink, 'stroke-width': 2 }),
      el('polygon', { points: '32,19 43,32 32,45 21,32', fill: ink, opacity: 0.16 }),
      el('polygon', { points: '32,20 43,32 32,44 21,32', fill: 'none', stroke: ink, 'stroke-width': 1.5 }),
      el('circle', { cx: 32, cy: 32, r: 3.5, fill: ink }),
    );
    return svg;
  }

  switch (card.house) {
    case 'alba': {
      // Rising sun + horizon + ray count/arcs growing by value tier
      const rays = tier === 1 ? 3 : tier === 2 ? 5 : tier === 3 ? 7 : 9;
      svg.append(
        el('path', { d: 'M8 48h48', stroke: ink, 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
        el('path', { d: 'M18 48a14 14 0 0 1 28 0Z', fill: ink, opacity: 0.2 }),
        el('path', { d: 'M18 48a14 14 0 0 1 28 0', fill: 'none', stroke: ink, 'stroke-width': 2 }),
      );
      for (let i = 0; i < rays; i++) {
        const angle = -Math.PI + ((i + 1) * Math.PI) / (rays + 1);
        const r1 = 18;
        const r2 = i % 2 === 0 ? 27 : 23;
        svg.append(
          el('line', {
            x1: (32 + Math.cos(angle) * r1).toFixed(1),
            y1: (48 + Math.sin(angle) * r1).toFixed(1),
            x2: (32 + Math.cos(angle) * r2).toFixed(1),
            y2: (48 + Math.sin(angle) * r2).toFixed(1),
            stroke: ink,
            'stroke-width': 1.8,
            'stroke-linecap': 'round',
          }),
        );
      }
      if (tier >= 2) {
        svg.append(
          el('path', {
            d: 'M12 48a20 20 0 0 1 40 0',
            fill: 'none',
            stroke: ink,
            'stroke-width': 1.2,
            'stroke-dasharray': '3 3',
            opacity: 0.6,
          }),
        );
      }
      if (tier >= 4) {
        svg.append(
          el('polygon', { points: '32,10 35,14 32,18 29,14', fill: ink, opacity: 0.75 }),
          el('path', { d: 'M14 54h36', stroke: ink, 'stroke-width': 1.4, opacity: 0.45, 'stroke-linecap': 'round' }),
        );
      }
      break;
    }

    case 'zenit': {
      // Solar crown & orbital astrolabe rings scaling by tier
      const points = tier === 1 ? 4 : tier === 2 ? 8 : tier === 3 ? 10 : 12;
      svg.append(
        el('circle', { cx: 32, cy: 32, r: 9.5, fill: ink, opacity: 0.22 }),
        el('circle', { cx: 32, cy: 32, r: 9.5, fill: 'none', stroke: ink, 'stroke-width': 2 }),
        el('circle', { cx: 32, cy: 32, r: 15, fill: 'none', stroke: ink, 'stroke-width': 1.3, opacity: 0.65 }),
      );
      if (tier >= 3) {
        svg.append(
          el('circle', {
            cx: 32,
            cy: 32,
            r: 22,
            fill: 'none',
            stroke: ink,
            'stroke-width': 1.2,
            'stroke-dasharray': '2.5 3',
            opacity: 0.65,
          }),
        );
      }
      for (let i = 0; i < points; i++) {
        const a = (Math.PI * 2 * i) / points;
        const rIn = 12;
        const rOut = tier >= 2 && i % 2 === 0 ? 25 : 20;
        svg.append(
          el('line', {
            x1: (32 + Math.cos(a) * rIn).toFixed(1),
            y1: (32 + Math.sin(a) * rIn).toFixed(1),
            x2: (32 + Math.cos(a) * rOut).toFixed(1),
            y2: (32 + Math.sin(a) * rOut).toFixed(1),
            stroke: ink,
            'stroke-width': i % 2 === 0 ? 2 : 1.4,
            'stroke-linecap': 'round',
          }),
        );
      }
      if (tier === 4) {
        svg.append(el('circle', { cx: 32, cy: 32, r: 4, fill: ink }));
      }
      break;
    }

    case 'tramonto': {
      // Striped sun sinking into sea waves
      svg.append(
        el('path', { d: 'M18 33a14 14 0 0 1 28 0Z', fill: ink, opacity: 0.2 }),
        el('path', { d: 'M18 33a14 14 0 0 1 28 0', fill: 'none', stroke: ink, 'stroke-width': 2 }),
        el('line', { x1: 10, y1: 34, x2: 54, y2: 34, stroke: ink, 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
      );
      if (tier >= 2) {
        svg.append(el('line', { x1: 20, y1: 27, x2: 44, y2: 27, stroke: ink, 'stroke-width': 1.8, 'stroke-linecap': 'round' }));
      }
      if (tier >= 3) {
        svg.append(el('line', { x1: 24, y1: 22, x2: 40, y2: 22, stroke: ink, 'stroke-width': 1.6, 'stroke-linecap': 'round' }));
      }
      const waveCount = tier;
      for (let w = 0; w < waveCount; w++) {
        const y = 40 + w * 5;
        const inset = 13 + w * 4;
        svg.append(
          el('path', {
            d: `M${inset} ${y} Q24 ${y - 2.5} 32 ${y} T${64 - inset} ${y}`,
            fill: 'none',
            stroke: ink,
            'stroke-width': 1.6,
            'stroke-linecap': 'round',
            opacity: (0.85 - w * 0.14).toFixed(2),
          }),
        );
      }
      break;
    }

    case 'notte': {
      // Crescent moon + orbital paths + 4-point stars
      svg.append(
        el('path', {
          d: 'M36 18a14 14 0 1 0 10 22 11 11 0 0 1-10-22Z',
          fill: ink,
          opacity: 0.24,
          stroke: ink,
          'stroke-width': 2,
          'stroke-linejoin': 'round',
        }),
      );
      if (tier >= 2) {
        svg.append(
          el('ellipse', {
            cx: 32,
            cy: 34,
            rx: 22,
            ry: 9,
            transform: 'rotate(-22 32 34)',
            fill: 'none',
            stroke: ink,
            'stroke-width': 1.3,
            opacity: 0.55,
          }),
        );
      }
      if (tier >= 3) {
        svg.append(
          el('ellipse', {
            cx: 32,
            cy: 34,
            rx: 20,
            ry: 7,
            transform: 'rotate(24 32 34)',
            fill: 'none',
            stroke: ink,
            'stroke-width': 1.2,
            'stroke-dasharray': '2.5 3',
            opacity: 0.55,
          }),
        );
      }
      const stars: readonly [number, number, number][] = [
        [47, 17, 3.2],
        [15, 22, 2.5],
        [49, 44, 2.8],
        [17, 46, 2.4],
        [33, 12, 2.2],
        [40, 52, 2.3],
      ];
      const count = tier === 1 ? 1 : tier === 2 ? 2 : tier === 3 ? 4 : 6;
      for (let i = 0; i < count; i++) {
        const [sx, sy, r] = stars[i]!;
        svg.append(
          el('path', {
            d: `M${sx} ${sy - r}L${sx + r * 0.35} ${sy - r * 0.35}L${sx + r} ${sy}L${sx + r * 0.35} ${sy + r * 0.35}L${sx} ${sy + r}L${sx - r * 0.35} ${sy + r * 0.35}L${sx - r} ${sy}L${sx - r * 0.35} ${sy - r * 0.35}Z`,
            fill: ink,
          }),
        );
      }
      break;
    }

    default:
      break;
  }

  return svg;
}

/** Sundial card back dial illustration. */
export function createSundialBackSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 88');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('m-card__back-svg');

  const ink = 'currentColor';
  svg.append(
    el('rect', {
      x: 5,
      y: 5,
      width: 54,
      height: 78,
      rx: 7,
      fill: 'none',
      stroke: ink,
      'stroke-width': 1.2,
      opacity: 0.45,
    }),
    el('circle', { cx: 32, cy: 44, r: 21, fill: 'none', stroke: ink, 'stroke-width': 1.6 }),
    el('circle', { cx: 32, cy: 44, r: 15, fill: 'none', stroke: ink, 'stroke-width': 1.1, opacity: 0.6 }),
    el('line', { x1: 12, y1: 44, x2: 52, y2: 44, stroke: ink, 'stroke-width': 1.2, opacity: 0.65 }),
    el('line', { x1: 32, y1: 20, x2: 32, y2: 68, stroke: ink, 'stroke-width': 1.2, opacity: 0.65 }),
    // Gnomon triangle
    el('polygon', { points: '32,27 38,44 26,44', fill: ink, opacity: 0.28, stroke: ink, 'stroke-width': 1.4 }),
    el('circle', { cx: 32, cy: 44, r: 2.5, fill: ink }),
  );

  // Sundial hour tick marks
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12;
    svg.append(
      el('line', {
        x1: (32 + Math.cos(a) * 18.5).toFixed(1),
        y1: (44 + Math.sin(a) * 18.5).toFixed(1),
        x2: (32 + Math.cos(a) * 21).toFixed(1),
        y2: (44 + Math.sin(a) * 21).toFixed(1),
        stroke: ink,
        'stroke-width': 1.4,
      }),
    );
  }
  return svg;
}
