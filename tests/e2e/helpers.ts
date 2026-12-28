import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type ConsoleMessage, type Locator, type Page, type Response } from '@playwright/test';

export type MatchMode = '1p' | '2p' | '3p' | '4p';
export type MatchDuration = 'short' | 'medium' | 'long';
export type SeatType = 'human' | 'ai';
export type AITier = 'novizio' | 'stratega' | 'oracolo';
export type ThemeId =
  | 'pastello-alba'
  | 'sabbia-notturna'
  | 'salvia'
  | 'ardesia'
  | 'indaco'
  | 'mono';

export const ALL_THEMES: readonly ThemeId[] = [
  'pastello-alba',
  'sabbia-notturna',
  'salvia',
  'ardesia',
  'indaco',
  'mono',
] as const;

export interface SeatSetup {
  readonly type: SeatType;
  readonly aiTier?: AITier;
}

export interface MatchSetupOptions {
  readonly mode: MatchMode;
  readonly duration: MatchDuration;
  readonly seats?: readonly SeatSetup[];
}

export interface ErrorTrackerOptions {
  readonly allowMissingFavicon?: boolean;
}

export interface ErrorTracker {
  readonly pageErrors: string[];
  readonly consoleErrors: string[];
  readonly failedRequests: string[];
  readonly ignoredFavicon404s: string[];
  readonly detach: () => void;
}

function isFaviconUrl(rawUrl: string): boolean {
  if (rawUrl === '') {
    return false;
  }
  try {
    return new URL(rawUrl).pathname === '/favicon.ico';
  } catch {
    return rawUrl.endsWith('/favicon.ico');
  }
}

// ---------------------------------------------------------------------------
// Lifecycle & Runtime Error Tracking
// ---------------------------------------------------------------------------

export function attachErrorTracker(page: Page, options?: ErrorTrackerOptions): ErrorTracker {
  const allowMissingFavicon = options?.allowMissingFavicon ?? false;
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  const ignoredFavicon404s: string[] = [];

  const onPageError = (err: Error): void => {
    pageErrors.push(err.message);
  };

  const onResponse = (response: Response): void => {
    if (response.status() < 400) {
      return;
    }
    const url = response.url();
    if (allowMissingFavicon && response.status() === 404 && isFaviconUrl(url)) {
      ignoredFavicon404s.push(`${response.status()} ${url}`);
      return;
    }
    failedRequests.push(`${response.status()} ${url}`);
  };

  const onConsole = (msg: ConsoleMessage): void => {
    if (msg.type() !== 'error') {
      return;
    }
    const text = msg.text();
    const locUrl = msg.location().url ?? '';
    if (
      allowMissingFavicon &&
      isFaviconUrl(locUrl) &&
      /404|Failed to load resource/i.test(text)
    ) {
      return;
    }
    consoleErrors.push(locUrl !== '' ? `${text} (${locUrl})` : text);
  };

  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  page.on('console', onConsole);

  return {
    pageErrors,
    consoleErrors,
    failedRequests,
    ignoredFavicon404s,
    detach: () => {
      page.off('pageerror', onPageError);
      page.off('response', onResponse);
      page.off('console', onConsole);
    },
  };
}

export async function gotoApp(
  page: Page,
  options?: {
    readonly path?: string;
    readonly tracker?: ErrorTracker;
    readonly allowMissingFavicon?: boolean;
  },
): Promise<ErrorTracker> {
  const tracker =
    options?.tracker ??
    attachErrorTracker(page, {
      ...(options?.allowMissingFavicon !== undefined
        ? { allowMissingFavicon: options.allowMissingFavicon }
        : {}),
    });
  await page.goto(options?.path ?? './', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const root = document.getElementById('app');
    return root !== null && root.children.length > 0;
  });
  return tracker;
}

export function expectNoRuntimeErrors(tracker: ErrorTracker): void {
  expect(
    tracker.pageErrors,
    `Unexpected uncaught page errors: ${tracker.pageErrors.join(' | ')}`,
  ).toEqual([]);
  expect(
    tracker.consoleErrors,
    `Unexpected console errors: ${tracker.consoleErrors.join(' | ')}`,
  ).toEqual([]);
  expect(
    tracker.failedRequests,
    `Unexpected failed HTTP responses: ${tracker.failedRequests.join(' | ')}`,
  ).toEqual([]);
}

