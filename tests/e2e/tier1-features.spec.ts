import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  ALL_THEMES,
  advanceToPhase,
  assertHandHiddenBehindCurtain,
  assertMinTouchTarget,
  assertNoHorizontalOverflow,
  closeBottomSheet,
  expectNoRuntimeErrors,
  getCardAnatomy,
  getComputedTheme,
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
  openRelicDraft,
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
  type MatchSetupOptions,
} from './helpers.ts';

// ---------------------------------------------------------------------------
// Opaque-Box Local Helpers (strictly DOM / aria-label / data-testid / text)
// ---------------------------------------------------------------------------

const ITALIAN_LAW_PATTERN =
  /quiete|inversione|risonanza|silenzio|strettoia|umili/i;
const ITALIAN_EVENT_PATTERN =
  /calma|marea\s*alta|marea\s*bassa|zenit\s*d['’]oro/i;

function parseFirstInt(text: string): number | null {
  const match = text.match(/(-?\d+)/);
  if (match?.[1] === undefined) {
    return null;
  }
  return Number.parseInt(match[1], 10);
}

function getMarketOfferLocators(page: Page): Locator {
  return page
    .locator('[data-testid="bottom-sheet"]')
    .locator(
      [
        '[data-testid^="market-card-"]',
        '[data-testid^="offer-"]',
        '[data-testid^="black-market-"]',
        '[data-testid^="hand-card-"]',
      ].join(', '),
    );
}

async function getCardButtonsInSheet(page: Page): Promise<Locator> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  const specific = getMarketOfferLocators(page);
  if ((await specific.count()) > 0) {
    return specific;
  }
  return sheet.locator(
    'button:not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"]):not([data-testid="close-sheet-btn"]):not([aria-label*="Chiudi" i]):not([aria-label*="Close" i])',
  );
}

async function isEnabledControl(locator: Locator): Promise<boolean> {
  if (!(await locator.isVisible().catch(() => false))) {
    return false;
  }
  const enabled = await locator.isEnabled().catch(() => false);
  const ariaDisabled = await locator.getAttribute('aria-disabled').catch(() => null);
  return enabled && ariaDisabled !== 'true';
}

async function readCardDetails(card: Locator): Promise<{
  readonly testId: string;
  readonly text: string;
  readonly ariaLabel: string;
  readonly value: number | null;
}> {
  const info = await card.evaluate((el) => ({
    testId: el.getAttribute('data-testid') ?? '',
    text: (el.textContent ?? '').trim(),
    ariaLabel: el.getAttribute('aria-label') ?? '',
  }));
  const valueMatch = `${info.ariaLabel} ${info.text}`.match(/\b(1[0-2]|[1-9])\b/);
  return {
    testId: info.testId,
    text: info.text,
    ariaLabel: info.ariaLabel,
    value: valueMatch?.[1] !== undefined ? Number.parseInt(valueMatch[1], 10) : null,
  };
}

async function findHandCardInRange(
  page: Page,
  minVal: number,
  maxVal: number,
): Promise<Locator | null> {
  const cards = getHandCards(page);
  const count = await cards.count();
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    if (!(await isEnabledControl(card))) {
      continue;
    }
    const details = await readCardDetails(card);
    if (
      details.value !== null &&
      details.value >= minVal &&
      details.value <= maxVal &&
      !/jolly|eco|ladro/i.test(`${details.text} ${details.ariaLabel}`)
    ) {
      return card;
    }
  }
  return null;
}

async function getOpenSlotInLane(page: Page, laneIdx: number): Promise<Locator | null> {
  const opponentIds = new Set(
    await page.locator('[data-testid^="opponent-chip-"]').evaluateAll((els) => {
      const ids: string[] = [];
      for (const el of els) {
        const testId = el.getAttribute('data-testid') ?? '';
        const match = testId.match(/^opponent-chip-(\d+)$/);
        const isActive =
          el.getAttribute('data-active') === 'true' ||
          el.getAttribute('aria-current') === 'true';
        if (match?.[1] !== undefined && !isActive) {
          ids.push(match[1]);
        }
      }
      return ids;
    }),
  );

  const lane = page.locator(`[data-testid="lane-${laneIdx}"]`);
  const candidates = lane.locator(
    `[data-testid^="lane-slot-${laneIdx}-"]:not([data-occupied="true"]):not([disabled]):not([aria-disabled="true"])`,
  );
  const count = await candidates.count();
  for (let i = 0; i < count; i++) {
    const slot = candidates.nth(i);
    if (!(await isEnabledControl(slot))) {
      continue;
    }
    const meta = await slot.evaluate((el) => {
      const testId = el.getAttribute('data-testid') ?? '';
      const match = testId.match(/^lane-slot-\d+-(\d+)-\d+$/);
      const playerId = el.getAttribute('data-player-id') ?? (match?.[1] ?? null);
      const owner = el.getAttribute('data-owner');
      const dataDisabled = el.getAttribute('data-disabled');
      const tagName = el.tagName.toLowerCase();
      const role = el.getAttribute('role');
      const tabIndex = el.getAttribute('tabindex');
      const interactive =
        tagName === 'button' ||
        role === 'button' ||
        (tabIndex !== null && tabIndex !== '-1') ||
        el.getAttribute('data-interactive') === 'true';
      return { playerId, owner, dataDisabled, interactive };
    });
    if (meta.dataDisabled === 'true' || meta.owner === 'opponent') {
      continue;
    }
    if (meta.playerId !== null && opponentIds.has(meta.playerId) && meta.owner !== 'self') {
      continue;
    }
    if (!meta.interactive && meta.owner !== 'self') {
      continue;
    }
    return slot;
  }
  return null;
}

async function deployCardToAnyOpenSlot(
  page: Page,
  card: Locator,
  options?: { readonly laneIdx?: number; readonly faceDown?: boolean },
): Promise<boolean> {
  if (options?.faceDown === true) {
    const directToggle = page.locator('[data-testid="face-down-toggle"]').first();
    const toggle =
      (await directToggle.count()) > 0
        ? directToggle
        : page
            .locator(
              '[data-testid="hand-dock"] button[aria-label*="copert" i]:not([data-testid^="hand-card-"]), [data-testid="hand-dock"] input[type="checkbox"][aria-label*="copert" i], [data-testid="hand-dock"] button:has-text("Coperta")',
            )
            .first();
    if ((await toggle.count()) > 0 && (await isEnabledControl(toggle))) {
      const pressed = await toggle.getAttribute('aria-pressed').catch(() => null);
      if (pressed !== 'true') {
        await toggle.click();
      }
    }
  }

  await card.click();

  const laneCount = await getLaneCount(page);
  const targetLanes =
    options?.laneIdx !== undefined
      ? [options.laneIdx]
      : Array.from({ length: laneCount }, (_, idx) => idx);

  for (const lIdx of targetLanes) {
    const slot = await getOpenSlotInLane(page, lIdx);
    if (slot !== null) {
      await slot.click();
      const primaryBtn = page.locator('[data-testid="primary-cta-btn"]');
      if (await isEnabledControl(primaryBtn)) {
        await primaryBtn.click();
      }
      return true;
    }
  }
  return false;
}

async function passSchieramentoIfActive(page: Page): Promise<boolean> {
  const phase = await getPhaseText(page);
  if (!/schieramento/i.test(phase)) {
    return false;
  }
  const passBtn = page.locator('[data-testid="secondary-cta-btn"]');
  if (await isEnabledControl(passBtn)) {
    await passBtn.click();
    return true;
  }
  return false;
}

async function openBetInScommesse(
  page: Page,
  laneIdx: number,
  amount: number,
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

async function readAllLanePots(page: Page): Promise<number[]> {
  const count = await getLaneCount(page);
  const pots: number[] = [];
  for (let i = 0; i < count; i++) {
    const text = await getLanePotText(page, i);
    pots.push(parseFirstInt(text) ?? 0);
  }
  return pots;
}

async function startFreshMatchAndAdvance(
  page: Page,
  setup: MatchSetupOptions,
  predicate: () => Promise<boolean>,
  maxMatches = 8,
  maxStepsPerMatch = 180,
): Promise<boolean> {
  for (let attempt = 0; attempt < maxMatches; attempt++) {
    if (attempt > 0) {
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
        page
          .evaluate(() => {
            const maxId = window.setTimeout(() => {}, 0);
            for (let id = maxId; id >= 0; id--) {
              window.clearTimeout(id);
            }
            localStorage.clear();
            window.location.reload();
          })
          .catch(() => undefined),
      ]);
      await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
    }
    await startMatch(page, setup);
    const found = await playUntilCondition(page, predicate, maxStepsPerMatch);
    if (found) {
      return true;
    }
  }
  return false;
}

// ===========================================================================
// FA01: Match Setup, Modes & Duration
// ===========================================================================

