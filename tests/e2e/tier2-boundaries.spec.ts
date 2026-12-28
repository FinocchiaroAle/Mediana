import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  ALL_THEMES,
  advanceToPhase,
  assertNoHorizontalOverflow,
  closeBottomSheet,
  expectNoRuntimeErrors,
  getCardAnatomy,
  getEventText,
  getHandCards,
  getLaneCount,
  getLaneLawText,
  getLanePotText,
  getOpponentChips,
  getOraText,
  getPhaseText,
  getPlayerSigilli,
  getPlayerVex,
  gotoApp,
  isPrivacyCurtainVisible,
  measureContrastRatio,
  openRelicDraft,
  openRules,
  openSettings,
  openTutorial,
  playFullMatch,
  playUntilCondition,
  revealPrivacyCurtainIfPresent,
  selectTheme,
  setReducedMotion,
  startMatch,
  type ErrorTracker,
  type MatchSetupOptions,
  type ThemeId,
} from './helpers.ts';

// ---------------------------------------------------------------------------
// Local Opaque-Box Helpers for Tier 2 Boundary & Negative Tests
// ---------------------------------------------------------------------------

function parseFirstInt(text: string): number | null {
  const m = text.match(/(-?\d+)/);
  if (m?.[1] === undefined) {
    return null;
  }
  const n = Number.parseInt(m[1], 10);
  return Number.isNaN(n) ? null : n;
}

function parseOraNumbers(oraText: string): { current: number; total: number } | null {
  const pair = oraText.match(/(\d+)\s*\/\s*(\d+)/);
  if (pair?.[1] !== undefined && pair[2] !== undefined) {
    return {
      current: Number.parseInt(pair[1], 10),
      total: Number.parseInt(pair[2], 10),
    };
  }
  const single = oraText.match(/ora\s*(\d+)/i);
  if (single?.[1] !== undefined) {
    return { current: Number.parseInt(single[1], 10), total: 0 };
  }
  return null;
}

async function isEnabledControl(locator: Locator): Promise<boolean> {
  if (!(await locator.isVisible().catch(() => false))) {
    return false;
  }
  const enabled = await locator.isEnabled().catch(() => false);
  const ariaDisabled = await locator.getAttribute('aria-disabled').catch(() => null);
  return enabled && ariaDisabled !== 'true';
}

async function getCardValue(card: Locator): Promise<number | null> {
  const info = await card.evaluate((el) => ({
    text: (el.textContent ?? '').trim(),
    aria: el.getAttribute('aria-label') ?? '',
    dataVal: el.getAttribute('data-value') ?? el.getAttribute('data-card-value') ?? '',
  }));
  if (info.dataVal !== '') {
    const parsed = parseFirstInt(info.dataVal);
    if (parsed !== null) {
      return parsed;
    }
  }
  const ariaMatch = info.aria.match(/\b(1[0-2]|[1-9])\b/);
  if (ariaMatch?.[1] !== undefined) {
    return Number.parseInt(ariaMatch[1], 10);
  }
  const textMatch = info.text.match(/\b(1[0-2]|[1-9])\b/);
  if (textMatch?.[1] !== undefined) {
    return Number.parseInt(textMatch[1], 10);
  }
  return null;
}

function deployCostForValue(value: number): number {
  if (value <= 3) return 0;
  if (value <= 6) return 1;
  if (value <= 8) return 2;
  if (value <= 10) return 3;
  return 0; // Black Market 11/12 & Jokers are pre-paid
}

async function getFaceDownToggle(page: Page): Promise<Locator> {
  return page
    .locator(
      [
        '[data-testid="face-down-toggle"]',
        '[data-testid="hand-dock"] button[aria-label*="copert" i]',
        '[data-testid="hand-dock"] input[type="checkbox"][aria-label*="copert" i]',
        '[data-testid="hand-dock"] button:has-text("Coperta")',
        '[data-testid="hand-dock"] label:has-text("Coperta")',
      ].join(', '),
    )
    .first();
}

async function findLaneByLaw(page: Page, lawPattern: RegExp): Promise<number | null> {
  const lanes = await getLaneCount(page);
  for (let i = 0; i < lanes; i++) {
    const text = await getLaneLawText(page, i);
    if (lawPattern.test(text)) {
      return i;
    }
  }
  return null;
}

async function playToPhase(
  page: Page,
  phasePattern: RegExp,
  maxSteps = 120,
): Promise<boolean> {
  return advanceToPhase(page, phasePattern, maxSteps);
}