// ---------------------------------------------------------------------------
// Match Setup
// ---------------------------------------------------------------------------

async function configureSeatType(control: Locator, targetType: SeatType): Promise<void> {
  const tagName = await control.evaluate((el) => el.tagName.toLowerCase());
  if (tagName === 'select') {
    const optionMatch = targetType === 'human' ? /human|uman/i : /ai|\bia\b|bot/i;
    const targetValue = await control.evaluate((el, patternSource) => {
      const select = el as HTMLSelectElement;
      const regex = new RegExp(patternSource, 'i');
      for (const option of Array.from(select.options)) {
        if (regex.test(option.value) || regex.test(option.textContent ?? '')) {
          return option.value;
        }
      }
      return null;
    }, optionMatch.source);
    if (targetValue !== null) {
      await control.selectOption(targetValue);
    } else {
      await control.selectOption(targetType);
    }
    return;
  }

  const labelInfo = await control.evaluate((el) => ({
    text: (el.textContent ?? '').trim(),
    ariaLabel: el.getAttribute('aria-label') ?? '',
    dataType: el.getAttribute('data-seat-type') ?? '',
  }));
  const combined = `${labelInfo.text} ${labelInfo.ariaLabel} ${labelInfo.dataType}`;
  const isCurrentlyHuman = /uman|human/i.test(combined);
  const isCurrentlyAi = /\bia\b|\bai\b|bot|novizio|stratega|oracolo/i.test(combined);

  if (targetType === 'human' && !isCurrentlyHuman) {
    await control.click();
  } else if (targetType === 'ai' && !isCurrentlyAi) {
    await control.click();
  }
}

async function configureSeatAITier(control: Locator, tier: AITier): Promise<void> {
  const tagName = await control.evaluate((el) => el.tagName.toLowerCase());
  if (tagName === 'select') {
    const targetValue = await control.evaluate((el, expectedTier) => {
      const select = el as HTMLSelectElement;
      const regex = new RegExp(expectedTier, 'i');
      for (const option of Array.from(select.options)) {
        if (regex.test(option.value) || regex.test(option.textContent ?? '')) {
          return option.value;
        }
      }
      return null;
    }, tier);
    if (targetValue !== null) {
      await control.selectOption(targetValue);
    } else {
      await control.selectOption(tier);
    }
    return;
  }

  const tierOptionBtn = control.getByRole('button', { name: new RegExp(tier, 'i') });
  if ((await tierOptionBtn.count()) > 0) {
    await tierOptionBtn.first().click();
    return;
  }

  const tierRegex = new RegExp(tier, 'i');
  for (let attempt = 0; attempt < 4; attempt++) {
    const text = await control.evaluate(
      (el) => `${el.textContent ?? ''} ${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('data-ai-tier') ?? ''}`,
    );
    if (tierRegex.test(text)) {
      return;
    }
    await control.click();
  }
}

export async function startMatch(page: Page, options: MatchSetupOptions): Promise<void> {
  const setupScreen = page.locator('[data-testid="setup-screen"]');
  await expect(setupScreen).toBeVisible();

  await page.locator(`[data-testid="mode-${options.mode}"]`).click();
  await page.locator(`[data-testid="duration-${options.duration}"]`).click();

  if (options.seats !== undefined) {
    for (const [idx, seat] of options.seats.entries()) {
      const seatTypeControl = page.locator(`[data-testid="seat-type-${idx}"]`);
      if ((await seatTypeControl.count()) > 0 && (await seatTypeControl.isVisible().catch(() => false))) {
        await configureSeatType(seatTypeControl, seat.type);
      }
      if (seat.type === 'ai' && seat.aiTier !== undefined) {
        const tierControl = page.locator(`[data-testid="seat-ai-tier-${idx}"]`);
        if ((await tierControl.count()) > 0 && (await tierControl.isVisible().catch(() => false))) {
          await configureSeatAITier(tierControl, seat.aiTier);
        }
      }
    }
  }

  await page.locator('[data-testid="start-game-btn"]').click();
  await expect(
    page.locator('[data-testid="top-bar"], [data-testid="privacy-curtain"]').first(),
  ).toBeVisible();
}

