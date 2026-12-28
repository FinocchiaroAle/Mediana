import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const;

interface IntegrityReport {
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly outOfViewport: readonly string[];
  readonly clipped: readonly string[];
  readonly overlapping: readonly string[];
  readonly smallButtons: readonly string[];
  readonly smallChips: readonly string[];
  readonly smallFont: readonly string[];
  readonly smallHandCards: readonly string[];
  readonly smallLaneCards: readonly string[];
}

async function auditLayout(page: Page, allowVerticalScroll = false): Promise<void> {
  const rep = await page.evaluate((allowScroll: boolean): IntegrityReport => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.documentElement;
    const outOfViewport: string[] = [];
    const clipped: string[] = [];
    const overlapping: string[] = [];
    const smallButtons: string[] = [];
    const smallChips: string[] = [];
    const smallFont: string[] = [];
    const smallHandCards: string[] = [];
    const smallLaneCards: string[] = [];

    const isVisible = (el: Element): boolean => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || Number.parseFloat(s.opacity) < 0.05) {
        return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    };

    const labelOf = (el: Element): string =>
      (el as HTMLElement).dataset?.testid ||
      el.getAttribute('aria-label') ||
      el.className ||
      el.tagName;

    // 1. Buttons touch floor >= 48px and viewport bounds
    const buttons = Array.from(document.querySelectorAll<HTMLElement>('button')).filter(
      (b) => isVisible(b) && !b.classList.contains('m-card') && !b.classList.contains('lane-slot'),
    );
    const btnRects: { el: HTMLElement; rect: DOMRect; lbl: string }[] = [];
    for (const b of buttons) {
      const r = b.getBoundingClientRect();
      const lbl = labelOf(b);
      if (!b.hasAttribute('disabled') && (r.width < 47.5 || r.height < 47.5)) {
        smallButtons.push(`${lbl} (${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
      }
      if (r.left < -1 || r.right > vw + 1) {
        outOfViewport.push(`btn:${lbl} [${r.left.toFixed(1)}..${r.right.toFixed(1)}]`);
      }
      if (!allowScroll && (r.top < -1 || r.bottom > vh + 1)) {
        outOfViewport.push(`btn-v:${lbl} [${r.top.toFixed(1)}..${r.bottom.toFixed(1)}]`);
      }
      btnRects.push({ el: b, rect: r, lbl });
    }

    // Check pairwise overlap of visible buttons in same container layer
    for (let i = 0; i < btnRects.length; i++) {
      for (let j = i + 1; j < btnRects.length; j++) {
        const a = btnRects[i]!;
        const b = btnRects[j]!;
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        // Skip checking elements behind open backdrop modal
        const aModal = a.el.closest('.sheet-backdrop');
        const bModal = b.el.closest('.sheet-backdrop');
        if (aModal !== bModal) continue;

        const ix = Math.max(0, Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left));
        const iy = Math.max(0, Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top));
        if (ix > 2 && iy > 2) {
          overlapping.push(`btn ${a.lbl} <-> ${b.lbl}`);
        }
      }
    }

    // 2. Cards bounds, minimum sizes, & ancestor clipping check
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.m-card')).filter(
      (c) => isVisible(c) && !c.closest('.home-fan-showcase') && !c.classList.contains('card-dragging'),
    );
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      const lbl = labelOf(c);
      if (r.left < -1 || r.right > vw + 1) {
        outOfViewport.push(`card:${lbl} [${r.left.toFixed(1)}..${r.right.toFixed(1)}]`);
      }
      if (!allowScroll && (r.top < -1 || r.bottom > vh + 1)) {
        outOfViewport.push(`card-v:${lbl} [${r.top.toFixed(1)}..${r.bottom.toFixed(1)}]`);
      }
      if (c.classList.contains('m-card--hand') && (r.width < 63 || r.height < 90)) {
        smallHandCards.push(`${lbl} (${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
      }
      if (c.classList.contains('m-card--lane') && (r.width < 39.5 || r.height < 53.5)) {
        smallLaneCards.push(`${lbl} (${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
      }
      // Check clipping against ancestors with overflow != visible (except scrollable draft sheet body when scrolling)
      let p: HTMLElement | null = c.parentElement;
      while (p !== null && p !== document.body) {
        const ps = getComputedStyle(p);
        if (ps.overflowX === 'hidden' || ps.overflowX === 'clip') {
          const pr = p.getBoundingClientRect();
          if (r.left < pr.left - 1.5 || r.right > pr.right + 1.5) {
            clipped.push(`x:${lbl} inside ${labelOf(p)}`);
          }
        }
        if (ps.overflowY === 'hidden' || ps.overflowY === 'clip') {
          const pr = p.getBoundingClientRect();
          if (r.top < pr.top - 1.5 || r.bottom > pr.bottom + 1.5) {
            clipped.push(`y:${lbl} inside ${labelOf(p)}`);
          }
        }
        p = p.parentElement;
      }
    }

    // 3. Poker chips >= 28px (only check standalone or first-tier main stack chips)
    document.querySelectorAll<SVGElement>('.poker-chip-svg').forEach((chip) => {
      if (!isVisible(chip)) return;
      const r = chip.getBoundingClientRect();
      if (r.width < 27.5 || r.height < 27.5) {
        smallChips.push(`${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
      }
    });

    // 4. Typography floor >= 12px on visible leaf text nodes
    const textEls = Array.from(document.querySelectorAll<HTMLElement>('#app *')).filter((el) => {
      if (!isVisible(el) || el.closest('svg')) return false;
      return Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0);
    });
    for (const el of textEls) {
      const fs = Number.parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11.9) {
        smallFont.push(`${labelOf(el)}=${fs}px`);
      }
    }

    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      scrollHeight: doc.scrollHeight,
      clientHeight: doc.clientHeight,
      outOfViewport,
      clipped,
      overlapping,
      smallButtons,
      smallChips,
      smallFont,
      smallHandCards,
      smallLaneCards,
    };
  }, allowVerticalScroll);

  expect(rep.scrollWidth, 'Horizontal overflow').toBeLessThanOrEqual(rep.clientWidth);
  if (!allowVerticalScroll) {
    expect(rep.scrollHeight, 'Vertical scroll on fixed screen').toBeLessThanOrEqual(rep.clientHeight);
  }
  expect(rep.outOfViewport, 'Elements exiting viewport').toEqual([]);
  expect(rep.clipped, 'Clipped elements').toEqual([]);
  expect(rep.overlapping, 'Overlapping interactive buttons').toEqual([]);
  expect(rep.smallButtons, 'Buttons < 48px').toEqual([]);
  expect(rep.smallChips, 'Poker chips < 28px').toEqual([]);
  expect(rep.smallFont, 'Text < 12px').toEqual([]);
  expect(rep.smallHandCards, 'Hand cards < 64x92').toEqual([]);
  expect(rep.smallLaneCards, 'Lane cards < 40x54').toEqual([]);
}

