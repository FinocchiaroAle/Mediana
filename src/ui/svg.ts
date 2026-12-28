import type { House } from '../engine/types.ts';

function createSvgElement(
  width: number,
  height: number,
  viewBox: string,
  inner: string,
  className = 'md-icon',
): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', className);
  svg.innerHTML = inner;
  return svg;
}

export function createHouseSvg(house: House, size = 20): SVGSVGElement {
  switch (house) {
    case 'alba':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<path d="M5 16a7 7 0 0 1 14 0" fill="currentColor" opacity="0.9"/>
         <path d="M3 16.5h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
         <path d="M12 4.5v3M6.5 7.5l2 2M17.5 7.5l-2 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
        'house-svg house-svg--alba',
      );
    case 'zenit':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<path d="M12 2.5l2.3 7.2L21.5 12l-7.2 2.3L12 21.5l-2.3-7.2L2.5 12l7.2-2.3L12 2.5z" fill="currentColor"/>
         <circle cx="12" cy="12" r="2.6" fill="var(--md-sys-color-surface, #FAF6F0)"/>`,
        'house-svg house-svg--zenit',
      );
    case 'tramonto':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<path d="M5 13a7 7 0 0 0 14 0H5z" fill="currentColor" opacity="0.9"/>
         <path d="M3 13h18M6.5 17h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
         <path d="M12 6.5v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
        'house-svg house-svg--tramonto',
      );
    case 'notte':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<path d="M15.8 4.4a7.8 7.8 0 1 0 3.8 14.3 6.4 6.4 0 0 1-3.8-14.3z" fill="currentColor"/>
         <circle cx="16.5" cy="7.5" r="1.3" fill="currentColor"/>`,
        'house-svg house-svg--notte',
      );
  }
}

export function createJokerSvg(kind: 'jolly_eco' | 'jolly_ladro', size = 20): SVGSVGElement {
  if (kind === 'jolly_eco') {
    return createSvgElement(
      size,
      size,
      '0 0 24 24',
      `<polygon points="12,3 20,12 12,21 4,12" stroke="currentColor" stroke-width="2" fill="none"/>
       <polygon points="12,7 16,12 12,17 8,12" fill="currentColor"/>`,
      'joker-svg joker-svg--eco',
    );
  }
  return createSvgElement(
    size,
    size,
    '0 0 24 24',
    `<path d="M4 8l8-4 8 4v6c0 3.5-3.4 6.2-8 7-4.6-.8-8-3.5-8-7V8z" stroke="currentColor" stroke-width="2" fill="none"/>
     <circle cx="9.5" cy="11.5" r="1.5" fill="currentColor"/>
     <circle cx="14.5" cy="11.5" r="1.5" fill="currentColor"/>`,
    'joker-svg joker-svg--ladro',
  );
}

export function createCardBackSvg(size = 24): SVGSVGElement {
  return createSvgElement(
    size,
    size,
    '0 0 24 24',
    `<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6"/>
     <path d="M8.5 6.5h7L12 12l3.5 5.5h-7L12 12 8.5 6.5z" fill="currentColor" opacity="0.88"/>`,
    'card-back-svg',
  );
}

export function createSigilloSvg(size = 16): SVGSVGElement {
  return createSvgElement(
    size,
    size,
    '0 0 24 24',
    `<polygon points="12,2.5 20.5,8.5 17.5,19.5 6.5,19.5 3.5,8.5" fill="currentColor"/>
     <circle cx="12" cy="12" r="3" fill="var(--md-sys-color-surface, #FAF6F0)"/>`,
    'sigillo-svg',
  );
}

export function createVexChipSvg(denomination: 1 | 5 | 10 = 1, size = 18): SVGSVGElement {
  return createSvgElement(
    size,
    size,
    '0 0 24 24',
    `<circle cx="12" cy="12" r="9.5" fill="currentColor" stroke="var(--md-sys-color-surface, #FAF6F0)" stroke-width="2" stroke-dasharray="3.5 2.5"/>
     <circle cx="12" cy="12" r="5" fill="none" stroke="var(--md-sys-color-surface, #FAF6F0)" stroke-width="1.4"/>
     <title>${denomination} Vex</title>`,
    `vex-chip-svg vex-chip--${denomination}`,
  );
}

export function createUiIconSvg(name: 'rules' | 'settings' | 'close' | 'eye' | 'swap', size = 20): SVGSVGElement {
  switch (name) {
    case 'rules':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22V4.5z" stroke="currentColor" stroke-width="2"/>
         <path d="M9 7h6M9 11h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
      );
    case 'settings':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="2"/>
         <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
      );
    case 'close':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
      );
    case 'eye':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" stroke="currentColor" stroke-width="2"/>
         <circle cx="12" cy="12" r="2.6" fill="currentColor"/>`,
      );
    case 'swap':
      return createSvgElement(
        size,
        size,
        '0 0 24 24',
        `<path d="M7 7h11l-3-3M17 17H6l3 3" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
  }
}