// ---------------------------------------------------------------------------
// Privacy Curtain
// ---------------------------------------------------------------------------

export async function isPrivacyCurtainVisible(page: Page): Promise<boolean> {
  return page.locator('[data-testid="privacy-curtain"]').isVisible().catch(() => false);
}

export async function assertHandHiddenBehindCurtain(page: Page): Promise<void> {
  const curtain = page.locator('[data-testid="privacy-curtain"]');
  await expect(curtain).toBeVisible();

  const handCards = page.locator('[data-testid="hand-dock"] [data-testid^="hand-card-"]');
  const cardCount = await handCards.count();

  for (let i = 0; i < cardCount; i++) {
    const card = handCards.nth(i);
    const isCardVisible = await card.isVisible().catch(() => false);
    if (!isCardVisible) {
      continue;
    }

    const isObscuredByCurtain = await card.evaluate((el) => {
      const dock = el.closest('[data-testid="hand-dock"]');
      if (dock?.getAttribute('aria-hidden') === 'true' || dock?.hasAttribute('inert')) {
        return true;
      }
      const curtainEl = document.querySelector('[data-testid="privacy-curtain"]');
      if (curtainEl === null) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return true;
      }
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const topEl = document.elementFromPoint(cx, cy);
      if (topEl === null) {
        return false;
      }
      return curtainEl === topEl || curtainEl.contains(topEl);
    });

    expect(
      isObscuredByCurtain,
      'Hand card must be unmounted, hidden, or covered by privacy-curtain',
    ).toBe(true);
  }
}

export async function revealPrivacyCurtainIfPresent(page: Page): Promise<boolean> {
  if (!(await isPrivacyCurtainVisible(page))) {
    return false;
  }
  await assertHandHiddenBehindCurtain(page);
  await page.locator('[data-testid="privacy-reveal-btn"]').click();
  await expect(page.locator('[data-testid="privacy-curtain"]')).toBeHidden();
  return true;
}

// ---------------------------------------------------------------------------
// Top Bar & Board Readouts
// ---------------------------------------------------------------------------

export async function getOraText(page: Page): Promise<string> {
  return ((await page.locator('[data-testid="ora-indicator"]').textContent()) ?? '').trim();
}

export async function getPhaseText(page: Page): Promise<string> {
  return ((await page.locator('[data-testid="phase-indicator"]').textContent()) ?? '').trim();
}

export async function getEventText(page: Page): Promise<string> {
  return ((await page.locator('[data-testid="event-indicator"]').textContent()) ?? '').trim();
}

export async function getLaneCount(page: Page): Promise<number> {
  return page
    .locator('[data-testid="board-lanes"] [data-testid^="lane-"]')
    .evaluateAll(
      (els) => els.filter((el) => /^lane-\d+$/.test(el.getAttribute('data-testid') ?? '')).length,
    );
}

export async function getLaneLawText(page: Page, laneIdx: number): Promise<string> {
  return ((await page.locator(`[data-testid="lane-law-${laneIdx}"]`).textContent()) ?? '').trim();
}

export async function getLanePotText(page: Page, laneIdx: number): Promise<string> {
  return ((await page.locator(`[data-testid="lane-pot-${laneIdx}"]`).textContent()) ?? '').trim();
}

export function getHandCards(page: Page): Locator {
  return page.locator('[data-testid="hand-dock"] [data-testid^="hand-card-"]');
}

export function getOpponentChips(page: Page): Locator {
  return page.locator('[data-testid^="opponent-chip-"]');
}