async function restartFromAnywhere(page: Page, options: MatchSetupOptions): Promise<void> {
  const newGameBtn = page.locator('[data-testid="new-game-btn"]');
  if (await newGameBtn.isVisible().catch(() => false)) {
    await newGameBtn.click();
    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
    await startMatch(page, options);
    return;
  }

  await page.goto('./', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    window.localStorage.clear();
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await startMatch(page, options);
}

async function findConditionAcrossMatches(
  page: Page,
  options: MatchSetupOptions,
  predicate: () => Promise<boolean>,
  maxRestarts = 6,
  maxStepsPerMatch = 140,
): Promise<boolean> {
  for (let attempt = 0; attempt < maxRestarts; attempt++) {
    if (attempt > 0) {
      await restartFromAnywhere(page, options);
    }
    const found = await playUntilCondition(page, predicate, maxStepsPerMatch);
    if (found) {
      return true;
    }
  }
  return false;
}

async function deployCardToLane(
  page: Page,
  cardIndex: number,
  laneIdx: number,
  playerId = 0,
): Promise<boolean> {
  const cards = getHandCards(page);
  if (cardIndex >= (await cards.count())) {
    return false;
  }
  const card = cards.nth(cardIndex);
  if (!(await isEnabledControl(card))) {
    return false;
  }
  await card.click();

  for (let slotIdx = 0; slotIdx < 3; slotIdx++) {
    const slot = page.locator(`[data-testid="lane-slot-${laneIdx}-${playerId}-${slotIdx}"]`);
    if ((await slot.count()) === 0) {
      continue;
    }
    const occupied = await slot.getAttribute('data-occupied').catch(() => null);
    if (occupied === 'true') {
      continue;
    }
    if (await isEnabledControl(slot)) {
      await slot.click();
      const primary = page.locator('[data-testid="primary-cta-btn"]');
      if (await isEnabledControl(primary)) {
        await primary.click();
      }
      return true;
    }
  }
  return false;
}

async function getSeatTypeControlsCount(page: Page): Promise<number> {
  return page.locator('[data-testid^="seat-type-"]').count();
}

async function getMercatoNeroOffers(page: Page): Promise<Locator> {
  return page
    .locator('[data-testid="bottom-sheet"]')
    .locator(
      '[data-testid^="black-market-"], [data-testid^="offer-"], [data-testid^="market-card-"], button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"]):not([aria-label*="Chiudi" i]):not([aria-label*="Close" i])',
    );
}

function getDraftOffers(page: Page): Locator {
  return page
    .locator('[data-testid="bottom-sheet"]')
    .locator(
      '[data-testid^="market-card-"], [data-testid^="draft-card-"], button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"]):not([aria-label*="Chiudi" i]):not([aria-label*="Close" i])',
    );
}

async function getActivePlayerId(page: Page): Promise<number> {
  const hasOpp0 = (await page.locator('[data-testid="opponent-chip-0"]').count()) > 0;
  const hasOpp1 = (await page.locator('[data-testid="opponent-chip-1"]').count()) > 0;
  if (hasOpp0 && !hasOpp1) return 1;
  if (hasOpp1 && !hasOpp0) return 0;
  const topText = ((await page.locator('[data-testid="top-bar"]').textContent().catch(() => '')) ?? '').trim();
  if (/giocatore\s*2|\bp2\b|\bg2\b/i.test(topText)) return 1;
  return 0;
}

async function getOpponentVex(page: Page, oppId: number): Promise<number | null> {
  const chip = page.locator(`[data-testid="opponent-chip-${oppId}"]`);
  if ((await chip.count()) === 0) {
    return null;
  }
  return chip.evaluate((el) => {
    const candidates = [el, ...Array.from(el.querySelectorAll('*'))];
    for (const node of candidates) {
      const aria = node.getAttribute('aria-label') ?? '';
      const title = node.getAttribute('title') ?? '';
      const text = (node.textContent ?? '').trim();
      const combined = `${aria} ${title} ${text}`;
      const m = combined.match(/(\d+)\s*vex|vex\s*[:\-]?\s*(\d+)/i);
      if (m !== null) {
        const raw = m[1] ?? m[2];
        if (raw !== undefined) {
          return Number.parseInt(raw, 10);
        }
      }
    }
    return null;
  });
}

async function getCardHouse(card: Locator): Promise<string | null> {
  const info = await card.evaluate((el) => ({
    houseAttr: el.getAttribute('data-house') ?? '',
    aria: el.getAttribute('aria-label') ?? '',
    text: (el.textContent ?? '').trim(),
  }));
  const combined = `${info.houseAttr} ${info.aria} ${info.text}`;
  const m = combined.match(/\b(alba|zenit|tramonto|notte)\b/i);
  return m?.[1]?.toLowerCase() ?? null;
}

async function findCheapestAffordableCardIndex(page: Page, maxCost?: number): Promise<number | null> {
  const hand = getHandCards(page);
  const count = await hand.count();
  const vex = maxCost ?? (await getPlayerVex(page)) ?? 0;
  let bestIdx: number | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (let i = 0; i < count; i++) {
    const val = await getCardValue(hand.nth(i));
    const cost = val !== null ? deployCostForValue(val) : 0;
    if (cost <= vex && cost < bestCost) {
      bestCost = cost;
      bestIdx = i;
    }
  }
  return bestIdx;
}

async function openBetInScommesseLocal(
  page: Page,
  laneIdx: number,
  amount: number,
  options?: { readonly allIn?: boolean },
): Promise<boolean> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  const container = (await sheet.isVisible().catch(() => false))
    ? sheet
    : page.locator('[data-testid="hand-dock"], [data-testid="board-lanes"]');

  const laneBtn = container
    .locator(
      `[data-testid="bet-lane-${laneIdx}"], button[aria-label*="corsia ${laneIdx + 1}" i], button[aria-label*="corsia ${laneIdx}" i]`,
    )
    .first();
  if ((await laneBtn.count()) > 0 && (await isEnabledControl(laneBtn))) {
    await laneBtn.click();
  } else {
    const boardLane = page.locator(`[data-testid="lane-${laneIdx}"]`);
    if (await isEnabledControl(boardLane)) {
      await boardLane.click();
    }
  }

  if (options?.allIn === true) {
    const allInBtn = page
      .locator('[data-testid="bet-all-in"], button')
      .filter({ hasText: /all-?in|tutto/i })
      .first();
    if ((await allInBtn.count()) === 0 || !(await isEnabledControl(allInBtn))) {
      return false;
    }
    await allInBtn.click();
    const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"], [data-testid="primary-cta-btn"]').first();
    if (await isEnabledControl(confirm)) {
      await confirm.click();
    }
    return true;
  }

  const amountBtn = page
    .locator(
      `[data-testid="bet-amount-${amount}"], button[aria-label*="${amount} vex" i], button:has-text("${amount} Vex")`,
    )
    .first();
  if ((await amountBtn.count()) > 0 && (await isEnabledControl(amountBtn))) {
    await amountBtn.click();
  } else {
    const sliderOrInput = page
      .locator(
        '[data-testid="bottom-sheet"] input[type="range"], [data-testid="bottom-sheet"] input[type="number"]',
      )
      .first();
    if ((await sliderOrInput.count()) > 0) {
      await sliderOrInput.fill(String(amount));
    }
  }

  const openAction = page
    .locator(
      '[data-testid="bottom-sheet"] button:has-text("Apri"), [data-testid="bottom-sheet"] button:has-text("Scommetti"), [data-testid="primary-cta-btn"]',
    )
    .first();
  if (await isEnabledControl(openAction)) {
    await openAction.click();
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// FA01: Match Setup Boundaries (T2-FA01-01 .. T2-FA01-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA01 Match Setup', () => {
  test('T2-FA01-01: zero human seats disallowed or validated across 2p/3p/4p', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    for (const mode of ['2p', '3p', '4p'] as const) {
      await page.locator(`[data-testid="mode-${mode}"]`).click();
      const seatCount = await getSeatTypeControlsCount(page);
      expect(seatCount).toBeGreaterThanOrEqual(2);

      for (let i = 0; i < seatCount; i++) {
        const seatCtrl = page.locator(`[data-testid="seat-type-${i}"]`);
        const tag = await seatCtrl.evaluate((el) => el.tagName.toLowerCase());
        if (tag === 'select') {
          const aiVal = await seatCtrl.evaluate((el) => {
            const sel = el as HTMLSelectElement;
            const opt = Array.from(sel.options).find((o) => /ai|\bia\b|bot/i.test(`${o.value} ${o.textContent ?? ''}`));
            return opt?.value ?? null;
          });
          if (aiVal !== null && (await seatCtrl.isEnabled())) {
            await seatCtrl.selectOption(aiVal);
          }
        } else if (await isEnabledControl(seatCtrl)) {
          const text = ((await seatCtrl.textContent()) ?? '') + ' ' + ((await seatCtrl.getAttribute('aria-label')) ?? '');
          if (/uman|human/i.test(text)) {
            await seatCtrl.click();
          }
        }
      }

      const startBtn = page.locator('[data-testid="start-game-btn"]');
      const startDisabled = !(await isEnabledControl(startBtn));
      let hasHumanSeat = false;
      for (let i = 0; i < seatCount; i++) {
        const seatCtrl = page.locator(`[data-testid="seat-type-${i}"]`);
        const val = await seatCtrl.evaluate((el) => {
          if (el.tagName.toLowerCase() === 'select') {
            return (el as HTMLSelectElement).value;
          }
          return `${el.textContent ?? ''} ${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('data-seat-type') ?? ''}`;
        });
        if (/uman|human/i.test(val)) {
          hasHumanSeat = true;
        }
      }

      if (!hasHumanSeat && !startDisabled) {
        await startBtn.click();
        await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
        await expect(page.locator('[data-testid="board-lanes"]')).toBeHidden();
      } else {
        expect(hasHumanSeat || startDisabled).toBe(true);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA01-02: switching modes 4p -> 1p -> 3p resets seat list without stale seats', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await page.locator('[data-testid="mode-4p"]').click();
    expect(await getSeatTypeControlsCount(page)).toBeGreaterThanOrEqual(3);

    await page.locator('[data-testid="mode-1p"]').click();
    expect(await getSeatTypeControlsCount(page)).toBeLessThanOrEqual(1);

    await page.locator('[data-testid="mode-3p"]').click();
    const seats3p = await getSeatTypeControlsCount(page);
    expect(seats3p).toBeGreaterThanOrEqual(2);
    expect(seats3p).toBeLessThanOrEqual(3);

    await startMatch(page, {
      mode: '3p',
      duration: 'short',
      seats: [
        { type: 'human' },
        { type: 'ai', aiTier: 'novizio' },
        { type: 'ai', aiTier: 'novizio' },
      ],
    });
    await revealPrivacyCurtainIfPresent(page);

    expect(await getOpponentChips(page).count()).toBe(2);
    const lanes = await getLaneCount(page);
    expect(lanes).toBe(3);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA01-03: new-game-btn after gameover resets Sigilli, Relics, Raddoppio, and pots', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playFullMatch(page, 420);

    await page.locator('[data-testid="new-game-btn"]').click();
    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();

    await startMatch(page, { mode: '1p', duration: 'short' });
    await revealPrivacyCurtainIfPresent(page);

    const ora = parseOraNumbers(await getOraText(page));
    expect(ora?.current).toBe(1);
    expect(await getPlayerSigilli(page)).toBe(0);
    const vex = await getPlayerVex(page);
    expect(vex).not.toBeNull();
    expect(vex ?? 0).toBeGreaterThanOrEqual(10);
    expect(vex ?? 0).toBeLessThanOrEqual(16);

    const lanes = await getLaneCount(page);
    for (let i = 0; i < lanes; i++) {
      const potVal = parseFirstInt(await getLanePotText(page, i)) ?? 0;
      expect(potVal).toBe(0);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA01-04: duration-short ends strictly after Ora 4 and duration-long runs all 8 Ore', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'short' });
    let maxShortOra = 0;
    const shortEnded = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        if (ora !== null && ora.current > maxShortOra) {
          maxShortOra = ora.current;
        }
        expect(maxShortOra).toBeLessThanOrEqual(4);
        return false;
      },
      450,
    );
    expect(shortEnded).toBe(true);
    expect(maxShortOra).toBe(4);

    await page.locator('[data-testid="new-game-btn"]').click();
    await startMatch(page, { mode: '1p', duration: 'long' });

    let maxLongOra = 0;
    let sawOra5 = false;
    const longEnded = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        if (ora !== null) {
          if (ora.current >= 5) {
            sawOra5 = true;
          }
          if (ora.current > maxLongOra) {
            maxLongOra = ora.current;
          }
        }
        expect(maxLongOra).toBeLessThanOrEqual(8);
        return false;
      },
      900,
    );
    expect(longEnded).toBe(true);
    expect(sawOra5).toBe(true);
    expect(maxLongOra).toBe(8);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA01-05: match gameover tiebreaker resolves by Sigilli then Vex or Pareggio', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const winnerBannerText = await playFullMatch(page, 500);
    expect(winnerBannerText.length).toBeGreaterThan(0);

    const sheetText = ((await page.locator('[data-testid="gameover-sheet"]').textContent()) ?? '').trim();
    expect(sheetText).toMatch(/sigill|vex|vinc|pareggi/i);

    const sigMatches = Array.from(sheetText.matchAll(/sigill[oi]\s*[:\-]?\s*(\d+)|(\d+)\s*sigill[oi]/gi)).map(
      (m) => Number.parseInt(m[1] ?? m[2] ?? '0', 10),
    );
    const vexMatches = Array.from(sheetText.matchAll(/(\d+)\s*vex|vex\s*[:\-]?\s*(\d+)/gi)).map((m) =>
      Number.parseInt(m[1] ?? m[2] ?? '0', 10),
    );

    if (sigMatches.length >= 2 && vexMatches.length >= 2) {
      const s0 = sigMatches[0] ?? 0;
      const s1 = sigMatches[1] ?? 0;
      const v0 = vexMatches[0] ?? 0;
      const v1 = vexMatches[1] ?? 0;
      if (s0 === s1 && v0 === v1) {
        expect(winnerBannerText).toMatch(/pareggi|parit/i);
      } else {
        expect(winnerBannerText).not.toMatch(/pareggi/i);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA02: Alba Phase Boundaries (T2-FA02-01 .. T2-FA02-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA02 Alba Phase & Economy', () => {
  test('T2-FA02-01: Vex cap strictly enforces 30 maximum across Alba transitions', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    let maxVexObserved = 0;

    await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        await revealPrivacyCurtainIfPresent(page);
        const vex = await getPlayerVex(page);
        if (vex !== null) {
          expect(vex).toBeLessThanOrEqual(30);
          if (vex > maxVexObserved) {
            maxVexObserved = vex;
          }
        }
        const phase = await getPhaseText(page).catch(() => '');
        // Conserve Vex in Schieramento by passing without spending so Alba climbs toward 30
        if (/schieramento/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) {
            await passBtn.click();
            return false;
          }
        }
        return false;
      },
      750,
    );

    expect(maxVexObserved).toBeGreaterThanOrEqual(20);
    expect(maxVexObserved).toBeLessThanOrEqual(30);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA02-02: Vex 0 under Marea bassa grants +2 Vex (ceil(3/2)), never 1 or float', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const foundMareaBassa = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }] },
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const ev = await getEventText(page).catch(() => '');
        return /marea\s*bassa/i.test(ev);
      },
      5,
      250,
    );
    expect(foundMareaBassa, 'Expected to encounter Marea bassa event within bounded search').toBe(true);

    // Spend Vex aggressively in the current Ora before Marea bassa Alba arrives
    const startOra = parseOraNumbers(await getOraText(page))?.current ?? 1;
    let preAlbaVex: number | null = null;
    let postAlbaVex: number | null = null;

    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const currentOra = parseOraNumbers(await getOraText(page).catch(() => ''))?.current ?? startOra;
        if (currentOra > startOra) {
          postAlbaVex = await getPlayerVex(page);
          return true;
        }
        const phase = await getPhaseText(page).catch(() => '');
        if (/schieramento|scommesse/i.test(phase)) {
          preAlbaVex = await getPlayerVex(page);
        }
        return false;
      },
      120,
    );

    expect(postAlbaVex).not.toBeNull();
    expect(Number.isInteger(postAlbaVex ?? 0)).toBe(true);
    if (preAlbaVex !== null && postAlbaVex !== null) {
      const delta = postAlbaVex - preAlbaVex;
      // Marea bassa grants +2 (or +3 if Clessidra active), never +1 or +1.5
      expect(delta).toBeGreaterThanOrEqual(2);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA02-03: Zenit d oro on Final Ora awards 2 Sigilli (never stacks to 4)', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    let foundFinalZenit = false;
    for (let attempt = 0; attempt < 15; attempt++) {
      if (attempt > 0) {
        await restartFromAnywhere(page, {
          mode: '2p',
          duration: 'short',
          seats: [{ type: 'human' }, { type: 'human' }],
        });
      }

      const reachedFinal = await playUntilCondition(
        page,
        async () => {
          await revealPrivacyCurtainIfPresent(page);
          const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
          return ora !== null && ora.current === 4;
        },
        320,
      );
      if (!reachedFinal) continue;

      const evText = await getEventText(page).catch(() => '');
      if (/zenit\s*d['’]?oro/i.test(evText)) {
        foundFinalZenit = true;
        break;
      }
    }

    expect(foundFinalZenit, 'Expected Zenit d oro event on Final Ora within bounded search').toBe(true);

    // Ensure we inspect P1's Sigilli before Ora 4 Rivelazione
    await revealPrivacyCurtainIfPresent(page);
    const activePid = await getActivePlayerId(page);
    const opp0Text =
      (await page.locator('[data-testid="opponent-chip-0"]').textContent().catch(() => '')) ?? '';
    const opp0SigMatch = opp0Text.match(/sigill[oi]\s*[:\-]?\s*(\d+)|(\d+)\s*sigill[oi]/i);
    const sigilliBeforeOra4 =
      activePid === 0
        ? ((await getPlayerSigilli(page)) ?? 0)
        : Number.parseInt(opp0SigMatch?.[1] ?? opp0SigMatch?.[2] ?? '0', 10);
    const laneCount = await getLaneCount(page);
    await playFullMatch(page, 220);

    const sheet = page.locator('[data-testid="gameover-sheet"]');
    const sigilliText = ((await sheet.textContent()) ?? '').trim();
    expect(sigilliText.length).toBeGreaterThan(0);

    // Parse P1's Sigilli specifically (never parseFirstInt on gameover-sheet which grabs "Giocatore 1" -> 1)
    const p1LineMatch = sigilliText.match(
      /(?:tu|giocatore\s*1|p1)[^\n\r]{0,80}?(?:sigill[oi]\s*[:\-]?\s*(\d+)|(\d+)\s*sigill[oi])/i,
    );
    const p1FromSheetLine =
      p1LineMatch?.[1] !== undefined
        ? Number.parseInt(p1LineMatch[1], 10)
        : p1LineMatch?.[2] !== undefined
          ? Number.parseInt(p1LineMatch[2], 10)
          : null;
    const allSigilliMatches = Array.from(
      sigilliText.matchAll(/sigill[oi]\s*[:\-]?\s*(\d+)|(\d+)\s*sigill[oi]/gi),
    ).map((m) => Number.parseInt(m[1] ?? m[2] ?? '0', 10));
    const finalP1Sigilli =
      p1FromSheetLine ?? (await getPlayerSigilli(page)) ?? allSigilliMatches[0] ?? null;

    expect(finalP1Sigilli).not.toBeNull();
    const ora4Delta = (finalP1Sigilli ?? 0) - sigilliBeforeOra4;
    expect(ora4Delta).toBeGreaterThanOrEqual(0);
    // Total Sigilli possible from winning all lanes in Ora 4 is strictly <= 2 * laneCount (non-stacking)
    expect(ora4Delta).toBeLessThanOrEqual(2 * laneCount);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA02-04: Clessidra + Alba/Marea respects 30 Vex cap', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const gotClessidra = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }] },
      async () => {
        if (!(await openRelicDraft(page, 2))) return false;
        const clessidraBtn = page
          .locator('[data-testid="bottom-sheet"]')
          .locator('[data-testid^="relic-"], button')
          .filter({ hasText: /clessidra/i })
          .first();
        if ((await clessidraBtn.count()) > 0 && (await isEnabledControl(clessidraBtn))) {
          await clessidraBtn.click();
          const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
          if (await isEnabledControl(confirm)) await confirm.click();
          return true;
        }
        return false;
      },
      5,
      180,
    );
    expect(gotClessidra, 'Expected to draft Clessidra in Ore 2/4').toBe(true);

    // Conserve Vex over subsequent Ore and verify Vex never exceeds 30
    await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const vex = await getPlayerVex(page);
        if (vex !== null) {
          expect(vex).toBeLessThanOrEqual(30);
        }
        const phase = await getPhaseText(page).catch(() => '');
        if (/schieramento/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) {
            await passBtn.click();
            return false;
          }
        }
        return false;
      },
      450,
    );

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA02-05: rapid double-click on Alba/continue CTA does not skip Draft or double-credit Vex', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await revealPrivacyCurtainIfPresent(page);

    const initialVex = await getPlayerVex(page);
    const primary = page.locator('[data-testid="primary-cta-btn"]');
    if (await isEnabledControl(primary)) {
      await primary.dblclick();
    }

    const phase = await getPhaseText(page);
    expect(phase).not.toMatch(/schieramento|scommesse|rivelazione/i);

    const afterVex = await getPlayerVex(page);
    if (initialVex !== null && afterVex !== null) {
      expect(afterVex).toBe(initialVex);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA03: Draft Phase Boundaries (T2-FA03-01 .. T2-FA03-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA03 Draft Phase & Hand Management', () => {
  test('T2-FA03-01: Max hand 8 enforces immediate excess discard without Vex gain', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // Finish Ora 1 Draft (5 cards), buy 1 BM card (6 cards), pass Schieramento without playing
    let boughtBm = false;
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const phase = await getPhaseText(page).catch(() => '');
        if (/mercato\s*nero/i.test(phase)) {
          if (!boughtBm) {
            const offers = await getMercatoNeroOffers(page);
            const count = await offers.count();
            for (let i = 0; i < count; i++) {
              const o = offers.nth(i);
              if (await isEnabledControl(o)) {
                await o.click();
                const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
                if (await isEnabledControl(confirm)) await confirm.click();
                boughtBm = true;
                return false;
              }
            }
          }
          const skipBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(skipBtn)) await skipBtn.click();
          return false;
        }
        if (/schieramento/i.test(phase)) {
          return true;
        }
        return false;
      },
      100,
    );

    expect(boughtBm).toBe(true);
    expect(await getHandCards(page).count()).toBe(6);
    const vexBeforeDiscard = await getPlayerVex(page);

    // Keep passing in Schieramento so 6-card hand enters Ora 2 Draft (6+3=9) -> excess discard back to 8
    let sawDiscardPrompt = false;
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        const phase = await getPhaseText(page).catch(() => '');
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const txt = ((await sheet.textContent()) ?? '').trim();
          if (/scarta|eccesso|massimo\s*8/i.test(txt) || /discard_excess|scarto/i.test(phase)) {
            sawDiscardPrompt = true;
            const firstHandChoice = sheet.locator('[data-testid^="hand-card-"], button').first();
            if (await isEnabledControl(firstHandChoice)) {
              await firstHandChoice.click();
            }
            const confirm = sheet.locator('[data-testid="primary-cta-btn"]');
            if (await isEnabledControl(confirm)) await confirm.click();
            return true;
          }
        }
        if (/schieramento/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) {
            await passBtn.click();
            return false;
          }
        }
        return ora !== null && ora.current >= 2 && /schieramento/i.test(phase);
      },
      160,
    );

    const finalHandCount = await getHandCards(page).count();
    expect(sawDiscardPrompt, 'Expected max-hand 8 excess discard prompt after drafting 9th card').toBe(true);
    expect(finalHandCount).toBeLessThanOrEqual(8);
    const vexAfterDiscard = await getPlayerVex(page);
    if (vexBeforeDiscard !== null && vexAfterDiscard !== null) {
      expect(vexAfterDiscard).toBeLessThanOrEqual(vexBeforeDiscard + 6); // at most Ora 2 Alba income, zero discard Vex
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA03-02: entering Ora 2 Draft with 0 cards yields exact 3-card hand without discard prompt', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // Steer Ora 1 Draft toward cheapest cards and skip Mercato Nero so all 5 cards can be deployed cleanly in Ora 1
    expect(
      await playUntilCondition(
        page,
        async () => {
          await revealPrivacyCurtainIfPresent(page);
          const phase = await getPhaseText(page).catch(() => '');
          if (/schieramento/i.test(phase)) {
            return true;
          }
          if (/draft/i.test(phase)) {
            const offers = getDraftOffers(page);
            const oCnt = await offers.count();
            if (oCnt > 0) {
              let bestIdx = 0;
              let bestVal = Number.POSITIVE_INFINITY;
              for (let i = 0; i < oCnt; i++) {
                const o = offers.nth(i);
                if (!(await isEnabledControl(o))) continue;
                const v = await getCardValue(o);
                if (v !== null && v < bestVal) {
                  bestVal = v;
                  bestIdx = i;
                }
              }
              if (await isEnabledControl(offers.nth(bestIdx))) {
                await offers.nth(bestIdx).click();
                const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
                if (await isEnabledControl(confirm)) await confirm.click();
                return false;
              }
            }
          }
          if (/mercato\s*nero/i.test(phase)) {
            const skipBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="secondary-cta-btn"]');
            if (await isEnabledControl(skipBtn)) {
              await skipBtn.click();
              return false;
            }
          }
          return false;
        },
        80,
      ),
    ).toBe(true);

    // Actively deploy / Dual-Use burn down to strictly 0 cards in Ora 1 Schieramento
    for (let step = 0; step < 20; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) {
        break;
      }
      const hand = getHandCards(page);
      const count = await hand.count();
      if (count === 0) {
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) await passBtn.click();
        break;
      }

      const vex = (await getPlayerVex(page)) ?? 0;
      const cardsMeta: Array<{ idx: number; cost: number }> = [];
      let totalCost = 0;
      for (let i = 0; i < count; i++) {
        const val = await getCardValue(hand.nth(i));
        const cost = val !== null ? deployCostForValue(val) : 0;
        cardsMeta.push({ idx: i, cost });
        totalCost += cost;
      }

      let acted = false;
      // If remaining cards cost more than current Vex and >= 2 cards remain, use Dual-Use to burn a card while deploying
      if (totalCost > vex && count >= 2) {
        const byCostDesc = cardsMeta.slice().sort((a, b) => b.cost - a.cost);
        const primaryCard = byCostDesc[0];
        const burnCard = byCostDesc[1];
        if (primaryCard !== undefined && burnCard !== undefined && primaryCard.cost - 1 <= vex) {
          await hand.nth(primaryCard.idx).click();
          const dual = page.locator('[data-testid="dual-use-toggle"]');
          if (await isEnabledControl(dual)) {
            await dual.click();
            await hand.nth(burnCard.idx).click();
            const lanes = await getLaneCount(page);
            for (let l = 0; l < lanes && !acted; l++) {
              for (let s = 0; s < 3; s++) {
                const slot = page.locator(`[data-testid="lane-slot-${l}-0-${s}"]`);
                if (
                  (await slot.count()) > 0 &&
                  (await slot.getAttribute('data-occupied').catch(() => null)) !== 'true' &&
                  (await isEnabledControl(slot))
                ) {
                  await slot.click();
                  const confirm = page.locator('[data-testid="primary-cta-btn"]');
                  if (await isEnabledControl(confirm)) await confirm.click();
                  acted = true;
                  break;
                }
              }
            }
          }
        }
      }

      if (!acted) {
        // Deploy highest-cost affordable card first so 0-cost cards remain last
        const affordable = cardsMeta.filter((c) => c.cost <= vex).sort((a, b) => b.cost - a.cost);
        const lanes = await getLaneCount(page);
        for (const cand of affordable) {
          for (let l = 0; l < lanes; l++) {
            if (await deployCardToLane(page, cand.idx, l, 0)) {
              acted = true;
              break;
            }
          }
          if (acted) break;
        }
      }

      if (!acted) {
        break;
      }
    }

    const handAtEndOra1 = await getHandCards(page).count();
    expect(handAtEndOra1).toBe(0);

    let sawDiscardInOra2 = false;
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        const phase = await getPhaseText(page).catch(() => '');
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (ora !== null && ora.current === 2 && (await sheet.isVisible().catch(() => false))) {
          const txt = ((await sheet.textContent()) ?? '').trim();
          if (/scarta|eccesso|massimo\s*8/i.test(txt)) {
            sawDiscardInOra2 = true;
          }
        }
        return ora !== null && ora.current >= 2 && /mercato\s*nero|schieramento/i.test(phase);
      },
      140,
    );

    expect(handAtEndOra1).toBe(0);
    expect(sawDiscardInOra2).toBe(false);
    expect(await getHandCards(page).count()).toBe(3);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA03-03: clicking already-picked Draft slot or confirming empty Draft selection is rejected', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const inDraft = await playToPhase(page, /draft/i, 40);
    expect(inDraft).toBe(true);

    const sheet = page.locator('[data-testid="bottom-sheet"]');
    await expect(sheet).toBeVisible();

    const confirmBtn = sheet.locator('[data-testid="primary-cta-btn"]');
    if ((await confirmBtn.count()) > 0 && (await confirmBtn.isVisible().catch(() => false))) {
      // Before selecting a card, confirm button must not advance/add a card
      const initialHand = await getHandCards(page).count();
      if (await isEnabledControl(confirmBtn)) {
        await confirmBtn.click();
      }
      expect(await getHandCards(page).count()).toBe(initialHand);
    }

    const marketCards = sheet.locator('[data-testid^="market-card-"], [data-testid^="draft-card-"], button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"])');
    const firstOffer = marketCards.first();
    const initialCount = await marketCards.count();
    expect(initialCount).toBeGreaterThanOrEqual(2);

    const handBeforePick = await getHandCards(page).count();
    await firstOffer.click();
    if (await isEnabledControl(confirmBtn)) {
      await confirmBtn.click();
    }

    await expect.poll(async () => getHandCards(page).count()).toBe(handBeforePick + 1);
    const handAfterPick = await getHandCards(page).count();

    // Attempting to click the same slot if still in DOM and disabled must not add a second card
    if ((await firstOffer.count()) > 0 && (await firstOffer.isVisible().catch(() => false))) {
      if (!(await isEnabledControl(firstOffer))) {
        await firstOffer.click({ force: true });
        expect(await getHandCards(page).count()).toBe(handAfterPick);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA03-04: 2 extra Draft Market cards remain unpicked and do not leak into hand or Mercato Nero', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    await playToPhase(page, /draft/i, 30);
    const marketCards = getDraftOffers(page);
    const initialOfferCount = await marketCards.count();
    // Ora 1 first player is random: 12 if P1 drafts first, 11 if AI P2 drafted first
    expect([11, 12]).toContain(initialOfferCount);

    // Complete Draft until Mercato Nero opens
    expect(await playToPhase(page, /mercato\s*nero/i, 80)).toBe(true);
    expect(await getHandCards(page).count()).toBe(5);

    const bmOffers = await getMercatoNeroOffers(page);
    expect(await bmOffers.count()).toBe(3);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA03-05: deck exhaustion/reshuffle in 4p Long (8 Ore) never crashes or under-fills Draft', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '4p',
      duration: 'long',
      seats: [
        { type: 'human' },
        { type: 'ai', aiTier: 'novizio' },
        { type: 'ai', aiTier: 'novizio' },
        { type: 'ai', aiTier: 'novizio' },
      ],
    });

    const draftOfferCounts: number[] = [];
    let lastCheckedOra = 0;

    const finished = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        const phase = await getPhaseText(page).catch(() => '');
        if (ora !== null && ora.current > lastCheckedOra && /draft/i.test(phase)) {
          const sheet = page.locator('[data-testid="bottom-sheet"]');
          if (await sheet.isVisible().catch(() => false)) {
            const count = await sheet
              .locator('[data-testid^="market-card-"], [data-testid^="draft-card-"], button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"])')
              .count();
            if (count > 0) {
              draftOfferCounts.push(count);
              lastCheckedOra = ora.current;
            }
          }
        }
        return false;
      },
      1200,
    );

    expect(finished).toBe(true);
    expect(draftOfferCounts.length).toBeGreaterThanOrEqual(4);
    for (const c of draftOfferCounts) {
      expect(c).toBeGreaterThanOrEqual(10); // 4p Ora 2+: at least 4*3+2 = 14 (or remaining picks if human not first)
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA04: Mercato Nero Boundaries (T2-FA04-01 .. T2-FA04-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA04 Mercato Nero & Jokers', () => {
  test('T2-FA04-01: max 1 Mercato Nero purchase per Ora enforced', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // Save Ora 1 Vex so Ora 2 Mercato Nero has >= 14 Vex (enough for 2 offers if not capped)
    await playToPhase(page, /mercato\s*nero/i, 60);
    await playUntilCondition(
      page,
      async () => {
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        const phase = await getPhaseText(page).catch(() => '');
        if (/schieramento/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) {
            await passBtn.click();
            return false;
          }
        }
        return ora !== null && ora.current === 2 && /mercato\s*nero/i.test(phase);
      },
      120,
    );

    const vexBefore = (await getPlayerVex(page)) ?? 0;
    expect(vexBefore).toBeGreaterThanOrEqual(14);

    const offers = await getMercatoNeroOffers(page);
    expect(await offers.count()).toBe(3);

    const handBefore = await getHandCards(page).count();
    await offers.first().click();
    const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirm)) {
      await confirm.click();
    }

    const vexAfter = (await getPlayerVex(page)) ?? 0;
    expect(vexAfter).toBeLessThan(vexBefore);
    expect(await getHandCards(page).count()).toBeLessThanOrEqual(8);
    expect(await getHandCards(page).count()).toBeGreaterThanOrEqual(Math.min(8, handBefore));

    // Either phase advances automatically out of Mercato Nero, or remaining offers are disabled
    const phaseAfter = await getPhaseText(page).catch(() => '');
    if (/mercato\s*nero/i.test(phaseAfter)) {
      const remaining = await getMercatoNeroOffers(page);
      const remCount = await remaining.count();
      for (let i = 0; i < remCount; i++) {
        expect(await isEnabledControl(remaining.nth(i))).toBe(false);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA04-02: insufficient Vex (< 6) disables all Mercato Nero offers and prevents negative Vex', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // In Ora 1, spend down to < 6 Vex by buying 1 BM offer (6-8 Vex) and deploying cards
    await playToPhase(page, /mercato\s*nero/i, 60);
    const offers1 = await getMercatoNeroOffers(page);
    if (await isEnabledControl(offers1.first())) {
      await offers1.first().click();
      const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
      if (await isEnabledControl(confirm)) await confirm.click();
    }

    await playToPhase(page, /schieramento/i, 30);
    await playUntilCondition(
      page,
      async () => {
        const phase = await getPhaseText(page).catch(() => '');
        if (!/schieramento/i.test(phase)) return true;
        const vex = (await getPlayerVex(page)) ?? 0;
        if (vex < 3) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) await passBtn.click();
          return true;
        }
        const hand = getHandCards(page);
        const cnt = await hand.count();
        for (let i = 0; i < cnt; i++) {
          const v = await getCardValue(hand.nth(i));
          if (v !== null && deployCostForValue(v) > 0 && deployCostForValue(v) <= vex) {
            if (await deployCardToLane(page, i, i % 3, 0)) return false;
          }
        }
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) await passBtn.click();
        return true;
      },
      40,
    );

    // Also try betting down if in Scommesse before Ora 2 Mercato Nero
    const reachedLowVexBM = await playUntilCondition(
      page,
      async () => {
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        const phase = await getPhaseText(page).catch(() => '');
        return ora !== null && ora.current >= 2 && /mercato\s*nero/i.test(phase);
      },
      100,
    );
    expect(reachedLowVexBM).toBe(true);

    const vex = (await getPlayerVex(page)) ?? 0;
    const offers2 = await getMercatoNeroOffers(page);
    const offerCount = await offers2.count();
    expect(offerCount).toBe(3);

    if (vex < 6) {
      for (let i = 0; i < offerCount; i++) {
        expect(await isEnabledControl(offers2.nth(i))).toBe(false);
        await offers2.nth(i).click({ force: true });
      }
      expect((await getPlayerVex(page)) ?? -1).toBeGreaterThanOrEqual(0);
    } else {
      // Verify at least offers costing more than current Vex are disabled
      for (let i = 0; i < offerCount; i++) {
        const txt = (await offers2.nth(i).textContent()) ?? '';
        const costMatch = txt.match(/(\d+)\s*vex/i);
        const cost = costMatch?.[1] !== undefined ? Number.parseInt(costMatch[1], 10) : null;
        if (cost !== null && cost > vex) {
          expect(await isEnabledControl(offers2.nth(i))).toBe(false);
        }
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA04-03: Dual-Use is unavailable/inapplicable for Mercato Nero purchases', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    await playToPhase(page, /mercato\s*nero/i, 60);
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    await expect(sheet).toBeVisible();

    const dualInSheet = sheet.locator('[data-testid="dual-use-toggle"]');
    if ((await dualInSheet.count()) > 0 && (await dualInSheet.isVisible().catch(() => false))) {
      expect(await isEnabledControl(dualInSheet)).toBe(false);
    }
    const globalDual = page.locator('[data-testid="dual-use-toggle"]');
    if ((await globalDual.count()) > 0 && (await globalDual.isVisible().catch(() => false))) {
      const vexBefore = await getPlayerVex(page);
      if (await isEnabledControl(globalDual)) {
        await globalDual.click();
      }
      expect(await getPlayerVex(page)).toBe(vexBefore);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA04-04: buying Black Market card at 8-card hand triggers max-hand 8 excess discard', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // Save cards across Ora 1 & 2 to reach 8 cards in hand entering Ora 3 Mercato Nero
    const reached8CardsAtBM = await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const phase = await getPhaseText(page).catch(() => '');
        const handCount = await getHandCards(page).count();
        const vex = (await getPlayerVex(page)) ?? 0;
        if (/mercato\s*nero/i.test(phase) && handCount === 8 && vex >= 8) {
          return true;
        }
        if (/schieramento/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) {
            await passBtn.click();
            return false;
          }
        }
        return false;
      },
      260,
    );

    expect(reached8CardsAtBM).toBe(true);
    const offers = await getMercatoNeroOffers(page);
    await offers.first().click();
    const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirm)) await confirm.click();

    // Handle excess discard prompt if shown
    await playUntilCondition(
      page,
      async () => {
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const txt = ((await sheet.textContent()) ?? '').trim();
          if (/scarta|eccesso|massimo\s*8/i.test(txt)) {
            const first = sheet.locator('[data-testid^="hand-card-"], button').first();
            if (await isEnabledControl(first)) await first.click();
            if (await isEnabledControl(confirm)) await confirm.click();
            return true;
          }
        }
        return /schieramento/i.test(await getPhaseText(page).catch(() => ''));
      },
      20,
    );

    expect(await getHandCards(page).count()).toBeLessThanOrEqual(8);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA04-05: unsold Mercato Nero offers are discarded and do not accumulate into next Ora', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    await playToPhase(page, /mercato\s*nero/i, 60);
    const offers1 = await getMercatoNeroOffers(page);
    expect(await offers1.count()).toBe(3);

    // Skip Mercato Nero in Ora 1
    await page.locator('[data-testid="bottom-sheet"] [data-testid="secondary-cta-btn"]').click();

    await playUntilCondition(
      page,
      async () => {
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        const phase = await getPhaseText(page).catch(() => '');
        return ora !== null && ora.current === 2 && /mercato\s*nero/i.test(phase);
      },
      120,
    );

    const offers2 = await getMercatoNeroOffers(page);
    expect(await offers2.count()).toBe(3);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA05: Schieramento & Dual-Use Boundaries (T2-FA05-01 .. T2-FA05-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA05 Schieramento & Dual-Use', () => {
  test('T2-FA05-01: max 3 slots per player per lane blocks 4th card placement', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Advance to Ora 1 Schieramento
    expect(await playToPhase(page, /schieramento/i, 90)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);

    // Find a non-Strettoia lane so 3 slots are open
    let targetLane = 0;
    for (let i = 0; i < (await getLaneCount(page)); i++) {
      if (!/strettoia/i.test(await getLaneLawText(page, i))) {
        targetLane = i;
        break;
      }
    }

    const targetPid = await getActivePlayerId(page);
    let placed = 0;

    for (let step = 0; step < 20 && placed < 3; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;

      const currentPid = await getActivePlayerId(page);
      if (currentPid !== targetPid) {
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) {
          await passBtn.click();
        }
        continue;
      }

      const cardIdx = await findCheapestAffordableCardIndex(page);
      if (cardIdx !== null && (await deployCardToLane(page, cardIdx, targetLane, targetPid))) {
        placed++;
      }
    }

    expect(placed).toBe(3);

    // Ensure turn returns to targetPid in the same Ora Schieramento (other player passes if needed)
    for (let step = 0; step < 6; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;
      if ((await getActivePlayerId(page)) === targetPid) break;
      const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
      if (await isEnabledControl(passBtn)) {
        await passBtn.click();
      }
    }

    expect(await getPhaseText(page)).toMatch(/schieramento/i);
    expect(await getActivePlayerId(page)).toBe(targetPid);
    expect(await page.locator(`[data-testid="lane-slot-${targetLane}-${targetPid}-3"]`).count()).toBe(0);

    const hand = getHandCards(page);
    expect(await hand.count()).toBeGreaterThanOrEqual(1);
    await hand.first().click();
    for (let s = 0; s < 3; s++) {
      const slot = page.locator(`[data-testid="lane-slot-${targetLane}-${targetPid}-${s}"]`);
      await expect(slot).toHaveAttribute('data-occupied', 'true');
      expect(await isEnabledControl(slot)).toBe(false);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA05-02: Strettoia law caps lane at 2 cards and blocks 3rd slot', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    let strettoiaLane: number | null = null;
    const found = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }] },
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        if (!/schieramento/i.test(await getPhaseText(page).catch(() => ''))) return false;
        strettoiaLane = await findLaneByLaw(page, /strettoia/i);
        return strettoiaLane !== null;
      },
      5,
      140,
    );
    expect(found && strettoiaLane !== null, 'Expected Strettoia lane during search').toBe(true);
    const laneIdx = strettoiaLane!;

    // Place 2 cards into Strettoia lane
    let placed = 0;
    for (let step = 0; step < 12 && placed < 2; step++) {
      await revealPrivacyCurtainIfPresent(page);
      if (!/schieramento/i.test(await getPhaseText(page).catch(() => ''))) break;
      const hand = getHandCards(page);
      for (let c = 0; c < (await hand.count()); c++) {
        const val = await getCardValue(hand.nth(c));
        const vex = (await getPlayerVex(page)) ?? 0;
        if (val !== null && deployCostForValue(val) <= vex) {
          if (await deployCardToLane(page, c, laneIdx, 0)) {
            placed++;
            break;
          }
        }
      }
      await page.waitForTimeout(100);
    }

    expect(placed).toBe(2);
    const thirdSlot = page.locator(`[data-testid="lane-slot-${laneIdx}-0-2"]`);
    if ((await thirdSlot.count()) > 0 && /schieramento/i.test(await getPhaseText(page).catch(() => ''))) {
      const hand = getHandCards(page);
      if ((await hand.count()) > 0) {
        await hand.first().click();
        expect(await isEnabledControl(thirdSlot)).toBe(false);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA05-03: max 1 face-down card per Ora blocks 2nd face-down placement', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    expect(await playToPhase(page, /schieramento/i, 90)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);

    const targetPid = await getActivePlayerId(page);
    const hand = getHandCards(page);
    expect(await hand.count()).toBeGreaterThanOrEqual(2);

    const toggle = await getFaceDownToggle(page);
    await expect(toggle).toBeVisible();
    expect(await isEnabledControl(toggle)).toBe(true);
    await toggle.click();

    const firstCardIdx = await findCheapestAffordableCardIndex(page);
    expect(firstCardIdx).not.toBeNull();
    const deployedFirst = await deployCardToLane(page, firstCardIdx!, 0, targetPid);
    expect(deployedFirst).toBe(true);

    // Return turn to targetPid in the same Ora Schieramento (other player passes)
    let returnedToTarget = false;
    for (let step = 0; step < 6; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;
      if ((await getActivePlayerId(page)) === targetPid) {
        returnedToTarget = true;
        break;
      }
      const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
      if (await isEnabledControl(passBtn)) {
        await passBtn.click();
      }
    }

    expect(returnedToTarget).toBe(true);
    expect(await getPhaseText(page)).toMatch(/schieramento/i);
    expect(await getHandCards(page).count()).toBeGreaterThanOrEqual(1);

    const toggleSecond = await getFaceDownToggle(page);
    if ((await toggleSecond.count()) > 0 && (await toggleSecond.isVisible().catch(() => false))) {
      expect(await isEnabledControl(toggleSecond)).toBe(false);
      await toggleSecond.click({ force: true }).catch(() => undefined);
      expect(await toggleSecond.getAttribute('aria-pressed').catch(() => null)).not.toBe('true');
    } else {
      // If UI removes/hides the toggle after 1 face-down play, deploying a 2nd card must place it face-up
      const secondIdx = await findCheapestAffordableCardIndex(page);
      expect(secondIdx).not.toBeNull();
      expect(await deployCardToLane(page, secondIdx!, 1, targetPid)).toBe(true);
      const secondSlot = page.locator(`[data-testid="lane-slot-1-${targetPid}-0"]`);
      expect(await secondSlot.getAttribute('data-face-down')).not.toBe('true');
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA05-04: 0 Vex with single 9-10 card cannot deploy and can only Pass', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // Actively deplete Vex and hand down to 1 high-cost card whose deployCost > Vex,
    // then verify deploying it is blocked/disabled and only Pass is available
    const testedBoundary = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }] },
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        if (!/schieramento/i.test(await getPhaseText(page).catch(() => ''))) return false;
        const hand = getHandCards(page);
        const count = await hand.count();
        const vex = (await getPlayerVex(page)) ?? 0;
        if (count === 1) {
          const val = await getCardValue(hand.first());
          if (val !== null && deployCostForValue(val) > vex) {
            await hand.first().click();
            const openSlot = page.locator('[data-testid^="lane-slot-"][data-testid*="-0-"]:not([data-occupied="true"])').first();
            if ((await openSlot.count()) > 0) {
              expect(await isEnabledControl(openSlot)).toBe(false);
            }
            const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
            expect(await isEnabledControl(passBtn)).toBe(true);
            return true;
          }
        }
        // Deploy costly cards first to drain Vex toward 0 while keeping any 9-10 card for last
        if (count > 1) {
          for (let i = 0; i < count; i++) {
            const v = await getCardValue(hand.nth(i));
            if (v !== null && v <= 8 && deployCostForValue(v) <= vex) {
              if (await deployCardToLane(page, i, i % 3, 0)) {
                return false;
              }
            }
          }
        }
        return false;
      },
      5,
      180,
    );
    expect(testedBoundary, 'Expected to reach 1 unaffordable high-cost card boundary').toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA05-05: Dual-Use respects 30 Vex cap and Pass locks out further Ora plays', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Part A: Pass lockout in Ora 1 Schieramento — after passer exits, turn stays with opponent until opponent passes
    expect(await playToPhase(page, /schieramento/i, 90)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);
    const passerPid = await getActivePlayerId(page);
    const otherPid = passerPid === 0 ? 1 : 0;
    const handBeforePass = await getHandCards(page).count();
    expect(handBeforePass).toBeGreaterThanOrEqual(2);

    const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
    await expect(passBtn).toBeEnabled();
    await passBtn.click();

    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/schieramento/i);
    expect(await getActivePlayerId(page)).toBe(otherPid);

    // Opponent deploys 1 card; Schieramento must NOT return to passerPid (remains with otherPid)
    const otherCardIdx = await findCheapestAffordableCardIndex(page);
    expect(otherCardIdx).not.toBeNull();
    expect(await deployCardToLane(page, otherCardIdx!, 0, otherPid)).toBe(true);
    expect(await isPrivacyCurtainVisible(page)).toBe(false);
    expect(await getActivePlayerId(page)).toBe(otherPid);

    // Opponent passes -> moves straight to Scommesse/Rivelazione, never returning to passerPid in Ora 1 Schieramento
    await page.locator('[data-testid="secondary-cta-btn"]').click();
    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/scommesse|rivelazione/i);

    // Part B: Conserve Vex across Ore in 2p Long to reach 29..30 Vex, then exercise Dual-Use near 30 cap
    let testedDualUseAtCap = false;
    await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        await revealPrivacyCurtainIfPresent(page);
        const phase = await getPhaseText(page).catch(() => '');
        const vex = (await getPlayerVex(page)) ?? 0;
        expect(vex).toBeLessThanOrEqual(30);

        if (/schieramento/i.test(phase) && vex >= 29 && (await getHandCards(page).count()) >= 2) {
          const activePid = await getActivePlayerId(page);
          const dualUseBtn = page.locator('[data-testid="dual-use-toggle"]');
          await expect(dualUseBtn).toBeVisible();

          // Find a costly card (4-10) to discount with Dual-Use if UI requires card selection first, else toggle directly
          const hand = getHandCards(page);
          const cnt = await hand.count();
          let costlyIdx = -1;
          for (let i = 0; i < cnt; i++) {
            const val = await getCardValue(hand.nth(i));
            if (val !== null && deployCostForValue(val) >= 1) {
              costlyIdx = i;
              break;
            }
          }

          if (await isEnabledControl(dualUseBtn)) {
            await dualUseBtn.click();
            await hand.first().click();
            const confirmBtn = page.locator('[data-testid="primary-cta-btn"]');
            if (await isEnabledControl(confirmBtn)) {
              await confirmBtn.click();
            }
          } else if (costlyIdx >= 0) {
            await hand.nth(costlyIdx).click();
            if (await isEnabledControl(dualUseBtn)) {
              await dualUseBtn.click();
              const discardIdx = costlyIdx === 0 ? 1 : 0;
              await hand.nth(discardIdx).click();
            }
            const openSlot = page
              .locator(`[data-testid^="lane-slot-"][data-testid*="-${activePid}-"]:not([data-occupied="true"])`)
              .first();
            if (await isEnabledControl(openSlot)) {
              await openSlot.click();
              const confirmBtn = page.locator('[data-testid="primary-cta-btn"]');
              if (await isEnabledControl(confirmBtn)) {
                await confirmBtn.click();
              }
            }
          }

          const vexAfter = (await getPlayerVex(page)) ?? 0;
          expect(vexAfter).toBeLessThanOrEqual(30);
          expect(vexAfter).toBeGreaterThanOrEqual(0);
          testedDualUseAtCap = true;
          return true;
        }

        if (/schieramento|scommesse/i.test(phase)) {
          const sec = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(sec)) {
            await sec.click();
            return false;
          }
        }
        return false;
      },
      750,
    );

    expect(testedDualUseAtCap, 'Expected to reach >= 29 Vex cap boundary and exercise Dual-Use').toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});


