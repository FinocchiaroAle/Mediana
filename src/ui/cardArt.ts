import type { Card, House } from '../engine/types.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

export type PrototypeHouseName = 'Alba' | 'Zenit' | 'Tramonto' | 'Notte';

/** Verbatim house palettes from meridiana-prototipo.html: [primary, sky, sun/accent]. */
export const HOUSE_PALETTES: Readonly<Record<PrototypeHouseName, readonly [string, string, string]>> = {
  Alba: ['#ffb3cb', '#5b9bd5', '#fff4e0'],
  Zenit: ['#ffd52e', '#0077c8', '#fffbe0'],
  Tramonto: ['#ff4d2e', '#2b0a45', '#ffc15e'],
  Notte: ['#7f9cff', '#17163f', '#e7edff'],
};

export const ENGINE_TO_PROTO_HOUSE: Readonly<Record<House, PrototypeHouseName>> = {
  alba: 'Alba',
  zenit: 'Zenit',
  tramonto: 'Tramonto',
  notte: 'Notte',
};

export function getCardChipColor(card: Card): string {
  if (card.house !== null) {
    return HOUSE_PALETTES[ENGINE_TO_PROTO_HOUSE[card.house]][0];
  }
  return card.kind === 'jolly_eco' ? '#c89bff' : '#9fe6ff';
}

/** Verbatim scene() from meridiana-prototipo.html (with unique gradient id suffix). */
export function scene(
  n: PrototypeHouseName,
  a: string,
  b: string,
  c: string,
  v: number,
  gradKey: string | number = n,
): string {
  const gid = `k${gradKey}`;
  const svg = (x: string) =>
    `<svg viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${gid}" x2="0" y2="1"><stop stop-color="${b}"/><stop offset=".75" stop-color="${a}"/></linearGradient></defs><rect width="100" height="160" fill="url(#${gid})"/>${x}</svg>`;

  if (n === 'Alba') {
    return svg(
      `<circle cx="50" cy="96" r="30" fill="${c}" opacity=".35"/><circle cx="50" cy="96" r="21" fill="${c}"/><path d="M22 46q5-5 9 0q4-5 9 0M62 34q4-4 7 0q3-4 7 0" fill="none" stroke="#2d3561" stroke-width="2"/><path d="M0 112L24 76L48 112L76 72L100 106V160H0Z" fill="#8f6bb3"/><path d="M0 130L34 96L62 128L84 108L100 122V160H0Z" fill="#4a3b78"/><path d="M0 122h70M30 140h70" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>`,
    );
  }
  if (n === 'Zenit') {
    let r = '';
    for (let i = 0; i < 12; i++) {
      r += `<path d="M46 18L50 ${2 - v / 2}L54 18Z" fill="${a}" transform="rotate(${i * 30} 50 52)"/>`;
    }
    return svg(
      `${r}<circle cx="50" cy="52" r="25" fill="${a}"/><circle cx="50" cy="52" r="17" fill="${c}"/><path d="M8 126L40 86L72 126Z" fill="#f4a62a"/><path d="M40 86L72 126H46Z" fill="#b96a12"/><path d="M0 122Q30 110 60 126T100 118V160H0Z" fill="#e8901c"/><path d="M0 142Q45 126 100 146V160H0Z" fill="#8a4a0c"/>`,
    );
  }
  let w = '';
  for (let i = 0; i < 7; i++) {
    w += `<path d="M${50 - 30 + i * 3} ${107 + i * 7}h${60 - i * 6}" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
  }
  return svg(
    `<circle cx="50" cy="100" r="34" fill="${c}"/><path d="M16 82h68M16 92h68" stroke="${a}" stroke-width="4"/><rect y="101" width="100" height="59" fill="#3a0f4a"/>${w}<path d="M88 160Q84 108 72 66" fill="none" stroke="#12041c" stroke-width="5"/><path d="M72 66q-22-8-32 10q18-10 32-10q-12-20-32-14q22 0 32 14q6-22 28-16q-20 3-28 16q20-6 28 14q-14-14-28-14" fill="#12041c"/>`,
  );
}

/** Verbatim art() from meridiana-prototipo.html. */
export function art(n: PrototypeHouseName, s: string | number, v: number): string {
  const [a, b, c] = HOUSE_PALETTES[n];
  const y = 48;
  let r = '';
  if (n !== 'Notte') return scene(n, a, b, c, v, s);
  for (let i = 0; i < v + 3; i++) {
    const q = (i / (v + 3)) * 6.283;
    r += `<path d="M50 ${y}L${50 + 70 * Math.cos(q)} ${y + 70 * Math.sin(q)}" stroke="${c}" stroke-width="${1 + v / 5}" opacity=".35"/>`;
  }
  return `<svg viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="g${s}" x2="0" y2="1"><stop stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><rect width="100" height="160" fill="url(#g${s})"/>${r}<circle cx="50" cy="${y}" r="${14 + v}" fill="${c}"/><circle cx="60" cy="${y - 8}" r="${13 + v}" fill="${b}"/><path d="M0 112Q28 86 55 108T100 98V160H0Z" fill="${b}" opacity=".75"/><path d="M0 134Q40 108 70 132T100 126V160H0Z" fill="#160d1d" opacity=".85"/></svg>`;
}

/** Generates the prototype-identical illustrated SVG markup for any Card. */
export function artForCard(card: Card, uniqueKey: string | number): string {
  const safeKey = String(uniqueKey).replace(/[^a-zA-Z0-9_-]/g, '');
  if (card.house !== null) {
    return art(ENGINE_TO_PROTO_HOUSE[card.house], safeKey, card.value);
  }
  const gid = `gj${safeKey}`;
  if (card.kind === 'jolly_eco') {
    return `<svg viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${gid}" x2="0" y2="1"><stop stop-color="#281654"/><stop offset=".65" stop-color="#a86ce8"/><stop offset="1" stop-color="#ffd2a6"/></linearGradient></defs><rect width="100" height="160" fill="url(#${gid})"/><circle cx="40" cy="78" r="24" fill="none" stroke="#fff6d5" stroke-width="3" opacity=".85"/><circle cx="60" cy="78" r="24" fill="none" stroke="#fff6d5" stroke-width="3" opacity=".85"/><circle cx="50" cy="78" r="10" fill="#fff6d5" opacity=".7"/></svg>`;
  }
  return `<svg viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${gid}" x2="0" y2="1"><stop stop-color="#141e46"/><stop offset=".65" stop-color="#487cd6"/><stop offset="1" stop-color="#9fe6ff"/></linearGradient></defs><rect width="100" height="160" fill="url(#${gid})"/><polygon points="50,36 78,78 50,120 22,78" fill="none" stroke="#ffd27a" stroke-width="3"/><polygon points="50,52 66,78 50,104 34,78" fill="#ffd27a" opacity=".28"/><circle cx="50" cy="78" r="6" fill="#fff6d5"/></svg>`;
}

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
    el('polygon', { points: '32,27 38,44 26,44', fill: ink, opacity: 0.28, stroke: ink, 'stroke-width': 1.4 }),
    el('circle', { cx: 32, cy: 44, r: 2.5, fill: ink }),
  );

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