async function advanceThroughDraftAndBlackMarket(page: Page): Promise<void> {
  for (let i = 0; i < 60; i++) {
    const ai = await page.locator('[data-testid="top-bar"][data-active-seat="ai"]').isVisible().catch(() => false);
    if (ai) {
      await page.waitForTimeout(70);
      continue;
    }
    const phase = ((await page.locator('[data-testid="phase-indicator"]').textContent().catch(() => '')) ?? '').trim();
    if (/Schiera/i.test(phase)) break;

    const sheet = page.locator('[data-testid="bottom-sheet"]');
    if (await sheet.isVisible().catch(() => false)) {
      if (/Mercato/i.test(phase)) {
        await sheet.locator('[data-testid="secondary-cta-btn"]').click();
        await page.waitForTimeout(60);
        continue;
      }
      const mc = sheet.locator('[data-testid^="market-card-"]').first();
      if (await mc.isVisible().catch(() => false)) {
        await mc.click();
        await sheet.locator('[data-testid="primary-cta-btn"]').click();
        await page.waitForTimeout(60);
        continue;
      }
    }
    await page.waitForTimeout(70);
  }
}

async function enterGuestHome(page: Page): Promise<void> {
  const splash = page.getByTestId('splash-screen');
  if (await splash.isVisible().catch(() => false)) {
    await splash.click({ timeout: 2000 }).catch(() => {});
  }
  const welcome = page.getByTestId('welcome-screen');
  if (await welcome.isVisible().catch(() => false)) {
    await page.getByTestId('welcome-guest-btn').click();
  }
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

test.describe('Meridiana — Fase 1 Quality Gate', () => {
  for (const vp of VIEWPORTS) {
    test(`Lab visual & controls pass integrity across ${vp.width}x${vp.height}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });

      await page.setViewportSize(vp);
      await page.goto('./lab/', { waitUntil: 'networkidle' });
      await expect(page.locator('[data-testid="lab-page"]')).toBeVisible();
      await auditLayout(page, true);

      // Hand with 1 card & 8 cards + card selection lift
      await page.getByTestId('lab-hand-count-1').click();
      await page.locator('[data-testid^="lab-fan-card-"]').first().click();
      await auditLayout(page, true);

      await page.getByTestId('lab-hand-count-8').click();
      await page.locator('[data-testid^="lab-fan-card-"]').nth(3).click({ position: { x: 14, y: 36 } });
      await auditLayout(page, true);

      // Test lane states & choreographies
      await page.getByTestId('lab-lane-state-solitaire').click();
      await auditLayout(page, true);
      await page.getByTestId('lab-lane-state-4p').click();
      await auditLayout(page, true);

      await page.getByTestId('lab-anim-deal').click();
      await page.getByTestId('lab-anim-deploy').click();
      await page.getByTestId('lab-anim-combo').click();
      await page.getByTestId('lab-anim-turn').click();
      await page.waitForTimeout(150);
      await page.getByTestId('lab-anim-skip').click();

      // Switch theme & return Home
      await page.getByTestId('lab-theme-oceano').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'oceano');
      await page.getByTestId('lab-open-match-btn').click();
      await enterGuestHome(page);

      expect(errors).toEqual([]);
    });

    test(`Home, Draft, 2p, 4p, Solitaire & 1/8-card hand pass zero-scroll + bounds at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });

      await page.setViewportSize(vp);
      await page.goto('./', { waitUntil: 'networkidle' });
      await enterGuestHome(page);
      await auditLayout(page);

      // Verify bottom tabs & back to Home
      await page.getByTestId('nav-tab-friends').click();
      await expect(page.getByTestId('friends-view')).toBeVisible();
      await page.getByTestId('nav-tab-profile').click();
      await expect(page.getByTestId('profile-view')).toBeVisible();
      await page.getByTestId('nav-tab-home').click();
      await expect(page.getByTestId('play-btn')).toBeVisible();

      // Open New Game -> start 2p
      await page.getByTestId('play-btn').click();
      await expect(page.getByTestId('new-game-sheet')).toBeVisible();
      await page.getByTestId('mode-2p').click();
      await page.getByTestId('duration-short').click();
      await page.getByTestId('start-game-btn').click();

      // Verify Draft balanced rows (no 1-card orphan row) & top card selection NOT clipped
      await expect(page.getByTestId('bottom-sheet')).toBeVisible();
      const draftRowCounts = await page.evaluate(() =>
        Array.from(document.querySelectorAll('.draft-row')).map((r) => r.children.length),
      );
      expect(draftRowCounts.every((c) => c >= 2 && c <= 4)).toBe(true);
      await page.locator('[data-testid^="market-card-"]').first().click();
      await page.waitForTimeout(180);
      await auditLayout(page);

      // Finish Draft into Schieramento
      await page.getByTestId('primary-cta-btn').click();
      await advanceThroughDraftAndBlackMarket(page);
      await expect(page.getByTestId('phase-indicator')).toHaveText('Schiera');
      await page.waitForTimeout(440);
      await auditLayout(page);

      // Assert horizontal lane min-height >= 118px on 360x640
      if (vp.height === 640) {
        const laneH = await page.locator('[data-testid="lane-0"]').evaluate((el) => el.getBoundingClientRect().height);
        expect(laneH).toBeGreaterThanOrEqual(117.5);
      }

      // Select hand card (reserved lift space, no clipping)
      await page.locator('[data-testid^="hand-card-"]').first().click();
      await page.waitForTimeout(180);
      await auditLayout(page);

      // Test Pause -> Back to Home & Android goBack
      await page.getByTestId('pause-btn').click();
      await expect(page.getByTestId('pause-sheet')).toBeVisible();
      await auditLayout(page);
      await page.getByTestId('pause-home-btn').click();
      await expect(page.getByTestId('home-screen')).toBeVisible();

      // Test 4p compact lanes + expand modal
      await page.getByTestId('play-btn').click();
      await page.getByTestId('mode-4p').click();
      await page.getByTestId('start-game-btn').click();
      await advanceThroughDraftAndBlackMarket(page);
      await auditLayout(page);
      await page.getByTestId('expand-lane-0').click();
      await expect(page.getByTestId('lane-inspector-sheet')).toBeVisible();
      await auditLayout(page);
      await page.goBack();
      await expect(page.getByTestId('lane-inspector-sheet')).toBeHidden();
      await page.getByTestId('pause-btn').click();
      await page.getByTestId('pause-home-btn').click();
      await expect(page.getByTestId('home-screen')).toBeVisible();

      // Test Solitaire (Custode)
      await page.getByTestId('play-btn').click();
      await page.getByTestId('mode-1p').click();
      await page.getByTestId('start-game-btn').click();
      await advanceThroughDraftAndBlackMarket(page);
      await expect(page.getByTestId('custode-target-0')).toBeVisible();
      await auditLayout(page);

      // Test saved match with 1 card & 8 cards in hand via Continue
      await page.evaluate(() => {
        const raw = localStorage.getItem('meridiana:active_match');
        if (!raw) throw new Error('missing saved match');
        const payload = JSON.parse(raw);
        const mk = (id: string, house: string, val: number) => ({
          id,
          kind: 'standard',
          house,
          value: val,
          marketCost: 0,
        });
        payload.gameState.phase = 'schieramento';
        payload.gameState.activePlayerId = 0;
        payload.gameState.players[0].hand = [
          mk('c8-1', 'alba', 1),
          mk('c8-2', 'zenit', 2),
          mk('c8-3', 'tramonto', 3),
          mk('c8-4', 'notte', 4),
          mk('c8-5', 'alba', 5),
          mk('c8-6', 'zenit', 6),
          mk('c8-7', 'tramonto', 7),
          mk('c8-8', 'notte', 8),
        ];
        localStorage.setItem('meridiana:active_match', JSON.stringify(payload));
      });
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByTestId('continue-game-btn').click();
      await expect(page.locator('[data-testid^="hand-card-"]')).toHaveCount(8);
      await page.waitForTimeout(420);
      await page.locator('[data-testid^="hand-card-"]').nth(4).click({ position: { x: 14, y: 36 } });
      await page.waitForTimeout(220);
      await auditLayout(page);

      // Inject 1-card state and audit
      await page.evaluate(() => {
        const raw = localStorage.getItem('meridiana:active_match');
        if (!raw) throw new Error('missing saved match');
        const payload = JSON.parse(raw);
        payload.gameState.players[0].hand = [payload.gameState.players[0].hand[0]];
        localStorage.setItem('meridiana:active_match', JSON.stringify(payload));
      });
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByTestId('continue-game-btn').click();
      await expect(page.locator('[data-testid^="hand-card-"]')).toHaveCount(1);
      await page.waitForTimeout(420);
      await auditLayout(page);

      expect(errors).toEqual([]);
    });
  }

  test('4x CPU throttling animation fluidity check', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./lab/', { waitUntil: 'networkidle' });

    const frameStats = await page.evaluate(async () => {
      const deltas: number[] = [];
      let prev = performance.now();
      let done = false;
      setTimeout(() => {
        done = true;
      }, 900);

      (document.querySelector('[data-testid="lab-anim-deal"]') as HTMLButtonElement | null)?.click();
      (document.querySelector('[data-testid="lab-anim-deploy"]') as HTMLButtonElement | null)?.click();
      (document.querySelector('[data-testid="lab-anim-turn"]') as HTMLButtonElement | null)?.click();

      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          deltas.push(now - prev);
          prev = now;
          if (!done) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });

      const sorted = deltas.slice(1).sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
      return { count: sorted.length, medianMs: median };
    });

    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    expect(frameStats.count).toBeGreaterThan(15);
    expect(frameStats.medianMs).toBeLessThan(65);
    expect(errors).toEqual([]);
  });
});
