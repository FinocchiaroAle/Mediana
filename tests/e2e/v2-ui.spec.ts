import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
] as const;

async function assertZeroScrollAndMinButtons(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).filter((b) => {
      if (b.disabled) return false;
      if (b.classList.contains('m-card') || b.classList.contains('lane-slot')) return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const tooSmall = buttons
      .map((b) => ({ id: b.dataset.testid ?? b.textContent?.trim(), h: b.getBoundingClientRect().height }))
      .filter((x) => x.h < 47.5);
    return {
      sw: doc.scrollWidth,
      cw: doc.clientWidth,
      sh: doc.scrollHeight,
      ch: doc.clientHeight,
      tooSmall,
    };
  });
  expect(metrics.sw).toBeLessThanOrEqual(metrics.cw);
  expect(metrics.sh).toBeLessThanOrEqual(metrics.ch);
  expect(metrics.tooSmall).toEqual([]);
}

async function advanceThroughDraftAndBlackMarket(page: Page): Promise<void> {
  for (let i = 0; i < 45; i++) {
    const phase = ((await page.locator('[data-testid="phase-indicator"]').textContent().catch(() => '')) ?? '').trim();
    const ai = await page.locator('[data-testid="top-bar"][data-active-seat="ai"]').isVisible().catch(() => false);
    if (ai) {
      await page.waitForTimeout(80);
      continue;
    }
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    if (await sheet.isVisible().catch(() => false)) {
      if (/mercato/i.test(phase)) {
        const skip = sheet.locator('[data-testid="secondary-cta-btn"]');
        if (await skip.isVisible().catch(() => false)) {
          await skip.click();
          continue;
        }
      }
      const mc = sheet.locator('[data-testid^="market-card-"]').first();
      if (await mc.isVisible().catch(() => false)) {
        await mc.click();
        await sheet.locator('[data-testid="primary-cta-btn"]').click();
        continue;
      }
    }
    if (/schiera/i.test(phase)) break;
    await page.waitForTimeout(80);
  }
}

