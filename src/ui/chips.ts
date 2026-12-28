const SVG_NS = 'http://www.w3.org/2000/svg';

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

/**
 * Authentic poker chip SVG (>= 28px guaranteed):
 * notched rim, concentric inner ring, side 3D edge thickness, centered value.
 */
export function createPokerChipSvg(value: 1 | 5 | 10, size = 28): SVGSVGElement {
  const px = Math.max(28, size);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(px));
  svg.setAttribute('height', String(px));
  svg.setAttribute('viewBox', '0 0 32 34');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('poker-chip-svg');

  const fillVar = value === 1 ? 'var(--chip-1)' : value === 5 ? 'var(--chip-5)' : 'var(--chip-10)';
  const edgeVar =
    value === 1 ? 'var(--chip-1-edge)' : value === 5 ? 'var(--chip-5-edge)' : 'var(--chip-10-edge)';

  svg.append(
    // 3D bottom rim cylinder
    svgEl('path', {
      d: 'M3 14.5V19a13 11.5 0 0 0 26 0v-4.5Z',
      fill: edgeVar,
    }),
    // Main top chip disc
    svgEl('ellipse', { cx: 16, cy: 14.5, rx: 13, ry: 11.5, fill: fillVar }),
    // Notched radial edge dashes
    svgEl('ellipse', {
      cx: 16,
      cy: 14.5,
      rx: 11.2,
      ry: 9.7,
      fill: 'none',
      stroke: 'var(--chip-ink)',
      'stroke-width': 2.2,
      'stroke-dasharray': '3 4.2',
    }),
    // Double inner ring
    svgEl('ellipse', {
      cx: 16,
      cy: 14.5,
      rx: 7.4,
      ry: 6.3,
      fill: 'none',
      stroke: 'rgba(245, 235, 223, 0.72)',
      'stroke-width': 1.2,
    }),
  );

  const num = svgEl('text', {
    x: 16,
    y: 18.2,
    'text-anchor': 'middle',
    fill: 'var(--chip-ink)',
    'font-size': 10.5,
    'font-weight': 800,
    'font-family': 'var(--font-sans)',
  });
  num.textContent = String(value);
  svg.append(num);

  return svg;
}

const ORGANIC_OFFSETS = [0, -1.5, 1.5, -1, 1] as const;

/** Builds an organically staggered vertical/compact stack of real poker chips (>= 28px). */
export function createPokerChipStack(amount: number, size = 28): HTMLElement {
  const px = Math.max(28, size);
  const stack = document.createElement('span');
  stack.className = 'chip-stack';
  stack.setAttribute('aria-hidden', 'true');

  if (amount <= 0) {
    const empty = createPokerChipSvg(1, px);
    empty.style.opacity = '0.35';
    stack.append(empty);
    return stack;
  }

  let rem = amount;
  const chips: (10 | 5 | 1)[] = [];
  while (rem >= 10 && chips.length < 4) {
    chips.push(10);
    rem -= 10;
  }
  while (rem >= 5 && chips.length < 4) {
    chips.push(5);
    rem -= 5;
  }
  while (rem >= 1 && chips.length < 4) {
    chips.push(1);
    rem -= 1;
  }

  chips.forEach((den, idx) => {
    const svg = createPokerChipSvg(den, px);
    const jx = ORGANIC_OFFSETS[idx % ORGANIC_OFFSETS.length] ?? 0;
    const overlap = Math.round(-px * 0.62);
    if (idx > 0) {
      svg.style.marginLeft = `${overlap}px`;
    }
    svg.style.transform = `translateY(${(idx % 2 === 0 ? -0.5 : 0.8 + jx * 0.25).toFixed(1)}px)`;
    stack.append(svg);
  });

  return stack;
}
