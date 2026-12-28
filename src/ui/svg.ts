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
  | 'bot'
  | 'user'
  | 'sound'
  | 'vibrate'
  | 'motion'
  | 'eye'
  | 'swap'
  | 'restart'
  | 'home'
  | 'sparkles';

function makeSvg(size: number, viewBox = '0 0 24 24'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  svg.style.flexShrink = '0';
  return svg;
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

export function createUiIconSvg(name: UiIconName, size = 18): SVGSVGElement {
  const svg = makeSvg(size);
  const strokeAttrs = {
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2.1,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  };

  switch (name) {
    case 'play': {
      svg.append(el('polygon', { points: '7,4.5 19,12 7,19.5', fill: 'currentColor' }));
      break;
    }
    case 'pause': {
      svg.append(
        el('rect', { x: 6, y: 5, width: 4, height: 14, rx: 1.5, fill: 'currentColor' }),
        el('rect', { x: 14, y: 5, width: 4, height: 14, rx: 1.5, fill: 'currentColor' }),
      );
      break;
    }
    case 'settings': {
      svg.append(
        el('circle', { cx: 12, cy: 12, r: 3.2, ...strokeAttrs }),
        el('path', {
          d: 'M12 2.8v2M12 19.2v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.8 12h2M19.2 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
          ...strokeAttrs,
        }),
      );
      break;
    }
    case 'book': {
      svg.append(
        el('path', { d: 'M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z', ...strokeAttrs }),
        el('path', { d: 'M5 16.5h14', ...strokeAttrs }),
      );
      break;
    }
    case 'back': {
      svg.append(el('path', { d: 'M15 5l-7 7 7 7', ...strokeAttrs }));
      break;
    }
    case 'close': {
      svg.append(el('path', { d: 'M6 6l12 12M18 6L6 18', ...strokeAttrs }));
      break;
    }
    case 'check': {
      svg.append(el('path', { d: 'M5.5 12.5l4.2 4.2L18.5 7.5', ...strokeAttrs }));
      break;
    }
    case 'sigillo': {
      svg.append(
        el('polygon', {
          points: '12,2.5 19.5,8.2 16.6,19.5 7.4,19.5 4.5,8.2',
          fill: 'currentColor',
        }),
      );
      break;
    }
    case 'cards': {
      svg.append(
        el('rect', { x: 4.5, y: 6.5, width: 10, height: 14, rx: 2, ...strokeAttrs }),
        el('path', { d: 'M9.5 3.5h8a2 2 0 0 1 2 2v12', ...strokeAttrs }),
      );
      break;
    }
    case 'bot': {
      svg.append(
        el('rect', { x: 4.5, y: 7, width: 15, height: 11, rx: 3.5, ...strokeAttrs }),
        el('path', { d: 'M12 3.5V7M9 12.5h.01M15 12.5h.01', ...strokeAttrs }),
      );
      break;
    }
    case 'user': {
      svg.append(
        el('circle', { cx: 12, cy: 8.5, r: 3.5, ...strokeAttrs }),
        el('path', { d: 'M5.5 19.5c.8-3.2 3.5-5 6.5-5s5.7 1.8 6.5 5', ...strokeAttrs }),
      );
      break;
    }
    case 'sound': {
      svg.append(
        el('path', { d: 'M5 10v4h4l5 4V6l-5 4H5Z', ...strokeAttrs }),
        el('path', { d: 'M17.5 8.5a5 5 0 0 1 0 7', ...strokeAttrs }),
      );
      break;
    }
    case 'vibrate': {
      svg.append(
        el('rect', { x: 8, y: 4.5, width: 8, height: 15, rx: 2, ...strokeAttrs }),
        el('path', { d: 'M4 8.5v7M20 8.5v7', ...strokeAttrs }),
      );
      break;
    }
    case 'motion': {
      svg.append(
        el('path', { d: 'M4 12h7M14 6l6 6-6 6', ...strokeAttrs }),
      );
      break;
    }
    case 'eye': {
      svg.append(
        el('path', { d: 'M2.5 12s3.8-6 9.5-6 9.5 6 9.5 6-3.8 6-9.5 6-9.5-6-9.5-6Z', ...strokeAttrs }),
        el('circle', { cx: 12, cy: 12, r: 2.5, fill: 'currentColor' }),
      );
      break;
    }
    case 'swap': {
      svg.append(
        el('path', { d: 'M4 9h14l-3.5-3.5M20 15H6l3.5 3.5', ...strokeAttrs }),
      );
      break;
    }
    case 'restart': {
      svg.append(
        el('path', { d: 'M5 12a7 7 0 1 1 2 4.95', ...strokeAttrs }),
        el('path', { d: 'M5 7.5V12h4.5', ...strokeAttrs }),
      );
      break;
    }
    case 'home': {
      svg.append(
        el('path', { d: 'M4 11l8-6.5L20 11v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5V11Z', ...strokeAttrs }),
      );
      break;
    }
    case 'sparkles': {
      svg.append(
        el('path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z', fill: 'currentColor' }),
      );
      break;
    }
  }
  return svg;
}

