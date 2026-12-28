import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const THEMES = [
  'pastello-alba',
  'sabbia-notturna',
  'salvia',
  'ardesia',
  'indaco',
  'mono',
] as const;

type RGB = readonly [number, number, number];

function parseHex(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relLuminance([r, g, b]: RGB): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relLuminance(parseHex(fgHex));
  const l2 = relLuminance(parseHex(bgHex));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractThemeTokens(css: string, themeId: string): Record<string, string> {
  const regex = new RegExp(`\\[data-theme='${themeId}'\\]\\s*\\{([\\s\\S]*?)\\}`, 'm');
  const match = css.match(regex);
  if (match?.[1] === undefined) {
    throw new Error(`Theme block not found for ${themeId}`);
  }
  const tokens: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const m = line.match(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/);
    if (m?.[1] !== undefined && m[2] !== undefined) {
      tokens[m[1]] = m[2];
    }
  }
  return tokens;
}

describe('Material Design 3 Theme Tokens WCAG AA Contrast', () => {
  const tokensCss = readFileSync(resolve('src/styles/tokens.css'), 'utf8');

  it.each(THEMES)('theme %s satisfies >= 4.5:1 contrast on all foreground/background pairs', (themeId) => {
    const t = extractThemeTokens(tokensCss, themeId);

    const pairs: readonly [string, string][] = [
      ['--md-sys-color-on-surface', '--md-sys-color-surface'],
      ['--md-sys-color-on-surface', '--md-sys-color-surface-container'],
      ['--md-sys-color-on-surface', '--md-sys-color-surface-container-high'],
      ['--md-sys-color-on-surface-variant', '--md-sys-color-surface'],
      ['--md-sys-color-on-surface-variant', '--md-sys-color-surface-container'],
      ['--md-sys-color-on-surface-variant', '--md-sys-color-surface-container-high'],
      ['--md-sys-color-on-primary', '--md-sys-color-primary'],
      ['--md-sys-color-on-primary-container', '--md-sys-color-primary-container'],
      ['--md-sys-color-on-danger', '--md-sys-color-danger'],
      ['--md-sys-color-accent-gold', '--md-sys-color-surface'],
      ['--md-sys-color-accent-gold', '--md-sys-color-surface-container'],
      ['--md-sys-color-on-card-back', '--md-sys-color-card-back'],
    ];

    for (const [fgKey, bgKey] of pairs) {
      const fg = t[fgKey];
      const bg = t[bgKey];
      expect(fg, `${themeId} missing ${fgKey}`).toBeDefined();
      expect(bg, `${themeId} missing ${bgKey}`).toBeDefined();
      const ratio = contrastRatio(fg!, bg!);
      expect(
        ratio,
        `${themeId}: contrast ${fgKey} (${fg}) on ${bgKey} (${bg}) = ${ratio.toFixed(2)} < 4.5`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
