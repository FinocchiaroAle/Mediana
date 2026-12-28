import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  ALL_THEMES,
  assertHandHiddenBehindCurtain,
  assertMinTouchTarget,
  assertNoHorizontalOverflow,
  closeBottomSheet,
  expectNoRuntimeErrors,
  getComputedTheme,
  getHandCards,
  getLaneCount,
  getLanePotText,
  getOpponentChips,
  getOraText,
  getPhaseText,
  getPlayerSigilli,
  getPlayerVex,
  gotoApp,
  isPrivacyCurtainVisible,
  measureContrastRatio,
  openRules,
  openSettings,
  openTutorial,
  playFullMatch,
  playTurnStep,
  playUntilCondition,
  revealPrivacyCurtainIfPresent,
  selectTheme,
  setReducedMotion,
  startMatch,
  withModifiedDistSw,
} from './helpers.ts';

// ---------------------------------------------------------------------------
// Tier 4 Workload Helpers (Opaque-Box)
// ---------------------------------------------------------------------------

async function getOraNumber(page: Page): Promise<number | null> {
  const text = await getOraText(page);
  const match = text.match(/(\d+)/);
  if (match?.[1] === undefined) {
    return null;
  }
  return Number.parseInt(match[1], 10);
}

async function isEnabledVisible(locator: Locator): Promise<boolean> {
  if (!(await locator.isVisible().catch(() => false))) {
    return false;
  }
  const enabled = await locator.isEnabled().catch(() => false);
  const ariaDisabled = await locator.getAttribute('aria-disabled').catch(() => null);
  const isInert = await locator.evaluate((el) => el.closest('[inert]') !== null).catch(() => true);
  return enabled && ariaDisabled !== 'true' && !isInert;
}

async function getOccupiedSlotTestIds(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid^="lane-slot-"][data-occupied="true"]')
    .evaluateAll((els) =>
      els
        .map((el) => el.getAttribute('data-testid') ?? '')
        .filter((id) => id !== '')
        .sort(),
    );
}

async function getHandCardTestIds(page: Page): Promise<string[]> {
  return getHandCards(page).evaluateAll((els) =>
    els
      .map((el) => el.getAttribute('data-testid') ?? '')
      .filter((id) => id !== '')
      .sort(),
  );
}

async function readStoredStatsSnapshot(page: Page): Promise<string> {
  return page.evaluate(() => {
    const entries: Array<[string, string]> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key !== null) {
        entries.push([key, window.localStorage.getItem(key) ?? '']);
      }
    }
    return JSON.stringify(entries);
  });
}

// ---------------------------------------------------------------------------
// Tier 4: Real-World End-to-End Application Workloads (T4-WL-01 .. T4-WL-07)
// ---------------------------------------------------------------------------

