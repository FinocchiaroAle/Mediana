const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

/**
 * Brief animated Sundial splash (max 1.15s <= 1.5s budget), immediately skippable on tap/Escape.
 * Draws the sundial arcs and gnomon, morphing smoothly into the Meridiana wordmark.
 */
export function renderSplashOverlay(onFinish: () => void): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'splash-overlay';
  wrap.setAttribute('data-testid', 'splash-screen');
  wrap.setAttribute('role', 'button');
  wrap.setAttribute('tabindex', '0');
  wrap.setAttribute('aria-label', 'Tocca per saltare intro Meridiana');

  const svg = svgEl('svg', {
    width: 96,
    height: 96,
    viewBox: '0 0 96 96',
    class: 'splash-sundial-svg',
    'aria-hidden': 'true',
  });

  const arcStroke = {
    fill: 'none',
    stroke: 'var(--accent)',
    'stroke-width': 2.5,
    'stroke-linecap': 'round',
  };

  svg.append(
    svgEl('circle', {
      cx: 48,
      cy: 48,
      r: 36,
      class: 'splash-stroke splash-stroke--ring',
      ...arcStroke,
    }),
    svgEl('path', {
      d: 'M18 56a30 30 0 0 1 60 0',
      class: 'splash-stroke splash-stroke--arc',
      ...arcStroke,
      stroke: 'var(--house-zenit)',
    }),
    svgEl('path', {
      d: 'M48 48L48 18M48 48L67 34M16 56L80 56',
      class: 'splash-stroke splash-stroke--gnomon',
      ...arcStroke,
    }),
    svgEl('circle', {
      cx: 48,
      cy: 48,
      r: 4.5,
      fill: 'var(--gold-hi)',
    }),
  );

  const wordmark = document.createElement('h1');
  wordmark.className = 'splash-title';
  wordmark.textContent = 'Meridiana';

  const skipHint = document.createElement('span');
  skipHint.className = 'splash-skip';
  skipHint.textContent = 'Tocca per continuare';

  wrap.append(svg, wordmark, skipHint);

  let finished = false;
  let timerId = 0;
  const complete = () => {
    if (finished) return;
    finished = true;
    window.clearTimeout(timerId);
    window.removeEventListener('keydown', onKey);
    try {
      sessionStorage.setItem('meridiana:splash_seen', '1');
    } catch {
      // Ignore
    }
    onFinish();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') complete();
  };
  window.addEventListener('keydown', onKey);
  wrap.addEventListener('click', complete);

  timerId = window.setTimeout(complete, 1150);
  return wrap;
}