export function createHouseSvg(house: House, size = 20): SVGSVGElement {
  const svg = makeSvg(size);
  const stroke = {
    stroke: 'currentColor',
    'stroke-width': 2.1,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    fill: 'none',
  };

  switch (house) {
    case 'alba': {
      svg.append(
        el('path', { d: 'M3.5 16.5h17', ...stroke }),
        el('path', { d: 'M7 16.5a5 5 0 0 1 10 0', fill: 'currentColor' }),
        el('path', { d: 'M12 5v2.5M6.2 8.2l1.6 1.6M17.8 8.2l-1.6 1.6', ...stroke }),
      );
      break;
    }
    case 'zenit': {
      svg.append(
        el('circle', { cx: 12, cy: 12, r: 4.5, fill: 'currentColor' }),
        el('path', { d: 'M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8', ...stroke }),
      );
      break;
    }
    case 'tramonto': {
      svg.append(
        el('path', { d: 'M3.5 11.5h17', ...stroke }),
        el('path', { d: 'M7 11.5a5 5 0 0 0 10 0', fill: 'currentColor' }),
        el('path', { d: 'M12 19v-2.2M7.5 16.8l1.2-1.2M16.5 16.8l-1.2-1.2', ...stroke }),
      );
      break;
    }
    case 'notte': {
      svg.append(
        el('path', {
          d: 'M15.8 5.2a7 7 0 1 0 3.2 12.1 5.6 5.6 0 0 1-3.2-12.1Z',
          fill: 'currentColor',
        }),
      );
      break;
    }
  }
  return svg;
}

export function createJokerSvg(kind: 'jolly_eco' | 'jolly_ladro', size = 20): SVGSVGElement {
  const svg = makeSvg(size);
  if (kind === 'jolly_eco') {
    svg.append(
      el('circle', { cx: 9.5, cy: 12, r: 4.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2 }),
      el('circle', { cx: 14.5, cy: 12, r: 4.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2 }),
    );
  } else {
    svg.append(
      el('polygon', { points: '12,4 20,12 12,20 4,12', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2 }),
      el('circle', { cx: 12, cy: 12, r: 2.3, fill: 'currentColor' }),
    );
  }
  return svg;
}

export function createCardBackSvg(size = 24): SVGSVGElement {
  const svg = makeSvg(size);
  svg.append(
    el('circle', { cx: 12, cy: 12, r: 8, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 }),
    el('path', {
      d: 'M8.5 7.5h7l-7 9h7Z',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.7,
      'stroke-linejoin': 'round',
    }),
    el('circle', { cx: 12, cy: 12, r: 1.5, fill: 'currentColor' }),
  );
  return svg;
}

/** Realistic 3D-thickness SVG Poker Chip (red 1, blue 5, green 10) */
export function createPokerChipSvg(value: 1 | 5 | 10, size = 20): SVGSVGElement {
  const svg = makeSvg(size, '0 0 24 26');
  const mainColor = value === 1 ? '#d9534f' : value === 5 ? '#3b7ddd' : '#3ba370';
  const sideColor = value === 1 ? '#96312e' : value === 5 ? '#245299' : '#236b47';

  // 3D rim edge underneath
  svg.append(
    el('rect', { x: 2, y: 12, width: 20, height: 4, fill: sideColor }),
    el('ellipse', { cx: 12, cy: 16, rx: 10, ry: 8, fill: sideColor }),
    // Top face
    el('ellipse', { cx: 12, cy: 11, rx: 10, ry: 8, fill: mainColor }),
    // White edge notches
    el('ellipse', {
      cx: 12,
      cy: 11,
      rx: 8.7,
      ry: 6.7,
      fill: 'none',
      stroke: '#f5ebdf',
      'stroke-width': 1.9,
      'stroke-dasharray': '2.8 4',
    }),
    // Inner ring
    el('ellipse', {
      cx: 12,
      cy: 11,
      rx: 5.2,
      ry: 4,
      fill: 'none',
      stroke: 'rgba(245,235,223,0.75)',
      'stroke-width': 1.2,
    }),
  );
  return svg;
}

/** Builds a compact stacked SVG cluster representing a Vex amount (10 green, 5 blue, 1 red) */
export function createPokerChipStack(amount: number, size = 20): HTMLElement {
  const wrap = document.createElement('span');
  wrap.style.display = 'inline-flex';
  wrap.style.alignItems = 'center';

  if (amount <= 0) {
    const chip = createPokerChipSvg(1, size);
    chip.style.opacity = '0.45';
    wrap.append(chip);
    return wrap;
  }

  let rem = amount;
  const chips: (10 | 5 | 1)[] = [];
  while (rem >= 10 && chips.length < 3) {
    chips.push(10);
    rem -= 10;
  }
  while (rem >= 5 && chips.length < 3) {
    chips.push(5);
    rem -= 5;
  }
  while (rem >= 1 && chips.length < 3) {
    chips.push(1);
    rem -= 1;
  }

  chips.forEach((den, idx) => {
    const svg = createPokerChipSvg(den, size);
    if (idx > 0) {
      svg.style.marginLeft = `${Math.round(-size * 0.56)}px`;
    }
    wrap.append(svg);
  });

  return wrap;
}