test.describe('Tier 4: Real-World Application Workloads', () => {
  test('T4-WL-01: Full 3-player game (3p, Short, 1 Human + Stratega + Novizio) to gameover & 3p stats', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    await startMatch(page, {
      mode: '3p',
      duration: 'short',
      seats: [
        { type: 'human' },
        { type: 'ai', aiTier: 'stratega' },
        { type: 'ai', aiTier: 'novizio' },
      ],
    });

    // M1 locked balance decision DEC-M1-25: 3p uses 3 lanes, and always 2 opponent chips.
    const laneCount = await getLaneCount(page);
    expect(laneCount).toBe(3);
    expect(await getOpponentChips(page).count()).toBe(2);
    expect(await getOraNumber(page)).toBe(1);

    const phasesSeen = new Set<string>();
    let sawRelicDraft = false;
    let maxOraSeen = 1;
    let triedFaceDownOrDualUse = false;

    const finished = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const ora = await getOraNumber(page);
        if (ora !== null && ora > maxOraSeen) {
          maxOraSeen = ora;
        }
        const phase = (await getPhaseText(page).catch(() => '')).toLowerCase();
        if (phase !== '') {
          phasesSeen.add(phase);
          if (/reliqu/i.test(phase)) {
            sawRelicDraft = true;
          }
        }

        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const text = ((await sheet.textContent()) ?? '').trim();
          if (/reliqu/i.test(text) || (await sheet.locator('[data-testid^="relic-"]').count()) > 0) {
            sawRelicDraft = true;
          }
          if (/raddoppio/i.test(text)) {
            const radBtn = sheet.getByRole('button', { name: /raddoppio|lascia/i }).first();
            if (await isEnabledVisible(radBtn)) {
              await radBtn.click();
              return false;
            }
          }
        }

        if (!triedFaceDownOrDualUse && /schieramento/i.test(phase)) {
          const faceDownBtn = page
            .locator('[data-testid="face-down-toggle"], [data-testid="hand-dock"] button[aria-label*="copert" i]')
            .first();
          if (await isEnabledVisible(faceDownBtn)) {
            await faceDownBtn.click();
            triedFaceDownOrDualUse = true;
          }
        }

        return false;
      },
      550,
    );

    expect(finished, '3p Short match must reach gameover-sheet').toBe(true);
    expect(maxOraSeen).toBe(4);
    if (!sawRelicDraft) {
      const ownedRelics = await page.locator('[data-testid="hand-dock"] .relic-pill').count();
      if (ownedRelics > 0) {
        sawRelicDraft = true;
      }
    }
    expect(sawRelicDraft).toBe(true);
    expect(triedFaceDownOrDualUse).toBe(true);
    expect(phasesSeen.size).toBeGreaterThanOrEqual(2);

    const gameOverSheet = page.locator('[data-testid="gameover-sheet"]');
    const winnerBanner = page.locator('[data-testid="winner-banner"]');
    await expect(gameOverSheet).toBeVisible();
    await expect(winnerBanner).toBeVisible();

    const bannerText = ((await winnerBanner.textContent()) ?? '').trim();
    expect(bannerText).toMatch(/vince|vittoria|pareggio|giocatore|stratega|novizio/i);

    const storageAfter = await readStoredStatsSnapshot(page);
    expect(storageAfter.length).toBeGreaterThan(2);

    // Return cleanly to setup-screen via new-game-btn.
    await page.locator('[data-testid="new-game-btn"]').click();
    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T4-WL-02: Complete Solitaire vs Custode game (1p, Short) & unlock/stats persistence across reload', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    await startMatch(page, { mode: '1p', duration: 'short' });

    expect(await getLaneCount(page)).toBe(3);
    expect(await getOpponentChips(page).count()).toBe(0);

    // Verify all 3 lanes display target Force from start of Ora 1.
    for (let i = 0; i < 3; i++) {
      const laneText = ((await page.locator(`[data-testid="lane-${i}"]`).textContent()) ?? '').trim();
      expect(laneText).toMatch(/\d+/);
    }

    let sawRelicWithoutLanterna = false;
    const finished = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const text = ((await sheet.textContent()) ?? '').trim();
          if (/reliqu/i.test(text) || (await sheet.locator('[data-testid^="relic-"]').count()) > 0) {
            expect(text, 'Lanterna must not appear in Solitaire Relic draft').not.toMatch(/lanterna/i);
            sawRelicWithoutLanterna = true;
          }
        }
        return false;
      },
      450,
    );

    expect(finished).toBe(true);
    expect(sawRelicWithoutLanterna).toBe(true);

    const winnerBanner = page.locator('[data-testid="winner-banner"]');
    await expect(winnerBanner).toBeVisible();
    const outcomeText = ((await winnerBanner.textContent()) ?? '').trim();
    expect(outcomeText.length).toBeGreaterThan(0);

    const statsBeforeReload = await readStoredStatsSnapshot(page);
    expect(statsBeforeReload).not.toBe('[]');

    // Reload and verify 1p stats & unlocks persist cleanly.
    await page.reload({ waitUntil: 'domcontentloaded' });
    const statsAfterReload = await readStoredStatsSnapshot(page);
    expect(statsAfterReload).toBe(statsBeforeReload);

    // Verify Settings / Stats sheet displays persisted 1p data without NaN.
    const settingsBtn = page.locator('[data-testid="settings-btn"]');
    if (await settingsBtn.isVisible().catch(() => false)) {
      await openSettings(page);
      const sheetText = ((await page.locator('[data-testid="bottom-sheet"]').textContent()) ?? '').trim();
      expect(sheetText).not.toMatch(/NaN|undefined/i);
      await closeBottomSheet(page);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T4-WL-03: Pass-and-Play multi-human game enforcing privacy-curtain on every human handoff', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    await startMatch(page, {
      mode: '3p',
      duration: 'short',
      seats: [
        { type: 'human' },
        { type: 'human' },
        { type: 'ai', aiTier: 'novizio' },
      ],
    });

    let curtainCount = 0;
    let placedFaceDown = false;

    const finished = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }

        if (await isPrivacyCurtainVisible(page)) {
          curtainCount++;
          await assertHandHiddenBehindCurtain(page);

          // Verify Escape does not bypass the privacy curtain.
          await page.keyboard.press('Escape');
          await expect(page.locator('[data-testid="privacy-curtain"]')).toBeVisible();

          await revealPrivacyCurtainIfPresent(page);
          return false;
        }

        const phase = await getPhaseText(page).catch(() => '');
        if (!placedFaceDown && /schieramento/i.test(phase) && !(await isPrivacyCurtainVisible(page))) {
          const faceDownBtn = page.locator('[data-testid="face-down-toggle"]').first();
          if (await isEnabledVisible(faceDownBtn)) {
            try {
              await faceDownBtn.click({ timeout: 1_500 });
              placedFaceDown = true;
            } catch {
              // AI may have just handed off to the next human and raised privacy-curtain ([inert]).
            }
          }
        }

        return false;
      },
      600,
    );

    expect(finished).toBe(true);
    expect(curtainCount).toBeGreaterThanOrEqual(4);
    expect(placedFaceDown).toBe(true);
    await expect(page.locator('[data-testid="winner-banner"]')).toBeVisible();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T4-WL-04: 6-theme switching, mobile 360x740 layout, WCAG AA contrast, touch targets & a11y audit', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const tracker = await gotoApp(page);

    const seenBackgrounds = new Set<string>();

    // Audit all 6 themes on setup-screen.
    for (const themeId of ALL_THEMES) {
      await selectTheme(page, themeId);
      const theme = await getComputedTheme(page);
      expect(theme.themeId).toBe(themeId);
      seenBackgrounds.add(theme.backgroundColor);

      await assertNoHorizontalOverflow(page);

      const bodyContrast = await measureContrastRatio(page.locator('body'));
      expect(bodyContrast, `Body WCAG AA contrast for ${themeId}`).toBeGreaterThanOrEqual(4.5);

      const startBtn = page.locator('[data-testid="start-game-btn"]');
      const ctaContrast = await measureContrastRatio(startBtn);
      expect(ctaContrast, `CTA WCAG AA contrast for ${themeId}`).toBeGreaterThanOrEqual(4.5);
    }

    // Ensure distinct theme tokens exist across light & dark themes.
    expect(seenBackgrounds.size).toBeGreaterThanOrEqual(4);

    // Touch target >= 48px on setup primary CTA & header controls.
    await assertMinTouchTarget(page.locator('[data-testid="start-game-btn"]'), 48);

    // Verify Italian aria-labels exist on core interactive buttons.
    for (const testId of ['settings-btn', 'rules-btn', 'start-game-btn']) {
      const btn = page.locator(`[data-testid="${testId}"]`);
      if (await btn.isVisible().catch(() => false)) {
        const aria = ((await btn.getAttribute('aria-label')) ?? '').trim();
        const text = ((await btn.textContent()) ?? '').trim();
        expect(`${aria}${text}`.length, `${testId} must have accessible Italian label`).toBeGreaterThan(0);
      }
    }

    // Keyboard Tab navigation produces a visible focus state.
    await page.keyboard.press('Tab');
    const focusVisible = await page.evaluate(() => {
      const active = document.activeElement;
      if (active === null || active === document.body) {
        return false;
      }
      const style = window.getComputedStyle(active);
      return (
        style.outlineStyle !== 'none' ||
        style.boxShadow !== 'none' ||
        active.matches(':focus-visible')
      );
    });
    expect(focusVisible).toBe(true);

    // Enter active board, test reduced motion + bottom-sheet + mobile overflow across board.
    await selectTheme(page, 'pastello-alba');
    await startMatch(page, { mode: '1p', duration: 'short' });
    await assertNoHorizontalOverflow(page);

    await setReducedMotion(page, true);
    const prefersReduced = await page.evaluate(
      () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    expect(prefersReduced).toBe(true);

    await openRules(page);
    await assertNoHorizontalOverflow(page);
    await closeBottomSheet(page);

    const primaryCta = page.locator('[data-testid="primary-cta-btn"]');
    if (await primaryCta.isVisible().catch(() => false)) {
      await assertMinTouchTarget(primaryCta, 48);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T4-WL-05: Mid-game persistence & reload recovery preserves state, board, pots and settings', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    await startMatch(page, {
      mode: '2p',
      duration: 'medium',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // Customize theme & SFX setting mid-session.
    await openSettings(page);
    await page.locator('[data-testid="theme-option-ardesia"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ardesia');
    const sfxToggle = page
      .locator('[data-testid="bottom-sheet"]')
      .getByRole('button', { name: /audio|sfx|suoni/i })
      .or(page.locator('[data-testid="bottom-sheet"]').getByRole('switch', { name: /audio|sfx|suoni/i }))
      .first();
    if (await isEnabledVisible(sfxToggle)) {
      await sfxToggle.click();
    }
    await closeBottomSheet(page);

    // Advance into Ora 2 Schieramento or Scommesse with at least 1 card on board.
    const reachedTargetPoint = await playUntilCondition(
      page,
      async () => {
        const ora = await getOraNumber(page);
        const phase = await getPhaseText(page).catch(() => '');
        const occupied = await getOccupiedSlotTestIds(page);
        return (ora ?? 1) >= 2 && /schieramento|scommess/i.test(phase) && occupied.length > 0;
      },
      180,
    );
    expect(reachedTargetPoint).toBe(true);

    // Snapshot visible game state before reload.
    const oraBefore = await getOraText(page);
    const phaseBefore = await getPhaseText(page);
    const vexBefore = await getPlayerVex(page);
    const sigilliBefore = await getPlayerSigilli(page);
    const handBefore = await getHandCardTestIds(page);
    const slotsBefore = await getOccupiedSlotTestIds(page);
    const laneCount = await getLaneCount(page);
    const potsBefore: string[] = [];
    for (let i = 0; i < laneCount; i++) {
      potsBefore.push(await getLanePotText(page, i));
    }

    // Reload page and assert immediate mid-game restoration (never setup-screen).
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="top-bar"]')).toBeVisible();
    await expect(page.locator('[data-testid="setup-screen"]')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ardesia');

    expect(await getOraText(page)).toBe(oraBefore);
    expect(await getPhaseText(page)).toBe(phaseBefore);
    expect(await getPlayerVex(page)).toBe(vexBefore);
    expect(await getPlayerSigilli(page)).toBe(sigilliBefore);
    expect(await getHandCardTestIds(page)).toEqual(handBefore);
    expect(await getOccupiedSlotTestIds(page)).toEqual(slotsBefore);

    for (let i = 0; i < laneCount; i++) {
      expect(await getLanePotText(page, i)).toBe(potsBefore[i]);
    }

    // Continue restored match to completion.
    const winnerText = await playFullMatch(page, 420);
    expect(winnerText.length).toBeGreaterThan(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T4-WL-06: Offline PWA boot, full offline match, interactive tutorial, Rules Almanac & SW update banner', async ({
    page,
    context,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    // 1. Verify PWA manifest & icons online.
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref, 'PWA <link rel="manifest"> must be present').not.toBeNull();

    const manifestUrl = new URL(manifestHref ?? 'manifest.webmanifest', page.url()).toString();
    const manifestRes = await page.request.get(manifestUrl);
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as {
      name?: string;
      display?: string;
      icons?: Array<{ src?: string }>;
    };
    expect(manifestJson.name).toMatch(/Meridiana/i);
    expect(manifestJson.display).toBe('standalone');
    expect(Array.isArray(manifestJson.icons) && manifestJson.icons.length > 0).toBe(true);

    // 2. Wait for active Service Worker.
    const swActive = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        return false;
      }
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swActive, 'Service Worker must activate in preview build').toBe(true);

    // 3. Switch offline and reload from Service Worker cache.
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();

    // 4. Run 2-minute interactive tutorial completely offline.
    await openTutorial(page);
    const tutorialOverlay = page.locator('[data-testid="tutorial-overlay"]');
    for (let step = 0; step < 20; step++) {
      if (!(await tutorialOverlay.isVisible().catch(() => false))) {
        break;
      }
      const nextBtn = tutorialOverlay
        .locator('[data-testid="primary-cta-btn"], button:has-text("Avanti"), button:has-text("Continua"), button:has-text("Fine"), button:has-text("Chiudi")')
        .first();
      if (await isEnabledVisible(nextBtn)) {
        await nextBtn.click();
      } else {
        const anyBtn = tutorialOverlay.getByRole('button').first();
        if (await isEnabledVisible(anyBtn)) {
          await anyBtn.click();
        } else {
          break;
        }
      }
    }
    if (await tutorialOverlay.isVisible().catch(() => false)) {
      const closeTut = tutorialOverlay
        .locator('button[aria-label*="chiudi" i], button[aria-label*="salta" i]')
        .first();
      if (await isEnabledVisible(closeTut)) {
        await closeTut.click();
      }
    }
    await expect(tutorialOverlay).toBeHidden();

    // 5. Browse Rules Almanac offline.
    await openRules(page);
    const rulesText = ((await page.locator('[data-testid="bottom-sheet"]').textContent()) ?? '').trim();
    expect(rulesText).toMatch(/fasi/i);
    expect(rulesText).toMatch(/forz/i);
    expect(rulesText).toMatch(/leggi/i);
    expect(rulesText).toMatch(/event/i);
    expect(rulesText).toMatch(/reliqu/i);
    expect(rulesText).toMatch(/custode/i);
    await closeBottomSheet(page);

    // 6. Play a full 1p Short game completely offline.
    await startMatch(page, { mode: '1p', duration: 'short' });
    const offlineWinner = await playFullMatch(page, 400);
    expect(offlineWinner.length).toBeGreaterThan(0);

    // 7. Reconnect online and verify SW update-banner flow via modified dist/sw.js.
    await context.setOffline(false);
    await withModifiedDistSw(async () => {
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });

      const updateBanner = page.locator('[data-testid="update-banner"]');
      await expect(updateBanner).toBeVisible({ timeout: 10_000 });
    });

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T4-WL-07: 4-player mixed FFA (1 Human + Novizio + Stratega + Oracolo) with <=1.2s Oracolo latency', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    await startMatch(page, {
      mode: '4p',
      duration: 'short',
      seats: [
        { type: 'human' },
        { type: 'ai', aiTier: 'novizio' },
        { type: 'ai', aiTier: 'stratega' },
        { type: 'ai', aiTier: 'oracolo' },
      ],
    });

    expect(await getLaneCount(page)).toBe(4);
    expect(await getOpponentChips(page).count()).toBe(3);

    const aiWaitSamplesMs: number[] = [];
    let currentWaitStart: number | null = null;
    let finished = false;

    for (let step = 0; step < 700; step++) {
      if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
        finished = true;
        break;
      }
      const result = await playTurnStep(page);
      if (result === 'gameover') {
        finished = true;
        break;
      }
      if (result === 'waiting') {
        if (currentWaitStart === null) {
          currentWaitStart = Date.now();
        }
      } else if (currentWaitStart !== null) {
        aiWaitSamplesMs.push(Date.now() - currentWaitStart);
        currentWaitStart = null;
      }
    }

    expect(finished, '4p mixed FFA must finish cleanly').toBe(true);
    await expect(page.locator('[data-testid="winner-banner"]')).toBeVisible();

    // Verify no single AI wait window stalled past Worker budget + frame overhead (<= 1.2s per turn step,
    // allowing up to 3.6s if 3 AI seats execute consecutively without human input in between).
    for (const sampleMs of aiWaitSamplesMs) {
      expect(
        sampleMs,
        `AI turn sequence stalled for ${sampleMs}ms (exceeds 3x 1.2s consecutive AI budget)`,
      ).toBeLessThanOrEqual(3600);
    }

    // Verify 4p stats recorded in local storage.
    const statsJson = await readStoredStatsSnapshot(page);
    expect(statsJson).toMatch(/4p|"4"/);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});