async function readLabeledMetric(page: Page, metricPattern: RegExp): Promise<number | null> {
  const containers = page.locator('[data-testid="top-bar"], [data-testid="hand-dock"]');
  const count = await containers.count();
  for (let i = 0; i < count; i++) {
    const value = await containers.nth(i).evaluate((container, patternSource) => {
      const regex = new RegExp(patternSource, 'i');
      const candidates = [container, ...Array.from(container.querySelectorAll('*'))];
      for (const el of candidates) {
        const aria = el.getAttribute('aria-label') ?? '';
        const title = el.getAttribute('title') ?? '';
        const text = (el.textContent ?? '').trim();
        if (regex.test(aria) || regex.test(title)) {
          const match = `${aria} ${text}`.match(/(\d+)/);
          if (match?.[1] !== undefined) {
            return Number.parseInt(match[1], 10);
          }
        }
      }
      const fullText = (container.textContent ?? '').trim();
      const textMatch =
        fullText.match(new RegExp(`(\\d+)\\s*${patternSource}`, 'i')) ??
        fullText.match(new RegExp(`${patternSource}[:\\s]*(\\d+)`, 'i'));
      if (textMatch?.[1] !== undefined) {
        return Number.parseInt(textMatch[1], 10);
      }
      return null;
    }, metricPattern.source);
    if (value !== null) {
      return value;
    }
  }
  return null;
}

export async function getPlayerVex(page: Page): Promise<number | null> {
  return readLabeledMetric(page, /vex/);
}

export async function getPlayerSigilli(page: Page): Promise<number | null> {
  return readLabeledMetric(page, /sigill[oi]/);
}

// ---------------------------------------------------------------------------
// Phase-Aware Opaque-Box Gameplay Drivers
// ---------------------------------------------------------------------------

async function clickFirstEnabled(locator: Locator): Promise<boolean> {
  const count = await locator.count();
  for (let i = 0; i < count; i++) {
    const item = locator.nth(i);
    const visible = await item.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }
    const enabled = await item.isEnabled().catch(() => false);
    const ariaDisabled = await item.getAttribute('aria-disabled').catch(() => null);
    if (enabled && ariaDisabled !== 'true') {
      await item.click();
      return true;
    }
  }
  return false;
}

async function isVisibleAndEnabled(locator: Locator): Promise<boolean> {
  if (!(await locator.isVisible().catch(() => false))) {
    return false;
  }
  const enabled = await locator.isEnabled().catch(() => false);
  const ariaDisabled = await locator.getAttribute('aria-disabled').catch(() => null);
  return enabled && ariaDisabled !== 'true';
}

async function getOpponentPlayerIds(page: Page): Promise<Set<string>> {
  const ids = await page.locator('[data-testid^="opponent-chip-"]').evaluateAll((els) => {
    const result: string[] = [];
    for (const el of els) {
      const testId = el.getAttribute('data-testid') ?? '';
      const match = testId.match(/^opponent-chip-(\d+)$/);
      const isActive =
        el.getAttribute('data-active') === 'true' ||
        el.getAttribute('aria-current') === 'true';
      if (match?.[1] !== undefined && !isActive) {
        result.push(match[1]);
      }
    }
    return result;
  });
  return new Set(ids);
}

async function isOwnInteractiveOpenSlot(
  slot: Locator,
  opponentIds: ReadonlySet<string>,
): Promise<boolean> {
  const visible = await slot.isVisible().catch(() => false);
  if (!visible) {
    return false;
  }
  const enabled = await slot.isEnabled().catch(() => false);
  if (!enabled) {
    return false;
  }
  const meta = await slot.evaluate((el) => {
    const testId = el.getAttribute('data-testid') ?? '';
    const match = testId.match(/^lane-slot-\d+-(\d+)-\d+$/);
    const playerId = el.getAttribute('data-player-id') ?? (match?.[1] ?? null);
    const owner = el.getAttribute('data-owner');
    const occupied = el.getAttribute('data-occupied');
    const ariaDisabled = el.getAttribute('aria-disabled');
    const dataDisabled = el.getAttribute('data-disabled');
    const tagName = el.tagName.toLowerCase();
    const role = el.getAttribute('role');
    const tabIndex = el.getAttribute('tabindex');
    const interactive =
      tagName === 'button' ||
      role === 'button' ||
      (tabIndex !== null && tabIndex !== '-1') ||
      el.getAttribute('data-interactive') === 'true';
    return {
      playerId,
      owner,
      occupied,
      ariaDisabled,
      dataDisabled,
      interactive,
    };
  });

  if (
    meta.occupied === 'true' ||
    meta.ariaDisabled === 'true' ||
    meta.dataDisabled === 'true' ||
    meta.owner === 'opponent'
  ) {
    return false;
  }
  if (meta.playerId !== null && opponentIds.has(meta.playerId) && meta.owner !== 'self') {
    return false;
  }
  return meta.interactive || meta.owner === 'self';
}

