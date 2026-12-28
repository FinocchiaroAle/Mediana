const SVG_NS = 'http://www.w3.org/2000/svg';

export type AvatarShape = 'circle' | 'rounded' | 'hex' | 'diamond';
export type AvatarColorId = 'biscotto' | 'alba' | 'zenit' | 'tramonto' | 'notte';
export type AvatarSymbol = 'sun' | 'moon' | 'star' | 'horizon' | 'prism';

export interface AvatarConfig {
  readonly shape: AvatarShape;
  readonly color: AvatarColorId;
  readonly symbol: AvatarSymbol;
}

export const AVATAR_SHAPES: readonly { readonly id: AvatarShape; readonly label: string }[] = [
  { id: 'circle', label: 'Cerchio' },
  { id: 'rounded', label: 'Scudo' },
  { id: 'hex', label: 'Esagono' },
  { id: 'diamond', label: 'Rombo' },
];

export const AVATAR_COLORS: readonly {
  readonly id: AvatarColorId;
  readonly label: string;
  readonly bg: string;
  readonly fg: string;
}[] = [
  { id: 'biscotto', label: 'Biscotto', bg: '#bb8e6f', fg: '#171210' },
  { id: 'alba', label: 'Alba', bg: '#e58f8a', fg: '#171210' },
  { id: 'zenit', label: 'Zenit', bg: '#e3ae6f', fg: '#171210' },
  { id: 'tramonto', label: 'Tramonto', bg: '#80bf9a', fg: '#171210' },
  { id: 'notte', label: 'Notte', bg: '#8fb0e0', fg: '#171210' },
];

export const AVATAR_SYMBOLS: readonly { readonly id: AvatarSymbol; readonly label: string }[] = [
  { id: 'sun', label: 'Sole' },
  { id: 'moon', label: 'Luna' },
  { id: 'star', label: 'Stella' },
  { id: 'horizon', label: 'Alba' },
  { id: 'prism', label: 'Meridiana' },
];

export const DEFAULT_AVATAR: AvatarConfig = {
  shape: 'circle',
  color: 'biscotto',
  symbol: 'sun',
};

export function sanitizeAvatarConfig(raw: unknown): AvatarConfig {
  if (raw === null || typeof raw !== 'object') return DEFAULT_AVATAR;
  const r = raw as Partial<AvatarConfig>;
  const shape = AVATAR_SHAPES.some((s) => s.id === r.shape) ? r.shape! : DEFAULT_AVATAR.shape;
  const color = AVATAR_COLORS.some((c) => c.id === r.color) ? r.color! : DEFAULT_AVATAR.color;
  const symbol = AVATAR_SYMBOLS.some((s) => s.id === r.symbol) ? r.symbol! : DEFAULT_AVATAR.symbol;
  return { shape, color, symbol };
}

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

/** Composable geometric SVG avatar (shape × palette × celestial emblem). */
export function createGeometricAvatarSvg(config: AvatarConfig, size = 32): SVGSVGElement {
  const col = AVATAR_COLORS.find((c) => c.id === config.color) ?? AVATAR_COLORS[0]!;
  const svg = el('svg', {
    width: size,
    height: size,
    viewBox: '0 0 36 36',
    'aria-hidden': 'true',
  });
  svg.style.flexShrink = '0';

  if (config.shape === 'circle') {
    svg.append(el('circle', { cx: 18, cy: 18, r: 16, fill: col.bg }));
  } else if (config.shape === 'rounded') {
    svg.append(el('rect', { x: 2.5, y: 2.5, width: 31, height: 31, rx: 9, fill: col.bg }));
  } else if (config.shape === 'hex') {
    svg.append(el('polygon', { points: '18,2 32,10 32,26 18,34 4,26 4,10', fill: col.bg }));
  } else {
    svg.append(el('polygon', { points: '18,2 34,18 18,34 2,18', fill: col.bg }));
  }

  const st = {
    fill: 'none',
    stroke: col.fg,
    'stroke-width': 2.1,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  } as const;

  if (config.symbol === 'sun') {
    svg.append(
      el('circle', { cx: 18, cy: 18, r: 4.5, ...st }),
      el('path', {
        d: 'M18 9v2M18 25v2M9 18h2M25 18h2M11.6 11.6l1.5 1.5M22.9 22.9l1.5 1.5M24.4 11.6l-1.5 1.5M13.1 22.9l-1.5 1.5',
        ...st,
      }),
    );
  } else if (config.symbol === 'moon') {
    svg.append(
      el('path', {
        d: 'M21.5 10.5a7.5 7.5 0 1 0 3.6 13.5 6.2 6.2 0 0 1-3.6-13.5Z',
        ...st,
      }),
    );
  } else if (config.symbol === 'star') {
    svg.append(
      el('path', {
        d: 'M18 9l2.4 6.6L27 18l-6.6 2.4L18 27l-2.4-6.6L9 18l6.6-2.4L18 9Z',
        ...st,
      }),
    );
  } else if (config.symbol === 'horizon') {
    svg.append(
      el('path', { d: 'M9 22h18', ...st }),
      el('path', { d: 'M12 22a6 6 0 0 1 12 0', ...st }),
      el('path', { d: 'M18 11v2.5M12.5 13.5l1.5 1.5M23.5 13.5l-1.5 1.5', ...st }),
    );
  } else {
    svg.append(
      el('polygon', { points: '18,9.5 26,18 18,26.5 10,18', ...st }),
      el('circle', { cx: 18, cy: 18, r: 2, ...st }),
    );
  }

  return svg;
}
