import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const THEMES = ['biscotto', 'grafite', 'oceano', 'smeraldo'] as const;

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

function extractVariables(block: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const line of block.split('\n')) {
    const m = line.match(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/);
    if (m?.[1] !== undefined && m[2] !== undefined) {
      tokens[m[1]] = m[2];
    }
  }
  return tokens;
}

describe('Dark Matte 4-Theme & House Card WCAG AA Contrast', () => {
  const tokensCss = readFileSync(resolve('src/styles/tokens.css'), 'utf8');
  const rootMatch = tokensCss.match(/:root\s*\{([\s\S]*?)\}/m);
  const shared = rootMatch?.[1] !== undefined ? extractVariables(rootMatch[1]) : {};

  it.each(THEMES)('theme %s satisfies >= 4.5:1 contrast across all foreground/background pairs', (themeId) => {
    const regex = new RegExp(`\\[data-theme='${themeId}'\\]\\s*\\{([\\s\\S]*?)\\}`, 'm');
    const match = tokensCss.match(regex);
    expect(match?.[1], `Theme block missing for ${themeId}`).toBeDefined();
    const t = { ...shared, ...extractVariables(match![1]!) };

    const pairs: readonly [string, string][] = [
      ['--text', '--bg'],
      ['--text', '--surface'],
      ['--text', '--surface-raised'],
      ['--text-muted', '--bg'],
      ['--text-muted', '--surface'],
      ['--text-muted', '--surface-raised'],
      ['--on-accent', '--accent'],
      ['--accent', '--bg'],
      ['--accent', '--surface'],
      ['--on-danger', '--danger'],
      ['--on-card-back', '--card-back'],
      ['--on-house', '--house-alba'],
      ['--on-house', '--house-zenit'],
      ['--on-house', '--house-tramonto'],
      ['--on-house', '--house-notte'],
      ['--on-house', '--house-jolly'],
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