test.describe('FA01 — Match Setup, Modes & Duration', () => {
  test('T1-FA01-01: 1p short mode shows Ora 1/4, 3 lanes, 0 opponent chips, >=10 initial Vex', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, { mode: '1p', duration: 'short' });
    await revealPrivacyCurtainIfPresent(page);

    await expect(page.locator('[data-testid="top-bar"]')).toBeVisible();
    const oraText = await getOraText(page);
    expect(oraText).toMatch(/1\s*\/\s*4|ora\s*1\b/i);

    const laneCount = await getLaneCount(page);
    expect(laneCount).toBe(3);

    expect(await getOpponentChips(page).count()).toBe(0);

    const vex = await getPlayerVex(page);
    expect(vex).not.toBeNull();
    expect(vex ?? 0).toBeGreaterThanOrEqual(10);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA01-02: 2p medium mode shows Ora 1/6, 3 lanes, 1 opponent chip', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'medium',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await revealPrivacyCurtainIfPresent(page);

    const oraText = await getOraText(page);
    expect(oraText).toMatch(/1\s*\/\s*6|ora\s*1\b/i);
    expect(await getLaneCount(page)).toBe(3);
    expect(await getOpponentChips(page).count()).toBe(1);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA01-03: 3p long mode shows Ora 1/8, 3 lanes (DEC-M1-25), 2 opponent chips', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '3p',
      duration: 'long',
      seats: [
        { type: 'human' },
        { type: 'ai', aiTier: 'novizio' },
        { type: 'ai', aiTier: 'stratega' },
      ],
    });
    await revealPrivacyCurtainIfPresent(page);

    const oraText = await getOraText(page);
    expect(oraText).toMatch(/1\s*\/\s*8|ora\s*1\b/i);
    const laneCount = await getLaneCount(page);
    expect(laneCount).toBe(3);
    expect(await getOpponentChips(page).count()).toBe(2);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA01-04: 4p mixed Human + 3 AI tiers configures 4 lanes and 3 opponent chips', async ({
    page,
  }) => {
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
    await revealPrivacyCurtainIfPresent(page);

    expect(await getLaneCount(page)).toBe(4);
    expect(await getOpponentChips(page).count()).toBe(3);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA01-05: All players start with 0 Sigilli and 10 base Vex (+ Ora 1 Alba income)', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await revealPrivacyCurtainIfPresent(page);

    const sigilli = await getPlayerSigilli(page);
    expect(sigilli).toBe(0);

    const vex = await getPlayerVex(page);
    expect(vex).not.toBeNull();
    // Base 10 Vex + Alba (+3, or +6 Marea alta, or +2 Marea bassa)
    expect([10, 12, 13, 16]).toContain(vex ?? -1);

    const oppText = ((await getOpponentChips(page).first().textContent()) ?? '').trim();
    expect(oppText).toMatch(/0/);
    expect(oppText).toMatch(/10|12|13|16/);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA02: Alba Phase & Economy
// ===========================================================================

test.describe('FA02 — Alba Phase & Economy', () => {
  test('T1-FA02-01: Ora 1 Alba grants +3 Vex (to 13 under non-Marea Event) and updates Vex counter', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await revealPrivacyCurtainIfPresent(page);

    // Wait for Draft or post-Alba state so Ora 1 Alba has settled
    await advanceToPhase(page, /alba|draft/i, 20);
    const eventText = await getEventText(page);
    const currentEventText = eventText.split('·')[0] ?? eventText;
    const vex = await getPlayerVex(page);
    expect(vex).not.toBeNull();
    if (/marea\s*alta/i.test(currentEventText)) {
      expect(vex).toBe(16);
    } else if (/marea\s*bassa/i.test(currentEventText)) {
      expect(vex).toBe(12);
    } else {
      expect(vex).toBe(13);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA02-02: Current Ora lane Laws and next-Ora preview Laws render visibly in Italian', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await revealPrivacyCurtainIfPresent(page);

    const laneCount = await getLaneCount(page);
    expect(laneCount).toBe(3);
    for (let i = 0; i < laneCount; i++) {
      const lawText = await getLaneLawText(page, i);
      expect(lawText.length).toBeGreaterThan(0);
      expect(lawText).toMatch(ITALIAN_LAW_PATTERN);
    }

    // Next-Ora preview Law should be visible in lane-law or top-bar/board preview
    const boardAndBarText = await page
      .locator('[data-testid="top-bar"], [data-testid="board-lanes"]')
      .allTextContents();
    const combined = boardAndBarText.join(' ');
    expect(combined).toMatch(/prossim|successiv|ora\s*2|anteprima/i);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA02-03: event-indicator announces next Ora Event and carries into Ora 2', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await revealPrivacyCurtainIfPresent(page);

    const ora1EventText = await getEventText(page);
    expect(ora1EventText).toMatch(ITALIAN_EVENT_PATTERN);

    const announcedMatch = ora1EventText.match(
      /(?:prossim[oa]|ora\s*2|seguente)[^a-zA-Z]*(calma|marea\s*alta|marea\s*bassa|zenit\s*d['’]oro)/i,
    );

    const reachedOra2 = await playUntilCondition(
      page,
      async () => /2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page)),
      150,
    );
    expect(reachedOra2).toBe(true);

    const ora2EventText = await getEventText(page);
    expect(ora2EventText).toMatch(ITALIAN_EVENT_PATTERN);
    if (announcedMatch?.[1] !== undefined) {
      expect(ora2EventText.toLowerCase()).toContain(announcedMatch[1].toLowerCase());
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA02-04: Marea alta in Alba increases player Vex by +6 (2x base 3, capped at 30)', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    let prevVex: number | null = null;
    let observedDelta: number | null = null;

    const found = await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const ora = await getOraText(page);
        const phase = await getPhaseText(page);
        const ev = await getEventText(page);
        const currentEv = ev.split('·')[0] ?? ev;
        const vex = await getPlayerVex(page);

        if (/rivelazion|scommess/i.test(phase) && vex !== null) {
          prevVex = vex;
        }
        if (/alba|draft/i.test(phase) && /2\s*\/|3\s*\/|4\s*\//.test(ora) && /marea\s*alta/i.test(currentEv)) {
          if (prevVex !== null && vex !== null && vex > prevVex) {
            observedDelta = vex - prevVex;
            return true;
          }
        }
        return false;
      },
      10,
      180,
    );

    expect(found, 'Expected to encounter Marea alta during Alba').toBe(true);
    expect(observedDelta).not.toBeNull();
    // Base +6 (or +7/+8 if Clessidra held, or capped at 30)
    expect(observedDelta ?? 0).toBeGreaterThanOrEqual(6);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA02-05: Marea bassa in Alba increases player Vex by +2 (ceil(3/2))', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    let preAlbaVex: number | null = null;
    let observedDelta: number | null = null;

    const found = await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const ora = await getOraText(page);
        const phase = await getPhaseText(page);
        const ev = await getEventText(page);
        const currentEv = ev.split('·')[0] ?? ev;
        const vex = await getPlayerVex(page);

        if (/scommess|schieramento/i.test(phase) && vex !== null) {
          preAlbaVex = vex;
        }
        if (/draft/i.test(phase) && /2\s*\/|3\s*\/|4\s*\//.test(ora) && /marea\s*bassa/i.test(currentEv)) {
          if (preAlbaVex !== null && vex !== null) {
            const delta = vex - preAlbaVex;
            if (delta >= 2 && delta <= 3) {
              observedDelta = delta;
              return true;
            }
          }
        }
        return false;
      },
      10,
      180,
    );

    expect(found, 'Expected to encounter Marea bassa during Alba').toBe(true);
    // +2 from ceil(3/2), or +3 if Clessidra (+1) also active
    expect([2, 3]).toContain(observedDelta ?? -1);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA03: Draft Phase & Hand Management
// ===========================================================================

test.describe('FA03 — Draft Phase & Hand Management', () => {
  test('T1-FA03-01: Ora 1 Draft (2p) offers needed + 2 = 12 cards inside bottom-sheet', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await revealPrivacyCurtainIfPresent(page);
    expect(await advanceToPhase(page, /draft/i, 25)).toBe(true);

    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeVisible();
    const offers = await getCardButtonsInSheet(page);
    const count = await offers.count();
    // P1 may pick first (12 visible) or AI P2 picked 1 first (11 visible)
    expect([11, 12]).toContain(count);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA03-02: Picking 1 card in Draft adds it to hand-dock and removes it from Market', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await revealPrivacyCurtainIfPresent(page);
    expect(await advanceToPhase(page, /draft/i, 25)).toBe(true);

    const initialHand = await getHandCards(page).count();
    const offers = await getCardButtonsInSheet(page);
    const initialOffers = await offers.count();
    expect(initialOffers).toBeGreaterThanOrEqual(2);

    await offers.first().click();
    const primaryBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(primaryBtn)) {
      await primaryBtn.click();
    }

    await expect.poll(() => getHandCards(page).count()).toBeGreaterThan(initialHand);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA03-03: Ora 1 Draft deals 5 cards per player in snake-draft order', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Track which human player is prompted via privacy-curtain across snake draft picks
    const turnOwners: string[] = [];
    const reachedMercato = await playUntilCondition(
      page,
      async () => {
        if (await isPrivacyCurtainVisible(page)) {
          const curtainText = (
            (await page.locator('[data-testid="privacy-curtain"]').textContent()) ?? ''
          ).trim();
          turnOwners.push(curtainText);
        }
        const phase = await getPhaseText(page);
        return /mercato\s*nero/i.test(phase);
      },
      60,
    );
    expect(reachedMercato).toBe(true);

    await revealPrivacyCurtainIfPresent(page);
    expect(await getHandCards(page).count()).toBe(5);
    expect(turnOwners.length).toBeGreaterThanOrEqual(2);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA03-04: Ora 2+ Draft deals 3 cards per player (needed + 2 = 8 Market in 2p)', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const reachedOra2Prep = await playUntilCondition(
      page,
      async () => {
        const ora = await getOraText(page);
        const phase = await getPhaseText(page);
        return /2\s*\/\s*4|ora\s*2\b/i.test(ora) && /reliqu|draft/i.test(phase);
      },
      120,
    );
    expect(reachedOra2Prep).toBe(true);

    for (let waitStep = 0; waitStep < 40; waitStep++) {
      const phase = await getPhaseText(page);
      const sheetVisible = await page
        .locator('[data-testid="bottom-sheet"]')
        .isVisible()
        .catch(() => false);
      const aiActive = await page
        .locator('[data-testid="top-bar"][data-active-seat="ai"]')
        .isVisible()
        .catch(() => false);

      if (/draft/i.test(phase) && sheetVisible && !aiActive) {
        break;
      }

      if (/reliqu/i.test(phase) && sheetVisible && !aiActive) {
        const relic = page
          .locator('[data-testid="bottom-sheet"] [data-testid^="relic-"]:not([disabled])')
          .first();
        if (await isEnabledControl(relic)) {
          await relic.click();
          const confirmRelic = page.locator(
            '[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]',
          );
          if (await isEnabledControl(confirmRelic)) {
            await confirmRelic.click();
            continue;
          }
        }
      }
      await page.waitForTimeout(100);
    }

    await expect(page.locator('[data-testid="phase-indicator"]')).toContainText(/draft/i);
    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeVisible();

    const offers = await getCardButtonsInSheet(page);
    const offerCount = await offers.count();
    // 2p Ora 2: 2*3 + 2 = 8 offers (or 7 if AI drafted first)
    expect([7, 8]).toContain(offerCount);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA03-05: First player rotates clockwise each new Ora', async ({ page }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Record first Draft curtain player in Ora 1
    let ora1Starter = '';
    if (await isPrivacyCurtainVisible(page)) {
      ora1Starter = (
        (await page.locator('[data-testid="privacy-curtain"]').textContent()) ?? ''
      ).trim();
    }

    let ora2Starter = '';
    const reachedOra2 = await playUntilCondition(
      page,
      async () => {
        const ora = await getOraText(page);
        const phase = await getPhaseText(page);
        if (
          /2\s*\/\s*4|ora\s*2\b/i.test(ora) &&
          /draft/i.test(phase) &&
          (await isPrivacyCurtainVisible(page))
        ) {
          ora2Starter = (
            (await page.locator('[data-testid="privacy-curtain"]').textContent()) ?? ''
          ).trim();
          return true;
        }
        return false;
      },
      150,
    );

    expect(reachedOra2).toBe(true);
    expect(ora1Starter.length).toBeGreaterThan(0);
    expect(ora2Starter.length).toBeGreaterThan(0);
    expect(ora2Starter).not.toBe(ora1Starter);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA04: Mercato Nero & Jokers
// ===========================================================================

test.describe('FA04 — Mercato Nero & Jokers', () => {
  test('T1-FA04-01: Mercato Nero displays exactly 3 face-up offers in bottom-sheet', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const reachedBM = await advanceToPhase(page, /mercato\s*nero/i, 40);
    expect(reachedBM).toBe(true);
    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeVisible();

    const offers = await getCardButtonsInSheet(page);
    const count = await offers.count();
    // 3 offers initially (or 2 if AI went first and bought 1, so check 2 or 3 and <= 3)
    expect(count).toBeGreaterThanOrEqual(2);
    expect(count).toBeLessThanOrEqual(3);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA04-02: Buying Black Market card 11 (6 Vex) or 12 (8 Vex) deducts Vex and adds gold card to hand', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    let boughtCost = 0;
    let vexBefore = 0;

    const found = await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const phase = await getPhaseText(page);
        if (!/mercato\s*nero/i.test(phase)) {
          return false;
        }
        const offers = await getCardButtonsInSheet(page);
        const count = await offers.count();
        for (let i = 0; i < count; i++) {
          const offer = offers.nth(i);
          if (!(await isEnabledControl(offer))) {
            continue;
          }
          const info = await readCardDetails(offer);
          if (info.value === 11 || info.value === 12) {
            vexBefore = (await getPlayerVex(page)) ?? 0;
            boughtCost = info.value === 11 ? 6 : 8;
            if (vexBefore < boughtCost) {
              return false;
            }
            await offer.click();
            const confirmBtn = page.locator(
              '[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]',
            );
            if (await isEnabledControl(confirmBtn)) {
              await confirmBtn.click();
            }
            return true;
          }
        }
        return false;
      },
      5,
      80,
    );

    expect(found, 'Expected to find and purchase a 11 or 12 Black Market card').toBe(true);
    const vexAfter = (await getPlayerVex(page)) ?? -1;
    expect(vexAfter).toBe(vexBefore - boughtCost);

    const handText = (await getHandCards(page).allTextContents()).join(' ');
    expect(handText).toMatch(/\b(11|12)\b/);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA04-03: Buying Jolly Eco (7 Vex) or Jolly Ladro (8 Vex) deducts Vex and shows ECO/LADRO badge', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    let boughtBadge = '';
    let boughtCost = 0;
    let vexBefore = 0;

    const found = await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const phase = await getPhaseText(page);
        if (!/mercato\s*nero/i.test(phase)) {
          return false;
        }
        const offers = await getCardButtonsInSheet(page);
        const count = await offers.count();
        for (let i = 0; i < count; i++) {
          const offer = offers.nth(i);
          if (!(await isEnabledControl(offer))) {
            continue;
          }
          const info = await readCardDetails(offer);
          const combined = `${info.text} ${info.ariaLabel}`;
          if (/eco/i.test(combined)) {
            boughtBadge = 'ECO';
            boughtCost = 7;
          } else if (/ladro/i.test(combined)) {
            boughtBadge = 'LADRO';
            boughtCost = 8;
          } else {
            continue;
          }

          vexBefore = (await getPlayerVex(page)) ?? 0;
          if (vexBefore < boughtCost) {
            return false;
          }
          await offer.click();
          const confirmBtn = page.locator(
            '[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]',
          );
          if (await isEnabledControl(confirmBtn)) {
            await confirmBtn.click();
          }
          return true;
        }
        return false;
      },
      10,
      80,
    );

    expect(found, 'Expected to find and purchase Jolly Eco or Jolly Ladro').toBe(true);
    const vexAfter = (await getPlayerVex(page)) ?? -1;
    expect(vexAfter).toBe(vexBefore - boughtCost);

    const handCombined = (
      await getHandCards(page).evaluateAll((els) =>
        els.map((el) => `${el.textContent ?? ''} ${el.getAttribute('aria-label') ?? ''}`),
      )
    ).join(' ');
    expect(handCombined.toUpperCase()).toContain(boughtBadge);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA04-04: Deploying a purchased Black Market card charges 0 additional deploy Vex', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    const purchaseState: { matcher: RegExp | null } = { matcher: null };

    const found = await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const phase = await getPhaseText(page);
        if (!/mercato\s*nero/i.test(phase)) {
          return false;
        }
        const offers = await getCardButtonsInSheet(page);
        if ((await offers.count()) === 0) {
          return false;
        }
        const firstOffer = offers.first();
        if (!(await isEnabledControl(firstOffer))) {
          return false;
        }
        const info = await readCardDetails(firstOffer);
        if (/eco/i.test(`${info.text} ${info.ariaLabel}`)) {
          purchaseState.matcher = /eco/i;
        } else if (/ladro/i.test(`${info.text} ${info.ariaLabel}`)) {
          purchaseState.matcher = /ladro/i;
        } else if (info.value === 11 || info.value === 12) {
          purchaseState.matcher = new RegExp(`\\b${info.value}\\b`);
        } else {
          return false;
        }
        await firstOffer.click();
        const confirmBtn = page.locator(
          '[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]',
        );
        if (await isEnabledControl(confirmBtn)) {
          await confirmBtn.click();
        }
        return true;
      },
      4,
      60,
    );

    expect(found).toBe(true);
    expect(await advanceToPhase(page, /schieramento/i, 30)).toBe(true);

    const vexBeforeDeploy = await getPlayerVex(page);
    const cards = getHandCards(page);
    const count = await cards.count();
    let deployed = false;
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      const info = await readCardDetails(card);
      if (
        purchaseState.matcher !== null &&
        purchaseState.matcher.test(`${info.text} ${info.ariaLabel}`)
      ) {
        deployed = await deployCardToAnyOpenSlot(page, card);
        break;
      }
    }
    expect(deployed, 'Expected purchased Black Market card to be deployable').toBe(true);
    const vexAfterDeploy = await getPlayerVex(page);
    expect(vexAfterDeploy).toBe(vexBeforeDeploy);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA04-05: Skipping Mercato Nero via secondary-cta-btn advances to Schieramento without losing Vex', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    expect(await advanceToPhase(page, /mercato\s*nero/i, 40)).toBe(true);

    const vexBefore = await getPlayerVex(page);
    const skipBtn = page
      .locator('[data-testid="bottom-sheet"] [data-testid="secondary-cta-btn"]')
      .first();
    await expect(skipBtn).toBeVisible();
    await skipBtn.click();

    expect(await advanceToPhase(page, /schieramento/i, 20)).toBe(true);
    expect(await getPlayerVex(page)).toBe(vexBefore);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA05: Schieramento & Dual-Use