async function clickFirstOwnInteractiveOpenSlot(page: Page): Promise<boolean> {
  const opponentIds = await getOpponentPlayerIds(page);
  const openSlots = page.locator(
    '[data-testid^="lane-slot-"]:not([data-occupied="true"]):not([disabled]):not([aria-disabled="true"])',
  );
  const count = await openSlots.count();
  for (let i = 0; i < count; i++) {
    const slot = openSlots.nth(i);
    if (await isOwnInteractiveOpenSlot(slot, opponentIds)) {
      await slot.click();
      return true;
    }
  }
  return false;
}

export async function playTurnStep(
  page: Page,
  stopPhasePattern?: RegExp,
): Promise<'gameover' | 'stepped' | 'waiting'> {
  if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
    return 'gameover';
  }

  if (await isPrivacyCurtainVisible(page)) {
    await page.locator('[data-testid="privacy-reveal-btn"]').click();
    await page.locator('[data-testid="privacy-curtain"]').waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
    return 'stepped';
  }

  if (await page.locator('[data-testid="top-bar"][data-active-seat="ai"]').isVisible().catch(() => false)) {
    await page
      .locator(
        '[data-testid="top-bar"]:not([data-active-seat="ai"]), [data-testid="gameover-sheet"], [data-testid="privacy-curtain"]',
      )
      .first()
      .waitFor({ state: 'visible', timeout: 300 })
      .catch(() => undefined);
    return 'waiting';
  }

  if (stopPhasePattern !== undefined) {
    const freshPhase = ((await page.locator('[data-testid="phase-indicator"]').textContent().catch(() => '')) ?? '').trim();
    if (stopPhasePattern.test(freshPhase)) {
      return 'waiting';
    }
    const freshSheet = page.locator('[data-testid="bottom-sheet"]');
    if (await freshSheet.isVisible().catch(() => false)) {
      const freshSheetText = ((await freshSheet.textContent().catch(() => '')) ?? '').trim();
      if (stopPhasePattern.test(freshSheetText)) {
        return 'waiting';
      }
    }
  }

  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (await sheet.isVisible().catch(() => false)) {
    const sheetText = ((await sheet.textContent().catch(() => '')) ?? '').trim();
    const phaseText = ((await page.locator('[data-testid="phase-indicator"]').textContent().catch(() => '')) ?? '').trim();
    const sheetPrimary = sheet.locator('[data-testid="primary-cta-btn"]');
    const sheetSecondary = sheet.locator('[data-testid="secondary-cta-btn"]');

    if (/mercato\s*nero/i.test(`${phaseText} ${sheetText}`) && (await isVisibleAndEnabled(sheetSecondary))) {
      await sheetSecondary.click();
      return 'stepped';
    }

    if (await isVisibleAndEnabled(sheetPrimary)) {
      await sheetPrimary.click();
      return 'stepped';
    }

    const selectableChoices = sheet.locator(
      [
        '[data-testid^="hand-card-"]',
        '[data-testid^="market-card-"]',
        '[data-testid^="black-market-"]',
        '[data-testid^="relic-"]',
        '[data-testid^="offer-"]',
        'button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"]):not([aria-label*="Chiudi" i]):not([aria-label*="Close" i])',
      ].join(', '),
    );

    if (await clickFirstEnabled(selectableChoices)) {
      if (await isVisibleAndEnabled(sheetPrimary)) {
        await sheetPrimary.click();
      }
      return 'stepped';
    }

    if (await isVisibleAndEnabled(sheetSecondary)) {
      await sheetSecondary.click();
      return 'stepped';
    }

    const globalPrimary = page.locator('[data-testid="primary-cta-btn"]');
    if (await isVisibleAndEnabled(globalPrimary)) {
      await globalPrimary.click();
      return 'stepped';
    }
  }

  const phaseText = ((await page.locator('[data-testid="phase-indicator"]').textContent().catch(() => '')) ?? '').trim();
  const primaryBtn = page.locator('[data-testid="primary-cta-btn"]');
  const secondaryBtn = page.locator('[data-testid="secondary-cta-btn"]');

  if (/rivelazion/i.test(phaseText)) {
    if (await isVisibleAndEnabled(primaryBtn)) {
      await primaryBtn.click();
      return 'stepped';
    }
    const board = page.locator('[data-testid="board-lanes"]');
    if (await board.isVisible().catch(() => false)) {
      await board.click();
      return 'stepped';
    }
  }

  if (/schieramento/i.test(phaseText)) {
    const handCards = getHandCards(page);
    if (await clickFirstEnabled(handCards)) {
      if (await clickFirstOwnInteractiveOpenSlot(page)) {
        if (await isVisibleAndEnabled(primaryBtn)) {
          await primaryBtn.click();
          return 'stepped';
        }
      }
    }
    if (await isVisibleAndEnabled(secondaryBtn)) {
      await secondaryBtn.click();
      return 'stepped';
    }
  }

  if (await isVisibleAndEnabled(primaryBtn)) {
    await primaryBtn.click();
    return 'stepped';
  }

  if (await isVisibleAndEnabled(secondaryBtn)) {
    await secondaryBtn.click();
    return 'stepped';
  }

  await page.waitForTimeout(100);
  return 'waiting';
}

