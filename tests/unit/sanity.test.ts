import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('M0 repository foundation', () => {
  it('enforces strict runtime dependency policy (only optional @supabase/supabase-js)', () => {
    const raw = readFileSync(resolve(process.cwd(), 'package.json'), 'utf8');
    const pkg = JSON.parse(raw) as {
      name?: string;
      type?: string;
      dependencies?: Record<string, string>;
    };

    expect(pkg.name).toBe('meridiana');
    expect(pkg.type).toBe('module');
    const deps = Object.keys(pkg.dependencies ?? {});
    expect(deps.every((d) => d === '@supabase/supabase-js')).toBe(true);
  });

  it('configures Italian mobile-first shell in index.html', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

    expect(html).toContain('lang="it"');
    expect(html).toContain('data-theme="biscotto"');
    expect(html).toContain('viewport-fit=cover');
  });
});