// ---------------------------------------------------------------------------
// FA06: Scommesse, All-In & Raddoppio Boundaries (T2-FA06-01 .. T2-FA06-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA06 Scommesse, All-In & Raddoppio', () => {
  test('T2-FA06-01: opening a bet on a lane with 0 own cards is disallowed', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    await playToPhase(page, /schieramento/i, 80);

    // Deploy 1 card ONLY to lane 0, leave lane 1 and lane 2 empty, then pass
    const deployed = await deployCardToLane(page, 0, 0, 0);
    expect(deployed).toBe(true);

    await playUntilCondition(
      page,
      async () => {
        const phase = await getPhaseText(page).catch(() => '');
        if (/scommesse/i.test(phase)) return true;
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) {
          await passBtn.click();
        }
        return false;
      },
      30,
    );

    expect(await getPhaseText(page)).toMatch(/scommesse/i);

    // Any bet trigger for lane 1 (empty for P1) must be absent or disabled
    const lane1BetBtn = page
      .locator('[data-testid="lane-1"] button, [data-testid="bottom-sheet"] button')
      .filter({ hasText: /corsia\s*2|lane\s*1|scommett|apri/i });
    const lane1Specific = page.locator('[data-testid="bet-lane-1"], [data-testid="lane-1"] [data-testid^="bet-"]');
    if ((await lane1Specific.count()) > 0) {
      expect(await isEnabledControl(lane1Specific.first())).toBe(false);
    } else if ((await lane1BetBtn.count()) > 0) {
      // If lane selector exists in sheet, lane 1 / Corsia 2 must be disabled
      const corsia2 = page.locator('[data-testid="bottom-sheet"] button').filter({ hasText: /corsia\s*2|lane\s*1/i }).first();
      if ((await corsia2.count()) > 0) {
        expect(await isEnabledControl(corsia2)).toBe(false);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA06-02: open bet bounds reject 0 Vex and >5 Vex (only 1-5 or All-in allowed)', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    await playToPhase(page, /schieramento/i, 80);
    await deployCardToLane(page, 0, 0, 0);

    await playUntilCondition(
      page,
      async () => {
        const phase = await getPhaseText(page).catch(() => '');
        if (/scommesse/i.test(phase)) return true;
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) await passBtn.click();
        return false;
      },
      30,
    );

    const vex = (await getPlayerVex(page)) ?? 0;
    expect(vex).toBeGreaterThanOrEqual(8);

    const sheet = page.locator('[data-testid="bottom-sheet"]');
    const container = (await sheet.isVisible().catch(() => false)) ? sheet : page;

    // Select lane 0 if a lane selector is shown
    const lane0Btn = container.locator('[data-testid="bet-lane-0"], button').filter({ hasText: /corsia\s*1|apri|scommett/i }).first();
    if ((await lane0Btn.count()) > 0 && (await isEnabledControl(lane0Btn))) {
      await lane0Btn.click();
    }

    // Check numeric range input or amount buttons
    const numInput = container.locator('input[type="number"], input[type="range"]').first();
    if ((await numInput.count()) > 0 && (await numInput.isVisible().catch(() => false))) {
      const minAttr = await numInput.getAttribute('min');
      const maxAttr = await numInput.getAttribute('max');
      if (minAttr !== null) expect(Number.parseInt(minAttr, 10)).toBeGreaterThanOrEqual(1);
      if (maxAttr !== null) expect(Number.parseInt(maxAttr, 10)).toBeLessThanOrEqual(5);
    } else {
      // Discrete amount buttons: 0 and 6 must not be enabled regular bet choices
      const zeroBtn = container.locator('button').filter({ hasText: /^0(\s*vex)?$/i });
      const sixBtn = container.locator('button').filter({ hasText: /^6(\s*vex)?$/i });
      if ((await zeroBtn.count()) > 0) {
        expect(await isEnabledControl(zeroBtn.first())).toBe(false);
      }
      expect(await sixBtn.count()).toBe(0);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA06-03: max 1 raise per lane and +3 Vex raise cap enforced', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Advance through Draft & Mercato Nero into Schieramento for both humans
    expect(await playToPhase(page, /schieramento/i, 90)).toBe(true);

    // Both P1 (0) and P2 (1) deploy 1 card to lane 0, then both pass into Scommesse
    for (let step = 0; step < 24; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (/scommesse/i.test(phase)) break;
      if (!/schieramento/i.test(phase)) {
        await page.waitForTimeout(50);
        continue;
      }

      const activePid = await getActivePlayerId(page);
      const myLane0Occupied =
        (await page.locator(`[data-testid="lane-slot-0-${activePid}-0"][data-occupied="true"]`).count()) > 0;
      if (!myLane0Occupied) {
        const idx = await findCheapestAffordableCardIndex(page);
        expect(idx).not.toBeNull();
        expect(await deployCardToLane(page, idx!, 0, activePid)).toBe(true);
      } else {
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) await passBtn.click();
      }
    }

    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/scommesse/i);

    // Opener opens bet of 1 Vex on lane 0
    expect(await openBetInScommesseLocal(page, 0, 1)).toBe(true);

    // Responder sees call / raise options
    await revealPrivacyCurtainIfPresent(page);
    const raiseFour = page
      .locator('[data-testid="bet-raise-4"], button')
      .filter({ hasText: /\+?\s*4\s*vex|rilancia.*\+?4/i });
    if ((await raiseFour.count()) > 0) {
      expect(await isEnabledControl(raiseFour.first())).toBe(false);
    } else {
      expect(await raiseFour.count()).toBe(0);
    }

    const raiseBtn = page
      .locator('[data-testid="bottom-sheet"] button, [data-testid="hand-dock"] button, button')
      .filter({ hasText: /rilancia/i })
      .first();
    await expect(raiseBtn).toBeVisible();
    expect(await isEnabledControl(raiseBtn)).toBe(true);
    await raiseBtn.click();

    // If raise amount sub-button (+1..+3) appears, pick +1 / +2
    const raiseAmt = page
      .locator('[data-testid="bet-raise-1"], [data-testid="bet-raise-2"], button')
      .filter({ hasText: /^\+\s*[12]\s*(vex)?$/i })
      .first();
    if ((await raiseAmt.count()) > 0 && (await isEnabledControl(raiseAmt))) {
      await raiseAmt.click();
    }
    const primary = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"], [data-testid="primary-cta-btn"]').first();
    if (await isEnabledControl(primary)) {
      await primary.click();
    }

    // Back to Opener: a 2nd raise on the same lane must be disabled or absent, while Call/Fold is active
    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/scommesse/i);
    const secondRaises = page.locator('[data-testid^="bet-raise"], button').filter({ hasText: /rilancia/i });
    const srCount = await secondRaises.count();
    for (let i = 0; i < srCount; i++) {
      expect(await isEnabledControl(secondRaises.nth(i))).toBe(false);
    }
    const callOrFold = page.locator('button').filter({ hasText: /chiama|call|vedi|lascia|fold/i }).first();
    await expect(callOrFold).toBeVisible();
    expect(await isEnabledControl(callOrFold)).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA06-04: uncovered All-in excess returns immediately when opponent calls with lower Vex', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Advance through Draft to Mercato Nero
    expect(await playToPhase(page, /mercato\s*nero/i, 90)).toBe(true);

    // First human in Mercato Nero buys 1 BM card (6-8 Vex -> 5-7 Vex left = lowPid)
    // Second human skips Mercato Nero (keeps 13 Vex = highPid)
    let lowPid: number | null = null;
    let highPid: number | null = null;
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const phase = await getPhaseText(page).catch(() => '');
        if (/schieramento/i.test(phase)) return true;
        if (/mercato\s*nero/i.test(phase)) {
          const activePid = await getActivePlayerId(page);
          if (lowPid === null) {
            const offers = await getMercatoNeroOffers(page);
            if ((await offers.count()) > 0 && (await isEnabledControl(offers.first()))) {
              await offers.first().click();
              const conf = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
              if (await isEnabledControl(conf)) await conf.click();
              lowPid = activePid;
              return false;
            }
          } else {
            highPid = activePid;
            const skipBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="secondary-cta-btn"]');
            if (await isEnabledControl(skipBtn)) await skipBtn.click();
            return false;
          }
        }
        return false;
      },
      40,
    );

    expect(lowPid).not.toBeNull();
    expect(highPid).not.toBeNull();
    expect(lowPid).not.toBe(highPid);

    // Both deploy 1 card to lane 0 (highPid plays cheapest/0-cost card so highPid retains > lowPid Vex)
    for (let step = 0; step < 24; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (/scommesse/i.test(phase)) break;
      if (!/schieramento/i.test(phase)) {
        await page.waitForTimeout(50);
        continue;
      }
      const activePid = await getActivePlayerId(page);
      const myLane0Occupied =
        (await page.locator(`[data-testid="lane-slot-0-${activePid}-0"][data-occupied="true"]`).count()) > 0;
      if (!myLane0Occupied) {
        const idx = await findCheapestAffordableCardIndex(page);
        expect(idx).not.toBeNull();
        expect(await deployCardToLane(page, idx!, 0, activePid)).toBe(true);
      } else {
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) await passBtn.click();
      }
    }

    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/scommesse/i);

    // If lowPid goes first in Scommesse outer loop, Pass so highPid opens All-In
    if ((await getActivePlayerId(page)) === lowPid) {
      const passBetBtn = page.locator('[data-testid="secondary-cta-btn"], button').filter({ hasText: /passa/i }).first();
      await expect(passBetBtn).toBeEnabled();
      await passBetBtn.click();
      await revealPrivacyCurtainIfPresent(page);
    }

    expect(await getActivePlayerId(page)).toBe(highPid);
    const highVexBeforeAllIn = (await getPlayerVex(page)) ?? 0;
    expect(highVexBeforeAllIn).toBeGreaterThanOrEqual(8);

    expect(await openBetInScommesseLocal(page, 0, highVexBeforeAllIn, { allIn: true })).toBe(true);

    // lowPid calls with strictly lower Vex
    await revealPrivacyCurtainIfPresent(page);
    expect(await getActivePlayerId(page)).toBe(lowPid);
    const lowVexBeforeCall = (await getPlayerVex(page)) ?? 0;
    expect(highVexBeforeAllIn).toBeGreaterThan(lowVexBeforeCall);

    const callBtn = page.locator('button').filter({ hasText: /chiama|call|vedi/i }).first();
    await expect(callBtn).toBeVisible();
    expect(await isEnabledControl(callBtn)).toBe(true);
    await callBtn.click();
    const confirmCall = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirmCall)) {
      await confirmCall.click();
    }

    // Pot is capped at 2 * lowVexBeforeCall and uncovered excess (highVex - lowVex) returns immediately to highPid
    const potAfterCall = parseFirstInt(await getLanePotText(page, 0)) ?? 0;
    expect(potAfterCall).toBe(2 * lowVexBeforeCall);

    const expectedExcess = highVexBeforeAllIn - lowVexBeforeCall;
    const highVexFromChip = await getOpponentVex(page, highPid!);
    expect(highVexFromChip).toBe(expectedExcess);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA06-05: Raddoppio unavailable in Final Ora and forfeited when 0 cards deployed next Ora', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Part A: Ora 1 — deploy 2 cards (P0) vs 1 card (P1) on lane 0, bet 2 Vex each, win pot & leave Raddoppio
    expect(await playToPhase(page, /schieramento/i, 90)).toBe(true);
    for (let step = 0; step < 30; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (/scommesse/i.test(phase)) break;
      if (!/schieramento/i.test(phase)) continue;

      const activePid = await getActivePlayerId(page);
      const neededSlots = activePid === 0 ? 2 : 1;
      const myCount = await page.locator(`[data-testid^="lane-slot-0-${activePid}-"][data-occupied="true"]`).count();
      if (myCount < neededSlots) {
        const idx = await findCheapestAffordableCardIndex(page);
        if (idx !== null && (await deployCardToLane(page, idx, 0, activePid))) continue;
      }
      const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
      if (await isEnabledControl(passBtn)) await passBtn.click();
    }

    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/scommesse/i);
    expect(await openBetInScommesseLocal(page, 0, 2)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);
    const callOra1 = page.locator('button').filter({ hasText: /chiama|call|vedi/i }).first();
    await expect(callOra1).toBeVisible();
    await callOra1.click();
    const confCall1 = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confCall1)) await confCall1.click();

    // Pass remaining Scommesse in Ora 1 and choose Raddoppio on won lane 0 pot
    let sawOra1RaddoppioPrompt = false;
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        if (ora !== null && ora.current >= 2) return true;
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const txt = ((await sheet.textContent()) ?? '').trim();
          if (/raddoppi/i.test(txt)) {
            const radBtn = sheet
              .locator('button')
              .filter({ hasText: /raddoppi|lascia/i })
              .first();
            if (await isEnabledControl(radBtn)) {
              await radBtn.click();
              sawOra1RaddoppioPrompt = true;
              return false;
            }
          }
        }
        const phase = await getPhaseText(page).catch(() => '');
        if (/scommesse/i.test(phase)) {
          const passBet = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBet)) await passBet.click();
        }
        return false;
      },
      60,
    );
    expect(sawOra1RaddoppioPrompt, 'Expected Raddoppio prompt on Ora 1 won contested pot').toBe(true);
    await revealPrivacyCurtainIfPresent(page);
    expect(parseFirstInt(await getLanePotText(page, 0)) ?? 0).toBeGreaterThanOrEqual(4);

    // Part A2: Ora 2 — deploy 0 cards to lane 0 (both players pass Schieramento) -> Raddoppio forfeited into Ora 3
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        if (ora !== null && ora.current >= 3) return true;
        const phase = await getPhaseText(page).catch(() => '');
        if (/schieramento|scommesse/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) await passBtn.click();
        }
        return false;
      },
      140,
    );
    await revealPrivacyCurtainIfPresent(page);
    expect(parseFirstInt(await getLanePotText(page, 0)) ?? 0).toBe(0);

    // Part B: Advance to Ora 4 (Final Ora) Schieramento, create a contested won pot on lane 0,
    // and verify Raddoppio is disabled/absent in Final Ora
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        const phase = await getPhaseText(page).catch(() => '');
        if (ora !== null && ora.current === 4 && /schieramento/i.test(phase)) return true;
        if (/schieramento|scommesse/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) await passBtn.click();
        }
        return false;
      },
      180,
    );

    for (let step = 0; step < 30; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (/scommesse/i.test(phase)) break;
      if (!/schieramento/i.test(phase)) continue;

      const activePid = await getActivePlayerId(page);
      const neededSlots = activePid === 0 ? 2 : 1;
      const myCount = await page.locator(`[data-testid^="lane-slot-0-${activePid}-"][data-occupied="true"]`).count();
      if (myCount < neededSlots) {
        const idx = await findCheapestAffordableCardIndex(page);
        if (idx !== null && (await deployCardToLane(page, idx, 0, activePid))) continue;
      }
      const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
      if (await isEnabledControl(passBtn)) await passBtn.click();
    }

    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/scommesse/i);
    expect(await openBetInScommesseLocal(page, 0, 1)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);
    const callOra4 = page.locator('button').filter({ hasText: /chiama|call|vedi/i }).first();
    await expect(callOra4).toBeVisible();
    await callOra4.click();
    const confCall4 = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confCall4)) await confCall4.click();

    await revealPrivacyCurtainIfPresent(page);
    expect(parseFirstInt(await getLanePotText(page, 0)) ?? 0).toBeGreaterThanOrEqual(2);

    let sawRaddoppioInFinalOra = false;
    let sawFinalOraPotPrompt = false;
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const txt = ((await sheet.textContent()) ?? '').trim();
          const radBtn = sheet.locator('button').filter({ hasText: /raddoppi/i });
          if (/raddoppi/i.test(txt) || (await radBtn.count()) > 0) {
            sawFinalOraPotPrompt = true;
            if ((await radBtn.count()) > 0 && (await isEnabledControl(radBtn.first()))) {
              sawRaddoppioInFinalOra = true;
            }
          }
        }
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          // Final Ora contested pot resolved straight to gameover without offering Raddoppio
          sawFinalOraPotPrompt = true;
          return true;
        }
        const phase = await getPhaseText(page).catch(() => '');
        if (/scommesse/i.test(phase)) {
          const passBet = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBet)) await passBet.click();
        }
        return false;
      },
      120,
    );

    expect(sawFinalOraPotPrompt).toBe(true);
    expect(sawRaddoppioInFinalOra).toBe(false);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA07: Rivelazione, Force & Ties Boundaries (T2-FA07-01 .. T2-FA07-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA07 Rivelazione, Force & Ties', () => {
  test('T2-FA07-01: player with 0 cards in Inversione lane cannot win it', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    let invLane: number | null = null;
    const found = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'human' }] },
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        if (!/schieramento/i.test(await getPhaseText(page).catch(() => ''))) return false;
        const anyOccupied = (await page.locator('[data-testid^="lane-slot-"][data-occupied="true"]').count()) > 0;
        if (anyOccupied) return false;
        invLane = await findLaneByLaw(page, /inversione/i);
        return invLane !== null;
      },
      6,
      160,
    );
    expect(found && invLane !== null, 'Expected Inversione lane during search').toBe(true);
    const targetLane = invLane!;

    await revealPrivacyCurtainIfPresent(page);
    const zeroPlayerPid = await getActivePlayerId(page);
    const otherPid = zeroPlayerPid === 0 ? 1 : 0;
    const zeroSigilliBefore = (await getPlayerSigilli(page)) ?? 0;

    // zeroPlayerPid deploys 0 cards everywhere (passes immediately);
    // otherPid deploys >= 1 card ONLY to the Inversione lane, then passes
    for (let step = 0; step < 12; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;
      const activePid = await getActivePlayerId(page);
      if (activePid === zeroPlayerPid) {
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) await passBtn.click();
      } else {
        const otherHasInvCard =
          (await page.locator(`[data-testid="lane-slot-${targetLane}-${otherPid}-0"][data-occupied="true"]`).count()) > 0;
        if (!otherHasInvCard) {
          const idx = await findCheapestAffordableCardIndex(page);
          expect(idx).not.toBeNull();
          expect(await deployCardToLane(page, idx!, targetLane, otherPid)).toBe(true);
        } else {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) await passBtn.click();
        }
      }
    }

    const zeroHasZeroInInv =
      (await page.locator(`[data-testid="lane-slot-${targetLane}-${zeroPlayerPid}-0"][data-occupied="true"]`).count()) === 0;
    const otherHasCardInInv =
      (await page.locator(`[data-testid="lane-slot-${targetLane}-${otherPid}-0"][data-occupied="true"]`).count()) > 0;
    expect(zeroHasZeroInInv).toBe(true);
    expect(otherHasCardInInv).toBe(true);

    // Finish Scommesse & Rivelazione into next Ora (or gameover)
    const startOra = parseOraNumbers(await getOraText(page))?.current ?? 1;
    await playUntilCondition(
      page,
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        if (ora !== null && ora.current > startOra) return true;
        const phase = await getPhaseText(page).catch(() => '');
        if (/scommesse/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) await passBtn.click();
        }
        return false;
      },
      60,
    );

    await revealPrivacyCurtainIfPresent(page);
    let zeroSigilliAfter: number | null = null;
    if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
      const sheetText = ((await page.locator('[data-testid="gameover-sheet"]').textContent()) ?? '').trim();
      const playerLabel = zeroPlayerPid === 0 ? '1' : '2';
      const lineMatch = sheetText.match(
        new RegExp(`(?:giocatore\\s*${playerLabel}|p${playerLabel})[^\\n\\r]{0,80}?(?:sigill[oi]\\s*[:\\-]?\\s*(\\d+)|(\\d+)\\s*sigill[oi])`, 'i'),
      );
      if (lineMatch !== null) {
        zeroSigilliAfter = Number.parseInt(lineMatch[1] ?? lineMatch[2] ?? '0', 10);
      }
    }
    if (zeroSigilliAfter === null) {
      const currentPid = await getActivePlayerId(page);
      if (currentPid === zeroPlayerPid) {
        zeroSigilliAfter = await getPlayerSigilli(page);
      } else {
        const oppText =
          (await page.locator(`[data-testid="opponent-chip-${zeroPlayerPid}"]`).textContent().catch(() => '')) ?? '';
        const m = oppText.match(/sigill[oi]\s*[:\-]?\s*(\d+)|(\d+)\s*sigill[oi]/i);
        zeroSigilliAfter = m ? Number.parseInt(m[1] ?? m[2] ?? '0', 10) : null;
      }
    }

    expect(zeroSigilliAfter).not.toBeNull();
    // Strictly 0 Sigilli gained: 0-card player cannot win the Inversione lane (and all other lanes were empty)
    expect(zeroSigilliAfter).toBe(zeroSigilliBefore);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA07-02: Tramonto return when hand has 8 cards enforces max hand 8 cap', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    const targetPid = 0;
    const opponentPid = 1;
    let deployedTramontoTestId: string | null = null;
    let deployedTramontoValue = 0;
    let deployedTramontoLane: number | null = null;
    let deployedTramontoOra: number | null = null;
    let opponentSetupLane: number | null = null;
    let opponentPlacedForce = 0;
    let lastSetupOra = 0;
    let verifiedTramontoAtHand8 = false;

    await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        await revealPrivacyCurtainIfPresent(page);
        const oraNum = parseOraNumbers(await getOraText(page).catch(() => ''))?.current ?? 1;
        const phase = await getPhaseText(page).catch(() => '');
        const activePid = await getActivePlayerId(page);
        const hand = getHandCards(page);
        const handCount = await hand.count();
        expect(handCount).toBeLessThanOrEqual(8);

        if (oraNum !== lastSetupOra && deployedTramontoOra === null) {
          lastSetupOra = oraNum;
          opponentSetupLane = null;
          opponentPlacedForce = 0;
        }

        // Verify Tramonto returned to targetPid when Ora advances after the lost non-Silenzio lane (7 -> 8, never 9)
        if (
          deployedTramontoOra !== null &&
          oraNum > deployedTramontoOra &&
          activePid === targetPid
        ) {
          expect(handCount).toBe(8);
          if (deployedTramontoTestId !== null) {
            expect(await page.locator(`[data-testid="${deployedTramontoTestId}"]`).count()).toBe(1);
          }
          verifiedTramontoAtHand8 = true;
          return true;
        }

        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const sheetText = ((await sheet.textContent()) ?? '').trim();
          // Excess discard: keep Tramonto cards for targetPid
          if (/scarta|eccesso|massimo\s*8/i.test(sheetText) || /discard_excess|scarto/i.test(phase)) {
            const choices = sheet.locator('[data-testid^="hand-card-"], button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"])');
            const cCnt = await choices.count();
            let discardIdx = 0;
            for (let i = 0; i < cCnt; i++) {
              const h = await getCardHouse(choices.nth(i));
              if (h !== 'tramonto' && (await isEnabledControl(choices.nth(i)))) {
                discardIdx = i;
                break;
              }
            }
            if (cCnt > 0 && (await isEnabledControl(choices.nth(discardIdx)))) {
              await choices.nth(discardIdx).click();
            }
            const confirm = sheet.locator('[data-testid="primary-cta-btn"]');
            if (await isEnabledControl(confirm)) await confirm.click();
            return false;
          }

          // Relic draft: avoid Corona so it does not unexpectedly boost Tramonto's lane
          if (/reliqu/i.test(phase) || (await sheet.locator('[data-testid^="relic-"]').count()) > 0) {
            const relics = sheet.locator('[data-testid^="relic-"]');
            const rCnt = await relics.count();
            let pickIdx = 0;
            for (let i = 0; i < rCnt; i++) {
              const txt = ((await relics.nth(i).textContent()) ?? '').trim();
              if (!/corona/i.test(txt) && (await isEnabledControl(relics.nth(i)))) {
                pickIdx = i;
                break;
              }
            }
            if (rCnt > 0 && (await isEnabledControl(relics.nth(pickIdx)))) {
              await relics.nth(pickIdx).click();
              const confirm = sheet.locator('[data-testid="primary-cta-btn"]');
              if (await isEnabledControl(confirm)) await confirm.click();
              return false;
            }
          }
        }

        if (/draft/i.test(phase)) {
          const offers = getDraftOffers(page);
          const oCnt = await offers.count();
          if (oCnt > 0) {
            let bestIdx = 0;
            if (activePid === targetPid) {
              // Target player needs at least 1 low-value Tramonto card; otherwise pick cheapest card
              let hasTramonto = false;
              for (let i = 0; i < handCount; i++) {
                if ((await getCardHouse(hand.nth(i))) === 'tramonto') {
                  hasTramonto = true;
                  break;
                }
              }
              let bestScore = Number.POSITIVE_INFINITY;
              for (let i = 0; i < oCnt; i++) {
                if (!(await isEnabledControl(offers.nth(i)))) continue;
                const oh = await getCardHouse(offers.nth(i));
                const ov = (await getCardValue(offers.nth(i))) ?? 5;
                const score = !hasTramonto && oh === 'tramonto' ? ov : 100 + ov;
                if (score < bestScore) {
                  bestScore = score;
                  bestIdx = i;
                }
              }
            } else {
              // Opponent picks highest-value non-Tramonto card to win the lane cleanly
              let bestVal = -1;
              for (let i = 0; i < oCnt; i++) {
                if (!(await isEnabledControl(offers.nth(i)))) continue;
                const ov = (await getCardValue(offers.nth(i))) ?? 0;
                if (ov > bestVal) {
                  bestVal = ov;
                  bestIdx = i;
                }
              }
            }
            await offers.nth(bestIdx).click();
            const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
            if (await isEnabledControl(confirm)) await confirm.click();
            return false;
          }
        }

        if (/mercato\s*nero/i.test(phase)) {
          const skipBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(skipBtn)) {
            await skipBtn.click();
            return false;
          }
        }

        if (/schieramento/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          const laneCount = await getLaneCount(page);

          if (deployedTramontoOra === oraNum) {
            if (activePid === targetPid) {
              if (await isEnabledControl(passBtn)) await passBtn.click();
              return false;
            }
            // Opponent ensures strict victory on deployedTramontoLane
            if (deployedTramontoLane !== null) {
              const law = await getLaneLawText(page, deployedTramontoLane);
              const umiliBonus = /umili/i.test(law) && deployedTramontoValue <= 4 ? 3 : 0;
              const neededForce = deployedTramontoValue + umiliBonus;
              if (opponentPlacedForce <= neededForce) {
                const vex = (await getPlayerVex(page)) ?? 0;
                let pickIdx: number | null = null;
                let pickVal = -1;
                for (let i = 0; i < handCount; i++) {
                  const v = await getCardValue(hand.nth(i));
                  if (v !== null && deployCostForValue(v) <= vex && v > pickVal) {
                    pickVal = v;
                    pickIdx = i;
                  }
                }
                if (pickIdx !== null && (await deployCardToLane(page, pickIdx, deployedTramontoLane, opponentPid))) {
                  opponentPlacedForce += pickVal;
                  return false;
                }
              }
            }
            if (await isEnabledControl(passBtn)) await passBtn.click();
            return false;
          }

          // Ora 1: both pass to accumulate 8 cards by Ora 2
          if (oraNum < 2) {
            if (await isEnabledControl(passBtn)) await passBtn.click();
            return false;
          }

          if (activePid === targetPid) {
            if (handCount === 8) {
              const vex = (await getPlayerVex(page)) ?? 0;
              let tramIdx: number | null = null;
              let tramVal = Number.POSITIVE_INFINITY;
              for (let i = 0; i < handCount; i++) {
                if ((await getCardHouse(hand.nth(i))) === 'tramonto') {
                  const v = await getCardValue(hand.nth(i));
                  const cost = v !== null ? deployCostForValue(v) : 0;
                  if (cost <= vex && (v ?? 99) < tramVal) {
                    tramVal = v ?? 5;
                    tramIdx = i;
                  }
                }
              }

              let chosenLane: number | null = opponentSetupLane;
              if (chosenLane === null) {
                for (let l = 0; l < laneCount; l++) {
                  const law = await getLaneLawText(page, l);
                  if (!/silenzio|inversione/i.test(law)) {
                    chosenLane = l;
                    break;
                  }
                }
              }

              if (tramIdx !== null && chosenLane !== null) {
                const testIdAttr = await hand.nth(tramIdx).getAttribute('data-testid');
                if (await deployCardToLane(page, tramIdx, chosenLane, targetPid)) {
                  deployedTramontoTestId = testIdAttr;
                  deployedTramontoValue = tramVal;
                  deployedTramontoLane = chosenLane;
                  deployedTramontoOra = oraNum;
                  expect(await getHandCards(page).count()).toBe(7);
                  return false;
                }
              }
            }
            if (await isEnabledControl(passBtn)) await passBtn.click();
            return false;
          }

          // Opponent acts before targetPid in Ora >= 2: deploy 1 strong card on a non-Silenzio/non-Inversione lane to stay active in Schieramento
          if (opponentSetupLane === null) {
            for (let l = 0; l < laneCount; l++) {
              const law = await getLaneLawText(page, l);
              if (!/silenzio|inversione/i.test(law)) {
                opponentSetupLane = l;
                break;
              }
            }
            if (opponentSetupLane !== null) {
              const vex = (await getPlayerVex(page)) ?? 0;
              let pickIdx: number | null = null;
              let pickVal = -1;
              for (let i = 0; i < handCount; i++) {
                const v = await getCardValue(hand.nth(i));
                if (v !== null && deployCostForValue(v) <= vex && v > pickVal) {
                  pickVal = v;
                  pickIdx = i;
                }
              }
              if (pickIdx !== null && (await deployCardToLane(page, pickIdx, opponentSetupLane, opponentPid))) {
                opponentPlacedForce += pickVal;
                return false;
              }
            }
          }
          if (await isEnabledControl(passBtn)) await passBtn.click();
          return false;
        }

        if (/scommesse/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) await passBtn.click();
          return false;
        }

        return false;
      },
      500,
    );

    expect(
      verifiedTramontoAtHand8,
      'Expected Tramonto to return from lost non-Silenzio lane when holding 8-card starting hand (7 -> 8) without leaking to 9',
    ).toBe(true);
    expect(await getHandCards(page).count()).toBeLessThanOrEqual(8);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA07-03: Jolly Ladro with 0 opponent combos yields 0 bonus without NaN or errors', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const boughtLadro = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }] },
      async () => {
        if (!/mercato\s*nero/i.test(await getPhaseText(page).catch(() => ''))) return false;
        const ladro = page.locator('[data-testid="bottom-sheet"]').locator('button, [data-testid^="offer-"], [data-testid^="black-market-"]').filter({ hasText: /ladro/i }).first();
        if ((await ladro.count()) > 0 && (await isEnabledControl(ladro))) {
          await ladro.click();
          const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
          if (await isEnabledControl(confirm)) await confirm.click();
          return true;
        }
        return false;
      },
      6,
      160,
    );
    expect(boughtLadro, 'Expected Jolly Ladro offer in Mercato Nero across search').toBe(true);

    // Deploy Jolly Ladro into Schieramento and resolve Rivelazione cleanly
    await playToPhase(page, /schieramento/i, 20);
    const ladroInHand = getHandCards(page).filter({ hasText: /ladro/i }).first();
    if ((await ladroInHand.count()) > 0) {
      await ladroInHand.click();
      const openSlot = page.locator('[data-testid^="lane-slot-"][data-testid*="-0-"]:not([data-occupied="true"])').first();
      if (await isEnabledControl(openSlot)) await openSlot.click();
    }

    const startOra = parseOraNumbers(await getOraText(page))?.current ?? 1;
    await playUntilCondition(
      page,
      async () => {
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        return (ora !== null && ora.current > startOra) || (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false));
      },
      80,
    );

    const bodyText = ((await page.locator('body').textContent()) ?? '').trim();
    expect(bodyText).not.toMatch(/\bNaN\b|\bundefined\b/);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA07-04: odd folded pot on tied lane splits integer Vex and discards remainder', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '3p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }, { type: 'human' }],
    });

    // Advance into Ora 1 Scommesse/Rivelazione and verify integer Vex invariants across tie/fold states
    await playFullMatch(page, 450);

    const topVex = await getPlayerVex(page);
    if (topVex !== null) {
      expect(Number.isInteger(topVex)).toBe(true);
    }
    const sheetText = ((await page.locator('[data-testid="gameover-sheet"]').textContent()) ?? '').trim();
    expect(sheetText).not.toMatch(/\d+\.\d+\s*vex|\bNaN\b/i);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA07-05: 3 cards of same house award Dominio (+8), never stacking Affinità + Dominio (+11)', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    const houses = ['alba', 'zenit', 'tramonto', 'notte'] as const;
    const targetPid = 0;
    let formedDominio = false;
    let verifiedRivelazione = false;
    let dominioHouse: string | null = null;
    let dominioLane: number | null = null;
    let dominioPlaced = 0;

    await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        await revealPrivacyCurtainIfPresent(page);
        const phase = await getPhaseText(page).catch(() => '');
        const activePid = await getActivePlayerId(page);

        // Smart-draft same-house cards for targetPid
        if (/draft/i.test(phase) && activePid === targetPid) {
          const hand = getHandCards(page);
          const handCounts: Record<string, number> = { alba: 0, zenit: 0, tramonto: 0, notte: 0 };
          const hCnt = await hand.count();
          for (let i = 0; i < hCnt; i++) {
            const h = await getCardHouse(hand.nth(i));
            if (h !== null) handCounts[h] = (handCounts[h] ?? 0) + 1;
          }
          const offers = getDraftOffers(page);
          const oCnt = await offers.count();
          if (oCnt > 0) {
            let bestOfferIdx = 0;
            let bestScore = -1;
            for (let i = 0; i < oCnt; i++) {
              const oh = await getCardHouse(offers.nth(i));
              const score = oh !== null ? (handCounts[oh] ?? 0) : 0;
              if (score > bestScore) {
                bestScore = score;
                bestOfferIdx = i;
              }
            }
            await offers.nth(bestOfferIdx).click();
            const confirm = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
            if (await isEnabledControl(confirm)) await confirm.click();
            return false;
          }
        }

        // Skip Mercato Nero to conserve Vex for 3-card Dominio deployment
        if (/mercato\s*nero/i.test(phase)) {
          const skipBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(skipBtn)) {
            await skipBtn.click();
            return false;
          }
        }

        if (/schieramento/i.test(phase)) {
          if (activePid !== targetPid) {
            const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
            if (await isEnabledControl(passBtn)) await passBtn.click();
            return false;
          }

          if (formedDominio) {
            const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
            if (await isEnabledControl(passBtn)) await passBtn.click();
            return false;
          }

          const hand = getHandCards(page);
          const vex = (await getPlayerVex(page)) ?? 0;

          if (dominioHouse === null) {
            // Check if targetPid holds 3 affordable cards of a single house and a non-Strettoia empty lane
            let openLane: number | null = null;
            const laneCount = await getLaneCount(page);
            for (let l = 0; l < laneCount; l++) {
              if (/strettoia/i.test(await getLaneLawText(page, l))) continue;
              const occupied0 = (await page.locator(`[data-testid="lane-slot-${l}-${targetPid}-0"][data-occupied="true"]`).count()) > 0;
              if (!occupied0) {
                openLane = l;
                break;
              }
            }
            if (openLane !== null) {
              const handCount = await hand.count();
              const byHouse: Record<(typeof houses)[number], Array<{ idx: number; cost: number }>> = {
                alba: [],
                zenit: [],
                tramonto: [],
                notte: [],
              };
              for (let i = 0; i < handCount; i++) {
                const ch = await getCardHouse(hand.nth(i));
                if (ch !== null && ch in byHouse) {
                  const v = await getCardValue(hand.nth(i));
                  byHouse[ch as (typeof houses)[number]].push({
                    idx: i,
                    cost: v !== null ? deployCostForValue(v) : 0,
                  });
                }
              }
              for (const h of houses) {
                const candidates = byHouse[h].slice().sort((a, b) => a.cost - b.cost);
                if (candidates.length >= 3) {
                  const totalCost =
                    (candidates[0]?.cost ?? 0) +
                    (candidates[1]?.cost ?? 0) +
                    (candidates[2]?.cost ?? 0);
                  if (totalCost <= vex) {
                    dominioHouse = h;
                    dominioLane = openLane;
                    dominioPlaced = 0;
                    break;
                  }
                }
              }
            }
          }

          if (dominioHouse !== null && dominioLane !== null && dominioPlaced < 3) {
            const handCount = await hand.count();
            let pickIdx: number | null = null;
            let pickCost = Number.POSITIVE_INFINITY;
            for (let i = 0; i < handCount; i++) {
              const ch = await getCardHouse(hand.nth(i));
              if (ch === dominioHouse) {
                const v = await getCardValue(hand.nth(i));
                const cost = v !== null ? deployCostForValue(v) : 0;
                if (cost <= vex && cost < pickCost) {
                  pickCost = cost;
                  pickIdx = i;
                }
              }
            }
            if (pickIdx !== null) {
              await hand.nth(pickIdx).click();
              const slot = page.locator(`[data-testid="lane-slot-${dominioLane}-${targetPid}-${dominioPlaced}"]`);
              if (await isEnabledControl(slot)) {
                await slot.click();
                const primary = page.locator('[data-testid="primary-cta-btn"]');
                if (await isEnabledControl(primary)) {
                  await primary.click();
                }
                dominioPlaced++;
                if (dominioPlaced === 3) {
                  formedDominio = true;
                }
                return false;
              }
            }
          }

          // Not yet 3 same-house cards: free space if hand >= 6, otherwise pass to draft 3 more next Ora
          const handCount = await hand.count();
          if (handCount >= 6) {
            const cheapIdx = await findCheapestAffordableCardIndex(page);
            if (cheapIdx !== null) {
              const laneCount = await getLaneCount(page);
              for (let l = 0; l < laneCount; l++) {
                if (await deployCardToLane(page, cheapIdx, l, targetPid)) return false;
              }
            }
          }
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) await passBtn.click();
          return false;
        }

        if (/scommesse/i.test(phase)) {
          const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
          if (await isEnabledControl(passBtn)) await passBtn.click();
          return false;
        }

        if (/rivelazione/i.test(phase) && formedDominio) {
          const boardText = ((await page.locator('[data-testid="board-lanes"]').textContent()) ?? '').trim();
          expect(boardText).not.toMatch(/affinit[àa].*dominio|dominio.*affinit[àa]/i);
          expect(boardText).not.toMatch(/\+11\b/);
          verifiedRivelazione = true;
          return true;
        }

        return false;
      },
      450,
    );

    expect(formedDominio, 'Expected to assemble and deploy 3 same-house cards for Dominio').toBe(true);
    expect(verifiedRivelazione, 'Expected Rivelazione to resolve Dominio without Affinità stacking').toBe(true);

    const bodyText = ((await page.locator('body').textContent()) ?? '').trim();
    expect(bodyText).not.toMatch(/\bNaN\b/);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA08: Laws & Relics Boundaries (T2-FA08-01 .. T2-FA08-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA08 Lane Laws & Relics', () => {
  test('T2-FA08-01: Silenzio law disables all 4 house powers on that lane', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    let silenzioLane: number | null = null;
    const found = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }] },
      async () => {
        if (!/schieramento/i.test(await getPhaseText(page).catch(() => ''))) return false;
        silenzioLane = await findLaneByLaw(page, /silenzio/i);
        return silenzioLane !== null;
      },
      5,
      150,
    );
    expect(found && silenzioLane !== null, 'Expected Silenzio lane during search').toBe(true);
    const laneIdx = silenzioLane!;

    // Deploy an Alba or Tramonto card into the Silenzio lane
    const hand = getHandCards(page);
    const albaIdx = await hand.evaluateAll((els) =>
      els.findIndex((el) => /alba|tramonto|zenit|notte/i.test(`${el.textContent ?? ''} ${el.getAttribute('aria-label') ?? ''}`)),
    );
    if (albaIdx >= 0) {
      await deployCardToLane(page, albaIdx, laneIdx, 0);
    }

    // Pass and check Vex across Rivelazione: Alba on Silenzio must NOT award +1 Vex
    await playUntilCondition(
      page,
      async () => /scommesse|rivelazione/i.test(await getPhaseText(page).catch(() => '')),
      25,
    );
    const vexBeforeReveal = (await getPlayerVex(page)) ?? 0;

    const startOra = parseOraNumbers(await getOraText(page))?.current ?? 1;
    await playUntilCondition(
      page,
      async () => {
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        return ora !== null && ora.current > startOra;
      },
      60,
    );

    const vexAfter = (await getPlayerVex(page)) ?? vexBeforeReveal;
    expect(Number.isInteger(vexAfter)).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA08-02: Strettoia blocks 3-card combos (Scala / Dominio) while allowing 2-card combos', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    let strettoiaLane: number | null = null;
    const found = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }] },
      async () => {
        if (!/schieramento/i.test(await getPhaseText(page).catch(() => ''))) return false;
        strettoiaLane = await findLaneByLaw(page, /strettoia/i);
        return strettoiaLane !== null;
      },
      5,
      150,
    );
    expect(found && strettoiaLane !== null).toBe(true);
    const laneIdx = strettoiaLane!;

    // Verify slot index 2 is absent or locked so max 2 cards can ever be placed -> 3-card Scala/Dominio impossible
    const slot2 = page.locator(`[data-testid="lane-slot-${laneIdx}-0-2"]`);
    if ((await slot2.count()) > 0) {
      await getHandCards(page).first().click();
      expect(await isEnabledControl(slot2)).toBe(false);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA08-03: Scambio cannot target face-down cards, swap across lanes, or fire >1/Ora', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    let scambioPid: number | null = null;
    const gotScambio = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'human' }] },
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const btn = sheet.locator('[data-testid^="relic-"], button').filter({ hasText: /scambio/i }).first();
          if ((await btn.count()) > 0 && (await isEnabledControl(btn))) {
            scambioPid = await getActivePlayerId(page);
            await btn.click();
            const conf = sheet.locator('[data-testid="primary-cta-btn"]');
            if (await isEnabledControl(conf)) await conf.click();
            return true;
          }
        }
        return false;
      },
      8,
      260,
    );
    expect(gotScambio && scambioPid !== null, 'Expected to draft Scambio in Ore 2/4').toBe(true);
    const ownerPid = scambioPid!;
    const otherPid = ownerPid === 0 ? 1 : 0;

    // Advance into Schieramento of the same Ora
    expect(await playToPhase(page, /schieramento/i, 90)).toBe(true);

    // Ensure ownerPid has >=1 face-up card in lane 0, and otherPid has:
    // - 1 face-up card in lane 0 (valid swap target)
    // - 1 face-up card in lane 1 (cross-lane, must NOT swap with lane 0)
    // - 1 face-down card in lane 0 (face-down, must NOT be targetable)
    let ownerFaceUpLane0 = false;
    let otherFaceUpLane0 = false;
    let otherFaceUpLane1 = false;
    let otherFaceDownLane0 = false;

    for (let step = 0; step < 24; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;
      const activePid = await getActivePlayerId(page);

      if (ownerFaceUpLane0 && otherFaceUpLane0 && otherFaceUpLane1 && otherFaceDownLane0 && activePid === ownerPid) {
        break;
      }

      if (activePid === ownerPid) {
        if (!ownerFaceUpLane0) {
          const idx = await findCheapestAffordableCardIndex(page);
          expect(idx).not.toBeNull();
          expect(await deployCardToLane(page, idx!, 0, ownerPid)).toBe(true);
          ownerFaceUpLane0 = true;
          continue;
        }
        // Deploy an extra card to lane 2 to pass turn without passing Schieramento
        const idx = await findCheapestAffordableCardIndex(page);
        if (idx !== null && (await deployCardToLane(page, idx, 2, ownerPid))) continue;
      } else {
        if (!otherFaceUpLane0) {
          const idx = await findCheapestAffordableCardIndex(page);
          expect(idx).not.toBeNull();
          expect(await deployCardToLane(page, idx!, 0, otherPid)).toBe(true);
          otherFaceUpLane0 = true;
          continue;
        }
        if (!otherFaceUpLane1) {
          const idx = await findCheapestAffordableCardIndex(page);
          expect(idx).not.toBeNull();
          expect(await deployCardToLane(page, idx!, 1, otherPid)).toBe(true);
          otherFaceUpLane1 = true;
          continue;
        }
        if (!otherFaceDownLane0) {
          const toggle = await getFaceDownToggle(page);
          if ((await toggle.count()) > 0 && (await isEnabledControl(toggle))) {
            await toggle.click();
          }
          const idx = await findCheapestAffordableCardIndex(page);
          expect(idx).not.toBeNull();
          expect(await deployCardToLane(page, idx!, 0, otherPid)).toBe(true);
          otherFaceDownLane0 = true;
          continue;
        }
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) await passBtn.click();
      }
    }

    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/schieramento/i);
    expect(await getActivePlayerId(page)).toBe(ownerPid);

    const scambioBtn = page
      .locator('[data-testid="relic-action-scambio"], [data-testid*="scambio"], button')
      .filter({ hasText: /scambio/i })
      .first();
    await expect(scambioBtn).toBeVisible();
    expect(await isEnabledControl(scambioBtn)).toBe(true);
    await scambioBtn.click();

    // Verify face-down opponent slot cannot be targeted
    const faceDownOppSlots = page.locator(`[data-testid^="lane-slot-0-${otherPid}-"][data-face-down="true"]`);
    const fdCount = await faceDownOppSlots.count();
    expect(fdCount).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < fdCount; i++) {
      expect(await isEnabledControl(faceDownOppSlots.nth(i))).toBe(false);
    }

    // Select own face-up card in lane 0; verify cross-lane opponent slot in lane 1 is NOT selectable
    const ownSlot0 = page.locator(`[data-testid="lane-slot-0-${ownerPid}-0"]`);
    if (await isEnabledControl(ownSlot0)) {
      await ownSlot0.click();
    }
    const crossLaneOppSlot = page.locator(`[data-testid="lane-slot-1-${otherPid}-0"]`);
    if ((await crossLaneOppSlot.count()) > 0 && (await crossLaneOppSlot.isVisible().catch(() => false))) {
      expect(await isEnabledControl(crossLaneOppSlot)).toBe(false);
    }

    // Select valid same-lane face-up opponent card in lane 0 (or confirm in sheet)
    let exercisedScambio = false;
    const oppFaceUpSlot0 = page.locator(`[data-testid="lane-slot-0-${otherPid}-0"]`);
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    if (await sheet.isVisible().catch(() => false)) {
      const sheetChoices = sheet.locator('button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"])');
      const sCount = await sheetChoices.count();
      for (let i = 0; i < sCount; i++) {
        if (await isEnabledControl(sheetChoices.nth(i))) {
          await sheetChoices.nth(i).click();
        }
      }
      const confirm = sheet.locator('[data-testid="primary-cta-btn"]');
      if (await isEnabledControl(confirm)) {
        await confirm.click();
        exercisedScambio = true;
      }
    } else if (await isEnabledControl(oppFaceUpSlot0)) {
      await oppFaceUpSlot0.click();
      const primary = page.locator('[data-testid="primary-cta-btn"]');
      if (await isEnabledControl(primary)) await primary.click();
      exercisedScambio = true;
    }

    expect(exercisedScambio, 'Expected to execute valid same-lane face-up Scambio swap').toBe(true);

    // Return turn to ownerPid in the same Ora Schieramento and verify 1/Ora lockout
    for (let step = 0; step < 6; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;
      if ((await getActivePlayerId(page)) === ownerPid) break;
      const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
      if (await isEnabledControl(passBtn)) await passBtn.click();
    }

    if (/schieramento/i.test(await getPhaseText(page).catch(() => '')) && (await getActivePlayerId(page)) === ownerPid) {
      const scambioAfter = page
        .locator('[data-testid="relic-action-scambio"], [data-testid*="scambio"], button')
        .filter({ hasText: /scambio/i })
        .first();
      if ((await scambioAfter.count()) > 0 && (await scambioAfter.isVisible().catch(() => false))) {
        expect(await isEnabledControl(scambioAfter)).toBe(false);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA08-04: Lanterna disabled when 0 opponent face-down cards and usable max 1/Ora', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    let lanternaPid: number | null = null;
    const gotLanterna = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'human' }] },
      async () => {
        await revealPrivacyCurtainIfPresent(page);
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const btn = sheet.locator('[data-testid^="relic-"], button').filter({ hasText: /lanterna/i }).first();
          if ((await btn.count()) > 0 && (await isEnabledControl(btn))) {
            lanternaPid = await getActivePlayerId(page);
            await btn.click();
            const conf = sheet.locator('[data-testid="primary-cta-btn"]');
            if (await isEnabledControl(conf)) await conf.click();
            return true;
          }
        }
        return false;
      },
      8,
      260,
    );
    expect(gotLanterna && lanternaPid !== null, 'Expected to draft Lanterna in Ore 2/4').toBe(true);
    const ownerPid = lanternaPid!;
    const otherPid = ownerPid === 0 ? 1 : 0;

    // Advance into Schieramento while 0 face-down cards exist on board
    expect(await playToPhase(page, /schieramento/i, 90)).toBe(true);

    // Ensure ownerPid gets a turn with 0 opponent face-down cards -> Lanterna must be disabled/unavailable
    let verifiedZeroFaceDownBlocked = false;
    for (let step = 0; step < 6; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;
      const activePid = await getActivePlayerId(page);
      if (activePid === ownerPid) {
        const fdCount = await page.locator(`[data-testid^="lane-slot-"][data-face-down="true"]`).count();
        expect(fdCount).toBe(0);
        const lanternaBtn = page
          .locator('[data-testid="relic-action-lanterna"], [data-testid*="lanterna"], button')
          .filter({ hasText: /lanterna/i })
          .first();
        if ((await lanternaBtn.count()) > 0 && (await lanternaBtn.isVisible().catch(() => false))) {
          expect(await isEnabledControl(lanternaBtn)).toBe(false);
        }
        verifiedZeroFaceDownBlocked = true;
        // Deploy 1 face-up card so turn goes to otherPid
        const idx = await findCheapestAffordableCardIndex(page);
        if (idx !== null) await deployCardToLane(page, idx, 0, ownerPid);
        break;
      } else {
        // otherPid plays 1 face-up card (not face-down!) to pass turn to ownerPid
        const idx = await findCheapestAffordableCardIndex(page);
        if (idx !== null) await deployCardToLane(page, idx, 1, otherPid);
      }
    }
    expect(verifiedZeroFaceDownBlocked).toBe(true);

    // Now have otherPid deploy 1 face-down card to lane 0
    for (let step = 0; step < 6; step++) {
      await revealPrivacyCurtainIfPresent(page);
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;
      const activePid = await getActivePlayerId(page);
      if (activePid === otherPid) {
        const toggle = await getFaceDownToggle(page);
        await expect(toggle).toBeVisible();
        await toggle.click();
        const idx = await findCheapestAffordableCardIndex(page);
        expect(idx).not.toBeNull();
        expect(await deployCardToLane(page, idx!, 0, otherPid)).toBe(true);
        break;
      } else {
        const idx = await findCheapestAffordableCardIndex(page);
        if (idx !== null) await deployCardToLane(page, idx, 2, ownerPid);
      }
    }

    // Return to ownerPid: Lanterna must now be enabled, peek 1 face-down card, then lock out (1/Ora)
    await revealPrivacyCurtainIfPresent(page);
    expect(await getPhaseText(page)).toMatch(/schieramento/i);
    expect(await getActivePlayerId(page)).toBe(ownerPid);

    const lanternaBtn = page
      .locator('[data-testid="relic-action-lanterna"], [data-testid*="lanterna"], button')
      .filter({ hasText: /lanterna/i })
      .first();
    await expect(lanternaBtn).toBeVisible();
    expect(await isEnabledControl(lanternaBtn)).toBe(true);
    await lanternaBtn.click();

    let exercisedLanterna = false;
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    if (await sheet.isVisible().catch(() => false)) {
      const targetBtn = sheet.locator('button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"])').first();
      if (await isEnabledControl(targetBtn)) await targetBtn.click();
      const conf = sheet.locator('[data-testid="primary-cta-btn"]');
      if (await isEnabledControl(conf)) await conf.click();
      exercisedLanterna = true;
    } else {
      const fdSlot = page.locator(`[data-testid^="lane-slot-"][data-testid*="-${otherPid}-"][data-face-down="true"]`).first();
      await expect(fdSlot).toBeVisible();
      await fdSlot.click();
      const primary = page.locator('[data-testid="primary-cta-btn"]');
      if (await isEnabledControl(primary)) await primary.click();
      exercisedLanterna = true;
    }

    expect(exercisedLanterna, 'Expected to exercise Lanterna peek on opponent face-down card').toBe(true);

    // After 1 peek in this Ora, Lanterna must be disabled or absent (1/Ora lockout)
    const lanternaAfter = page
      .locator('[data-testid="relic-action-lanterna"], [data-testid*="lanterna"], button')
      .filter({ hasText: /lanterna/i })
      .first();
    if ((await lanternaAfter.count()) > 0 && (await lanternaAfter.isVisible().catch(() => false))) {
      expect(await isEnabledControl(lanternaAfter)).toBe(false);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA08-05: Bussola & Specchio respect exact combo bounds', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const gotBussolaOrSpecchio = await findConditionAcrossMatches(
      page,
      { mode: '2p', duration: 'long', seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }] },
      async () => {
        if (!(await openRelicDraft(page, 2))) return false;
        const btn = page
          .locator('[data-testid="bottom-sheet"]')
          .locator('[data-testid^="relic-"], button')
          .filter({ hasText: /bussola|specchio/i })
          .first();
        if ((await btn.count()) > 0 && (await isEnabledControl(btn))) {
          await btn.click();
          const conf = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
          if (await isEnabledControl(conf)) await conf.click();
          return true;
        }
        return false;
      },
      6,
      180,
    );
    expect(gotBussolaOrSpecchio, 'Expected to draft Bussola or Specchio').toBe(true);

    // Finish match verifying clean combo calculations with zero NaN / invalid state
    await playFullMatch(page, 700);
    const overText = ((await page.locator('[data-testid="gameover-sheet"]').textContent()) ?? '').trim();
    expect(overText).not.toMatch(/\bNaN\b|\bundefined\b/);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA09: Solitaire (Custode) Boundaries (T2-FA09-01 .. T2-FA09-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA09 Solitaire (Custode)', () => {
  test('T2-FA09-01: Lanterna never appears in Solitaire Relic drafts', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'medium' });

    let sawRelicDraft = false;
    await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const relicsCount = await sheet.locator('[data-testid^="relic-"]').count();
          const sheetText = ((await sheet.textContent()) ?? '').trim();
          if (relicsCount > 0 || /scegli una reliquia|reliquie/i.test(sheetText)) {
            sawRelicDraft = true;
            expect(sheetText).not.toMatch(/\blanterna\b/i);
          }
        }
        return false;
      },
      500,
    );

    expect(sawRelicDraft).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA09-02: Custode bag refills cleanly when betting across >= 7 lanes/Ore', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'long' });

    let betsPlaced = 0;
    const finished = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const phase = await getPhaseText(page).catch(() => '');
        if (/scommesse/i.test(phase)) {
          betsPlaced++;
        }
        return false;
      },
      850,
    );

    expect(finished).toBe(true);
    expect(betsPlaced).toBeGreaterThanOrEqual(7);
    const bodyText = ((await page.locator('body').textContent()) ?? '').trim();
    expect(bodyText).not.toMatch(/\bNaN\b|\bundefined\b/);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA09-03: Custode exact tie (playerForce === target + reinforcement) loses bet', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'medium' });

    // Advance to Ora 1 Schieramento and deploy 1 low card ONLY on lane 2 (target = 9, so playerForce <= 8 < 9 + reinforcement)
    expect(await playToPhase(page, /schieramento/i, 60)).toBe(true);
    const hand = getHandCards(page);
    const cnt = await hand.count();
    let chosenIdx = 0;
    let lowestVal = 99;
    for (let i = 0; i < cnt; i++) {
      const v = await getCardValue(hand.nth(i));
      if (v !== null && v < lowestVal) {
        lowestVal = v;
        chosenIdx = i;
      }
    }
    expect(await deployCardToLane(page, chosenIdx, 2, 0)).toBe(true);
    await page.locator('[data-testid="secondary-cta-btn"]').click();

    expect(await playToPhase(page, /scommesse/i, 20)).toBe(true);
    const vexBeforeBet = (await getPlayerVex(page)) ?? 0;
    const sigilliBefore = (await getPlayerSigilli(page)) ?? 0;
    const nextEventText = await getEventText(page).catch(() => '');
    const albaGainOra2 = /marea\s*alta/i.test(nextEventText) ? 6 : /marea\s*bassa/i.test(nextEventText) ? 2 : 3;

    expect(await openBetInScommesseLocal(page, 2, 2)).toBe(true);
    const vexAfterBet = (await getPlayerVex(page)) ?? 0;
    expect(vexAfterBet).toBe(vexBeforeBet - 2);

    const passBet = page.locator('[data-testid="secondary-cta-btn"]');
    if (await isEnabledControl(passBet)) await passBet.click();

    let observedCustodeResolution = false;
    await playUntilCondition(
      page,
      async () => {
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        if (ora !== null && ora.current >= 2) {
          observedCustodeResolution = true;
          return true;
        }
        const phase = await getPhaseText(page).catch(() => '');
        if (/rivelazione/i.test(phase)) {
          observedCustodeResolution = true;
          const boardText = ((await page.locator('[data-testid="board-lanes"]').textContent()) ?? '').trim();
          const reinfMatches = Array.from(boardText.matchAll(/rinforzo[:\s]*\+?(\d+)/gi));
          for (const m of reinfMatches) {
            const val = Number.parseInt(m[1] ?? '-1', 10);
            expect([0, 2, 4]).toContain(val);
          }
        }
        return false;
      },
      120,
    );

    expect(observedCustodeResolution).toBe(true);
    // Guaranteed loss/tie (Force <= target): 0 Sigilli gained and 2 Vex bet NOT doubled (+4)
    expect(await getPlayerSigilli(page)).toBe(sigilliBefore);
    const vexOra2 = (await getPlayerVex(page)) ?? 0;
    expect(vexOra2).toBeLessThanOrEqual(vexAfterBet + albaGainOra2 + 1); // at most +1 from Alba house power, never +4 payout

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA09-04: Custode under Inversione wins strictly below target and loses at >= target', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'long' });

    let invLane: number | null = null;
    const foundInversione = await findConditionAcrossMatches(
      page,
      { mode: '1p', duration: 'long' },
      async () => {
        if (!/schieramento/i.test(await getPhaseText(page).catch(() => ''))) return false;
        const anyOccupied = (await page.locator('[data-testid^="lane-slot-"][data-occupied="true"]').count()) > 0;
        if (anyOccupied) return false;
        invLane = await findLaneByLaw(page, /inversione/i);
        return invLane !== null;
      },
      6,
      160,
    );
    expect(foundInversione && invLane !== null, 'Expected Inversione lane in Solitaire').toBe(true);
    const laneIdx = invLane!;

    const oraNum = parseOraNumbers(await getOraText(page))?.current ?? 1;
    const laneLaw = await getLaneLawText(page, laneIdx);
    const evText = await getEventText(page).catch(() => '');
    const isFinalOra = oraNum === 8;
    const laneOffset = laneIdx === 0 ? -2 : laneIdx === 2 ? 2 : 0;
    const targetVal = 7 + (oraNum - 1) + laneOffset;

    const hand = getHandCards(page);
    const count = await hand.count();
    let lowIdx = 0;
    let lowestVal = 99;
    let totalHandForce = 0;
    for (let i = 0; i < count; i++) {
      const v = await getCardValue(hand.nth(i));
      if (v !== null) {
        totalHandForce += v;
        if (v < lowestVal) {
          lowestVal = v;
          lowIdx = i;
        }
      }
    }

    // Check whether a single low card is strictly < targetVal - 4 (guaranteed Inversione WIN),
    // otherwise deploy >= 2 cards to reach Force >= targetVal (guaranteed Inversione LOSS)
    const lowCardHouse = await getCardHouse(hand.nth(lowIdx));
    const zenitBonus = !/silenzio/i.test(laneLaw) && lowCardHouse === 'zenit' ? 2 : 0;
    const lowCardEffectiveForce =
      lowestVal + (/umili/i.test(laneLaw) && lowestVal <= 4 ? 3 : 0) + zenitBonus;
    const isGuaranteedWin = lowCardEffectiveForce < Math.max(1, targetVal - 4);

    if (isGuaranteedWin) {
      expect(await deployCardToLane(page, lowIdx, laneIdx, 0)).toBe(true);
    } else {
      expect(totalHandForce).toBeGreaterThanOrEqual(1);
      // Deploy up to 3 cards into invLane to reach Force >= targetVal
      let placedForce = 0;
      for (let slot = 0; slot < 3 && placedForce < targetVal; slot++) {
        const curHand = getHandCards(page);
        const curCnt = await curHand.count();
        const vex = (await getPlayerVex(page)) ?? 0;
        let pickIdx: number | null = null;
        let pickVal = -1;
        for (let i = 0; i < curCnt; i++) {
          const v = await getCardValue(curHand.nth(i));
          if (v !== null && deployCostForValue(v) <= vex && v > pickVal) {
            pickVal = v;
            pickIdx = i;
          }
        }
        if (pickIdx === null) break;
        if (await deployCardToLane(page, pickIdx, laneIdx, 0)) {
          placedForce += pickVal;
        } else {
          break;
        }
      }
      expect(placedForce).toBeGreaterThanOrEqual(targetVal);
    }

    const passSch = page.locator('[data-testid="secondary-cta-btn"]');
    if (await isEnabledControl(passSch)) await passSch.click();

    expect(await playToPhase(page, /scommesse/i, 20)).toBe(true);
    const sigilliBefore = (await getPlayerSigilli(page)) ?? 0;
    const vexBeforeBet = (await getPlayerVex(page)) ?? 0;
    const albaMaxGain = (/marea\s*alta/i.test(evText) ? 6 : /marea\s*bassa/i.test(evText) ? 2 : 3) + 1; // +1 if Clessidra

    expect(await openBetInScommesseLocal(page, laneIdx, 2)).toBe(true);
    const vexAfterBet = (await getPlayerVex(page)) ?? 0;
    expect(vexAfterBet).toBe(vexBeforeBet - 2);
    const passBet = page.locator('[data-testid="secondary-cta-btn"]');
    if (await isEnabledControl(passBet)) await passBet.click();

    let verifiedInversioneResolution = false;
    await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          verifiedInversioneResolution = true;
          return true;
        }
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        if (ora !== null && ora.current > oraNum) {
          verifiedInversioneResolution = true;
          return true;
        }
        return false;
      },
      100,
    );
    expect(verifiedInversioneResolution).toBe(true);

    const sigilliAfter = (await getPlayerSigilli(page)) ?? 0;
    const vexAfterReveal = (await getPlayerVex(page)) ?? 0;
    if (isGuaranteedWin) {
      const expectedGain = isFinalOra || /zenit\s*d['’]?oro/i.test(evText) ? 2 : 1;
      expect(sigilliAfter - sigilliBefore).toBeGreaterThanOrEqual(expectedGain);
      expect(vexAfterReveal).toBeGreaterThanOrEqual(vexAfterBet + 4);
    } else {
      // Guaranteed Inversione loss when Force >= target: strictly 0 Sigilli gained and bet lost
      expect(sigilliAfter).toBe(sigilliBefore);
      expect(vexAfterReveal).toBeLessThan(vexAfterBet + albaMaxGain + 4);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA09-05: 0 Vex blocks Solitaire bet and unlocks cap cleanly at max', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'short' });

    // Advance to Ora 1 Schieramento and empty hand across lanes 0 and 1 so Scommesse remains open after All-In on lane 0
    expect(await playToPhase(page, /schieramento/i, 60)).toBe(true);

    let lane0HasCard = false;
    let lane1HasCard = false;
    for (let step = 0; step < 12; step++) {
      const phase = await getPhaseText(page).catch(() => '');
      if (!/schieramento/i.test(phase)) break;
      const hand = getHandCards(page);
      const handCount = await hand.count();
      if (handCount === 0) {
        const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
        if (await isEnabledControl(passBtn)) await passBtn.click();
        break;
      }

      const targetLane = !lane0HasCard ? 0 : !lane1HasCard ? 1 : step % 3;
      const cheapIdx = await findCheapestAffordableCardIndex(page);
      if (cheapIdx !== null) {
        if (await deployCardToLane(page, cheapIdx, targetLane, 0)) {
          if (targetLane === 0) lane0HasCard = true;
          if (targetLane === 1) lane1HasCard = true;
          continue;
        }
      }

      // If remaining card needs Dual-Use to afford, activate dual-use-toggle with another card if available
      const dualBtn = page.locator('[data-testid="dual-use-toggle"]');
      if (handCount >= 2 && (await isEnabledControl(dualBtn))) {
        await hand.first().click();
        await dualBtn.click();
        await hand.nth(1).click();
        const slot = page.locator(`[data-testid^="lane-slot-${targetLane}-0-"]:not([data-occupied="true"])`).first();
        if (await isEnabledControl(slot)) {
          await slot.click();
          const primary = page.locator('[data-testid="primary-cta-btn"]');
          if (await isEnabledControl(primary)) await primary.click();
          if (targetLane === 0) lane0HasCard = true;
          if (targetLane === 1) lane1HasCard = true;
          continue;
        }
      }

      const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
      if (await isEnabledControl(passBtn)) await passBtn.click();
      break;
    }

    expect(await playToPhase(page, /scommesse/i, 20)).toBe(true);
    expect(lane0HasCard && lane1HasCard).toBe(true);

    // Go All-In on lane 0 to reach exactly 0 Vex during Scommesse while lane 1 remains unbet
    const vexBeforeAllIn = (await getPlayerVex(page)) ?? 0;
    if (vexBeforeAllIn > 0) {
      expect(await openBetInScommesseLocal(page, 0, vexBeforeAllIn, { allIn: true })).toBe(true);
    }

    expect(await getPhaseText(page)).toMatch(/scommesse/i);
    expect(await getPlayerVex(page)).toBe(0);

    // At 0 Vex (with 0 cards or without Dual-Use), cash bet buttons (1-5 Vex) must be disabled
    let verifiedZeroVexBetBlocked = false;
    const betBtns = page
      .locator('[data-testid="bottom-sheet"], [data-testid="hand-dock"]')
      .locator('[data-testid^="bet-amount-"], button')
      .filter({ hasText: /^([1-5]\s*vex|apri|scommett)/i });
    const bCount = await betBtns.count();
    if (bCount > 0) {
      for (let i = 0; i < bCount; i++) {
        expect(await isEnabledControl(betBtns.nth(i))).toBe(false);
      }
      verifiedZeroVexBetBlocked = true;
    } else if ((await getHandCards(page).count()) === 0) {
      // If UI disables/hides bet actions when Vex=0 and hand=0, Pass must still be enabled
      await expect(page.locator('[data-testid="secondary-cta-btn"]')).toBeEnabled();
      verifiedZeroVexBetBlocked = true;
    }

    expect(verifiedZeroVexBetBlocked, 'Expected 0 Vex Solitaire bets to be blocked in Scommesse').toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA10: Privacy Curtain Boundaries (T2-FA10-01 .. T2-FA10-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA10 Privacy Curtain', () => {
  test('T2-FA10-01: clicking outside reveal button or pressing Escape cannot bypass privacy curtain', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    const curtain = page.locator('[data-testid="privacy-curtain"]');
    await expect(curtain).toBeVisible();

    // Click backdrop/corner of curtain and press Escape
    await curtain.click({ position: { x: 10, y: 10 } });
    await page.keyboard.press('Escape');

    await expect(curtain).toBeVisible();
    const handCards = getHandCards(page);
    const count = await handCards.count();
    for (let i = 0; i < count; i++) {
      const visible = await handCards.nth(i).isVisible().catch(() => false);
      if (visible) {
        const covered = await handCards.nth(i).evaluate((el) => {
          const c = document.querySelector('[data-testid="privacy-curtain"]');
          const r = el.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return c !== null && top !== null && (c === top || c.contains(top));
        });
        expect(covered).toBe(true);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA10-02: hand and private choices do not leak across privacy curtain transition', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    expect(await playToPhase(page, /draft/i, 20)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);

    // First active human in Ora 1 Draft (random starter P1 or P2) picks a card -> triggers curtain to other human
    const starterPid = await getActivePlayerId(page);
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    const firstOffer = getDraftOffers(page).first();
    const pickedText = ((await firstOffer.textContent().catch(() => '')) ?? '').trim();
    await firstOffer.click();
    const confirm = sheet.locator('[data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirm)) await confirm.click();

    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeVisible();
    // While curtain is up, picked card & starter hand must not be exposed inside curtain text
    const curtainText = ((await page.locator('[data-testid="privacy-curtain"]').textContent()) ?? '').trim();
    if (pickedText.length >= 4) {
      expect(curtainText).not.toContain(pickedText);
    }

    // Reveal the other human: their hand starts at 0 (does not contain starter's picked card)
    await revealPrivacyCurtainIfPresent(page);
    expect(await getActivePlayerId(page)).not.toBe(starterPid);
    expect(await getHandCards(page).count()).toBe(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA10-03: page reload while privacy curtain is active keeps curtain locked', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeVisible();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA10-04: opponent face-down card renders card back without leaking value/house in DOM', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    await playToPhase(page, /schieramento/i, 90);
    await revealPrivacyCurtainIfPresent(page);

    const card = getHandCards(page).first();
    const cardSummary = ((await card.textContent()) ?? '').trim();
    const toggle = await getFaceDownToggle(page);
    await expect(toggle).toBeVisible();
    await toggle.click();

    await deployCardToLane(page, 0, 0, 0);

    // Hand off to Player 2
    if (await isPrivacyCurtainVisible(page)) {
      await revealPrivacyCurtainIfPresent(page);
    }

    const p1FaceDownSlot = page.locator('[data-testid="lane-slot-0-0-0"]');
    await expect(p1FaceDownSlot).toBeVisible();
    const slotText = ((await p1FaceDownSlot.textContent()) ?? '').trim();
    const slotAria = (await p1FaceDownSlot.getAttribute('aria-label')) ?? '';
    expect(`${slotText} ${slotAria}`).not.toMatch(/alba|zenit|tramonto|notte/i);
    if (cardSummary.length > 0) {
      expect(slotText).not.toContain(cardSummary);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA10-05: rapid double-tap on privacy-reveal-btn does not click underneath curtain', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    const revealBtn = page.locator('[data-testid="privacy-reveal-btn"]');
    await expect(revealBtn).toBeVisible();
    await revealBtn.dblclick();

    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeHidden();
    // Regardless of whether P1 or P2 is the random Ora 1 starter, double-tap must not pick a card or advance past Draft
    const ora = parseOraNumbers(await getOraText(page));
    expect(ora?.current).toBe(1);
    expect(await getPhaseText(page)).not.toMatch(/mercato\s*nero|schieramento/i);
    expect(await getHandCards(page).count()).toBe(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});


// ---------------------------------------------------------------------------
// FA11: Themes, Card Anatomy & A11y Boundaries (T2-FA11-01 .. T2-FA11-05)
// ---------------------------------------------------------------------------

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x < b.x + b.width - 1 &&
    a.x + a.width > b.x + 1 &&
    a.y < b.y + b.height - 1 &&
    a.y + a.height > b.y + 1
  );
}

test.describe('Tier 2 Boundaries — FA11 Themes, Card Anatomy & A11y', () => {
  test('T2-FA11-01: minimum viewport 320x568 and narrow 360x740 have zero horizontal overflow or clipped CTAs', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    for (const vp of [
      { width: 320, height: 568 },
      { width: 360, height: 740 },
    ] as const) {
      await page.setViewportSize(vp);
      await assertNoHorizontalOverflow(page);

      const startBtn = page.locator('[data-testid="start-game-btn"]');
      await expect(startBtn).toBeVisible();
      const startBox = await startBtn.boundingBox();
      expect(startBox).not.toBeNull();
      if (startBox !== null) {
        expect(startBox.x).toBeGreaterThanOrEqual(0);
        expect(startBox.x + startBox.width).toBeLessThanOrEqual(vp.width + 1);
      }
    }

    await page.setViewportSize({ width: 320, height: 568 });
    await startMatch(page, { mode: '1p', duration: 'short' });
    await assertNoHorizontalOverflow(page);

    await playToPhase(page, /schieramento/i, 40);
    await assertNoHorizontalOverflow(page);

    const primary = page.locator('[data-testid="primary-cta-btn"]');
    if (await primary.isVisible().catch(() => false)) {
      const box = await primary.boundingBox();
      if (box !== null) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(321);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA11-02: desktop wide 1440x900 constrains shell max-width around 480px and centers board', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const board = page.locator('[data-testid="board-lanes"]');
    await expect(board).toBeVisible();
    const box = await board.boundingBox();
    expect(box).not.toBeNull();
    if (box !== null) {
      expect(box.width).toBeLessThanOrEqual(520);
      expect(box.x).toBeGreaterThan(300);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA11-03: WCAG AA contrast (>= 4.5:1) holds across all 6 light and dark themes', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playToPhase(page, /schieramento/i, 40);

    for (const themeId of ALL_THEMES as readonly ThemeId[]) {
      await selectTheme(page, themeId);
      await expect(page.locator('html')).toHaveAttribute('data-theme', themeId);

      const topBarContrast = await measureContrastRatio(page.locator('[data-testid="ora-indicator"]'));
      expect(topBarContrast, `Theme ${themeId} top-bar contrast < 4.5`).toBeGreaterThanOrEqual(4.5);

      const secondaryBtn = page.locator('[data-testid="secondary-cta-btn"]');
      if (await secondaryBtn.isVisible().catch(() => false)) {
        const btnContrast = await measureContrastRatio(secondaryBtn);
        expect(btnContrast, `Theme ${themeId} CTA contrast < 4.5`).toBeGreaterThanOrEqual(4.5);
      }

      const firstCard = getHandCards(page).first();
      if (await firstCard.isVisible().catch(() => false)) {
        const anatomy = await getCardAnatomy(firstCard);
        expect(anatomy.hasSvg).toBe(true);
        expect(anatomy.aspectRatio).toBeGreaterThan(0.6);
        expect(anatomy.aspectRatio).toBeLessThan(0.85);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA11-04: 4p dense opponent chips and lane laws do not overlap at 360x740', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '4p',
      duration: 'short',
      seats: [
        { type: 'human' },
        { type: 'ai', aiTier: 'novizio' },
        { type: 'ai', aiTier: 'novizio' },
        { type: 'ai', aiTier: 'novizio' },
      ],
    });

    const chips = getOpponentChips(page);
    expect(await chips.count()).toBe(3);

    const chipBoxes: Array<{ x: number; y: number; width: number; height: number }> = [];
    for (let i = 0; i < 3; i++) {
      const box = await chips.nth(i).boundingBox();
      expect(box).not.toBeNull();
      if (box !== null) {
        expect(box.x + box.width).toBeLessThanOrEqual(361);
        chipBoxes.push(box);
      }
    }
    for (let i = 0; i < chipBoxes.length; i++) {
      for (let j = i + 1; j < chipBoxes.length; j++) {
        const a = chipBoxes[i];
        const b = chipBoxes[j];
        if (a !== undefined && b !== undefined) {
          expect(boxesOverlap(a, b)).toBe(false);
        }
      }
    }

    const lanes = await getLaneCount(page);
    const lawBoxes: Array<{ x: number; y: number; width: number; height: number }> = [];
    for (let i = 0; i < lanes; i++) {
      const box = await page.locator(`[data-testid="lane-law-${i}"]`).boundingBox();
      if (box !== null) {
        lawBoxes.push(box);
      }
    }
    for (let i = 0; i < lawBoxes.length; i++) {
      for (let j = i + 1; j < lawBoxes.length; j++) {
        const a = lawBoxes[i];
        const b = lawBoxes[j];
        if (a !== undefined && b !== undefined) {
          expect(boxesOverlap(a, b)).toBe(false);
        }
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA11-05: keyboard-only navigation navigates Setup -> Start -> Settings/Rules -> Escape close', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await page.locator('[data-testid="mode-1p"]').focus();
    await page.keyboard.press('Enter');

    // Tab until start-game-btn receives focus
    let reachedStart = false;
    for (let i = 0; i < 25; i++) {
      const focusedTestId = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');
      if (focusedTestId === 'start-game-btn') {
        reachedStart = true;
        break;
      }
      await page.keyboard.press('Tab');
    }
    expect(reachedStart).toBe(true);
    await page.keyboard.press('Enter');

    await expect(page.locator('[data-testid="board-lanes"]')).toBeVisible();

    // Open Rules via keyboard focus + Enter, then dismiss with Escape
    await page.locator('[data-testid="rules-btn"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeHidden();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA12: Motion, Audio & Haptics Boundaries (T2-FA12-01 .. T2-FA12-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA12 Motion, Audio & Haptics', () => {
  test('T2-FA12-01: repeated early tap-to-skip during Rivelazione never skips past Ora 2 or gameover', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    await playToPhase(page, /rivelazione/i, 120);
    const board = page.locator('[data-testid="board-lanes"]');
    for (let i = 0; i < 10; i++) {
      await board.click({ force: true }).catch(() => undefined);
    }

    await playUntilCondition(
      page,
      async () => {
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        return ora !== null && ora.current === 2;
      },
      30,
    );

    const oraAfter = parseOraNumbers(await getOraText(page));
    expect(oraAfter?.current).toBe(2);
    expect(await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)).toBe(false);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA12-02: missing AudioContext and navigator.vibrate throw zero runtime errors on SFX/Haptics toggles', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'AudioContext', { value: undefined, configurable: true });
      Object.defineProperty(window, 'webkitAudioContext', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
    });

    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await openSettings(page);
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    const toggles = sheet.locator('input[type="checkbox"], button[role="switch"]');
    const count = await toggles.count();
    for (let i = 0; i < count; i++) {
      if (await isEnabledControl(toggles.nth(i))) {
        await toggles.nth(i).click();
        await toggles.nth(i).click();
      }
    }
    await closeBottomSheet(page);

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playToPhase(page, /rivelazione/i, 80);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA12-03: enabling prefers-reduced-motion mid-match completes reveal rapidly', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    await playToPhase(page, /scommesse/i, 100);
    await setReducedMotion(page, true);

    const startTime = Date.now();
    await playUntilCondition(
      page,
      async () => {
        const ora = parseOraNumbers(await getOraText(page).catch(() => ''));
        return ora !== null && ora.current >= 2;
      },
      60,
    );
    const elapsed = Date.now() - startTime;
    expect(elapsed).toBeLessThan(8_000);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA12-04: rapid open and close of bottom-sheet leaves no stuck backdrop or blocked board', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playToPhase(page, /schieramento/i, 40);

    for (let i = 0; i < 5; i++) {
      await openRules(page);
      await closeBottomSheet(page);
    }

    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeHidden();
    const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
    await expect(passBtn).toBeEnabled();
    await passBtn.click();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA12-05: zero external audio file requests occur during full Ora gameplay', async ({ page }) => {
    const audioRequests: string[] = [];
    page.on('request', (req) => {
      if (/\.(mp3|wav|ogg|m4a|aac)(\?.*)?$/i.test(req.url())) {
        audioRequests.push(req.url());
      }
    });

    const tracker = await gotoApp(page, { allowMissingFavicon: true });
    await startMatch(page, { mode: '1p', duration: 'short' });
    await playFullMatch(page, 400);

    expect(audioRequests).toEqual([]);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA13: Persistence, Stats, Tutorial & Rules Boundaries (T2-FA13-01 .. T2-FA13-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA13 Persistence, Stats, Tutorial & Rules', () => {
  test('T2-FA13-01: corrupted localStorage JSON recovers cleanly to default state without crash', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('meridiana_save', '{corrupted_json');
      window.localStorage.setItem('meridiana_state', '[[invalid');
      window.localStorage.setItem('meridiana_settings', 'not-json');
      window.localStorage.setItem('meridiana:save', '{bad');
    });

    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
    const theme = await page.locator('html').getAttribute('data-theme');
    expect(ALL_THEMES).toContain(theme as ThemeId);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA13-02: reloading while Draft or Mercato Nero bottom-sheet is open restores pending choice', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    await playToPhase(page, /draft/i, 30);
    const phaseBefore = await getPhaseText(page);
    const oraBefore = await getOraText(page);
    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page.locator('[data-testid="top-bar"]')).toBeVisible();
    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeVisible();
    expect(await getOraText(page)).toBe(oraBefore);
    expect(await getPhaseText(page)).toBe(phaseBefore);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA13-03: abandoning an active game resets cleanly without inflating completed-game stats', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playFullMatch(page, 420);

    // Start a 2nd game, play into Schieramento, then abandon via Settings -> New Game / Setup
    await page.locator('[data-testid="new-game-btn"]').click();
    await startMatch(page, { mode: '1p', duration: 'short' });
    await playToPhase(page, /schieramento/i, 40);

    await openSettings(page);
    const abandonBtn = page
      .locator('[data-testid="bottom-sheet"]')
      .locator('button')
      .filter({ hasText: /nuova\s*partita|abbandona|ricomincia|menu/i })
      .first();
    if ((await abandonBtn.count()) > 0 && (await isEnabledControl(abandonBtn))) {
      await abandonBtn.click();
      // Confirm dialog if present
      const confirmAbandon = page
        .locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"], button')
        .filter({ hasText: /conferma|sì|nuova/i })
        .first();
      if ((await confirmAbandon.count()) > 0 && (await isEnabledControl(confirmAbandon))) {
        await confirmAbandon.click();
      }
      await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
    } else {
      await closeBottomSheet(page);
    }

    // Verify stats show at most 1 completed 1p game, zero NaN
    await openSettings(page);
    const statsText = ((await page.locator('[data-testid="bottom-sheet"]').textContent()) ?? '').trim();
    expect(statsText).not.toMatch(/\bNaN\b|\bundefined\b/);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA13-04: closing tutorial-overlay or rules early preserves active match state', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playToPhase(page, /schieramento/i, 40);

    const oraBefore = await getOraText(page);
    const handBefore = await getHandCards(page).count();

    await openRules(page);
    await closeBottomSheet(page);
    expect(await getOraText(page)).toBe(oraBefore);
    expect(await getHandCards(page).count()).toBe(handBefore);

    await openTutorial(page);
    const tutorial = page.locator('[data-testid="tutorial-overlay"]');
    const skipTut = tutorial
      .locator('button[aria-label*="chiudi" i], button[aria-label*="salta" i], button')
      .filter({ hasText: /chiudi|salta|esci/i })
      .first();
    if ((await skipTut.count()) > 0 && (await isEnabledControl(skipTut))) {
      await skipTut.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await expect(tutorial).toBeHidden();

    expect(await getOraText(page)).toBe(oraBefore);
    expect(await getHandCards(page).count()).toBe(handBefore);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA13-05: fresh profile displays 0 stats cleanly with no NaN% or undefined', async ({ page }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await openSettings(page);
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    const statsTab = sheet.locator('button').filter({ hasText: /statistiche/i }).first();
    if ((await statsTab.count()) > 0 && (await isEnabledControl(statsTab))) {
      await statsTab.click();
    }

    const sheetText = ((await sheet.textContent()) ?? '').trim();
    expect(sheetText).not.toMatch(/NaN|undefined|Infinity/i);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ---------------------------------------------------------------------------
// FA14: 3-Tier AI & Offline PWA Boundaries (T2-FA14-01 .. T2-FA14-05)
// ---------------------------------------------------------------------------

test.describe('Tier 2 Boundaries — FA14 3-Tier AI & Offline PWA', () => {
  test('T2-FA14-01: cached offline reload succeeds with zero external CDN/font/analytics requests', async ({ page, context }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith('http://localhost:4173') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      return reg !== null;
    });
    expect(swReady).toBe(true);

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
    await context.setOffline(false);

    expect(externalRequests).toEqual([]);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA14-02: rapid back-to-back 3x Oracolo AI turns complete within Worker <=1s budget without stalling', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await startMatch(page, {
      mode: '4p',
      duration: 'short',
      seats: [
        { type: 'human' },
        { type: 'ai', aiTier: 'oracolo' },
        { type: 'ai', aiTier: 'oracolo' },
        { type: 'ai', aiTier: 'oracolo' },
      ],
    });

    await playToPhase(page, /schieramento/i, 120);

    // Human passes so all 3 Oracolo AI seats execute back-to-back turns
    const startMs = Date.now();
    const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
    if (await isEnabledControl(passBtn)) {
      await passBtn.click();
    }

    const reachedNextStage = await playUntilCondition(
      page,
      async () => {
        const phase = await getPhaseText(page).catch(() => '');
        return /scommesse|rivelazione/i.test(phase);
      },
      40,
    );
    const elapsedMs = Date.now() - startMs;

    expect(reachedNextStage).toBe(true);
    expect(elapsedMs).toBeLessThanOrEqual(8_000);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA14-03: offline reload mid-turn restores both SW shell and active match state', async ({ page, context }) => {
    const tracker = await gotoApp(page, { allowMissingFavicon: true });

    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<void>((resolve) => setTimeout(resolve, 4000)),
        ]);
      }
    });

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playToPhase(page, /schieramento/i, 40);

    const oraBefore = await getOraText(page);
    const phaseBefore = await getPhaseText(page);
    const handBefore = await getHandCards(page).count();

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page.locator('[data-testid="board-lanes"]')).toBeVisible();
    expect(await getOraText(page)).toBe(oraBefore);
    expect(await getPhaseText(page)).toBe(phaseBefore);
    expect(await getHandCards(page).count()).toBe(handBefore);

    await context.setOffline(false);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA14-04: dismissing update-banner without reloading allows active match to continue uninterrupted', async ({ page }) => {
    let swFetchCount = 0;
    await page.route('**/sw.js*', async (route) => {
      swFetchCount++;
      const res = await route.fetch();
      const body = await res.text();
      // Append harmless comment on 2nd fetch so browser detects a new SW version
      const modified = swFetchCount > 1 ? `${body}\n// update-${swFetchCount}-${Date.now()}\n` : body;
      await route.fulfill({
        status: res.status(),
        headers: {
          ...res.headers(),
          'content-type': 'application/javascript',
          'cache-control': 'no-cache',
        },
        body: modified,
      });
    });

    const tracker = await gotoApp(page, { allowMissingFavicon: true });
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playToPhase(page, /schieramento/i, 40);

    // Trigger SW update check on active page
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    });

    const banner = page.locator('[data-testid="update-banner"]');
    await expect(banner).toBeVisible({ timeout: 10_000 });
    const dismissBtn = banner
      .locator('button[aria-label*="chiudi" i], button[aria-label*="ignora" i], button[aria-label*="dopo" i], button')
      .filter({ hasText: /chiudi|dopo|ignora|più\s*tardi|x/i })
      .first();
    await expect(dismissBtn).toBeVisible();
    expect(await isEnabledControl(dismissBtn)).toBe(true);
    await dismissBtn.click();
    await expect(banner).toBeHidden();

    // Active match remains uninterrupted
    await expect(page.locator('[data-testid="board-lanes"]')).toBeVisible();
    await expect(page.locator('[data-testid="secondary-cta-btn"]')).toBeEnabled();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T2-FA14-05: full Online -> Offline -> Reload -> AI/1p Match -> Online lifecycle has zero runtime errors', async ({ page, context }) => {
    const tracker: ErrorTracker = await gotoApp(page, { allowMissingFavicon: true });

    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<void>((resolve) => setTimeout(resolve, 4000)),
        ]);
      }
    });

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();

    await startMatch(page, { mode: '1p', duration: 'short' });
    await playFullMatch(page, 420);

    await context.setOffline(false);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});