export async function playUntilCondition(
  page: Page,
  predicate: () => Promise<boolean>,
  maxSteps = 200,
): Promise<boolean> {
  for (let step = 0; step < maxSteps; step++) {
    if (await predicate()) {
      return true;
    }
    if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
      return predicate();
    }
    await playTurnStep(page);
  }
  return predicate();
}

export async function playFullMatch(page: Page, maxSteps = 400): Promise<string> {
  const gameOverSheet = page.locator('[data-testid="gameover-sheet"]');
  const reached = await playUntilCondition(
    page,
    () => gameOverSheet.isVisible().catch(() => false),
    maxSteps,
  );
  expect(reached, `Expected match to finish within ${maxSteps} UI steps`).toBe(true);
  await expect(gameOverSheet).toBeVisible();
  return ((await page.locator('[data-testid="winner-banner"]').textContent()) ?? '').trim();
}

// ---------------------------------------------------------------------------
// Sheets, Themes, Accessibility & Contrast Helpers
// ---------------------------------------------------------------------------

export async function openSettings(page: Page): Promise<void> {
  await page.locator('[data-testid="settings-btn"]').click();
  await expect(page.locator('[data-testid="bottom-sheet"]')).toBeVisible();
}

export async function closeBottomSheet(page: Page): Promise<void> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (!(await sheet.isVisible().catch(() => false))) {
    return;
  }

  const closeBtn = sheet
    .locator('button[aria-label*="chiudi" i], button[aria-label*="close" i], [data-testid="close-sheet-btn"]')
    .first();
  if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) {
    await closeBtn.click();
  } else {
    await page.keyboard.press('Escape');
  }

  await expect(sheet).toBeHidden();
}

export async function selectTheme(page: Page, themeId: ThemeId): Promise<void> {
  const themeBtn = page.locator(`[data-testid="theme-option-${themeId}"]`);
  const alreadyVisible = await themeBtn.isVisible().catch(() => false);
  if (!alreadyVisible) {
    await openSettings(page);
  }

  await themeBtn.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeId);

  if (!alreadyVisible) {
    await closeBottomSheet(page);
  }
}

export async function openRules(page: Page): Promise<void> {
  await page.locator('[data-testid="rules-btn"]').click();
  await expect(page.locator('[data-testid="bottom-sheet"]')).toBeVisible();
}

export async function openTutorial(page: Page): Promise<void> {
  const directTrigger = page.locator('[data-testid="tutorial-btn"]').first();
  if ((await directTrigger.count()) > 0 && (await directTrigger.isVisible().catch(() => false))) {
    await directTrigger.click();
  } else {
    const namedBtn = page.getByRole('button', { name: /tutorial/i }).first();
    if ((await namedBtn.count()) > 0 && (await namedBtn.isVisible().catch(() => false))) {
      await namedBtn.click();
    } else {
      await openSettings(page);
      await page
        .locator('[data-testid="bottom-sheet"]')
        .getByRole('button', { name: /tutorial/i })
        .first()
        .click();
    }
  }
  await expect(page.locator('[data-testid="tutorial-overlay"]')).toBeVisible();
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

export async function assertMinTouchTarget(locator: Locator, minPx = 48): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, 'Touch target element must have a bounding box').not.toBeNull();
  if (box !== null) {
    expect(box.width, `Touch target width ${box.width}px < ${minPx}px`).toBeGreaterThanOrEqual(minPx);
    expect(box.height, `Touch target height ${box.height}px < ${minPx}px`).toBeGreaterThanOrEqual(minPx);
  }
}