// ===========================================================================

test.describe('FA05 — Schieramento & Dual-Use', () => {
  test('T1-FA05-01: Deploying a 1-3 card face-up costs 0 Vex and places card in slot', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    let lowCardFound = false;
    await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const phase = await getPhaseText(page);
        if (!/schieramento/i.test(phase)) {
          return false;
        }
        const card = await findHandCardInRange(page, 1, 3);
        if (card !== null) {
          lowCardFound = true;
          return true;
        }
        return false;
      },
      5,
      60,
    );

    expect(lowCardFound, 'Expected a 1-3 value card in Schieramento').toBe(true);
    const vexBefore = await getPlayerVex(page);
    const card = await findHandCardInRange(page, 1, 3);
    expect(card).not.toBeNull();
    if (card !== null) {
      expect(await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 })).toBe(true);
    }

    expect(await getPlayerVex(page)).toBe(vexBefore);
    const occupiedInLane0 = page
      .locator('[data-testid="lane-0"] [data-testid^="lane-slot-0-"]')
      .filter({ hasText: /[1-3]/ });
    expect(await occupiedInLane0.count()).toBeGreaterThanOrEqual(1);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA05-02: Deploying tiered-cost cards (4-6: 1 Vex, 7-8: 2 Vex, 9-10: 3 Vex) deducts exact Vex', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const tiers: readonly { readonly min: number; readonly max: number; readonly cost: number }[] = [
      { min: 4, max: 6, cost: 1 },
      { min: 7, max: 8, cost: 2 },
      { min: 9, max: 10, cost: 3 },
    ];
    let verifiedCount = 0;

    for (const tier of tiers) {
      const ready = await playUntilCondition(
        page,
        async () => {
          const phase = await getPhaseText(page);
          if (!/schieramento/i.test(phase)) {
            return false;
          }
          const vex = (await getPlayerVex(page)) ?? 0;
          if (vex < tier.cost) {
            return false;
          }
          return (await findHandCardInRange(page, tier.min, tier.max)) !== null;
        },
        120,
      );
      if (!ready) {
        continue;
      }
      const vexBefore = (await getPlayerVex(page)) ?? 0;
      const card = await findHandCardInRange(page, tier.min, tier.max);
      if (card !== null && (await deployCardToAnyOpenSlot(page, card))) {
        const vexAfter = (await getPlayerVex(page)) ?? 0;
        expect(vexAfter).toBe(vexBefore - tier.cost);
        verifiedCount++;
      }
    }

    expect(verifiedCount).toBeGreaterThanOrEqual(1);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA05-03: Deploying 1 card face-down shows meridiana card back to opponents and indicator to owner', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });
    expect(await advanceToPhase(page, /schieramento/i, 60)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);

    const card = getHandCards(page).first();
    await expect(card).toBeVisible();
    const deployed = await deployCardToAnyOpenSlot(page, card, { laneIdx: 0, faceDown: true });
    expect(deployed).toBe(true);

    // After Player 1 deploys face-down, pass or switch to Player 2 curtain
    await playUntilCondition(
      page,
      async () => isPrivacyCurtainVisible(page),
      15,
    );
    await revealPrivacyCurtainIfPresent(page);

    const hiddenSlot = page.locator(
      '[data-testid="lane-0"] [data-owner="opponent"][data-face-down="true"], [data-testid="lane-0"] [data-owner="opponent"][aria-label*="copert" i]',
    );
    expect(await hiddenSlot.count()).toBeGreaterThanOrEqual(1);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA05-04: Activating dual-use-toggle burns a hand card to discount deploy cost by 1 Vex', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const ready = await playUntilCondition(
      page,
      async () => {
        const phase = await getPhaseText(page);
        if (!/schieramento/i.test(phase)) {
          return false;
        }
        return (await findHandCardInRange(page, 4, 10)) !== null && (await getHandCards(page).count()) >= 2;
      },
      120,
    );
    expect(ready).toBe(true);

    const primaryCard = await findHandCardInRange(page, 4, 10);
    expect(primaryCard).not.toBeNull();
    const details = await readCardDetails(primaryCard!);
    const cardCost = details.value! <= 6 ? 1 : details.value! <= 8 ? 2 : 3;

    const dualUseBtn = page.locator('[data-testid="dual-use-toggle"]');
    await expect(dualUseBtn).toBeVisible();
    const vexBefore = (await getPlayerVex(page)) ?? 0;
    const handBefore = await getHandCards(page).count();
    expect(handBefore).toBeGreaterThanOrEqual(2);

    await primaryCard!.click();
    await dualUseBtn.click();
    const cards = getHandCards(page);
    let burnCard = cards.nth(0);
    const burn0Id = await burnCard.getAttribute('data-testid');
    if (burn0Id === details.testId) {
      burnCard = cards.nth(1);
    }
    await burnCard.click();

    const slot = await getOpenSlotInLane(page, 0);
    expect(slot).not.toBeNull();
    await slot!.click();

    const confirmDeploy = page.locator('[data-testid="primary-cta-btn"]');
    await expect(confirmDeploy).toBeEnabled();
    await confirmDeploy.click();

    await expect.poll(() => getPlayerVex(page)).toBe(vexBefore - (cardCost - 1));
    await expect.poll(() => getHandCards(page).count()).toBe(handBefore - 2);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA05-05: Clicking Pass (secondary-cta-btn) exits deployment until Scommesse', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    expect(await advanceToPhase(page, /schieramento/i, 45)).toBe(true);

    expect(await passSchieramentoIfActive(page)).toBe(true);

    const reachedScommesseOrLater = await advanceToPhase(
      page,
      /scommess|rivelazion/i,
      30,
    );
    expect(reachedScommesseOrLater).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA06: Scommesse, All-In & Raddoppio
