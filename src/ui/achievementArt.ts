import type { AchievementId } from '../progression/profileData.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

function sEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 1.9,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
} as const;

/** 12 distinct illustrated geometric medal SVGs — one unique badge per achievement. */
export function createAchievementMedalSvg(id: AchievementId, size = 20): SVGSVGElement {
  const svg = sEl('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
  });
  svg.style.flexShrink = '0';

  switch (id) {
    case 'first_match':
      svg.append(
        sEl('path', { d: 'M4 17h16M7 17a5 5 0 0 1 10 0', ...STROKE }),
        sEl('path', { d: 'M12 6v3M6.5 9.5l1.5 1.5M17.5 9.5L16 11', ...STROKE }),
      );
      break;
    case 'first_win':
      svg.append(
        sEl('path', { d: 'M4.5 17.5h15l-1.5-9-3.5 3.5L12 6.5 9.5 12 6 8.5l-1.5 9Z', ...STROKE }),
      );
      break;
    case 'solitaire_slayer':
      svg.append(
        sEl('rect', { x: 5, y: 6, width: 14, height: 13, rx: 2, ...STROKE }),
        sEl('path', { d: 'M9 19v-5a3 3 0 0 1 6 0v5M5 10h14', ...STROKE }),
      );
      break;
    case 'four_player_king':
      svg.append(
        sEl('circle', { cx: 12, cy: 5.5, r: 2, ...STROKE }),
        sEl('circle', { cx: 12, cy: 18.5, r: 2, ...STROKE }),
        sEl('circle', { cx: 5.5, cy: 12, r: 2, ...STROKE }),
        sEl('circle', { cx: 18.5, cy: 12, r: 2, ...STROKE }),
        sEl('path', { d: 'M9.5 9.5l5 5M14.5 9.5l-5 5', ...STROKE }),
      );
      break;
    case 'high_sigilli':
      svg.append(
        sEl('polygon', { points: '12,3.5 19.5,9 16.5,19 7.5,19 4.5,9', ...STROKE }),
        sEl('polygon', { points: '12,8 15,10.5 13.8,14.5 10.2,14.5 9,10.5', ...STROKE }),
      );
      break;
    case 'bet_winner':
      svg.append(
        sEl('circle', { cx: 12, cy: 12, r: 7.5, ...STROKE }),
        sEl('circle', { cx: 12, cy: 12, r: 3.5, ...STROKE }),
        sEl('path', { d: 'M12 4.5v2.5M12 17v2.5M4.5 12H7M17 12h2.5', ...STROKE }),
      );
      break;
    case 'combo_scala':
      svg.append(
        sEl('path', { d: 'M4.5 17.5h4.5v-4.5h4.5V8.5h6', ...STROKE }),
        sEl('circle', { cx: 18, cy: 6, r: 1.5, ...STROKE }),
      );
      break;
    case 'combo_dominio':
      svg.append(
        sEl('circle', { cx: 12, cy: 12, r: 4.5, ...STROKE }),
        sEl('path', {
          d: 'M12 3.5v2.5M12 18v2.5M3.5 12H6M18 12h2.5M6 6l1.8 1.8M16.2 16.2L18 18M18 6l-1.8 1.8M7.8 16.2L6 18',
          ...STROKE,
        }),
      );
      break;
    case 'win_streak_3':
      svg.append(
        sEl('path', { d: 'M5 17L9.5 7l2.5 5 2.5-5L19 17', ...STROKE }),
        sEl('path', { d: 'M4.5 19.5h15', ...STROKE }),
      );
      break;
    case 'veteran_10':
      svg.append(
        sEl('path', { d: 'M12 3.5l7 3v5.5c0 4.2-2.9 7.3-7 8.8-4.1-1.5-7-4.6-7-8.8V6.5l7-3Z', ...STROKE }),
        sEl('path', { d: 'M9 12l2 2 4-4', ...STROKE }),
      );
      break;
    case 'jolly_master':
      svg.append(
        sEl('polygon', { points: '12,3.5 20,12 12,20.5 4,12', ...STROKE }),
        sEl('circle', { cx: 10, cy: 12, r: 2, ...STROKE }),
        sEl('circle', { cx: 14, cy: 12, r: 2, ...STROKE }),
      );
      break;
    case 'all_in_hero':
      svg.append(
        sEl('path', { d: 'M13.5 3.5L6.5 13h5l-1 7.5 7-9.5h-5l1-7.5Z', ...STROKE }),
      );
      break;
  }

  return svg;
}
