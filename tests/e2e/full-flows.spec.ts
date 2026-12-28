import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const;

async function auditScreenIntegrity(page: Page, allowVerticalScroll = false): Promise<void> {
  const rep = await page.evaluate((allowScroll: boolean) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.documentElement;
    const smallButtons: string[] = [];
    const outOfViewport: string[] = [];
    const overlapping: string[] = [];
    const smallFont: string[] = [];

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
      (el.textContent ?? '').trim().slice(0, 24) ||
      el.tagName;

    const btns = Array.from(document.querySelectorAll<HTMLElement>('button')).filter(
      (b) => isVisible(b) && !b.classList.contains('m-card') && !b.classList.contains('lane-slot'),
    );
    const rects: { el: HTMLElement; rect: DOMRect; lbl: string }[] = [];
    for (const b of btns) {
      const r = b.getBoundingClientRect();
      const lbl = labelOf(b);
      if (!b.hasAttribute('disabled') && (r.width < 47.5 || r.height < 47.5)) {
        smallButtons.push(`${lbl} (${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
      }
      if (r.left < -1 || r.right > vw + 1) {
        outOfViewport.push(`btn-x:${lbl} [${r.left.toFixed(1)}..${r.right.toFixed(1)}]`);
      }
      if (!allowScroll && (r.top < -1 || r.bottom > vh + 1)) {
        outOfViewport.push(`btn-y:${lbl} [${r.top.toFixed(1)}..${r.bottom.toFixed(1)}]`);
      }
      rects.push({ el: b, rect: r, lbl });
    }

    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        if (a.el.closest('.sheet-backdrop') !== b.el.closest('.sheet-backdrop')) continue;
        if (Boolean(a.el.closest('.spotlight-overlay')) !== Boolean(b.el.closest('.spotlight-overlay'))) continue;
        const ix = Math.max(0, Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left));
        const iy = Math.max(0, Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top));
        if (ix > 2 && iy > 2) {
          overlapping.push(`${a.lbl} <-> ${b.lbl}`);
        }
      }
    }

    const textEls = Array.from(document.querySelectorAll<HTMLElement>('#app *')).filter((el) => {
      if (!isVisible(el) || el.closest('svg')) return false;
      return Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0);
    });
    for (const el of textEls) {
      const fs = Number.parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11.9) smallFont.push(`${labelOf(el)}=${fs}px`);
    }

    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      scrollHeight: doc.scrollHeight,
      clientHeight: doc.clientHeight,
      smallButtons,
      outOfViewport,
      overlapping,
      smallFont,
    };
  }, allowVerticalScroll);

  expect(rep.scrollWidth, 'Horizontal overflow').toBeLessThanOrEqual(rep.clientWidth);
  if (!allowVerticalScroll) {
    expect(rep.scrollHeight, 'Vertical scroll on fixed screen').toBeLessThanOrEqual(rep.clientHeight);
  }
  expect(rep.smallButtons, 'Buttons < 48px').toEqual([]);
  expect(rep.outOfViewport, 'Out of viewport buttons').toEqual([]);
  expect(rep.overlapping, 'Overlapping buttons').toEqual([]);
  expect(rep.smallFont, 'Font < 12px').toEqual([]);
}

async function skipSplashIfVisible(page: Page): Promise<void> {
  const splash = page.getByTestId('splash-screen');
  if (await splash.isVisible().catch(() => false)) {
    await splash.click({ timeout: 2000 }).catch(() => {});
  }
}

test.describe('Meridiana — Flussi Completi & Sicurezza UX', () => {
  for (const vp of VIEWPORTS) {
    test(`Splash, Welcome e Tutorial giocato completo su ${vp.width}x${vp.height}`, async ({ page }) => {
      test.setTimeout(60_000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });

      await page.setViewportSize(vp);
      await page.goto('./', { waitUntil: 'domcontentloaded' });
      await skipSplashIfVisible(page);

      await expect(page.getByTestId('welcome-screen')).toBeVisible();
      await auditScreenIntegrity(page);

      // Enter Guest Home
      await page.getByTestId('welcome-guest-btn').click();
      await expect(page.getByTestId('home-screen')).toBeVisible();
      await auditScreenIntegrity(page);

      // Launch Playable Tutorial
      await page.getByTestId('learn-btn').click();
      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'select');
      await auditScreenIntegrity(page);

      // Try tapping WRONG card first -> tutorial must NOT break or advance
      await page.getByTestId('hand-card-tut-tramonto-5').click();
      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'select');

      // Step 1: Select 2 Alba -> deploy to Lane 0
      await page.getByTestId('hand-card-tut-alba-2a').click();
      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'deploy1');
      // Wrong lane tap guard
      await page.getByTestId('lane-2').click();
      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'deploy1');
      await page.getByTestId('lane-0').click();

      // Wait for AI Guida turn if needed
      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'select2');
      await page.getByTestId('hand-card-tut-alba-2b').click();
      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'combo');
      await page.getByTestId('lane-0').click();

      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'pass_to_bet');
      await page.getByTestId('secondary-cta-btn').click();

      // Step 5: Bet on lane 0
      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'bet');
      const sheetPrimary = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
      if (await sheetPrimary.isVisible().catch(() => false)) {
        await sheetPrimary.click();
      }
      // Step 6: Finish reveal & exit cleanly back to Home
      await page.waitForTimeout(250);
      await page.getByTestId('board-arena').click();
      await expect(page.getByTestId('tutorial-spotlight')).toHaveAttribute('data-tutorial-step', 'done');
      await page.getByTestId('tutorial-exit-btn').click();
      await expect(page.getByTestId('home-screen')).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  test('Account: registrazione, errore password, amicizia, confronto, classifica, blocco, offline & elimina', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    await skipSplashIfVisible(page);

    // Sign up Account 1 from Welcome
    await page.getByTestId('welcome-signup-btn').click();
    await expect(page.getByTestId('auth-sheet')).toBeVisible();
    await page.getByTestId('avatar-cycle-shape').click();
    await page.getByTestId('avatar-cycle-color').click();
    await page.getByTestId('auth-username-input').fill('AliceSole');
    await expect(page.getByTestId('auth-username-hint')).toContainText('disponibile');
    await page.getByTestId('auth-email-input').fill('alice@meridiana.it');
    await page.getByTestId('auth-password-input').fill('Sicura123');
    await page.getByTestId('auth-toggle-password').click();
    await expect(page.getByTestId('auth-password-input')).toHaveAttribute('type', 'text');
    await page.getByTestId('auth-submit-btn').click();

    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('home-profile-pill')).toContainText('AliceSole');

    // Inspect Profile (friend code & 12 achievements), copy friend code, then Logout
    await page.getByTestId('nav-tab-profile').click();
    await expect(page.getByTestId('profile-view')).toBeVisible();
    const aliceCodeText = await page.getByTestId('profile-friend-code').textContent();
    const aliceCode = aliceCodeText?.replace('Codice amico:', '').trim() ?? 'AliceSole';
    await expect(page.locator('[data-testid^="ach-"]')).toHaveCount(12);
    await auditScreenIntegrity(page, true);

    await page.getByTestId('logout-btn').click();
    await expect(page.getByTestId('welcome-screen')).toBeVisible();

    // Register Account 2 (BobNotte) and send Friend Request to AliceSole by friend code
    await page.getByTestId('welcome-signup-btn').click();
    await page.getByTestId('auth-username-input').fill('BobNotte');
    await page.getByTestId('auth-email-input').fill('bob@meridiana.it');
    await page.getByTestId('auth-password-input').fill('Sicura456');
    await page.getByTestId('auth-submit-btn').click();
    await expect(page.getByTestId('home-profile-pill')).toContainText('BobNotte');

    await page.getByTestId('nav-tab-friends').click();
    await page.getByTestId('friend-search-input').fill(aliceCode);
    await page.getByTestId('friend-add-btn').click();
    await expect(page.getByTestId('friend-req-out-AliceSole')).toBeVisible();

    // Logout Bob -> test Wrong Password error on Alice login -> correct Login
    await page.getByTestId('nav-tab-profile').click();
    await page.getByTestId('logout-btn').click();

    await page.getByTestId('welcome-login-btn').click();
    await page.getByTestId('auth-email-input').fill('alice@meridiana.it');
    await page.getByTestId('auth-password-input').fill('Sbagliata99');
    await page.getByTestId('auth-submit-btn').click();
    await expect(page.getByTestId('auth-error-msg')).toContainText('non corretti');

    await page.getByTestId('auth-password-input').fill('Sicura123');
    await page.getByTestId('auth-submit-btn').click();
    await expect(page.getByTestId('friends-pending-badge')).toHaveText('1');

    // Accept Bob -> inspect Leaderboard & Friend Detail Compare -> Block Bob
    await page.getByTestId('nav-tab-friends').click();
    await page.getByTestId('accept-req-BobNotte').click();
    await expect(page.getByTestId('friend-row-BobNotte')).toBeVisible();
    await page.getByTestId('leaderboard-sort-level').click();
    await auditScreenIntegrity(page, true);

    await page.getByTestId('friend-row-BobNotte').click();
    await expect(page.getByTestId('friend-detail-sheet')).toBeVisible();
    await auditScreenIntegrity(page, true);
    await page.getByTestId('friend-block-btn').click();
    await expect(page.getByTestId('friend-row-BobNotte')).toHaveCount(0);

    // Offline resilience: Friends shows clear offline retry state while guest match stays playable
    await context.setOffline(true);
    await page.getByTestId('nav-tab-home').click();
    await page.getByTestId('nav-tab-friends').click();
    await expect(page.getByTestId('friends-error-box')).toBeVisible();
    await page.getByTestId('friends-retry-btn').click();
    await expect(page.getByTestId('friends-error-box')).toBeVisible();
    await page.getByTestId('nav-tab-home').click();
    await page.getByTestId('play-btn').click();
    await page.getByTestId('start-game-btn').click();
    await expect(page.getByTestId('game-board')).toBeVisible();
    await page.getByTestId('pause-btn').click();
    await page.getByTestId('pause-home-btn').click();
    await context.setOffline(false);

    // Slow network check: re-fetch friends cleanly under throttled network conditions
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      downloadThroughput: (150 * 1024) / 8,
      uploadThroughput: (80 * 1024) / 8,
      latency: 350,
    });
    await page.getByTestId('nav-tab-friends').click();
    await expect(page.getByTestId('friends-view')).toBeVisible();
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      downloadThroughput: -1,
      uploadThroughput: -1,
      latency: 0,
    });

    // Double-confirm Account Deletion -> back cleanly to Welcome & cannot log back in
    await page.getByTestId('nav-tab-profile').click();
    await page.getByTestId('delete-account-btn').click();
    await page.getByTestId('delete-account-confirm-btn').click();
    await expect(page.getByTestId('welcome-screen')).toBeVisible();

    await page.getByTestId('welcome-login-btn').click();
    await page.getByTestId('auth-email-input').fill('alice@meridiana.it');
    await page.getByTestId('auth-password-input').fill('Sicura123');
    await page.getByTestId('auth-submit-btn').click();
    await expect(page.getByTestId('auth-error-msg')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Partita completa 2G fino a Fine Partita aggiorna XP, statistiche e storico', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    await skipSplashIfVisible(page);
    await page.getByTestId('welcome-guest-btn').click();

    await page.getByTestId('play-btn').click();
    await page.getByTestId('mode-2p').click();
    await page.getByTestId('duration-short').click();
    await page.getByTestId('start-game-btn').click();

    // Auto-play full 4-turn match cleanly via UI actions until gameover-sheet
    for (let step = 0; step < 260; step++) {
      if (await page.getByTestId('gameover-sheet').isVisible().catch(() => false)) {
        break;
      }
      const revealBoard = page.locator('[data-testid="top-bar"][data-active-seat="reveal"]');
      if (await revealBoard.isVisible().catch(() => false)) {
        await page.getByTestId('board-arena').click();
        await page.waitForTimeout(70);
        continue;
      }
      const aiActive = page.locator('[data-testid="top-bar"][data-active-seat="ai"]');
      if (await aiActive.isVisible().catch(() => false)) {
        await page.waitForTimeout(70);
        continue;
      }
      const sheet = page.getByTestId('bottom-sheet');
      if (await sheet.isVisible().catch(() => false)) {
        const mc = sheet.locator('[data-testid^="market-card-"]').first();
        if (await mc.isVisible().catch(() => false)) {
          await mc.click();
          await sheet.getByTestId('primary-cta-btn').click();
          await page.waitForTimeout(45);
          continue;
        }
        const rel = sheet.locator('[data-testid^="relic-"]').first();
        if (await rel.isVisible().catch(() => false)) {
          await rel.click();
          await sheet.getByTestId('primary-cta-btn').click();
          await page.waitForTimeout(45);
          continue;
        }
        const disc = sheet.locator('[data-testid^="discard-card-"]').first();
        if (await disc.isVisible().catch(() => false)) {
          const allDisc = sheet.locator('[data-testid^="discard-card-"]');
          const cnt = await allDisc.count();
          for (let d = 0; d < cnt; d++) {
            const primDis = await sheet.getByTestId('primary-cta-btn').isDisabled().catch(() => true);
            if (!primDis) break;
            await allDisc.nth(d).click();
          }
          await sheet.getByTestId('primary-cta-btn').click();
          await page.waitForTimeout(45);
          continue;
        }
        const skipBtn = sheet.getByTestId('secondary-cta-btn');
        if (await skipBtn.isVisible().catch(() => false)) {
          await skipBtn.click();
          await page.waitForTimeout(45);
          continue;
        }
        const foldBtn = sheet.getByTestId('bet-fold-btn');
        if (await foldBtn.isVisible().catch(() => false)) {
          await foldBtn.click();
          await page.waitForTimeout(45);
          continue;
        }
        const prim = sheet.getByTestId('primary-cta-btn');
        if ((await prim.isVisible().catch(() => false)) && !(await prim.isDisabled().catch(() => true))) {
          await prim.click();
          await page.waitForTimeout(45);
          continue;
        }
      }

      // Schieramento: deploy first affordable card or pass
      const passBtn = page.getByTestId('secondary-cta-btn');
      if (await passBtn.isVisible().catch(() => false)) {
        await passBtn.click();
        await page.waitForTimeout(45);
        continue;
      }
      await page.waitForTimeout(60);
    }

    await expect(page.getByTestId('gameover-sheet')).toBeVisible();
    await expect(page.getByTestId('gameover-sheet')).toContainText('Esperienza');
    await auditScreenIntegrity(page);
    await page.getByTestId('gameover-home-btn').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();

    await page.getByTestId('nav-tab-profile').click();
    await expect(page.getByTestId('profile-view')).toContainText('Ultime partite (1/20)');
    await expect(page.getByTestId('ach-first_match')).toHaveClass(/ach-tile--unlocked/);
    expect(errors).toEqual([]);
  });
});