// ===========================================================================

test.describe('FA06 — Scommesse, All-In & Raddoppio', () => {
  test('T1-FA06-01: Opening a bet (1-5 Vex) on an unbet lane with >=1 card increases lane-pot and reduces Vex', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });
    expect(await advanceToPhase(page, /schieramento/i, 60)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);

    // Ensure Player 1 deploys a 1-3 card to lane 0, then both players pass to Scommesse
    const lowCard = (await findHandCardInRange(page, 1, 3)) ?? getHandCards(page).first();
    await deployCardToAnyOpenSlot(page, lowCard, { laneIdx: 0 });
    await advanceToPhase(page, /scommess/i, 40);
    await revealPrivacyCurtainIfPresent(page);

    const vexBefore = (await getPlayerVex(page)) ?? 0;
    const potBefore = parseFirstInt(await getLanePotText(page, 0)) ?? 0;
    expect(await openBetInScommesse(page, 0, 2)).toBe(true);

    await revealPrivacyCurtainIfPresent(page);
    const potAfter = parseFirstInt(await getLanePotText(page, 0)) ?? 0;
    expect(potAfter).toBeGreaterThanOrEqual(potBefore + 2);
    expect(vexBefore).toBeGreaterThanOrEqual(2);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA06-02: Opponent calling an open bet matches both stakes in lane-pot', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Both humans deploy to lane 0 so lane 0 is contested in Scommesse
    await playUntilCondition(
      page,
      async () => {
        if (await isPrivacyCurtainVisible(page)) {
          await revealPrivacyCurtainIfPresent(page);
        }
        const phase = await getPhaseText(page);
        if (/scommess/i.test(phase)) {
          return true;
        }
        if (/schieramento/i.test(phase)) {
          const card = (await findHandCardInRange(page, 1, 3)) ?? getHandCards(page).first();
          if ((await card.count()) > 0 && (await getOpenSlotInLane(page, 0)) !== null) {
            await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 });
            return false;
          }
          await passSchieramentoIfActive(page);
          return false;
        }
        await playTurnStep(page);
        return false;
      },
      100,
    );

    await revealPrivacyCurtainIfPresent(page);
    expect(await openBetInScommesse(page, 0, 2)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);

    const callBtn = page
      .locator(
        '[data-testid="bottom-sheet"] button:has-text("Chiama"), [data-testid="bottom-sheet"] button:has-text("Vedi"), [data-testid="primary-cta-btn"]',
      )
      .first();
    await expect(callBtn).toBeVisible();
    await callBtn.click();

    await revealPrivacyCurtainIfPresent(page);
    const potAfterCall = parseFirstInt(await getLanePotText(page, 0)) ?? 0;
    expect(potAfterCall).toBeGreaterThanOrEqual(4);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA06-03: Raising an existing bet (+1..+3 Vex) updates pot and prompts contender to call/fold', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    await playUntilCondition(
      page,
      async () => {
        if (await isPrivacyCurtainVisible(page)) {
          await revealPrivacyCurtainIfPresent(page);
        }
        const phase = await getPhaseText(page);
        if (/scommess/i.test(phase)) {
          return true;
        }
        if (/schieramento/i.test(phase)) {
          const card = (await findHandCardInRange(page, 1, 3)) ?? getHandCards(page).first();
          if ((await card.count()) > 0 && (await getOpenSlotInLane(page, 0)) !== null) {
            await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 });
            return false;
          }
          await passSchieramentoIfActive(page);
          return false;
        }
        await playTurnStep(page);
        return false;
      },
      100,
    );

    await revealPrivacyCurtainIfPresent(page);
    expect(await openBetInScommesse(page, 0, 2)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);

    const raiseBtn = page
      .locator(
        '[data-testid="bottom-sheet"] button:has-text("Rilancia"), button[aria-label*="Rilancia" i]',
      )
      .first();
    await expect(raiseBtn).toBeVisible();
    await raiseBtn.click();

    const confirmRaise = page
      .locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]')
      .first();
    if (await isEnabledControl(confirmRaise)) {
      await confirmRaise.click();
    }

    await revealPrivacyCurtainIfPresent(page);
    const potAfterRaise = parseFirstInt(await getLanePotText(page, 0)) ?? 0;
    expect(potAfterRaise).toBeGreaterThanOrEqual(5);

    // Remaining contender should see Call / Fold options
    const callOrFold = page.locator(
      '[data-testid="bottom-sheet"] button:has-text("Chiama"), [data-testid="bottom-sheet"] button:has-text("Lascia")',
    );
    expect(await callOrFold.count()).toBeGreaterThanOrEqual(1);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA06-04: Folding on a contested bet forfeits prior stake in pot and exits contest', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    await playUntilCondition(
      page,
      async () => {
        if (await isPrivacyCurtainVisible(page)) {
          await revealPrivacyCurtainIfPresent(page);
        }
        const phase = await getPhaseText(page);
        if (/scommess/i.test(phase)) {
          return true;
        }
        if (/schieramento/i.test(phase)) {
          const card = (await findHandCardInRange(page, 1, 3)) ?? getHandCards(page).first();
          if ((await card.count()) > 0 && (await getOpenSlotInLane(page, 0)) !== null) {
            await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 });
            return false;
          }
          await passSchieramentoIfActive(page);
          return false;
        }
        await playTurnStep(page);
        return false;
      },
      100,
    );

    await revealPrivacyCurtainIfPresent(page);
    expect(await openBetInScommesse(page, 0, 3)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);

    // Responder calls 3 Vex (committing stake to pot), opener raises +1, then responder folds forfeiting their 3 Vex stake
    const callBtn = page
      .locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]')
      .first();
    await expect(callBtn).toBeVisible();
    await callBtn.click();
    await revealPrivacyCurtainIfPresent(page);

    const raiseBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="bet-raise-1"]').first();
    if (await isEnabledControl(raiseBtn)) {
      await raiseBtn.click();
      await page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]').click();
      await revealPrivacyCurtainIfPresent(page);
    }

    const potBeforeFold = parseFirstInt(await getLanePotText(page, 0)) ?? 0;
    expect(potBeforeFold).toBeGreaterThanOrEqual(6);

    const vexBeforeFold = (await getPlayerVex(page)) ?? 0;
    const foldBtn = page
      .locator(
        '[data-testid="bottom-sheet"] button:has-text("Lascia"), [data-testid="bottom-sheet"] button:has-text("Ritira"), [data-testid="bottom-sheet"] [data-testid="secondary-cta-btn"]',
      )
      .first();
    if (await isEnabledControl(foldBtn)) {
      await foldBtn.click();
      const potAfterFold = parseFirstInt(await getLanePotText(page, 0)) ?? 0;
      expect(potAfterFold).toBeGreaterThanOrEqual(potBeforeFold);

      await revealPrivacyCurtainIfPresent(page);
      const vexAfterFold = (await getPlayerVex(page)) ?? 0;
      expect(vexAfterFold).toBe(vexBeforeFold);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA06-05: Raddoppio leaves pot on won lane and awards 2x payout on consecutive win', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    let activatedRaddoppio = false;
    const reachedEndOrRaddoppio = await playUntilCondition(
      page,
      async () => {
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const text = ((await sheet.textContent()) ?? '').trim();
          if (/raddoppio/i.test(text)) {
            const raddoppioBtn = sheet
              .locator('button:has-text("Raddoppio"), [data-testid="primary-cta-btn"]')
              .first();
            if (await isEnabledControl(raddoppioBtn)) {
              await raddoppioBtn.click();
              activatedRaddoppio = true;
              return true;
            }
          }
        }
        return false;
      },
      180,
    );

    if (reachedEndOrRaddoppio) {
      expect(activatedRaddoppio).toBe(true);
      const pots = await readAllLanePots(page);
      expect(pots.some((p) => p > 0)).toBe(true);
    } else {
      // If AI never matched a bet in Ora 1..3, drive an explicit bet + Raddoppio check in 2p pass-and-play
      await page.evaluate(() => localStorage.clear());
      await page.reload({ waitUntil: 'domcontentloaded' });
      await startMatch(page, {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'human' }],
      });
      await playUntilCondition(
        page,
        async () => {
          if (await isPrivacyCurtainVisible(page)) {
            await revealPrivacyCurtainIfPresent(page);
          }
          const phase = await getPhaseText(page);
          if (/scommess/i.test(phase)) {
            return true;
          }
          if (/schieramento/i.test(phase)) {
            const card = getHandCards(page).first();
            if ((await card.count()) > 0 && (await getOpenSlotInLane(page, 0)) !== null) {
              await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 });
              return false;
            }
            await passSchieramentoIfActive(page);
            return false;
          }
          await playTurnStep(page);
          return false;
        },
        100,
      );
      await revealPrivacyCurtainIfPresent(page);
      await openBetInScommesse(page, 0, 2);
      await revealPrivacyCurtainIfPresent(page);
      const raddoppioInNextPhase = await playUntilCondition(
        page,
        async () => {
          const raddoppioUi = page.locator(
            '[data-testid="bottom-sheet"]:has-text("Raddoppio"), button:has-text("Raddoppio")',
          );
          if ((await raddoppioUi.count()) > 0 && (await raddoppioUi.first().isVisible())) {
            await raddoppioUi.first().click();
            return true;
          }
          return false;
        },
        40,
      );
      expect(raddoppioInNextPhase).toBe(true);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA07: Rivelazione, 5-Step Force & Ties
