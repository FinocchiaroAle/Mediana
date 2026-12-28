import { expect, test } from '@playwright/test';
import {
  ALL_THEMES,
  assertNoHorizontalOverflow,
  expectNoRuntimeErrors,
  gotoApp,
  type ErrorTracker,
  type ThemeId,
} from './helpers.ts';

async function assertCleanBootErrors(
  page: import('@playwright/test').Page,
  tracker: ErrorTracker,
): Promise<void> {
  expectNoRuntimeErrors(tracker);
  const hasIconLink = (await page.locator('link[rel*="icon"]').count()) > 0;
  if (hasIconLink) {
    expect(
      tracker.ignoredFavicon404s,
      `Unexpected favicon 404 once <link rel="icon"> is present: ${tracker.ignoredFavicon404s.join(' | ')}`,
    ).toEqual([]);
  }
}

test.describe('Meridiana Smoke Checks', () => {
  test('loads #app shell without console or page errors', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    const html = page.locator('html');
    await expect(html).toHaveAttribute('lang', 'it');

    const theme = await html.getAttribute('data-theme');
    expect(theme).not.toBeNull();
    expect(ALL_THEMES).toContain(theme as ThemeId);

    await expect(page).toHaveTitle(/Meridiana/);

    const appShell = page
      .locator('main[aria-label="Meridiana"], [data-testid="setup-screen"]')
      .first();
    await expect(appShell).toBeVisible();

    await assertCleanBootErrors(page, tracker);
    tracker.detach();
  });

  test('mobile 360x740 layout has no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await assertNoHorizontalOverflow(page);

    await assertCleanBootErrors(page, tracker);
    tracker.detach();
  });
});
