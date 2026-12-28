import type { House } from '../engine/types.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

export type UiIconName =
  | 'play'
  | 'pause'
  | 'settings'
  | 'book'
  | 'back'
  | 'close'
  | 'check'
  | 'sigillo'
  | 'cards'
  | 'coin'
  | 'bot'
  | 'friends'
  | 'user'
  | 'sound'
  | 'vibrate'
  | 'motion'
  | 'eye'
  | 'swap'
  | 'restart'
  | 'home'
  | 'sparkles'
  | 'expand'
  | 'sun'
  | 'bag'
  | 'info';

export type GlyphKind = House | 'jolly_eco' | 'jolly_ladro';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

const UNIFORM_STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
} as const;

export function createSvgRoot(size: number, viewBox = '0 0 24 24'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  svg.style.flexShrink = '0';
  return svg;
}

/** Single consistent uniform-stroke (2px, rounded caps/joins) UI icon family. */
export function createUiIconSvg(name: UiIconName, size = 20): SVGSVGElement {
  const svg = createSvgRoot(size);

  switch (name) {
    case 'play':
      svg.append(svgEl('polygon', { points: '7,5 19,12 7,19', ...UNIFORM_STROKE }));
      break;
    case 'pause':
      svg.append(
        svgEl('rect', { x: 6, y: 5, width: 4, height: 14, rx: 1.5, ...UNIFORM_STROKE }),
        svgEl('rect', { x: 14, y: 5, width: 4, height: 14, rx: 1.5, ...UNIFORM_STROKE }),
      );
      break;
    case 'settings':
      svg.append(
        svgEl('circle', { cx: 12, cy: 12, r: 3.5, ...UNIFORM_STROKE }),
        svgEl('path', {
          d: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M18.4 5.6l-1.5 1.5M7.1 16.9l-1.5 1.5',
          ...UNIFORM_STROKE,
        }),
      );
      break;
    case 'book':
      svg.append(
        svgEl('path', { d: 'M5 4.5h11a2.5 2.5 0 0 1 2.5 2.5v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z', ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M5 16.5h13.5', ...UNIFORM_STROKE }),
      );
      break;
    case 'back':
      svg.append(svgEl('path', { d: 'M15 5l-7 7 7 7', ...UNIFORM_STROKE }));
      break;
    case 'close':
      svg.append(svgEl('path', { d: 'M6 6l12 12M18 6L6 18', ...UNIFORM_STROKE }));
      break;
    case 'check':
      svg.append(svgEl('path', { d: 'M5 12.5l4.5 4.5L19 7', ...UNIFORM_STROKE }));
      break;
    case 'sigillo':
      svg.append(
        svgEl('polygon', { points: '12,3 20,9 16.8,19.5 7.2,19.5 4,9', ...UNIFORM_STROKE }),
        svgEl('circle', { cx: 12, cy: 12, r: 2, ...UNIFORM_STROKE }),
      );
      break;
    case 'cards':
      svg.append(
        svgEl('rect', { x: 4.5, y: 6.5, width: 10.5, height: 14, rx: 2, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M9 3.5h8.5a2 2 0 0 1 2 2v12', ...UNIFORM_STROKE }),
      );
      break;
    case 'coin':
      svg.append(
        svgEl('circle', { cx: 12, cy: 12, r: 8.5, ...UNIFORM_STROKE }),
        svgEl('circle', { cx: 12, cy: 12, r: 4, ...UNIFORM_STROKE }),
      );
      break;
    case 'bot':
      svg.append(
        svgEl('rect', { x: 4.5, y: 7.5, width: 15, height: 11, rx: 3, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M12 4v3.5M9.5 13h.01M14.5 13h.01', ...UNIFORM_STROKE }),
      );
      break;
    case 'friends':
      svg.append(
        svgEl('circle', { cx: 9, cy: 9, r: 3, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M4 19c.8-2.6 2.8-3.8 5-3.8s4.2 1.2 5 3.8', ...UNIFORM_STROKE }),
        svgEl('circle', { cx: 16.5, cy: 9.5, r: 2.3, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M15.8 15.4c2 .4 3.5 1.5 4.2 3.6', ...UNIFORM_STROKE }),
      );
      break;
    case 'user':
      svg.append(
        svgEl('circle', { cx: 12, cy: 8.5, r: 3.5, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M5.5 19.5c1-3.2 3.5-4.8 6.5-4.8s5.5 1.6 6.5 4.8', ...UNIFORM_STROKE }),
      );
      break;
    case 'sound':
      svg.append(
        svgEl('path', { d: 'M5 10v4h4l5 4V6l-5 4H5Z', ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M17.5 8.5a5 5 0 0 1 0 7', ...UNIFORM_STROKE }),
      );
      break;
    case 'vibrate':
      svg.append(
        svgEl('rect', { x: 8, y: 4.5, width: 8, height: 15, rx: 2, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M4.5 8.5v7M19.5 8.5v7', ...UNIFORM_STROKE }),
      );
      break;
    case 'motion':
      svg.append(svgEl('path', { d: 'M4 12h8M13.5 6.5L19.5 12l-6 5.5', ...UNIFORM_STROKE }));
      break;
    case 'eye':
      svg.append(
        svgEl('path', { d: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z', ...UNIFORM_STROKE }),
        svgEl('circle', { cx: 12, cy: 12, r: 2.5, ...UNIFORM_STROKE }),
      );
      break;
    case 'swap':
      svg.append(svgEl('path', { d: 'M4.5 9h14l-3.5-3.5M19.5 15h-14l3.5 3.5', ...UNIFORM_STROKE }));
      break;
    case 'restart':
      svg.append(
        svgEl('path', { d: 'M5.5 12a6.5 6.5 0 1 1 2 4.7', ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M5 7.5V12h4.5', ...UNIFORM_STROKE }),
      );
      break;
    case 'home':
      svg.append(
        svgEl('path', { d: 'M4.5 11L12 4.5 19.5 11v8a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19v-8Z', ...UNIFORM_STROKE }),
      );
      break;
    case 'sparkles':
      svg.append(
        svgEl('path', { d: 'M12 3.5L14 9l5.5 2-5.5 2-2 5.5-2-5.5L4.5 11 10 9l2-5.5Z', ...UNIFORM_STROKE }),
      );
      break;
    case 'expand':
      svg.append(svgEl('path', { d: 'M15 4.5h4.5V9M9 19.5H4.5V15M19.5 4.5l-5.5 5.5M4.5 19.5l5.5-5.5', ...UNIFORM_STROKE }));
      break;
    case 'sun':
      svg.append(
        svgEl('circle', { cx: 12, cy: 12, r: 4, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M18 6l-1.4 1.4M7.4 16.6L6 18', ...UNIFORM_STROKE }),
      );
      break;
    case 'bag':
      svg.append(
        svgEl('path', { d: 'M6 9h12l1 10.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5L6 9Z', ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M9 9V7a3 3 0 0 1 6 0v2', ...UNIFORM_STROKE }),
      );
      break;
    case 'info':
      svg.append(
        svgEl('circle', { cx: 12, cy: 12, r: 8.5, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M12 11v5M12 8h.01', ...UNIFORM_STROKE }),
      );
      break;
  }

  return svg;
}

/** Compact uniform-stroke House / Joker glyph placed directly under the corner numeral. */
export function createHouseGlyphSvg(kind: GlyphKind, size = 14): SVGSVGElement {
  const svg = createSvgRoot(size);

  switch (kind) {
    case 'alba':
      svg.append(
        svgEl('path', { d: 'M3.5 16.5h17', ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M6.5 16.5a5.5 5.5 0 0 1 11 0', ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M12 5v2.5M6.2 8.2l1.6 1.6M17.8 8.2l-1.6 1.6', ...UNIFORM_STROKE }),
      );
      break;
    case 'zenit':
      svg.append(
        svgEl('circle', { cx: 12, cy: 12, r: 4.5, ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2', ...UNIFORM_STROKE }),
      );
      break;
    case 'tramonto':
      svg.append(
        svgEl('path', { d: 'M3.5 11h17', ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M6.5 11a5.5 5.5 0 0 0 11 0', ...UNIFORM_STROKE }),
        svgEl('path', { d: 'M7 18.5h10', ...UNIFORM_STROKE }),
      );
      break;
    case 'notte':
      svg.append(
        svgEl('path', { d: 'M15.8 5.2a7 7 0 1 0 3.2 12.1 5.6 5.6 0 0 1-3.2-12.1Z', ...UNIFORM_STROKE }),
      );
      break;
    case 'jolly_eco':
      svg.append(
        svgEl('circle', { cx: 9.5, cy: 12, r: 4.5, ...UNIFORM_STROKE }),
        svgEl('circle', { cx: 14.5, cy: 12, r: 4.5, ...UNIFORM_STROKE }),
      );
      break;
    case 'jolly_ladro':
      svg.append(
        svgEl('polygon', { points: '12,4 20,12 12,20 4,12', ...UNIFORM_STROKE }),
        svgEl('circle', { cx: 12, cy: 12, r: 1.8, ...UNIFORM_STROKE }),
      );
      break;
  }

  return svg;
}