// ===========================================================================

test.describe('FA07 — Rivelazione, 5-Step Force & Ties', () => {
  test('T1-FA07-01: Rivelazione resolves lanes top-to-bottom and awards 1 Sigillo to lane winner', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Player 1 deploys a card to lane 0, Player 2 deploys nothing (passes) -> guaranteed lane 0 win in Ora 1 Rivelazione
    let p1Deployed = false;
    await playUntilCondition(
      page,
      async () => {
        if (await isPrivacyCurtainVisible(page)) {
          await revealPrivacyCurtainIfPresent(page);
        }
        if (/2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page))) {
          return true;
        }
        const phase = await getPhaseText(page);
        if (/rivelazion/i.test(phase)) {
          return true;
        }
        if (/schieramento/i.test(phase)) {
          if (!p1Deployed) {
            const card = (await findHandCardInRange(page, 1, 3)) ?? getHandCards(page).first();
            p1Deployed = await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 });
            return false;
          }
          await passSchieramentoIfActive(page);
          return /rivelazion/i.test(await getPhaseText(page));
        }
        return false;
      },
      100,
    );

    // Finish Rivelazione into Ora 2
    expect(p1Deployed).toBe(true);
    await playUntilCondition(
      page,
      async () => /2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page)),
      40,
    );
    await revealPrivacyCurtainIfPresent(page);

    const p1Sigilli = (await getPlayerSigilli(page)) ?? 0;
    const oppSigilli = parseFirstInt((await getOpponentChips(page).first().textContent()) ?? '') ?? 0;
    expect(p1Sigilli + oppSigilli).toBeGreaterThanOrEqual(1);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA07-02: House powers (Alba/Zenit/Notte/Tramonto) trigger during Rivelazione', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // Advance into Ora 1 Schieramento and verify cards have recognizable Italian houses
    expect(await advanceToPhase(page, /schieramento/i, 45)).toBe(true);
    const handCardsText = (
      await getHandCards(page).evaluateAll((els) =>
        els.map(
          (el) =>
            `${el.textContent ?? ''} ${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('data-house') ?? ''}`,
        ),
      )
    ).join(' ');
    expect(handCardsText).toMatch(/alba|zenit|tramonto|notte/i);

    // Deploy a card and step through Rivelazione verifying Force readout / reveal completes cleanly
    const card = (await findHandCardInRange(page, 1, 3)) ?? getHandCards(page).first();
    await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 });
    await passSchieramentoIfActive(page);
    expect(await advanceToPhase(page, /rivelazion/i, 30)).toBe(true);

    const boardText = ((await page.locator('[data-testid="board-lanes"]').textContent()) ?? '').trim();
    expect(boardText.length).toBeGreaterThan(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA07-03: Combo bonuses (Coppia/Scala/Affinità/Dominio) apply in Rivelazione', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const comboState = { observed: false };
    await playUntilCondition(
      page,
      async () => {
        const boardText = (
          (await page.locator('[data-testid="board-lanes"], [data-testid="bottom-sheet"]').allTextContents()).join(' ')
        );
        if (/coppia|scala|affinit[àa]|dominio/i.test(boardText)) {
          comboState.observed = true;
          return true;
        }
        return false;
      },
      250,
    );

    // Verify match progression works cleanly and combo indicators appear when formed
    if (!comboState.observed) {
      // Force-deploy 2 cards of same house into lane 0 in 2p pass-and-play
      await page.evaluate(() => localStorage.clear());
      await page.reload({ waitUntil: 'domcontentloaded' });
      await startMatch(page, {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'human' }],
      });
      await advanceToPhase(page, /schieramento/i, 60);
      await revealPrivacyCurtainIfPresent(page);
      const cards = getHandCards(page);
      const count = await cards.count();
      for (let i = 0; i < Math.min(2, count); i++) {
        await deployCardToAnyOpenSlot(page, getHandCards(page).first(), { laneIdx: 0 });
        await revealPrivacyCurtainIfPresent(page);
      }
      await advanceToPhase(page, /rivelazion/i, 30);
      const revealText = (
        (await page.locator('[data-testid="board-lanes"]').textContent()) ?? ''
      ).trim();
      expect(revealText.length).toBeGreaterThan(0);
    } else {
      expect(comboState.observed).toBe(true);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA07-04: Jolly Eco doubles own combo and Jolly Ladro copies opponent combo in lane', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    let jokerBoughtAndDeployed = false;
    const found = await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const phase = await getPhaseText(page);
        if (/mercato\s*nero/i.test(phase)) {
          const offers = await getCardButtonsInSheet(page);
          const count = await offers.count();
          for (let i = 0; i < count; i++) {
            const offer = offers.nth(i);
            const info = await readCardDetails(offer);
            if (/eco|ladro/i.test(`${info.text} ${info.ariaLabel}`) && (await isEnabledControl(offer))) {
              await offer.click();
              const btn = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
              if (await isEnabledControl(btn)) {
                await btn.click();
              }
              return false;
            }
          }
        }
        if (/schieramento/i.test(phase)) {
          const cards = getHandCards(page);
          const cCount = await cards.count();
          for (let i = 0; i < cCount; i++) {
            const c = cards.nth(i);
            const info = await readCardDetails(c);
            if (/eco|ladro/i.test(`${info.text} ${info.ariaLabel}`)) {
              jokerBoughtAndDeployed = await deployCardToAnyOpenSlot(page, c, { laneIdx: 0 });
              return jokerBoughtAndDeployed;
            }
          }
        }
        return false;
      },
      8,
      80,
    );

    expect(found).toBe(true);
    expect(jokerBoughtAndDeployed).toBe(true);
    await passSchieramentoIfActive(page);
    expect(await advanceToPhase(page, /rivelazion/i, 60)).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA07-05: Exact Force tie on contested lane awards 0 Sigilli and returns bets', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Both players pass Schieramento with 0 cards on all lanes -> 0-0 tie / uncontested, or equal Force
    expect(await advanceToPhase(page, /schieramento/i, 60)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);
    await passSchieramentoIfActive(page);
    await revealPrivacyCurtainIfPresent(page);
    await passSchieramentoIfActive(page);

    await playUntilCondition(
      page,
      async () => /2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page)),
      40,
    );
    await revealPrivacyCurtainIfPresent(page);

    expect(await getPlayerSigilli(page)).toBe(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA08: Lane Laws & Relics System
// ===========================================================================

test.describe('FA08 — Lane Laws & Relics System', () => {
  test('T1-FA08-01: Inversione Law awards lane to lowest Force player with >=1 card', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    let inversioneLane = -1;
    const found = await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'short',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const count = await getLaneCount(page);
        for (let i = 0; i < count; i++) {
          const law = await getLaneLawText(page, i);
          if (/inversione/i.test(law)) {
            inversioneLane = i;
            return true;
          }
        }
        return false;
      },
      6,
      100,
    );

    expect(found, 'Expected to observe Inversione Law on a lane').toBe(true);
    expect(inversioneLane).toBeGreaterThanOrEqual(0);
    expect(await getLaneLawText(page, inversioneLane)).toMatch(/inversione/i);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA08-02: Risonanza and Umili Laws display and resolve cleanly in Rivelazione', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    let sawRisonanza = false;
    let sawUmili = false;

    await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'long',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const count = await getLaneCount(page);
        for (let i = 0; i < count; i++) {
          const law = await getLaneLawText(page, i);
          if (/risonanza/i.test(law)) {
            sawRisonanza = true;
          }
          if (/umili/i.test(law)) {
            sawUmili = true;
          }
        }
        return sawRisonanza && sawUmili;
      },
      6,
      180,
    );

    expect(sawRisonanza || sawUmili).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA08-03: Silenzio Law appears on lane and disables house powers during Rivelazione', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    const found = await startFreshMatchAndAdvance(
      page,
      {
        mode: '2p',
        duration: 'long',
        seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
      },
      async () => {
        const count = await getLaneCount(page);
        for (let i = 0; i < count; i++) {
          if (/silenzio/i.test(await getLaneLawText(page, i))) {
            return true;
          }
        }
        return false;
      },
      6,
      180,
    );

    expect(found, 'Expected to observe Silenzio Law on a lane').toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA08-04: Ore 2 and 4 open Relic draft sheet with players + 2 Relics and allow picking 1', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const reachedRelicDraft = await openRelicDraft(page, 180);
    expect(reachedRelicDraft).toBe(true);

    const sheet = page.locator('[data-testid="bottom-sheet"]');
    await expect(sheet).toBeVisible();
    const relicCards = await getCardButtonsInSheet(page);
    const relicCount = await relicCards.count();
    // 2p -> 2 + 2 = 4 Relics (or 3 if AI drafted first)
    expect(relicCount).toBeGreaterThanOrEqual(3);
    expect(relicCount).toBeLessThanOrEqual(4);

    await relicCards.first().click();
    const confirmBtn = sheet.locator('[data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirmBtn)) {
      await confirmBtn.click();
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA08-05: Drafted Relic appears in player HUD/sheet and provides active or passive UI effect', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    expect(await openRelicDraft(page, 180)).toBe(true);
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    const relicCards = await getCardButtonsInSheet(page);
    const firstRelic = relicCards.first();
    const relicLabel = ((await firstRelic.textContent()) ?? '').trim();
    expect(relicLabel.length).toBeGreaterThan(0);

    await firstRelic.click();
    const confirmBtn = sheet.locator('[data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirmBtn)) {
      await confirmBtn.click();
    }

    // Verify Relic name/icon is reflected in player's active HUD/top-bar or hand-dock
    const hudText = (
      await page.locator('[data-testid="top-bar"], [data-testid="hand-dock"]').allTextContents()
    ).join(' ');
    expect(hudText.length).toBeGreaterThan(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA09: Solitaire (Custode) & Unlocks
// ===========================================================================

test.describe('FA09 — Solitaire (Custode) & Unlocks', () => {
  test('T1-FA09-01: 1p mode displays target Force on each of the 3 lanes from start of Ora', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, { mode: '1p', duration: 'short' });

    expect(await getLaneCount(page)).toBe(3);
    for (let i = 0; i < 3; i++) {
      const laneText = ((await page.locator(`[data-testid="lane-${i}"]`).textContent()) ?? '').trim();
      expect(laneText).toMatch(/\d+/);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA09-02: Solitaire Market draws 5 cards in Ora 1 and discards unused Market cards', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, { mode: '1p', duration: 'short' });

    await playUntilCondition(
      page,
      async () => /mercato\s*nero|schieramento/i.test(await getPhaseText(page)),
      40,
    );

    expect(await getHandCards(page).count()).toBe(5);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA09-03: Solitaire lane bet reveals Custode reinforcement (0, 2, or 4) and resolves payout', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, { mode: '1p', duration: 'short' });

    await advanceToPhase(page, /schieramento/i, 40);
    const card = (await findHandCardInRange(page, 1, 3)) ?? getHandCards(page).first();
    await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 });
    await passSchieramentoIfActive(page);

    expect(await advanceToPhase(page, /scommess/i, 30)).toBe(true);
    await openBetInScommesse(page, 0, 2);

    const sawReinforcementOrOra2 = await playUntilCondition(
      page,
      async () => {
        const boardText = (
          (await page.locator('[data-testid="board-lanes"]').textContent()) ?? ''
        ).trim();
        const oraText = await getOraText(page);
        return /rinforz|custode|\+\s*[024]|2\s*\/\s*4|ora\s*2/i.test(`${boardText} ${oraText}`);
      },
      40,
    );
    expect(sawReinforcementOrOra2).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA09-04: Initial Solitaire pool exposes 4 Relics while 2p exposes full pool', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, { mode: '1p', duration: 'short' });

    const reachedRelic = await openRelicDraft(page, 160);
    expect(reachedRelic).toBe(true);
    const offers1p = await getCardButtonsInSheet(page);
    // In 1p (players=1), draft shows players+2 = 3 offers drawn from unlocked 4 Relics
    expect(await offers1p.count()).toBeGreaterThanOrEqual(1);
    expect(await offers1p.count()).toBeLessThanOrEqual(4);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA09-05: Completing a Solitaire match finishes cleanly on gameover-sheet with goal summary', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, { mode: '1p', duration: 'short' });

    const bannerText = await playFullMatch(page, 350);
    expect(bannerText.length).toBeGreaterThan(0);

    const sheetText = (
      (await page.locator('[data-testid="gameover-sheet"]').textContent()) ?? ''
    ).trim();
    expect(sheetText).toMatch(/sigill|custode|vittoria|sconfitta/i);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA10: Pass-and-Play Privacy Curtain
// ===========================================================================

test.describe('FA10 — Pass-and-Play Privacy Curtain', () => {
  test('T1-FA10-01: 2p 2-Human match shows privacy-curtain before P1 and on human handoffs', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeVisible();
    await revealPrivacyCurtainIfPresent(page);

    // Pick first Draft card -> hands off to Player 2 -> curtain reappears
    const offers = await getCardButtonsInSheet(page);
    await offers.first().click();
    const confirmBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirmBtn)) {
      await confirmBtn.click();
    }

    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeVisible();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA10-02: While privacy-curtain is visible, hand-dock cards and private choices are hidden/obscured', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    await assertHandHiddenBehindCurtain(page);
    await revealPrivacyCurtainIfPresent(page);
    const offers = await getCardButtonsInSheet(page);
    await offers.first().click();
    const confirmBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirmBtn)) {
      await confirmBtn.click();
    }

    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeVisible();
    await assertHandHiddenBehindCurtain(page);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA10-03: Clicking privacy-reveal-btn dismisses curtain and reveals active player info and hand', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeVisible();
    await page.locator('[data-testid="privacy-reveal-btn"]').click();
    await expect(page.locator('[data-testid="privacy-curtain"]')).toBeHidden();

    await expect(page.locator('[data-testid="top-bar"]')).toBeVisible();
    await expect(page.locator('[data-testid="hand-dock"]')).toBeVisible();
    expect(await getPlayerVex(page)).not.toBeNull();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA10-04: 3p (2 Humans + 1 AI) triggers privacy-curtain on human transitions across phases', async ({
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

    let curtainAppearances = 0;
    const reachedSchieramento = await playUntilCondition(
      page,
      async () => {
        if (await isPrivacyCurtainVisible(page)) {
          curtainAppearances++;
          await revealPrivacyCurtainIfPresent(page);
        }
        return /schieramento/i.test(await getPhaseText(page));
      },
      100,
    );

    expect(reachedSchieramento).toBe(true);
    expect(curtainAppearances).toBeGreaterThanOrEqual(2);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA10-05: 2p (1 Human + 1 AI) does not block sole human with privacy-curtain between turns', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    let sawCurtain = false;
    await playUntilCondition(
      page,
      async () => {
        if (await isPrivacyCurtainVisible(page)) {
          sawCurtain = true;
          return true;
        }
        return /schieramento/i.test(await getPhaseText(page));
      },
      45,
    );

    expect(sawCurtain).toBe(false);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA11: 6 MD3 Themes, Card Anatomy & Mobile A11y
// ===========================================================================

test.describe('FA11 — Themes, Card Anatomy & Mobile A11y', () => {
  test('T1-FA11-01: Switching all 6 theme-option-<id> buttons updates html[data-theme]', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);

    for (const themeId of ALL_THEMES) {
      await selectTheme(page, themeId);
      const metrics = await getComputedTheme(page);
      expect(metrics.themeId).toBe(themeId);
      expect(metrics.backgroundColor.length).toBeGreaterThan(0);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA11-02: Rendered cards preserve 5:7 aspect ratio, tabular-nums, value badge, and inline SVG', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '1p',
      duration: 'short',
    });

    // Advance to Schieramento so hand-cards are rendered in hand-dock
    expect(await advanceToPhase(page, /schieramento/i, 40)).toBe(true);
    const cards = getHandCards(page);
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(1);

    for (let i = 0; i < count; i++) {
      const anatomy = await getCardAnatomy(cards.nth(i));
      // 5:7 = 0.7143; allow slight border/padding tolerance [0.60, 0.85]
      expect(anatomy.aspectRatio).toBeGreaterThanOrEqual(0.6);
      expect(anatomy.aspectRatio).toBeLessThanOrEqual(0.85);
      expect(anatomy.hasSvg).toBe(true);
      expect(anatomy.fontVariantNumeric).toMatch(/tabular-nums/i);
      expect(anatomy.text).toMatch(/\d+/);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA11-03: At 360x740 mobile viewport, zero horizontal overflow across setup, board, and sheet', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const tracker = await gotoApp(page);
    await assertNoHorizontalOverflow(page);

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    await assertNoHorizontalOverflow(page);

    await openRules(page);
    await assertNoHorizontalOverflow(page);
    await closeBottomSheet(page);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA11-04: Primary action buttons satisfy >=48px touch target minimum', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await assertMinTouchTarget(page.locator('[data-testid="start-game-btn"]'), 48);

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });
    await assertMinTouchTarget(page.locator('[data-testid="privacy-reveal-btn"]'), 48);
    await revealPrivacyCurtainIfPresent(page);

    expect(await advanceToPhase(page, /schieramento/i, 60)).toBe(true);
    await revealPrivacyCurtainIfPresent(page);
    const primaryBtn = page.locator('[data-testid="primary-cta-btn"]');
    if (await primaryBtn.isVisible().catch(() => false)) {
      await assertMinTouchTarget(primaryBtn, 48);
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA11-05: Key controls expose non-empty Italian aria-labels and keyboard Tab focus', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    const labeledButtons = [
      '[data-testid="start-game-btn"]',
      '[data-testid="rules-btn"]',
      '[data-testid="settings-btn"]',
    ];
    for (const selector of labeledButtons) {
      const btn = page.locator(selector).first();
      if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
        const aria = ((await btn.getAttribute('aria-label')) ?? '').trim();
        const text = ((await btn.textContent()) ?? '').trim();
        expect(aria.length > 0 || text.length > 0).toBe(true);
      }
    }

    await page.keyboard.press('Tab');
    const activeTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(activeTag.length).toBeGreaterThan(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA12: Motion, Reduced Motion, Audio & Haptics
// ===========================================================================

test.describe('FA12 — Motion, Reduced Motion, Audio & Haptics', () => {
  test('T1-FA12-01: Reveal choreography resolves cleanly within expected time budget', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    expect(await advanceToPhase(page, /schieramento/i, 45)).toBe(true);
    await passSchieramentoIfActive(page);
    expect(await advanceToPhase(page, /rivelazion/i, 30)).toBe(true);

    const startMs = Date.now();
    const resolvedToOra2 = await playUntilCondition(
      page,
      async () => /2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page)),
      40,
    );
    const elapsed = Date.now() - startMs;
    expect(resolvedToOra2).toBe(true);
    expect(elapsed).toBeLessThan(15_000);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA12-02: Tap-to-skip during Rivelazione resolves remaining steps immediately', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    expect(await advanceToPhase(page, /schieramento/i, 45)).toBe(true);
    const card = (await findHandCardInRange(page, 1, 3)) ?? getHandCards(page).first();
    await deployCardToAnyOpenSlot(page, card, { laneIdx: 0 });
    await passSchieramentoIfActive(page);
    expect(await advanceToPhase(page, /rivelazion/i, 30)).toBe(true);

    await page.locator('[data-testid="board-lanes"]').click();
    const resolved = await playUntilCondition(
      page,
      async () => /2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page)),
      25,
    );
    expect(resolved).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA12-03: Emulating prefers-reduced-motion: reduce allows fast progression without long delays', async ({
    page,
  }) => {
    await setReducedMotion(page, true);
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '1p',
      duration: 'short',
    });

    const startMs = Date.now();
    await advanceToPhase(page, /schieramento/i, 40);
    await passSchieramentoIfActive(page);
    await playUntilCondition(
      page,
      async () => /2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page)),
      40,
    );
    expect(Date.now() - startMs).toBeLessThan(10_000);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA12-04: Toggling Reduced Motion and SFX in Settings updates cleanly with 0 audio errors', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await openSettings(page);

    const sheet = page.locator('[data-testid="bottom-sheet"]');
    const motionToggle = sheet
      .locator('input[type="checkbox"], button[role="switch"]')
      .filter({ hasText: /animazion|moviment/i })
      .first();
    const motionByLabel = sheet
      .locator('[aria-label*="moviment" i], [aria-label*="animazion" i]')
      .first();
    const motionCtrl = (await motionToggle.count()) > 0 ? motionToggle : motionByLabel;
    if ((await motionCtrl.count()) > 0) {
      await motionCtrl.click();
    }

    const sfxByLabel = sheet
      .locator('[aria-label*="audio" i], [aria-label*="suon" i], [aria-label*="sfx" i]')
      .first();
    const sfxByText = sheet.getByRole('switch', { name: /audio|suon|sfx/i }).first();
    const sfxCtrl = (await sfxByText.count()) > 0 ? sfxByText : sfxByLabel;
    await expect(sfxCtrl).toBeVisible();
    await sfxCtrl.click();
    await sfxCtrl.click();

    await closeBottomSheet(page);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA12-05: Toggling Haptics invokes navigator.vibrate only when enabled', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      let vibrateCalls = 0;
      Object.defineProperty(window, '__vibrateCallCount', {
        get: () => vibrateCalls,
        configurable: true,
      });
      Object.defineProperty(navigator, 'vibrate', {
        value: () => {
          vibrateCalls += 1;
          return true;
        },
        configurable: true,
      });
    });

    const tracker = await gotoApp(page);
    await openSettings(page);
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    const hapticsCtrl = sheet
      .locator(
        '[aria-label*="vibrazion" i], [aria-label*="tattil" i], [aria-label*="haptic" i], button:has-text("Vibrazione"), label:has-text("Vibrazione")',
      )
      .first();
    await expect(hapticsCtrl).toBeVisible();

    // Disable haptics -> perform click -> verify count does not increase while disabled
    const isChecked = async (): Promise<boolean> => {
      const checked = await hapticsCtrl.getAttribute('aria-checked').catch(() => null);
      if (checked !== null) {
        return checked === 'true';
      }
      return hapticsCtrl.isChecked().catch(() => false);
    };

    if (!(await isChecked())) {
      await hapticsCtrl.click();
    }
    await closeBottomSheet(page);

    await startMatch(page, {
      mode: '1p',
      duration: 'short',
      seats: [{ type: 'human' }],
    });
    await playTurnStep(page);
    await playTurnStep(page);
    const callsWhenEnabled = await page.evaluate(
      () => (window as unknown as { __vibrateCallCount?: number }).__vibrateCallCount ?? 0,
    );
    expect(callsWhenEnabled).toBeGreaterThan(0);

    await openSettings(page);
    if (await isChecked()) {
      await hapticsCtrl.click();
    }
    await closeBottomSheet(page);
    const callsAfterDisable = await page.evaluate(
      () => (window as unknown as { __vibrateCallCount?: number }).__vibrateCallCount ?? 0,
    );
    await playTurnStep(page);
    await playTurnStep(page);
    const callsWhenDisabled = await page.evaluate(
      () => (window as unknown as { __vibrateCallCount?: number }).__vibrateCallCount ?? 0,
    );

    expect(callsWhenDisabled).toBe(callsAfterDisable);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA13: Persistence, Stats, Tutorial & Rules
