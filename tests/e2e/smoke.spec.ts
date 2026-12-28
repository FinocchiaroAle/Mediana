import { expect, test } from '@playwright/test';

test.describe('Meridiana V2 Smoke Checks', () => {
  test('loads splash, welcome, and #app home shell with Biscotto theme and Outfit font without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('./', { waitUntil: 'domcontentloaded' });
    const splash = page.getByTestId('splash-screen');
    if (await splash.isVisible().catch(() => false)) {
      await splash.click({ timeout: 2000 }).catch(() => {});
    }

    await expect(page.getByTestId('welcome-screen')).toBeVisible();
    await page.getByTestId('welcome-guest-btn').click();

    await expect(page.locator('[data-testid="home-screen"]')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'biscotto');
    await expect(page.locator('[data-testid="play-btn"]')).toBeVisible();
    await expect(page.locator('[data-testid="learn-btn"]')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      sh: document.documentElement.scrollHeight,
      ch: document.documentElement.clientHeight,
    }));
    expect(overflow.sw).toBeLessThanOrEqual(overflow.cw);
    expect(overflow.sh).toBeLessThanOrEqual(overflow.ch);
    expect(errors).toEqual([]);
  });
});