export async function measureContrastRatio(locator: Locator): Promise<number> {
  await expect(locator).toBeVisible();
  return locator.evaluate((el) => {
    type Rgba = readonly [number, number, number, number];

    const parseCssColor = (raw: string): Rgba => {
      const match = raw
        .trim()
        .match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+%?))?\s*\)$/i);
      if (match?.[1] !== undefined && match[2] !== undefined && match[3] !== undefined) {
        const r = Number.parseFloat(match[1]);
        const g = Number.parseFloat(match[2]);
        const b = Number.parseFloat(match[3]);
        let a = 1;
        if (match[4] !== undefined) {
          a = match[4].endsWith('%')
            ? Number.parseFloat(match[4]) / 100
            : Number.parseFloat(match[4]);
        }
        return [r, g, b, Math.min(1, Math.max(0, a))];
      }

      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d');
      if (ctx !== null) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = raw;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        const r = data[0] ?? 0;
        const g = data[1] ?? 0;
        const b = data[2] ?? 0;
        const a = (data[3] ?? 255) / 255;
        return [r, g, b, a];
      }

      return [0, 0, 0, 1];
    };

    const blendOver = (fg: Rgba, bg: Rgba): Rgba => {
      const alpha = fg[3];
      const inv = 1 - alpha;
      return [
        fg[0] * alpha + bg[0] * inv,
        fg[1] * alpha + bg[1] * inv,
        fg[2] * alpha + bg[2] * inv,
        1,
      ];
    };

    const relativeLuminance = (rgb: Rgba): number => {
      const toLinear = (c: number): number => {
        const s = c / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
    };

    const chain: Element[] = [];
    let current: Element | null = el;
    while (current !== null) {
      chain.unshift(current);
      current = current.parentElement;
    }

    let bg: Rgba = [255, 255, 255, 1];
    for (const node of chain) {
      const style = window.getComputedStyle(node);
      const layerBg = parseCssColor(style.backgroundColor);
      const parsedOpacity = Number.parseFloat(style.opacity);
      const nodeOpacity = Number.isNaN(parsedOpacity)
        ? 1
        : Math.min(1, Math.max(0, parsedOpacity));
      bg = blendOver([layerBg[0], layerBg[1], layerBg[2], layerBg[3] * nodeOpacity], bg);
    }

    const elStyle = window.getComputedStyle(el);
    const rawFg = parseCssColor(elStyle.color);
    const parsedFgOpacity = Number.parseFloat(elStyle.opacity);
    const fgOpacity = Number.isNaN(parsedFgOpacity)
      ? 1
      : Math.min(1, Math.max(0, parsedFgOpacity));
    const fg = blendOver([rawFg[0], rawFg[1], rawFg[2], rawFg[3] * fgOpacity], bg);

    const l1 = relativeLuminance(fg);
    const l2 = relativeLuminance(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
}

// ---------------------------------------------------------------------------
// Tier 1–4 Extended Helpers (Motion, Computed Theme, Card Anatomy, Phases)
// ---------------------------------------------------------------------------

export interface ComputedThemeMetrics {
  readonly themeId: string | null;
  readonly backgroundColor: string;
  readonly color: string;
  readonly primaryColor: string;
}

export interface CardAnatomyMetrics {
  readonly width: number;
  readonly height: number;
  readonly aspectRatio: number;
  readonly borderRadius: string;
  readonly hasSvg: boolean;
  readonly svgCount: number;
  readonly fontVariantNumeric: string;
  readonly text: string;
}

export async function setReducedMotion(page: Page, enabled: boolean): Promise<void> {
  await page.emulateMedia({ reducedMotion: enabled ? 'reduce' : 'no-preference' });
}

export async function getComputedTheme(page: Page): Promise<ComputedThemeMetrics> {
  return page.evaluate(() => {
    const html = document.documentElement;
    const htmlStyle = window.getComputedStyle(html);
    const bodyStyle = window.getComputedStyle(document.body);
    const surfaceBg =
      bodyStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' && bodyStyle.backgroundColor !== 'transparent'
        ? bodyStyle.backgroundColor
        : htmlStyle.backgroundColor;
    const primaryColor = (
      htmlStyle.getPropertyValue('--md-sys-color-primary') ||
      htmlStyle.getPropertyValue('--color-primary') ||
      htmlStyle.getPropertyValue('--primary')
    ).trim();

    return {
      themeId: html.getAttribute('data-theme'),
      backgroundColor: surfaceBg,
      color: bodyStyle.color,
      primaryColor,
    };
  });
}

export async function getCardAnatomy(cardLocator: Locator): Promise<CardAnatomyMetrics> {
  await expect(cardLocator).toBeVisible();
  const box = await cardLocator.boundingBox();
  expect(box, 'Card element must have a visible bounding box').not.toBeNull();
  const width = box?.width ?? 0;
  const height = box?.height ?? 0;
  const details = await cardLocator.evaluate((el) => {
    const style = window.getComputedStyle(el);
    const svgs = el.querySelectorAll('svg');
    return {
      borderRadius: style.borderRadius,
      svgCount: svgs.length,
      fontVariantNumeric: style.fontVariantNumeric,
      text: (el.textContent ?? '').trim(),
    };
  });
  return {
    width,
    height,
    aspectRatio: height > 0 ? width / height : 0,
    borderRadius: details.borderRadius,
    hasSvg: details.svgCount > 0,
    svgCount: details.svgCount,
    fontVariantNumeric: details.fontVariantNumeric,
    text: details.text,
  };
}

export async function advanceToPhase(
  page: Page,
  phasePattern: RegExp,
  maxSteps = 120,
): Promise<boolean> {
  const isTargetReady = async (): Promise<boolean> => {
    const aiActive = await page
      .locator('[data-testid="top-bar"][data-active-seat="ai"]')
      .isVisible()
      .catch(() => false);
    if (aiActive) {
      return false;
    }
    const phaseText = (
      (await page.locator('[data-testid="phase-indicator"]').textContent().catch(() => '')) ?? ''
    ).trim();
    if (phasePattern.test(phaseText)) {
      return true;
    }
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    if (await sheet.isVisible().catch(() => false)) {
      const sheetText = ((await sheet.textContent().catch(() => '')) ?? '').trim();
      if (phasePattern.test(sheetText)) {
        return true;
      }
    }
    return false;
  };

  for (let step = 0; step < maxSteps; step++) {
    if (await isTargetReady()) {
      return true;
    }
    if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
      return isTargetReady();
    }
    await playTurnStep(page, phasePattern);
  }
  return isTargetReady();
}

export async function openRelicDraft(page: Page, maxSteps = 160): Promise<boolean> {
  return playUntilCondition(
    page,
    async () => {
      const sheet = page.locator('[data-testid="bottom-sheet"]');
      if (await sheet.isVisible().catch(() => false)) {
        const relicOptions = sheet.locator('[data-testid^="relic-"]');
        if ((await relicOptions.count()) > 0) {
          return true;
        }
        const sheetText = ((await sheet.textContent().catch(() => '')) ?? '').trim();
        if (/reliqu/i.test(sheetText)) {
          return true;
        }
      }
      const phaseText = (
        (await page.locator('[data-testid="phase-indicator"]').textContent().catch(() => '')) ?? ''
      ).trim();
      return /reliqu/i.test(phaseText);
    },
    maxSteps,
  );
}

export async function withModifiedDistSw<T>(fn: () => Promise<T>): Promise<T> {
  const swPath = resolve('dist/sw.js');
  const original = readFileSync(swPath, 'utf8');
  writeFileSync(swPath, `${original}\n// meridiana-e2e-sw-update-${Date.now()}\n`, 'utf8');
  try {
    return await fn();
  } finally {
    writeFileSync(swPath, original, 'utf8');
  }
}