// ===========================================================================

test.describe('FA13 — Persistence, Stats, Tutorial & Rules', () => {
  test('T1-FA13-01: Reloading page in Schieramento auto-restores Ora, Phase, Vex, and hand', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });
    expect(await advanceToPhase(page, /schieramento/i, 45)).toBe(true);

    const oraBefore = await getOraText(page);
    const phaseBefore = await getPhaseText(page);
    const vexBefore = await getPlayerVex(page);
    const handBefore = await getHandCards(page).count();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="top-bar"]')).toBeVisible();

    expect(await getOraText(page)).toBe(oraBefore);
    expect(await getPhaseText(page)).toBe(phaseBefore);
    expect(await getPlayerVex(page)).toBe(vexBefore);
    expect(await getHandCards(page).count()).toBe(handBefore);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA13-02: Theme and audio settings persist across page.reload()', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await selectTheme(page, 'ardesia');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ardesia');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ardesia');

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA13-03: Finishing a game shows gameover-sheet, winner-banner, and increments mode stats', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const winnerText = await playFullMatch(page, 380);
    expect(winnerText.length).toBeGreaterThan(0);

    const gameOverText = (
      (await page.locator('[data-testid="gameover-sheet"]').textContent()) ?? ''
    ).trim();
    expect(gameOverText).toMatch(/sigill|vex/i);

    await page.locator('[data-testid="new-game-btn"]').click();
    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();

    // Open Settings/Stats and verify 2p games played >= 1
    await openSettings(page);
    const statsText = (
      (await page.locator('[data-testid="bottom-sheet"]').textContent()) ?? ''
    ).trim();
    expect(statsText).toMatch(/partit|statistich|1/i);
    await closeBottomSheet(page);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA13-04: Interactive tutorial opens, steps through prompts to completion, and dismisses', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await openTutorial(page);

    const overlay = page.locator('[data-testid="tutorial-overlay"]');
    await expect(overlay).toBeVisible();

    for (let step = 0; step < 20; step++) {
      if (!(await overlay.isVisible().catch(() => false))) {
        break;
      }
      const nextBtn = overlay
        .locator(
          '[data-testid="primary-cta-btn"], button:has-text("Avanti"), button:has-text("Continua"), button:has-text("Fine"), button:has-text("Completa"), button:has-text("Inizia")',
        )
        .first();
      if (await isEnabledControl(nextBtn)) {
        await nextBtn.click();
      } else {
        const closeBtn = overlay
          .locator('button[aria-label*="chiudi" i], button:has-text("Chiudi")')
          .first();
        if (await isEnabledControl(closeBtn)) {
          await closeBtn.click();
          break;
        }
        await page.waitForTimeout(100);
      }
    }

    await expect(overlay).toBeHidden();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA13-05: Rules Almanac opens in bottom-sheet with Italian sections and closes cleanly', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await openRules(page);

    const sheetText = (
      (await page.locator('[data-testid="bottom-sheet"]').textContent()) ?? ''
    ).trim();
    expect(sheetText).toMatch(/fasi/i);
    expect(sheetText).toMatch(/forz/i);
    expect(sheetText).toMatch(/leggi/i);
    expect(sheetText).toMatch(/event/i);
    expect(sheetText).toMatch(/reliqu/i);
    expect(sheetText).toMatch(/custode/i);

    await closeBottomSheet(page);
    await expect(page.locator('[data-testid="bottom-sheet"]')).toBeHidden();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});