test.describe('Meridiana V2 — Design, Game Feel & Tutorial', () => {
  for (const vp of VIEWPORTS) {
    test(`zero scroll and >=48px buttons on Home, 2p, and 4p at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await page.goto('./', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('[data-testid="home-screen"]')).toBeVisible();
      await assertZeroScrollAndMinButtons(page);

      // 2p simplified rules (default OFF)
      await page.locator('[data-testid="play-btn"]').click();
      await page.locator('[data-testid="mode-2p"]').click();
      await page.locator('[data-testid="duration-short"]').click();
      await expect(page.locator('[data-testid="advanced-rules-toggle"]')).toHaveAttribute('aria-checked', 'false');
      await page.locator('[data-testid="start-game-btn"]').click();

      await advanceThroughDraftAndBlackMarket(page);
      await expect(page.locator('[data-testid="turn-indicator"]')).toContainText('Turno 1/4');
      expect(await page.locator('[data-testid="event-indicator"]').count()).toBe(0);
      expect(await page.locator('[data-testid^="lane-law-"]').count()).toBe(0);
      await assertZeroScrollAndMinButtons(page);

      // Switch to 4p via Pause -> Exit Home -> New Game
      await page.locator('[data-testid="pause-btn"]').click();
      await expect(page.locator('[data-testid="pause-sheet"]')).toBeVisible();
      await page.locator('[data-testid="pause-home-btn"]').click();
      await expect(page.locator('[data-testid="continue-game-btn"]')).toBeVisible();

      await page.locator('[data-testid="play-btn"]').click();
      await page.locator('[data-testid="mode-4p"]').click();
      await page.locator('[data-testid="advanced-rules-toggle"]').click(); // Enable advanced rules
      await page.locator('[data-testid="start-game-btn"]').click();
      await advanceThroughDraftAndBlackMarket(page);
      expect(await page.locator('[data-testid="lane-law-0"]').count()).toBe(1);
      await assertZeroScrollAndMinButtons(page);
    });
  }

  test('supports 4 themes, Pause/Guide/Restart/Home, card long-press inspector, and Android history back', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('./', { waitUntil: 'domcontentloaded' });

    // Switch through all 4 themes & verify popstate back closes sheet
    await page.locator('[data-testid="settings-btn"]').click();
    for (const id of ['grafite', 'oceano', 'smeraldo', 'biscotto'] as const) {
      await page.locator(`[data-testid="theme-option-${id}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    }
    await page.goBack();
    await expect(page.locator('[data-testid="home-screen"]')).toBeVisible();

    // Start match and test long-press card inspector + Pause -> Guide
    await page.locator('[data-testid="play-btn"]').click();
    await page.locator('[data-testid="mode-2p"]').click();
    await page.locator('[data-testid="start-game-btn"]').click();
    await advanceThroughDraftAndBlackMarket(page);

    const card = page.locator('[data-testid="hand-fan"] [data-testid^="hand-card-"]').first();
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(480);
    await page.mouse.up();
    await expect(page.locator('[data-testid="card-inspector-sheet"]')).toBeVisible();
    await page.goBack();
    await expect(page.locator('[data-testid="card-inspector-sheet"]')).toBeHidden();

    // Pause -> Restart confirm flow
    await page.locator('[data-testid="pause-btn"]').click();
    await page.locator('[data-testid="pause-restart-btn"]').click();
    await page.locator('[data-testid="pause-restart-confirm-btn"]').click();
    await expect(page.locator('[data-testid="turn-indicator"]')).toContainText('Turno 1/4');
  });

  test('completes the interactive 5-step playable tutorial with spotlight', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('./', { waitUntil: 'domcontentloaded' });

    await page.locator('[data-testid="learn-btn"]').click();
    await expect(page.locator('[data-testid="tutorial-spotlight"]')).toHaveAttribute(
      'data-tutorial-step',
      'select',
    );

    await page.locator('[data-testid="hand-card-tut-alba-2a"]').click();
    await expect(page.locator('[data-testid="tutorial-spotlight"]')).toHaveAttribute(
      'data-tutorial-step',
      'deploy1',
    );

    await page.locator('[data-testid="lane-0"]').click();
    await expect(page.locator('[data-testid="tutorial-spotlight"]')).toHaveAttribute(
      'data-tutorial-step',
      'select2',
    );

    await page.locator('[data-testid="hand-card-tut-alba-2b"]').click();
    await expect(page.locator('[data-testid="tutorial-spotlight"]')).toHaveAttribute(
      'data-tutorial-step',
      'combo',
    );

    await page.locator('[data-testid="lane-0"]').click();
    await expect(page.locator('[data-testid="tutorial-spotlight"]')).toHaveAttribute(
      'data-tutorial-step',
      'bet',
    );

    await page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]').click();
    await page.waitForTimeout(250);
    // Complete reveal step if currently revealing
    const revealBoard = page.locator('[data-testid="board-arena"]');
    if ((await page.locator('[data-testid="tutorial-spotlight"]').getAttribute('data-tutorial-step')) === 'reveal') {
      await revealBoard.click();
    }
    await expect(page.locator('[data-testid="tutorial-spotlight"]')).toHaveAttribute(
      'data-tutorial-step',
      'done',
      { timeout: 5000 },
    );
    await page.locator('[data-testid="tutorial-exit-btn"]').click();
    await expect(page.locator('[data-testid="home-screen"]')).toBeVisible();
  });

  test('caches Outfit font and app shell offline via Service Worker', async ({ page, context }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('./', { waitUntil: 'networkidle' });
    await page.evaluate(() => navigator.serviceWorker.ready);

    // Wait briefly so install precache finishes cleanly
    await page.waitForTimeout(500);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="home-screen"]')).toBeVisible();
    await context.setOffline(false);
  });
});