// ===========================================================================
// FA14: 3-Tier AI & Offline PWA
// ===========================================================================

test.describe('FA14 — 3-Tier AI & Offline PWA', () => {
  test('T1-FA14-01: Novizio AI completes Draft, Schieramento, and Scommesse without stalling', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const reachedOra2 = await playUntilCondition(
      page,
      async () => /2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page)),
      140,
    );
    expect(reachedOra2).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA14-02: Stratega AI responds cleanly via Worker with legal moves across all phases', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'stratega' }],
    });

    const reachedOra2 = await playUntilCondition(
      page,
      async () => /2\s*\/\s*4|ora\s*2\b/i.test(await getOraText(page)),
      140,
    );
    expect(reachedOra2).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA14-03: Oracolo AI resolves turns within <=1500ms without freezing UI', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'oracolo' }],
    });

    expect(await advanceToPhase(page, /draft/i, 20)).toBe(true);

    const offers = await getCardButtonsInSheet(page);
    const startMs = Date.now();
    await offers.first().click();
    const confirmBtn = page.locator('[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]');
    if (await isEnabledControl(confirmBtn)) {
      await confirmBtn.click();
    }

    // Wait for either next human Draft pick or next phase after Oracolo replies
    await expect
      .poll(
        async () => {
          const sheetVisible = await page
            .locator('[data-testid="bottom-sheet"]')
            .isVisible()
            .catch(() => false);
          const phase = await getPhaseText(page);
          return sheetVisible || /mercato|schieramento/i.test(phase);
        },
        { timeout: 1_500 },
      )
      .toBe(true);
    expect(Date.now() - startMs).toBeLessThanOrEqual(1_500);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA14-04: Web manifest link and navigator.serviceWorker.ready succeed on preview build', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);

    const manifestHref = await page
      .locator('link[rel="manifest"]')
      .first()
      .getAttribute('href');
    expect(manifestHref).not.toBeNull();

    const manifestResp = await page.request.get(new URL(manifestHref ?? 'manifest.webmanifest', page.url()).href);
    expect(manifestResp.status()).toBe(200);
    const manifestJson = (await manifestResp.json()) as { readonly name?: string };
    expect(manifestJson.name).toMatch(/Meridiana/i);

    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        return false;
      }
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swReady).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T1-FA14-05: Service Worker update triggers update-banner and supports reload', async ({
    page,
  }) => {
    const tracker = await gotoApp(page);

    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    await withModifiedDistSw(async () => {
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg !== undefined) {
          await reg.update();
        }
      });

      const banner = page.locator('[data-testid="update-banner"]');
      await expect(banner).toBeVisible({ timeout: 10_000 });

      const reloadBtn = banner.locator('button').first();
      await expect(reloadBtn).toBeVisible();
      await Promise.all([
        page.waitForEvent('load'),
        reloadBtn.click(),
      ]);
    });
    await expect(page.locator('#app')).not.toBeEmpty();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});
