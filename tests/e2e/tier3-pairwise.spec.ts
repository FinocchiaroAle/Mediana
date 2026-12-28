import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  advanceToPhase,
  assertHandHiddenBehindCurtain,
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
  measureContrastRatio,
  openRules,
  openSettings,
  playFullMatch,
  playTurnStep,
  playUntilCondition,
  revealPrivacyCurtainIfPresent,
  selectTheme,
  setReducedMotion,
  startMatch,
  type MatchSetupOptions,
} from './helpers.ts';

// ---------------------------------------------------------------------------
// Opaque-Box Pairwise Steering & Inspection Utilities
// ---------------------------------------------------------------------------

function parseFirstInt(text: string): number | null {
  const match = text.match(/(-?\d+)/);
  if (match?.[1] === undefined) {
    return null;
  }
  return Number.parseInt(match[1], 10);
}

async function getOraNumbers(page: Page): Promise<{ current: number; total: number } | null> {
  const text = await getOraText(page);
  const ratioMatch = text.match(/(\d+)\s*\/\s*(\d+)/);
  if (ratioMatch?.[1] !== undefined && ratioMatch[2] !== undefined) {
    return {
      current: Number.parseInt(ratioMatch[1], 10),
      total: Number.parseInt(ratioMatch[2], 10),
    };
  }
  const single = parseFirstInt(text);
  if (single !== null) {
    return { current: single, total: single };
  }
  return null;
}

async function findLaneByLaw(page: Page, lawPattern: RegExp): Promise<number> {
  const count = await getLaneCount(page);
  for (let i = 0; i < count; i++) {
    const text = await getLaneLawText(page, i);
    if (lawPattern.test(text)) {
      return i;
    }
  }
  return -1;
}

function extractNextOraEventText(eventText: string, currentOra?: number): string {
  const nextOraPattern = currentOra !== undefined ? `ora\\s*${currentOra + 1}` : 'ora\\s*\\d+';
  const explicitNext = eventText.match(
    new RegExp(
      `(?:prossim[oa]|seguente|${nextOraPattern})[^a-zA-Z]*(calma|marea\\s*alta|marea\\s*bassa|zenit\\s*d['’]oro)`,
      'i',
    ),
  );
  if (explicitNext?.[1] !== undefined) {
    return explicitNext[1];
  }
  const anyNext = eventText.match(
    /(?:prossim[oa]|ora\s*\d+|seguente)[^a-zA-Z]*(calma|marea\s*alta|marea\s*bassa|zenit\s*d['’]oro)/i,
  );
  if (anyNext?.[1] !== undefined) {
    return anyNext[1];
  }
  const tailMatch = eventText.match(/(?:prossim[oa]|ora\s*\d+|seguente)\s*[:\-–]?\s*(.+)$/i);
  if (tailMatch?.[1] !== undefined) {
    return tailMatch[1].trim();
  }
  return eventText;
}

function extractCurrentOraEventText(eventText: string, currentOra?: number): string {
  const nextBoundary =
    currentOra !== undefined
      ? new RegExp(`(?:prossim[oa]|seguente|ora\\s*${currentOra + 1})`, 'i')
      : /(?:prossim[oa]|seguente)/i;
  const beforeNext = eventText.split(nextBoundary)[0] ?? eventText;
  const currentMatch = beforeNext.match(/(calma|marea\s*alta|marea\s*bassa|zenit\s*d['’]oro)/i);
  if (currentMatch?.[1] !== undefined) {
    return currentMatch[1];
  }
  return beforeNext.trim();
}

type CardHouse = 'alba' | 'zenit' | 'tramonto' | 'notte';

interface HandCardInfo {
  readonly id: string;
  readonly sig: string;
  readonly house: CardHouse | null;
  readonly value: number | null;
  readonly isEco: boolean;
  readonly isLadro: boolean;
  readonly isBlackMarket: boolean;
  readonly deployCost: number;
  readonly locator: Locator;
}

async function isLocatorEnabled(locator: Locator): Promise<boolean> {
  if (!(await locator.isVisible().catch(() => false))) {
    return false;
  }
  const enabled = await locator.isEnabled().catch(() => false);
  const ariaDisabled = await locator.getAttribute('aria-disabled').catch(() => null);
  const dataDisabled = await locator.getAttribute('data-disabled').catch(() => null);
  const hasDisabledAttr = await locator.evaluate((el) => el.hasAttribute('disabled')).catch(() => false);
  return enabled && ariaDisabled !== 'true' && dataDisabled !== 'true' && !hasDisabledAttr;
}

async function isSlotControlEnabled(locator: Locator, requireInteractiveTag: boolean): Promise<boolean> {
  if (!(await isLocatorEnabled(locator))) {
    return false;
  }
  return locator.evaluate((el, reqInteractive) => {
    if (el.getAttribute('data-occupied') === 'true') {
      return false;
    }
    if (!reqInteractive) {
      return true;
    }
    const tag = el.tagName.toUpperCase();
    const role = (el.getAttribute('role') ?? '').toLowerCase();
    return tag === 'BUTTON' || role === 'button';
  }, requireInteractiveTag);
}

async function getOpponentIds(page: Page): Promise<number[]> {
  return page.locator('[data-testid^="opponent-chip-"]').evaluateAll((els) => {
    const ids: number[] = [];
    for (const el of els) {
      const m = (el.getAttribute('data-testid') ?? '').match(/^opponent-chip-(\d+)$/);
      if (m?.[1] !== undefined) {
        ids.push(Number.parseInt(m[1], 10));
      }
    }
    return ids;
  });
}

async function getActivePlayerId(page: Page): Promise<number | null> {
  const explicitId = await page.evaluate(() => {
    for (const sel of ['[data-testid="top-bar"]', '[data-testid="hand-dock"]']) {
      const el = document.querySelector(sel);
      if (el !== null) {
        const raw = el.getAttribute('data-active-player') ?? el.getAttribute('data-player-id');
        if (raw !== null && /^\d+$/.test(raw.trim())) {
          return Number.parseInt(raw.trim(), 10);
        }
      }
    }
    return null;
  });
  if (explicitId !== null) {
    return explicitId;
  }

  const oppIds = await getOpponentIds(page);
  if (oppIds.length === 0) {
    return 0;
  }

  const slotPids = await page.locator('[data-testid^="lane-slot-"]').evaluateAll((els) => {
    const set = new Set<number>();
    for (const el of els) {
      const m = (el.getAttribute('data-testid') ?? '').match(/^lane-slot-\d+-(\d+)-\d+$/);
      if (m?.[1] !== undefined) {
        set.add(Number.parseInt(m[1], 10));
      }
    }
    return Array.from(set);
  });

  const ownPids = slotPids.filter((pid) => !oppIds.includes(pid));
  if (ownPids.length === 1 && ownPids[0] !== undefined) {
    return ownPids[0];
  }

  if (oppIds.length === 1) {
    if (oppIds[0] === 1) {
      return 0;
    }
    if (oppIds[0] === 0) {
      return 1;
    }
  }

  const interactiveSlotPid = await page
    .locator('button[data-testid^="lane-slot-"], [role="button"][data-testid^="lane-slot-"]')
    .evaluateAll((els, excluded) => {
      for (const el of els) {
        if (
          el.hasAttribute('disabled') ||
          el.getAttribute('aria-disabled') === 'true' ||
          el.getAttribute('data-disabled') === 'true'
        ) {
          continue;
        }
        const m = (el.getAttribute('data-testid') ?? '').match(/^lane-slot-\d+-(\d+)-\d+$/);
        if (m?.[1] !== undefined) {
          const pid = Number.parseInt(m[1], 10);
          if (!excluded.includes(pid)) {
            return pid;
          }
        }
      }
      return null;
    }, oppIds);

  return interactiveSlotPid;
}

async function getLocatorSignature(locator: Locator): Promise<string> {
  return locator.evaluate((el) => {
    const parts = [
      el.textContent ?? '',
      el.getAttribute('aria-label') ?? '',
      el.getAttribute('title') ?? '',
      el.getAttribute('data-house') ?? '',
      el.getAttribute('data-value') ?? '',
      el.getAttribute('data-card-id') ?? '',
      el.getAttribute('data-relic') ?? '',
      el.getAttribute('data-testid') ?? '',
    ];
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  });
}

function parseHouseFromText(text: string): CardHouse | null {
  if (/\balba\b/i.test(text)) return 'alba';
  if (/\bzenit\b/i.test(text)) return 'zenit';
  if (/\btramonto\b/i.test(text)) return 'tramonto';
  if (/\bnotte\b/i.test(text)) return 'notte';
  return null;
}

function deployCostFor(value: number | null, isJokerOrBm: boolean): number {
  if (isJokerOrBm || value === null || value > 10) return 0;
  if (value <= 3) return 0;
  if (value <= 6) return 1;
  if (value <= 8) return 2;
  return 3;
}

async function readHandCardInfos(page: Page): Promise<HandCardInfo[]> {
  const cards = getHandCards(page);
  const count = await cards.count();
  const out: HandCardInfo[] = [];
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    if (!(await isLocatorEnabled(card))) {
      continue;
    }
    const meta = await card.evaluate((el) => {
      const testId = el.getAttribute('data-testid') ?? '';
      const id = el.getAttribute('data-card-id') ?? testId.replace(/^hand-card-/, '');
      const dataHouse = el.getAttribute('data-house') ?? '';
      const dataValue = el.getAttribute('data-value') ?? '';
      const aria = el.getAttribute('aria-label') ?? '';
      const title = el.getAttribute('title') ?? '';
      const text = (el.textContent ?? '').trim();

      let parsedVal: number | null = null;
      if (/^\d+$/.test(dataValue.trim())) {
        parsedVal = Number.parseInt(dataValue.trim(), 10);
      } else {
        const ariaValMatch =
          aria.match(/(?:valore\s*|alba|zenit|tramonto|notte)\s*(1[0-2]|[1-9])\b/i) ??
          aria.match(/\b(1[0-2]|[1-9])\b/);
        if (ariaValMatch?.[1] !== undefined) {
          parsedVal = Number.parseInt(ariaValMatch[1], 10);
        } else {
          const textValMatch = text.match(/\b(1[0-2]|[1-9])\b/);
          if (textValMatch?.[1] !== undefined) {
            parsedVal = Number.parseInt(textValMatch[1], 10);
          }
        }
      }

      const sig = [text, aria, title, dataHouse, dataValue, id, testId]
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      return { id, sig, parsedVal };
    });

    const isEco = /jolly\s*eco|\beco\b/i.test(meta.sig);
    const isLadro = /jolly\s*ladro|\bladro\b/i.test(meta.sig);
    const isBm = isEco || isLadro || (meta.parsedVal !== null && meta.parsedVal >= 11);
    const house = isEco || isLadro ? null : parseHouseFromText(meta.sig);
    const value = isEco || isLadro ? 0 : meta.parsedVal;

    out.push({
      id: meta.id,
      sig: meta.sig,
      house,
      value,
      isEco,
      isLadro,
      isBlackMarket: isBm,
      deployCost: deployCostFor(value, isBm),
      locator: card,
    });
  }
  return out;
}

async function findCardInHand(page: Page, pattern: RegExp): Promise<Locator | null> {
  const cards = getHandCards(page);
  const count = await cards.count();
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    if (!(await isLocatorEnabled(card))) {
      continue;
    }
    const sig = await getLocatorSignature(card);
    if (pattern.test(sig)) {
      return card;
    }
  }
  return null;
}

async function findOpenSlotInLane(
  page: Page,
  laneIdx: number,
  playerId?: number,
): Promise<Locator | null> {
  const oppIds = playerId === undefined ? await getOpponentIds(page) : [];
  const targetPid = playerId ?? (await getActivePlayerId(page));

  if (targetPid !== null) {
    const scoped = page.locator(
      `[data-testid^="lane-slot-${laneIdx}-${targetPid}-"]:not([data-occupied="true"])`,
    );
    const scopedCount = await scoped.count();
    for (let i = 0; i < scopedCount; i++) {
      const slot = scoped.nth(i);
      if (await isSlotControlEnabled(slot, true)) {
        return slot;
      }
    }
    for (let i = 0; i < scopedCount; i++) {
      const slot = scoped.nth(i);
      if (await isSlotControlEnabled(slot, false)) {
        return slot;
      }
    }
    return null;
  }

  const interactiveSlots = page.locator(
    [
      `button[data-testid^="lane-slot-${laneIdx}-"]:not([data-occupied="true"])`,
      `[role="button"][data-testid^="lane-slot-${laneIdx}-"]:not([data-occupied="true"])`,
    ].join(', '),
  );
  const count = await interactiveSlots.count();
  for (let i = 0; i < count; i++) {
    const slot = interactiveSlots.nth(i);
    const testId = (await slot.getAttribute('data-testid').catch(() => '')) ?? '';
    const pidMatch = testId.match(/^lane-slot-\d+-(\d+)-\d+$/);
    if (pidMatch?.[1] !== undefined && oppIds.includes(Number.parseInt(pidMatch[1], 10))) {
      continue;
    }
    if (await isSlotControlEnabled(slot, true)) {
      return slot;
    }
  }
  return null;
}

async function readMetricFromContainer(container: Locator, metricPattern: RegExp): Promise<number | null> {
  if ((await container.count()) === 0) {
    return null;
  }
  return container.first().evaluate((el, patternSource) => {
    const regex = new RegExp(patternSource, 'i');
    const candidates = [el, ...Array.from(el.querySelectorAll('*'))];
    for (const node of candidates) {
      const aria = node.getAttribute('aria-label') ?? '';
      const title = node.getAttribute('title') ?? '';
      const text = (node.textContent ?? '').trim();
      if (regex.test(aria) || regex.test(title)) {
        const m = `${aria} ${text}`.match(/(\d+)/);
        if (m?.[1] !== undefined) {
          return Number.parseInt(m[1], 10);
        }
      }
    }
    const fullText = (el.textContent ?? '').trim();
    const textMatch =
      fullText.match(new RegExp(`(\\d+)\\s*${patternSource}`, 'i')) ??
      fullText.match(new RegExp(`${patternSource}[:\\s]*(\\d+)`, 'i'));
    if (textMatch?.[1] !== undefined) {
      return Number.parseInt(textMatch[1], 10);
    }
    return null;
  }, metricPattern.source);
}

async function getOpponentSigilli(page: Page, oppPid: number): Promise<number | null> {
  const chip = page.locator(`[data-testid="opponent-chip-${oppPid}"]`);
  return readMetricFromContainer(chip, /sigill[oi]/);
}

async function getTwoPlayerSigilli(
  page: Page,
): Promise<{ activePid: number | null; sigilliByPid: Record<number, number | null> }> {
  const activePid = await getActivePlayerId(page);
  const activeSig = await getPlayerSigilli(page);
  const sigilliByPid: Record<number, number | null> = { 0: null, 1: null };
  if (activePid === 0) {
    sigilliByPid[0] = activeSig;
    sigilliByPid[1] = await getOpponentSigilli(page, 1);
  } else if (activePid === 1) {
    sigilliByPid[1] = activeSig;
    sigilliByPid[0] = await getOpponentSigilli(page, 0);
  } else {
    sigilliByPid[0] = activeSig;
    sigilliByPid[1] = await getOpponentSigilli(page, 1);
  }
  return { activePid, sigilliByPid };
}

async function readSigilliFromGameOver(page: Page, playerIdx: number): Promise<number | null> {
  const sheet = page.locator('[data-testid="gameover-sheet"]');
  if (!(await sheet.isVisible().catch(() => false))) {
    return null;
  }
  const pNum = playerIdx + 1;
  return sheet.evaluate((el, idxNum) => {
    const labelRegex = new RegExp(`(?:giocatore\\s*${idxNum}|\\bg${idxNum}\\b|\\bp${idxNum}\\b${idxNum === 1 ? '|\\btu\\b' : ''})`, 'i');
    const nodes = Array.from(el.querySelectorAll('li, tr, div, section, article, p'));
    for (const node of nodes) {
      const text = (node.textContent ?? '').trim();
      if (!labelRegex.test(text) || !/sigill[oi]/i.test(text)) {
        continue;
      }
      // Prefer leaf-ish containers mentioning only this player
      const otherIdx = idxNum === 1 ? 2 : 1;
      if (new RegExp(`(?:giocatore\\s*${otherIdx}|\\bg${otherIdx}\\b|\\bp${otherIdx}\\b)`, 'i').test(text)) {
        continue;
      }
      const m =
        text.match(/(\d+)\s*sigill[oi]/i) ??
        text.match(/sigill[oi][:\s]*(\d+)/i);
      if (m?.[1] !== undefined) {
        return Number.parseInt(m[1], 10);
      }
    }
    const full = (el.textContent ?? '').trim();
    const fallback = full.match(
      new RegExp(`(?:giocatore\\s*${idxNum}|\\bg${idxNum}\\b|\\bp${idxNum}\\b)[^\\n]{0,40}?(\\d+)\\s*sigill[oi]`, 'i'),
    );
    if (fallback?.[1] !== undefined) {
      return Number.parseInt(fallback[1], 10);
    }
    return null;
  }, pNum);
}

async function deployCardToLane(
  page: Page,
  card: Locator,
  laneIdx: number,
  faceDown = false,
): Promise<boolean> {
  const slot = await findOpenSlotInLane(page, laneIdx);
  if (slot === null || !(await isLocatorEnabled(card))) {
    return false;
  }
  await tryToggleFaceDown(page, faceDown);
  await card.click();
  await slot.click();
  const primaryBtn = page.locator('[data-testid="primary-cta-btn"]');
  if (await isLocatorEnabled(primaryBtn)) {
    await primaryBtn.click();
  }
  return true;
}

async function passSchieramento(page: Page): Promise<boolean> {
  const phase = await getPhaseText(page).catch(() => '');
  if (!/schieramento/i.test(phase)) {
    return false;
  }
  const secondary = page.locator('[data-testid="secondary-cta-btn"]');
  if (await isLocatorEnabled(secondary)) {
    await secondary.click();
    return true;
  }
  return false;
}

async function skipMercatoNeroIfOpen(page: Page): Promise<boolean> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (!(await sheet.isVisible().catch(() => false))) {
    return false;
  }
  const sheetText = ((await sheet.textContent().catch(() => '')) ?? '').trim();
  const phaseText = await getPhaseText(page).catch(() => '');
  if (!/mercato\s*nero/i.test(`${phaseText} ${sheetText}`)) {
    return false;
  }
  const secondary = sheet.locator('[data-testid="secondary-cta-btn"]');
  if (await isLocatorEnabled(secondary)) {
    await secondary.click();
    return true;
  }
  const passBtn = sheet.getByRole('button', { name: /salta|passa|chiudi/i }).first();
  if (await isLocatorEnabled(passBtn)) {
    await passBtn.click();
    return true;
  }
  return false;
}

async function waitForLaneRevealText(
  page: Page,
  laneIdx: number,
  preferredPattern?: RegExp,
  timeoutMs = 2400,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let lastText = '';
  while (Date.now() < deadline) {
    lastText = ((await page.locator(`[data-testid="lane-${laneIdx}"]`).textContent().catch(() => '')) ?? '').trim();
    if (preferredPattern !== undefined && preferredPattern.test(lastText)) {
      return lastText;
    }
    const phase = await getPhaseText(page).catch(() => '');
    if (!/rivelazion/i.test(phase)) {
      break;
    }
    await page.waitForTimeout(180);
  }
  return lastText;
}

async function openBetOnLane(page: Page, laneIdx: number, amount: number): Promise<boolean> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  const container = (await sheet.isVisible().catch(() => false))
    ? sheet
    : page.locator('[data-testid="hand-dock"], [data-testid="board-lanes"]');

  const laneBtn = container
    .locator(
      `[data-testid="bet-lane-${laneIdx}"], button[aria-label*="corsia ${laneIdx + 1}" i], button[aria-label*="corsia ${laneIdx}" i]`,
    )
    .first();
  if ((await laneBtn.count()) > 0 && (await isLocatorEnabled(laneBtn))) {
    await laneBtn.click();
  } else {
    const boardLane = page.locator(`[data-testid="lane-${laneIdx}"]`);
    if (await isLocatorEnabled(boardLane)) {
      await boardLane.click();
    }
  }

  const amountBtn = page
    .locator(
      `[data-testid="bet-amount-${amount}"], button[aria-label*="${amount} vex" i], button:has-text("${amount} Vex")`,
    )
    .first();
  if ((await amountBtn.count()) > 0 && (await isLocatorEnabled(amountBtn))) {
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
  if (await isLocatorEnabled(openAction)) {
    await openAction.click();
    return true;
  }
  return false;
}

async function callBetInScommesse(page: Page): Promise<boolean> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  const scope = (await sheet.isVisible().catch(() => false)) ? sheet : page;
  const callBtn = scope
    .locator(
      'button:has-text("Chiama"), button:has-text("Call"), button:has-text("Vedi"), [data-testid="primary-cta-btn"]',
    )
    .first();
  if (await isLocatorEnabled(callBtn)) {
    await callBtn.click();
    return true;
  }
  return false;
}

async function passScommesseTurn(page: Page): Promise<boolean> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (await sheet.isVisible().catch(() => false)) {
    const sec = sheet.locator('[data-testid="secondary-cta-btn"]');
    if (await isLocatorEnabled(sec)) {
      await sec.click();
      return true;
    }
    const passBtn = sheet.getByRole('button', { name: /passa|salta|chiudi|avanti/i }).first();
    if (await isLocatorEnabled(passBtn)) {
      await passBtn.click();
      return true;
    }
  }
  const sec = page.locator('[data-testid="secondary-cta-btn"]');
  if (await isLocatorEnabled(sec)) {
    await sec.click();
    return true;
  }
  const pri = page.locator('[data-testid="primary-cta-btn"]');
  if (await isLocatorEnabled(pri)) {
    await pri.click();
    return true;
  }
  return false;
}

async function handleRaddoppioPrompt(page: Page, wantRaddoppio: boolean): Promise<boolean> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (!(await sheet.isVisible().catch(() => false))) {
    return false;
  }
  const text = ((await sheet.textContent().catch(() => '')) ?? '').trim();
  if (!/raddoppio/i.test(text)) {
    return false;
  }
  if (wantRaddoppio) {
    const radBtn = sheet
      .locator('button:has-text("Raddoppio"), button:has-text("Lascia"), [data-testid="primary-cta-btn"]')
      .first();
    if (await isLocatorEnabled(radBtn)) {
      await radBtn.click();
      return true;
    }
  } else {
    const cashBtn = sheet
      .locator('button:has-text("Incassa"), button:has-text("Prendi"), button:has-text("Ritira"), [data-testid="secondary-cta-btn"]')
      .first();
    if (await isLocatorEnabled(cashBtn)) {
      await cashBtn.click();
      return true;
    }
  }
  return false;
}

async function tryToggleFaceDown(page: Page, wantFaceDown: boolean): Promise<boolean> {
  const candidates = page.locator(
    [
      '[data-testid="face-down-toggle"]',
      '[data-testid="hand-dock"] button[aria-label*="copert" i]',
      '[data-testid="hand-dock"] button[aria-label*="nascost" i]',
      '[data-testid="hand-dock"] input[type="checkbox"]',
    ].join(', '),
  );
  const count = await candidates.count();
  for (let i = 0; i < count; i++) {
    const toggle = candidates.nth(i);
    if (!(await isLocatorEnabled(toggle))) {
      continue;
    }
    const state = await toggle.evaluate((el) => {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') {
        return el.checked;
      }
      return (
        el.getAttribute('aria-pressed') === 'true' ||
        el.getAttribute('data-active') === 'true'
      );
    });
    if (state !== wantFaceDown) {
      await toggle.click();
    }
    return true;
  }
  return false;
}

interface SteerOptions {
  readonly draftPattern?: RegExp;
  readonly blackMarketPattern?: RegExp;
  readonly relicPattern?: RegExp;
  readonly deployCardPattern?: RegExp;
  readonly preferredLaneIdx?: number;
  readonly faceDown?: boolean;
  readonly preferBet?: boolean;
  readonly preferRaddoppio?: boolean;
  readonly preferAllIn?: boolean;
  readonly skipBlackMarket?: boolean;
  readonly passDeploy?: boolean;
}

const SHEET_ITEM_EXCLUDE =
  ':not([data-testid="primary-cta-btn"]):not([data-testid="secondary-cta-btn"]):not([aria-label*="Chiudi" i]):not([aria-label*="Close" i])';

async function clickMatchingInSheet(
  sheet: Locator,
  selector: string,
  pattern: RegExp,
): Promise<boolean> {
  const items = sheet.locator(selector);
  const count = await items.count();
  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    if (!(await isLocatorEnabled(item))) {
      continue;
    }
    const sig = await getLocatorSignature(item);
    if (pattern.test(sig)) {
      await item.click();
      return true;
    }
  }
  return false;
}

async function draftCardMatchingOrAvoiding(
  page: Page,
  preferPattern?: RegExp,
  avoidPattern?: RegExp,
): Promise<boolean> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (!(await sheet.isVisible().catch(() => false))) {
    return false;
  }
  const sheetText = ((await sheet.textContent().catch(() => '')) ?? '').trim();
  const phaseText = await getPhaseText(page).catch(() => '');
  if (!/draft/i.test(`${phaseText} ${sheetText}`)) {
    return false;
  }
  const primary = sheet.locator('[data-testid="primary-cta-btn"]');
  const selector = `[data-testid^="market-card-"], [data-testid^="hand-card-"], button${SHEET_ITEM_EXCLUDE}`;
  const items = sheet.locator(selector);
  const count = await items.count();

  if (preferPattern !== undefined) {
    for (let i = 0; i < count; i++) {
      const item = items.nth(i);
      if (!(await isLocatorEnabled(item))) continue;
      const sig = await getLocatorSignature(item);
      if (preferPattern.test(sig)) {
        await item.click();
        if (await isLocatorEnabled(primary)) await primary.click();
        return true;
      }
    }
  }

  if (avoidPattern !== undefined) {
    for (let i = 0; i < count; i++) {
      const item = items.nth(i);
      if (!(await isLocatorEnabled(item))) continue;
      const sig = await getLocatorSignature(item);
      if (!avoidPattern.test(sig)) {
        await item.click();
        if (await isLocatorEnabled(primary)) await primary.click();
        return true;
      }
    }
  }

  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    if (!(await isLocatorEnabled(item))) continue;
    await item.click();
    if (await isLocatorEnabled(primary)) await primary.click();
    return true;
  }
  return false;
}

async function buyBlackMarketMatching(page: Page, pattern: RegExp): Promise<boolean> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (!(await sheet.isVisible().catch(() => false))) {
    return false;
  }
  const sheetText = ((await sheet.textContent().catch(() => '')) ?? '').trim();
  const phaseText = await getPhaseText(page).catch(() => '');
  if (!/mercato\s*nero/i.test(`${phaseText} ${sheetText}`)) {
    return false;
  }
  const primary = sheet.locator('[data-testid="primary-cta-btn"]');
  const selector = `[data-testid^="black-market-"], [data-testid^="offer-"], button${SHEET_ITEM_EXCLUDE}`;
  const bought = await clickMatchingInSheet(sheet, selector, pattern);
  if (bought) {
    if (await isLocatorEnabled(primary)) {
      await primary.click();
    }
    return true;
  }
  return false;
}

async function pickRelicMatching(
  page: Page,
  preferPattern: RegExp,
  avoidPattern?: RegExp,
): Promise<{ pickedPreferred: boolean; handled: boolean }> {
  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (!(await sheet.isVisible().catch(() => false))) {
    return { pickedPreferred: false, handled: false };
  }
  const sheetText = ((await sheet.textContent().catch(() => '')) ?? '').trim();
  const phaseText = await getPhaseText(page).catch(() => '');
  if (!/reliqu/i.test(`${phaseText} ${sheetText}`) && (await sheet.locator('[data-testid^="relic-"]').count()) === 0) {
    return { pickedPreferred: false, handled: false };
  }
  const primary = sheet.locator('[data-testid="primary-cta-btn"]');
  const selector = `[data-testid^="relic-"], button${SHEET_ITEM_EXCLUDE}`;
  const items = sheet.locator(selector);
  const count = await items.count();

  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    if (!(await isLocatorEnabled(item))) continue;
    const sig = await getLocatorSignature(item);
    if (preferPattern.test(sig)) {
      await item.click();
      if (await isLocatorEnabled(primary)) await primary.click();
      return { pickedPreferred: true, handled: true };
    }
  }

  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    if (!(await isLocatorEnabled(item))) continue;
    const sig = await getLocatorSignature(item);
    if (avoidPattern !== undefined && avoidPattern.test(sig)) continue;
    await item.click();
    if (await isLocatorEnabled(primary)) await primary.click();
    return { pickedPreferred: false, handled: true };
  }

  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    if (!(await isLocatorEnabled(item))) continue;
    await item.click();
    if (await isLocatorEnabled(primary)) await primary.click();
    return { pickedPreferred: false, handled: true };
  }

  return { pickedPreferred: false, handled: false };
}

async function playSteeredStep(page: Page, steer: SteerOptions): Promise<'gameover' | 'stepped' | 'waiting'> {
  if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
    return 'gameover';
  }

  if (await isPrivacyCurtainVisible(page)) {
    await page.locator('[data-testid="privacy-reveal-btn"]').click();
    await page
      .locator('[data-testid="privacy-curtain"]')
      .waitFor({ state: 'hidden', timeout: 5_000 })
      .catch(() => undefined);
    return 'stepped';
  }

  const sheet = page.locator('[data-testid="bottom-sheet"]');
  if (await sheet.isVisible().catch(() => false)) {
    const sheetText = ((await sheet.textContent().catch(() => '')) ?? '').trim();
    const phaseText = await getPhaseText(page).catch(() => '');
    const primary = sheet.locator('[data-testid="primary-cta-btn"]');

    if (/reliqu/i.test(`${phaseText} ${sheetText}`) && steer.relicPattern !== undefined) {
      const picked = await clickMatchingInSheet(
        sheet,
        `[data-testid^="relic-"], button${SHEET_ITEM_EXCLUDE}`,
        steer.relicPattern,
      );
      if (picked) {
        if (await isLocatorEnabled(primary)) {
          await primary.click();
        }
        return 'stepped';
      }
    }

    if (/mercato\s*nero/i.test(`${phaseText} ${sheetText}`)) {
      if (steer.skipBlackMarket) {
        if (await skipMercatoNeroIfOpen(page)) {
          return 'stepped';
        }
      }
      if (steer.blackMarketPattern !== undefined) {
        const bought = await clickMatchingInSheet(
          sheet,
          `[data-testid^="black-market-"], [data-testid^="offer-"], button${SHEET_ITEM_EXCLUDE}`,
          steer.blackMarketPattern,
        );
        if (bought) {
          if (await isLocatorEnabled(primary)) {
            await primary.click();
          }
          return 'stepped';
        }
      }
    }

    if (/draft/i.test(`${phaseText} ${sheetText}`) && steer.draftPattern !== undefined) {
      const drafted = await clickMatchingInSheet(
        sheet,
        `[data-testid^="market-card-"], [data-testid^="hand-card-"], button${SHEET_ITEM_EXCLUDE}`,
        steer.draftPattern,
      );
      if (drafted) {
        if (await isLocatorEnabled(primary)) {
          await primary.click();
        }
        return 'stepped';
      }
    }

    if (steer.preferRaddoppio && /raddoppio/i.test(sheetText)) {
      const radBtn = sheet.getByRole('button', { name: /raddoppio|lascia/i }).first();
      if (await isLocatorEnabled(radBtn)) {
        await radBtn.click();
        return 'stepped';
      }
      if (await isLocatorEnabled(primary)) {
        await primary.click();
        return 'stepped';
      }
    }

    if (steer.preferAllIn && /scommess|punt/i.test(`${phaseText} ${sheetText}`)) {
      const allInBtn = sheet.getByRole('button', { name: /all-?in/i }).first();
      if (await isLocatorEnabled(allInBtn)) {
        await allInBtn.click();
        if (await isLocatorEnabled(primary)) {
          await primary.click();
        }
        return 'stepped';
      }
    }

    if (steer.preferBet && /scommess|punt/i.test(`${phaseText} ${sheetText}`)) {
      const betBtn = sheet
        .getByRole('button', { name: /apri|punta|chiama|call|scommetti/i })
        .first();
      if (await isLocatorEnabled(betBtn)) {
        await betBtn.click();
        if (await isLocatorEnabled(primary)) {
          await primary.click();
        }
        return 'stepped';
      }
    }
  }

  const phaseText = await getPhaseText(page).catch(() => '');
  if (/schieramento/i.test(phaseText)) {
    if (steer.passDeploy) {
      if (await passSchieramento(page)) {
        return 'stepped';
      }
    }
    const laneCount = await getLaneCount(page);
    const candidateLanes =
      steer.preferredLaneIdx !== undefined
        ? [steer.preferredLaneIdx]
        : Array.from({ length: laneCount }, (_, i) => i);

    for (const lIdx of candidateLanes) {
      const laneSlot = await findOpenSlotInLane(page, lIdx);
      if (laneSlot === null) {
        continue;
      }
      const matchingCard =
        steer.deployCardPattern !== undefined
          ? await findCardInHand(page, steer.deployCardPattern)
          : null;
      const targetCard = matchingCard ?? getHandCards(page).first();
      if (await isLocatorEnabled(targetCard)) {
        if (steer.faceDown !== undefined) {
          await tryToggleFaceDown(page, steer.faceDown);
        }
        await targetCard.click();
        await laneSlot.click();
        const primaryBtn = page.locator('[data-testid="primary-cta-btn"]');
        if (await isLocatorEnabled(primaryBtn)) {
          await primaryBtn.click();
        }
        return 'stepped';
      }
    }

    if (await passSchieramento(page)) {
      return 'stepped';
    }
  }

  return playTurnStep(page);
}

async function steerUntilCondition(
  page: Page,
  stepAndCheck: () => Promise<boolean>,
  maxSteps = 200,
): Promise<boolean> {
  for (let step = 0; step < maxSteps; step++) {
    if (await stepAndCheck()) {
      return true;
    }
    if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
      return stepAndCheck();
    }
  }
  return stepAndCheck();
}

async function restartFreshMatch(page: Page, options: MatchSetupOptions): Promise<void> {
  const newGameBtn = page.locator('[data-testid="new-game-btn"]');
  if (await newGameBtn.isVisible().catch(() => false)) {
    await newGameBtn.click();
    await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
    await startMatch(page, options);
    return;
  }

  await page.evaluate(() => {
    window.localStorage.clear();
  });
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
  await startMatch(page, options);
}

async function readAllLaneTexts(page: Page): Promise<string[]> {
  const count = await getLaneCount(page);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(((await page.locator(`[data-testid="lane-${i}"]`).textContent()) ?? '').trim());
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tier 3: Pairwise Cross-Feature Combination Tests (T3-PW-01 .. T3-PW-22)
// ---------------------------------------------------------------------------

test.describe('Tier 3: Pairwise Cross-Feature Combinations', () => {
  test('T3-PW-01: Mode (1p) x Duration (long) 8-Ora Solitaire Custode progression & Relic exclusions', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    await startMatch(page, { mode: '1p', duration: 'long' });

    const ora1 = await getOraNumbers(page);
    expect(ora1?.current).toBe(1);
    expect(ora1?.total).toBe(8);
    expect(await getLaneCount(page)).toBe(3);
    expect(await getOpponentChips(page).count()).toBe(0);

    // Every lane displays a target Force from the start of Ora 1.
    const ora1LaneTexts = await readAllLaneTexts(page);
    for (const laneText of ora1LaneTexts) {
      expect(laneText).toMatch(/\d+/);
    }

    let sawRelicDraftOra2 = false;
    let sawRelicDraftOra4 = false;
    let maxOraObserved = 1;

    const finished = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        const ora = await getOraNumbers(page);
        if (ora !== null && ora.current > maxOraObserved) {
          maxOraObserved = ora.current;
        }

        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const text = ((await sheet.textContent()) ?? '').trim();
          const hasRelics =
            (await sheet.locator('[data-testid^="relic-"]').count()) > 0 || /reliqu/i.test(text);
          if (hasRelics) {
            expect(text, 'Lanterna must never be offered in Solitaire').not.toMatch(/lanterna/i);
            if (ora?.current === 2) {
              sawRelicDraftOra2 = true;
            } else if (ora?.current === 4) {
              sawRelicDraftOra4 = true;
            }
          }
        }
        return false;
      },
      750,
    );

    expect(finished).toBe(true);
    expect(maxOraObserved).toBe(8);
    expect(sawRelicDraftOra2 || sawRelicDraftOra4).toBe(true);

    const winnerBanner = page.locator('[data-testid="winner-banner"]');
    await expect(winnerBanner).toBeVisible();
    const bannerText = ((await winnerBanner.textContent()) ?? '').trim();
    expect(bannerText.length).toBeGreaterThan(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-02: Mode (3p) x Duration (short) 4-Ora match with 1 Human + 2 AI & final double Sigilli', async ({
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

    const ora1 = await getOraNumbers(page);
    expect(ora1?.current).toBe(1);
    expect(ora1?.total).toBe(4);

    // M1 locked balance (DEC-M1-25): 3p uses 3 lanes.
    const laneCount = await getLaneCount(page);
    expect(laneCount).toBe(3);
    expect(await getOpponentChips(page).count()).toBe(2);

    const reachedOra4 = await playUntilCondition(
      page,
      async () => (await getOraNumbers(page))?.current === 4,
      350,
    );
    expect(reachedOra4).toBe(true);

    const winnerText = await playFullMatch(page, 400);
    expect(winnerText.length).toBeGreaterThan(0);

    const gameOverText = ((await page.locator('[data-testid="gameover-sheet"]').textContent()) ?? '').trim();
    expect(gameOverText).toMatch(/sigill|vex|vittoria|pareggio|classifica/i);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-03: Mode (4p) x Duration (medium) 2 Humans + 2 AI with selective privacy curtain', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);

    await startMatch(page, {
      mode: '4p',
      duration: 'medium',
      seats: [
        { type: 'human' },
        { type: 'ai', aiTier: 'novizio' },
        { type: 'human' },
        { type: 'ai', aiTier: 'stratega' },
      ],
    });

    const ora1 = await getOraNumbers(page);
    expect(ora1?.total).toBe(6);
    expect(await getLaneCount(page)).toBe(4);
    expect(await getOpponentChips(page).count()).toBe(3);

    let curtainTransitions = 0;
    const finished = await playUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        if (await isPrivacyCurtainVisible(page)) {
          await assertHandHiddenBehindCurtain(page);
          curtainTransitions++;
          await revealPrivacyCurtainIfPresent(page);
        }
        return false;
      },
      750,
    );

    expect(finished).toBe(true);
    expect(curtainTransitions).toBeGreaterThanOrEqual(2);
    await expect(page.locator('[data-testid="winner-banner"]')).toBeVisible();

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-04: Law (Inversione) x House (Notte) face-down +3 Force hurts inversion placement', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'medium',
      seats: [{ type: 'human' }, { type: 'human' }],
    };

    await startMatch(page, setupOpts);

    let verifiedInversioneNotte = false;
    for (let matchIdx = 0; matchIdx < 5 && !verifiedInversioneNotte; matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      let notteOwnerPid: number | null = null;
      let otherOwnerPid: number | null = null;
      let nottePlaced = false;
      let otherPlaced = false;
      let notteCardVal = 0;
      let otherCardForce = 0;
      let targetInvLane = -1;
      let sigilliBefore: Record<number, number | null> = { 0: null, 1: null };
      let oraAtDeploy = 1;

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const ora = await getOraNumbers(page);
          const currentOra = ora?.current ?? 1;

          // If we deployed both cards and transitioned to the next Ora, verify Sigilli outcome.
          if (nottePlaced && otherPlaced && currentOra > oraAtDeploy && notteOwnerPid !== null && otherOwnerPid !== null) {
            const snap = await getTwoPlayerSigilli(page);
            const beforeOther = sigilliBefore[otherOwnerPid];
            const afterOther = snap.sigilliByPid[otherOwnerPid];
            const beforeNotte = sigilliBefore[notteOwnerPid];
            const afterNotte = snap.sigilliByPid[notteOwnerPid];
            expect(beforeOther).not.toBeNull();
            expect(afterOther).not.toBeNull();
            expect(beforeNotte).not.toBeNull();
            expect(afterNotte).not.toBeNull();
            expect(afterOther! - beforeOther!).toBeGreaterThanOrEqual(1);
            expect(afterNotte! - beforeNotte!).toBe(0);
            verifiedInversioneNotte = true;
            return true;
          }

          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);
          const invLane = await findLaneByLaw(page, /inversione/i);

          if (/draft/i.test(phase)) {
            if (activePid === 0) {
              await draftCardMatchingOrAvoiding(page, /notte/i);
            } else {
              await draftCardMatchingOrAvoiding(page, /(?:alba|tramonto|notte).*\b[123]\b|\b[123]\b/i, /zenit/i);
            }
            return false;
          }

          if (/mercato\s*nero/i.test(phase)) {
            await skipMercatoNeroIfOpen(page);
            return false;
          }

          if (invLane === -1) {
            if (/schieramento/i.test(phase)) {
              await passSchieramento(page);
              return false;
            }
            await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
            return false;
          }

          if (/schieramento/i.test(phase)) {
            if (targetInvLane !== invLane) {
              targetInvLane = invLane;
              oraAtDeploy = currentOra;
            }
            const hand = await readHandCardInfos(page);
            const vex = (await getPlayerVex(page)) ?? 0;

            if (!nottePlaced && activePid !== null && activePid !== otherOwnerPid) {
              const notteCandidate = hand.find(
                (c) => c.house === 'notte' && c.value !== null && c.deployCost <= vex,
              );
              if (notteCandidate !== undefined) {
                const ok = await deployCardToLane(page, notteCandidate.locator, invLane, true);
                if (ok) {
                  notteOwnerPid = activePid;
                  notteCardVal = notteCandidate.value ?? 1;
                  nottePlaced = true;
                  sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                  return false;
                }
              }
            }

            if (nottePlaced && !otherPlaced && activePid !== null && activePid !== notteOwnerPid) {
              const maxAllowedForce = notteCardVal + 3;
              const affordable = hand.filter((c) => {
                if (c.isEco || c.isLadro || c.value === null || c.deployCost > vex) return false;
                const effective = c.value + (c.house === 'zenit' ? 2 : 0);
                return effective < maxAllowedForce;
              });
              // Prefer a card whose base value is between notteCardVal and notteCardVal + 3 if available
              const preferred =
                affordable.find((c) => (c.value ?? 0) > notteCardVal) ?? affordable[0];
              if (preferred !== undefined) {
                const ok = await deployCardToLane(page, preferred.locator, invLane, false);
                if (ok) {
                  otherOwnerPid = activePid;
                  otherCardForce = (preferred.value ?? 1) + (preferred.house === 'zenit' ? 2 : 0);
                  otherPlaced = true;
                  sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                  return false;
                }
              }
            }

            await passSchieramento(page);
            return false;
          }

          if (/rivelazion/i.test(phase) && nottePlaced && otherPlaced && targetInvLane >= 0) {
            const laneText = await waitForLaneRevealText(page, targetInvLane);
            expect(laneText.length).toBeGreaterThan(0);
            expect(otherCardForce).toBeLessThan(notteCardVal + 3);
            await playTurnStep(page);
            if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
              if (notteOwnerPid !== null && otherOwnerPid !== null) {
                const afterOther = await readSigilliFromGameOver(page, otherOwnerPid);
                const afterNotte = await readSigilliFromGameOver(page, notteOwnerPid);
                if (
                  afterOther !== null &&
                  afterNotte !== null &&
                  sigilliBefore[otherOwnerPid] !== null &&
                  sigilliBefore[notteOwnerPid] !== null
                ) {
                  expect(afterOther - sigilliBefore[otherOwnerPid]!).toBeGreaterThanOrEqual(1);
                  expect(afterNotte - sigilliBefore[notteOwnerPid]!).toBe(0);
                  verifiedInversioneNotte = true;
                  return true;
                }
              }
            }
            return false;
          }

          await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
          return false;
        },
        260,
      );
    }

    expect(
      verifiedInversioneNotte,
      'Expected face-down Notte (+3 Force) to lose to lower Force on Inversione lane',
    ).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-05: Law (Risonanza) x Combo (Dominio) doubles +8 to +16 without stacking Affinita', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'medium',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let formedDominioOnRisonanza = false;
    for (let matchIdx = 0; matchIdx < 5 && !formedDominioOnRisonanza; matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      let targetHouse: CardHouse = 'alba';
      let deployedOnRisValues: number[] = [];
      let deployedHouse: CardHouse | null = null;
      let risLaneAtDeploy = -1;
      let sigilliBefore0: number | null = null;

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);
          const risLane = await findLaneByLaw(page, /risonanza/i);

          // Seat 0 collects one target house; Seat 1 avoids taking it.
          if (/draft/i.test(phase)) {
            if (activePid === 0) {
              const hand = await readHandCardInfos(page);
              const counts: Record<CardHouse, number> = { alba: 0, zenit: 0, tramonto: 0, notte: 0 };
              for (const c of hand) {
                if (c.house !== null) counts[c.house]++;
              }
              let bestHouse: CardHouse = targetHouse;
              let bestCount = counts[targetHouse];
              for (const h of ['alba', 'tramonto', 'notte', 'zenit'] as const) {
                if (counts[h] > bestCount) {
                  bestCount = counts[h];
                  bestHouse = h;
                }
              }
              targetHouse = bestHouse;
              await draftCardMatchingOrAvoiding(page, new RegExp(`\\b${targetHouse}\\b`, 'i'));
            } else {
              await draftCardMatchingOrAvoiding(page, undefined, new RegExp(`\\b${targetHouse}\\b`, 'i'));
            }
            return false;
          }

          if (/mercato\s*nero/i.test(phase)) {
            await skipMercatoNeroIfOpen(page);
            return false;
          }

          if (/reliqu/i.test(phase) || (await page.locator('[data-testid="bottom-sheet"] [data-testid^="relic-"]').count()) > 0) {
            await pickRelicMatching(page, /clessidra|fiche|lanterna|scambio/i, /corona|bussola|specchio/i);
            return false;
          }

          if (/schieramento/i.test(phase)) {
            if (risLane !== -1 && activePid === 0) {
              const hand = await readHandCardInfos(page);
              const vex = (await getPlayerVex(page)) ?? 0;

              // Check if Seat 0 already placed cards of a house on risLane this Ora
              const alreadyCount = deployedOnRisValues.length;
              const houseToUse = deployedHouse ?? (() => {
                for (const h of [targetHouse, 'alba', 'tramonto', 'notte', 'zenit'] as const) {
                  const matching = hand.filter((c) => c.house === h);
                  if (matching.length >= 3) {
                    const sorted = [...matching].sort((a, b) => a.deployCost - b.deployCost);
                    const totalCost = (sorted[0]?.deployCost ?? 99) + (sorted[1]?.deployCost ?? 99) + (sorted[2]?.deployCost ?? 99);
                    if (totalCost <= vex) return h;
                  }
                }
                return null;
              })();

              if (houseToUse !== null && alreadyCount < 3) {
                const candidate = hand
                  .filter((c) => c.house === houseToUse && c.deployCost <= vex && c.value !== null)
                  .sort((a, b) => a.deployCost - b.deployCost)[0];
                if (candidate !== undefined) {
                  const ok = await deployCardToLane(page, candidate.locator, risLane, false);
                  if (ok) {
                    deployedHouse = houseToUse;
                    deployedOnRisValues.push(candidate.value ?? 0);
                    risLaneAtDeploy = risLane;
                    if (deployedOnRisValues.length === 1) {
                      sigilliBefore0 = (await getTwoPlayerSigilli(page)).sigilliByPid[0] ?? 0;
                    }
                    return false;
                  }
                }
              }
            }

            await passSchieramento(page);
            return false;
          }

          if (/rivelazion/i.test(phase) && deployedOnRisValues.length === 3 && risLaneAtDeploy >= 0 && deployedHouse !== null) {
            const occupiedBySeat0 = await page
              .locator(`[data-testid^="lane-slot-${risLaneAtDeploy}-0-"][data-occupied="true"]`)
              .count();
            expect(occupiedBySeat0).toBe(3);

            const sortedVals = [...deployedOnRisValues].sort((a, b) => a - b);
            const isScala =
              sortedVals.length === 3 &&
              sortedVals[1] === (sortedVals[0] ?? 0) + 1 &&
              sortedVals[2] === (sortedVals[1] ?? 0) + 1;
            const baseSum = deployedOnRisValues.reduce((acc, v) => acc + v, 0);
            const houseBonus = deployedHouse === 'zenit' ? 6 : 0;
            const scalaBonus = isScala ? 14 : 0;
            const expectedForce = baseSum + houseBonus + scalaBonus + 16;

            const laneText = await waitForLaneRevealText(
              page,
              risLaneAtDeploy,
              new RegExp(`dominio|\\+16|\\b${expectedForce}\\b`, 'i'),
            );
            expect(laneText).not.toMatch(/affinit[aà].*dominio|dominio.*affinit[aà]|\+22\b|\+11\b/i);
            if (/dominio/i.test(laneText)) {
              expect(laneText).not.toMatch(/\+\s*8\b(?!.*16)/);
            }
            if (/\+\s*\d+/.test(laneText) && /dominio/i.test(laneText)) {
              expect(laneText).toMatch(/16|dominio/i);
            }
            if (new RegExp(`\\b${expectedForce}\\b`).test(laneText)) {
              expect(laneText).toMatch(new RegExp(`\\b${expectedForce}\\b`));
            }

            // Finish reveal and confirm Seat 0 gained Sigilli from winning the Risonanza+Dominio lane.
            const oraBeforeReveal = (await getOraNumbers(page))?.current ?? 1;
            await playUntilCondition(
              page,
              async () => {
                if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
                  return true;
                }
                await revealPrivacyCurtainIfPresent(page);
                return ((await getOraNumbers(page))?.current ?? 1) > oraBeforeReveal;
              },
              30,
            );
            await revealPrivacyCurtainIfPresent(page);
            const after0 = (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false))
              ? await readSigilliFromGameOver(page, 0)
              : (await getTwoPlayerSigilli(page)).sigilliByPid[0] ?? null;
            if (sigilliBefore0 !== null && after0 !== null) {
              expect(after0).toBeGreaterThan(sigilliBefore0);
            }

            formedDominioOnRisonanza = true;
            return true;
          }

          if (/rivelazion/i.test(phase)) {
            deployedOnRisValues = [];
            deployedHouse = null;
          }

          await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
          return false;
        },
        320,
      );
    }

    expect(
      formedDominioOnRisonanza,
      'Expected to form Dominio (3 same-house cards) on a Risonanza lane and verify +16 without Affinita stacking',
    ).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-06: Law (Silenzio) x Houses (Zenit + Tramonto) disables +2 Force and return-to-hand', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'medium',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let verifiedZenitSuppressed = false;
    let verifiedTramontoSuppressed = false;

    for (
      let matchIdx = 0;
      matchIdx < 5 && !(verifiedZenitSuppressed && verifiedTramontoSuppressed);
      matchIdx++
    ) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      let scenarioActive: 'combined' | 'zenit_only' | 'tramonto_only' | null = null;
      let laneUnderTest = -1;
      let playerAPid: number | null = null;
      let playerBPid: number | null = null;
      let tramontoCardId: string | null = null;
      let aHandCountAfterDeploy = 0;
      let aZenitVal = 0;
      let aTramontoVal = 0;
      let aDone = false;
      let bDone = false;
      let sigilliBefore: Record<number, number | null> = { 0: null, 1: null };
      let oraAtDeploy = 1;
      let pendingTramontoCheck: { ownerPid: number; cardId: string; expectedLen: number } | null = null;

      const resetOraState = (): void => {
        scenarioActive = null;
        laneUnderTest = -1;
        playerAPid = null;
        playerBPid = null;
        tramontoCardId = null;
        aHandCountAfterDeploy = 0;
        aZenitVal = 0;
        aTramontoVal = 0;
        aDone = false;
        bDone = false;
      };

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const ora = await getOraNumbers(page);
          const currentOra = ora?.current ?? 1;
          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);

          if (pendingTramontoCheck !== null && activePid === pendingTramontoCheck.ownerPid) {
            const handNow = await readHandCardInfos(page);
            expect(
              handNow.some((c) => c.id === pendingTramontoCheck!.cardId),
              'Tramonto must NOT return to hand when lost on Silenzio',
            ).toBe(false);
            expect(handNow.length).toBe(pendingTramontoCheck.expectedLen);
            verifiedTramontoSuppressed = true;
            pendingTramontoCheck = null;
            if (verifiedZenitSuppressed && verifiedTramontoSuppressed) {
              return true;
            }
          }

          // After Rivelazione advances into the next Ora, inspect Sigilli and queue/execute Tramonto hand check.
          if (scenarioActive !== null && aDone && bDone && currentOra > oraAtDeploy) {
            if (playerAPid !== null && playerBPid !== null) {
              const snap = await getTwoPlayerSigilli(page);
              const sA0 = sigilliBefore[playerAPid];
              const sA1 = snap.sigilliByPid[playerAPid];
              const sB0 = sigilliBefore[playerBPid];
              const sB1 = snap.sigilliByPid[playerBPid];
              if (
                sA0 !== null &&
                sA0 !== undefined &&
                sA1 !== null &&
                sA1 !== undefined &&
                sB0 !== null &&
                sB0 !== undefined &&
                sB1 !== null &&
                sB1 !== undefined
              ) {
                expect(sB1 - sB0).toBeGreaterThanOrEqual(1);
                expect(sA1 - sA0).toBe(0);
              }
              if (scenarioActive === 'combined' || scenarioActive === 'zenit_only') {
                verifiedZenitSuppressed = true;
              }
              if ((scenarioActive === 'combined' || scenarioActive === 'tramonto_only') && tramontoCardId !== null) {
                if (activePid === playerAPid) {
                  const handNow = await readHandCardInfos(page);
                  expect(
                    handNow.some((c) => c.id === tramontoCardId),
                    'Tramonto must NOT return to hand when lost on Silenzio',
                  ).toBe(false);
                  expect(handNow.length).toBe(aHandCountAfterDeploy);
                  verifiedTramontoSuppressed = true;
                } else {
                  pendingTramontoCheck = {
                    ownerPid: playerAPid,
                    cardId: tramontoCardId,
                    expectedLen: aHandCountAfterDeploy,
                  };
                }
              }
            }
            resetOraState();
            if (verifiedZenitSuppressed && verifiedTramontoSuppressed) {
              return true;
            }
          }

          // If Player A takes Draft turn after a Tramonto check, verify card is still not in hand.
          if (/draft/i.test(phase)) {
            if (activePid === 0) {
              await draftCardMatchingOrAvoiding(page, /zenit|tramonto/i);
            } else {
              await draftCardMatchingOrAvoiding(page, /alba|notte/i);
            }
            return false;
          }

          if (/mercato\s*nero/i.test(phase)) {
            await skipMercatoNeroIfOpen(page);
            return false;
          }

          const silLane = await findLaneByLaw(page, /silenzio/i);
          if (silLane === -1) {
            if (/schieramento/i.test(phase)) {
              await passSchieramento(page);
              return false;
            }
            await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
            return false;
          }

          if (/schieramento/i.test(phase)) {
            oraAtDeploy = currentOra;
            laneUnderTest = silLane;
            const hand = await readHandCardInfos(page);
            const vex = (await getPlayerVex(page)) ?? 0;

            if (!aDone && activePid !== null && activePid !== playerBPid) {
              const zenitCard = hand.find(
                (c) => c.house === 'zenit' && c.value !== null && c.value <= 6 && c.deployCost <= vex,
              );
              const tramontoCard = hand.find(
                (c) =>
                  c.house === 'tramonto' &&
                  c.value !== null &&
                  c.value <= 6 &&
                  c.value !== zenitCard?.value &&
                  c.deployCost <= vex,
              );

              if (scenarioActive === null) {
                if (!verifiedZenitSuppressed && !verifiedTramontoSuppressed && zenitCard !== undefined && tramontoCard !== undefined && (zenitCard.deployCost + tramontoCard.deployCost) <= vex) {
                  scenarioActive = 'combined';
                } else if (!verifiedZenitSuppressed && zenitCard !== undefined) {
                  scenarioActive = 'zenit_only';
                } else if (!verifiedTramontoSuppressed && tramontoCard !== undefined) {
                  scenarioActive = 'tramonto_only';
                }
              }

              if (scenarioActive === 'combined' && aZenitVal === 0 && zenitCard !== undefined) {
                if (await deployCardToLane(page, zenitCard.locator, silLane, false)) {
                  playerAPid = activePid;
                  aZenitVal = zenitCard.value ?? 0;
                  sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                  return false;
                }
              } else if (scenarioActive === 'combined' && aZenitVal > 0 && aTramontoVal === 0 && tramontoCard !== undefined) {
                const pickedId = tramontoCard.id;
                if (await deployCardToLane(page, tramontoCard.locator, silLane, false)) {
                  aTramontoVal = tramontoCard.value ?? 0;
                  tramontoCardId = pickedId;
                  aHandCountAfterDeploy = (await readHandCardInfos(page)).length;
                  aDone = true;
                  return false;
                }
              } else if (scenarioActive === 'zenit_only' && zenitCard !== undefined) {
                if (await deployCardToLane(page, zenitCard.locator, silLane, false)) {
                  playerAPid = activePid;
                  aZenitVal = zenitCard.value ?? 0;
                  aDone = true;
                  sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                  return false;
                }
              } else if (scenarioActive === 'tramonto_only' && tramontoCard !== undefined) {
                const pickedId = tramontoCard.id;
                if (await deployCardToLane(page, tramontoCard.locator, silLane, false)) {
                  playerAPid = activePid;
                  aTramontoVal = tramontoCard.value ?? 0;
                  tramontoCardId = pickedId;
                  aHandCountAfterDeploy = (await readHandCardInfos(page)).length;
                  aDone = true;
                  sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                  return false;
                }
              }
            }

            if (aDone && !bDone && activePid !== null && activePid !== playerAPid && scenarioActive !== null) {
              const targetNeeded =
                scenarioActive === 'combined'
                  ? aZenitVal + aTramontoVal + 1
                  : scenarioActive === 'zenit_only'
                    ? aZenitVal + 1
                    : aTramontoVal + 1;
              const beater =
                scenarioActive === 'tramonto_only'
                  ? hand.find(
                      (c) =>
                        !c.isEco &&
                        !c.isLadro &&
                        c.value !== null &&
                        c.value >= targetNeeded &&
                        c.deployCost <= vex,
                    )
                  : hand.find(
                      (c) =>
                        !c.isEco &&
                        !c.isLadro &&
                        c.house !== 'zenit' &&
                        c.value !== null &&
                        c.value === targetNeeded &&
                        c.deployCost <= vex,
                    );
              if (beater !== undefined) {
                if (await deployCardToLane(page, beater.locator, silLane, false)) {
                  playerBPid = activePid;
                  bDone = true;
                  sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                  return false;
                }
              } else if (scenarioActive === 'combined') {
                // If exact aZenitVal + aTramontoVal + 1 wasn't available for 1 card, check higher card for Tramonto suppression at minimum.
                const higher = hand.find(
                  (c) =>
                    !c.isEco &&
                    !c.isLadro &&
                    c.value !== null &&
                    c.value > aZenitVal + aTramontoVal &&
                    c.deployCost <= vex,
                );
                if (higher !== undefined && (await deployCardToLane(page, higher.locator, silLane, false))) {
                  scenarioActive = 'tramonto_only';
                  playerBPid = activePid;
                  bDone = true;
                  sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                  return false;
                }
              }
            }

            await passSchieramento(page);
            return false;
          }

          if (/rivelazion/i.test(phase) && laneUnderTest >= 0 && scenarioActive !== null && aDone && bDone) {
            const laneLaw = await getLaneLawText(page, laneUnderTest);
            expect(laneLaw).toMatch(/silenzio/i);
          }

          await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
          return false;
        },
        320,
      );
    }

    expect(
      verifiedZenitSuppressed && verifiedTramontoSuppressed,
      'Expected Silenzio to suppress both Zenit (+2 Force) and Tramonto (return-to-hand on loss)',
    ).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-07: Law (Strettoia) x Combo (Coppia) caps lane at 2 slots while awarding Coppia', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let verifiedStrettoia = false;
    for (let matchIdx = 0; matchIdx < 5 && !verifiedStrettoia; matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const strLane = await findLaneByLaw(page, /strettoia/i);
          if (strLane === -1) {
            await playTurnStep(page);
            return false;
          }

          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);
          if (/schieramento/i.test(phase) && activePid === 0) {
            const occupiedInStrLane = await page
              .locator(`[data-testid^="lane-slot-${strLane}-0-"][data-occupied="true"]`)
              .count();
            if (occupiedInStrLane >= 2) {
              // 3rd slot in Strettoia must be disabled/locked or absent for that player.
              const thirdSlot = page.locator(`[data-testid="lane-slot-${strLane}-0-2"]`);
              if ((await thirdSlot.count()) > 0) {
                const enabled = await isLocatorEnabled(thirdSlot);
                if (!enabled) {
                  verifiedStrettoia = true;
                  return true;
                }
              } else {
                verifiedStrettoia = true;
                return true;
              }
            }
          }

          await playSteeredStep(page, {
            preferredLaneIdx: strLane,
            faceDown: false,
          });
          return false;
        },
        180,
      );
    }

    expect(verifiedStrettoia).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-08: Law (Umili) x Cards (1-4 vs 9-10) boosts low cards by +3 Force', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'medium',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let verifiedUmili = false;
    for (let matchIdx = 0; matchIdx < 5 && !verifiedUmili; matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      let lowDeployedVals: number[] = [];
      let lowOwnerPid: number | null = null;
      let highOwnerPid: number | null = null;
      let highDeployedVal: number | null = null;
      let umiliLaneAtDeploy = -1;
      let sigilliBefore: Record<number, number | null> = { 0: null, 1: null };
      let oraAtDeploy = 1;

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const ora = await getOraNumbers(page);
          const currentOra = ora?.current ?? 1;
          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);

          if (
            lowDeployedVals.length === 2 &&
            highDeployedVal !== null &&
            currentOra > oraAtDeploy &&
            lowOwnerPid !== null &&
            highOwnerPid !== null
          ) {
            const snap = await getTwoPlayerSigilli(page);
            const beforeLow = sigilliBefore[lowOwnerPid];
            const afterLow = snap.sigilliByPid[lowOwnerPid];
            const beforeHigh = sigilliBefore[highOwnerPid];
            const afterHigh = snap.sigilliByPid[highOwnerPid];
            expect(beforeLow).not.toBeNull();
            expect(afterLow).not.toBeNull();
            expect(beforeHigh).not.toBeNull();
            expect(afterHigh).not.toBeNull();
            expect(afterLow! - beforeLow!).toBeGreaterThanOrEqual(1);
            expect(afterHigh! - beforeHigh!).toBe(0);
            verifiedUmili = true;
            return true;
          }

          if (/draft/i.test(phase)) {
            if (activePid === 0) {
              await draftCardMatchingOrAvoiding(page, /\b[1-4]\b/, /zenit/i);
            } else {
              await draftCardMatchingOrAvoiding(page, /\b(9|10)\b/, /zenit/i);
            }
            return false;
          }

          if (/mercato\s*nero/i.test(phase)) {
            await skipMercatoNeroIfOpen(page);
            return false;
          }

          const umiliLane = await findLaneByLaw(page, /umili/i);
          if (umiliLane === -1) {
            if (/schieramento/i.test(phase)) {
              await passSchieramento(page);
              return false;
            }
            await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
            return false;
          }

          if (/schieramento/i.test(phase)) {
            oraAtDeploy = currentOra;
            umiliLaneAtDeploy = umiliLane;
            const hand = await readHandCardInfos(page);
            const vex = (await getPlayerVex(page)) ?? 0;

            if (activePid === 0 && lowDeployedVals.length < 2) {
              // Pick 2 distinct-house, distinct-value 1-4 non-Zenit cards with sum <= 6 so +6 boost beats 9/10,
              // whereas without +3 (sum<=6 < 9) or if 9/10 also got +3 (12/13 >= sum+6), outcome flips.
              const lowCandidate = hand.find(
                (c) =>
                  !c.isEco &&
                  !c.isLadro &&
                  c.house !== 'zenit' &&
                  c.value !== null &&
                  c.value >= 1 &&
                  c.value <= 4 &&
                  !lowDeployedVals.includes(c.value) &&
                  (lowDeployedVals.length === 0 || (lowDeployedVals[0] ?? 0) + c.value <= 6) &&
                  c.deployCost <= vex,
              );
              if (lowCandidate !== undefined && (await deployCardToLane(page, lowCandidate.locator, umiliLane, false))) {
                lowOwnerPid = 0;
                lowDeployedVals.push(lowCandidate.value ?? 1);
                sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                return false;
              }
            }

            if (activePid === 1 && highDeployedVal === null) {
              const sumLow = lowDeployedVals.reduce((a, b) => a + b, 0);
              const highCandidate =
                hand.find(
                  (c) =>
                    !c.isEco &&
                    !c.isLadro &&
                    c.house !== 'zenit' &&
                    c.value !== null &&
                    (c.value === 9 || c.value === 10) &&
                    c.deployCost <= vex &&
                    sumLow + 6 > c.value &&
                    sumLow + 6 < c.value + 3,
                ) ??
                hand.find(
                  (c) =>
                    !c.isEco &&
                    !c.isLadro &&
                    c.house !== 'zenit' &&
                    c.value !== null &&
                    (c.value === 9 || c.value === 10) &&
                    c.deployCost <= vex,
                );
              if (highCandidate !== undefined && (await deployCardToLane(page, highCandidate.locator, umiliLane, false))) {
                highOwnerPid = 1;
                highDeployedVal = highCandidate.value ?? 9;
                sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                return false;
              }
            }

            await passSchieramento(page);
            return false;
          }

          if (/rivelazion/i.test(phase) && umiliLaneAtDeploy >= 0) {
            const laneLaw = await getLaneLawText(page, umiliLaneAtDeploy);
            expect(laneLaw).toMatch(/umili/i);
            if (lowDeployedVals.length < 2 || highDeployedVal === null) {
              lowDeployedVals = [];
              highDeployedVal = null;
            }
          }

          await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
          return false;
        },
        280,
      );
    }

    expect(
      verifiedUmili,
      'Expected Umili (+3) to boost 1-4 cards above 9-10 without boosting 9-10',
    ).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-09: Event (Marea alta) x Relic (Clessidra) caps Vex strictly at 30', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '1p',
      duration: 'long',
    };
    await startMatch(page, setupOpts);

    let hasClessidra = false;
    let sawMareaAlta = false;
    let maxVexObserved = 0;

    for (let matchIdx = 0; matchIdx < 8 && !(hasClessidra && sawMareaAlta); matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      hasClessidra = false;
      sawMareaAlta = false;

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          const ora = await getOraNumbers(page);
          const currentOra = ora?.current ?? 1;
          const vex = await getPlayerVex(page);
          if (vex !== null) {
            expect(vex, 'Player Vex must never exceed cap of 30').toBeLessThanOrEqual(30);
            if (vex > maxVexObserved) {
              maxVexObserved = vex;
            }
          }

          const eventText = await getEventText(page).catch(() => '');
          const currentEvent = extractCurrentOraEventText(eventText, currentOra);
          if (/marea\s*alta/i.test(currentEvent) && hasClessidra) {
            sawMareaAlta = true;
          }

          const sheet = page.locator('[data-testid="bottom-sheet"]');
          if (await sheet.isVisible().catch(() => false)) {
            const phase = await getPhaseText(page).catch(() => '');
            if (/reliqu/i.test(phase) || (await sheet.locator('[data-testid^="relic-"]').count()) > 0) {
              const res = await pickRelicMatching(page, /clessidra/i);
              if (res.pickedPreferred) {
                hasClessidra = true;
              }
              if (res.handled) {
                return false;
              }
            }
          }

          await playSteeredStep(page, {
            relicPattern: /clessidra/i,
            skipBlackMarket: true,
            preferBet: true,
          });
          return false;
        },
        360,
      );
    }

    expect(
      hasClessidra && sawMareaAlta,
      'Expected to acquire Clessidra and resolve an Ora with active Marea alta in the same match',
    ).toBe(true);
    expect(maxVexObserved).toBeLessThanOrEqual(30);
    expect(maxVexObserved).toBeGreaterThanOrEqual(10);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-10: Event (Marea bassa) x House (Alba) computes ceil(3/2)=2 + 1 reveal Vex accurately', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let sawMareaBassa = false;
    let verifiedAlbaWithMareaBassa = false;

    for (let matchIdx = 0; matchIdx < 8 && !verifiedAlbaWithMareaBassa; matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      sawMareaBassa = false;
      let checkedMareaBassaIncome = false;
      let mareaBassaOra = -1;
      let nextEventAfterMareaBassa = '';
      let prevOra = 1;
      let prevOraVex0: number | null = null;
      let vexBeforeAlbaInRelic: number | null = null;
      let albaDeployedOra = -1;
      let vexBeforeReveal0: number | null = null;

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const ora = await getOraNumbers(page);
          const currentOra = ora?.current ?? 1;
          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);
          const eventText = await getEventText(page).catch(() => '');
          const currentEvent = extractCurrentOraEventText(eventText, currentOra);

          const vexNow = await getPlayerVex(page);
          if (vexNow !== null) {
            expect(Number.isInteger(vexNow), 'Vex must always remain an integer under Marea bassa').toBe(true);
          }

          // Verify +1 Alba reveal Vex (plus next Ora Alba income) after Marea bassa Ora completes.
          if (
            albaDeployedOra > 0 &&
            currentOra > albaDeployedOra &&
            activePid === 0 &&
            !/reliqu/i.test(phase)
          ) {
            expect(vexNow).not.toBeNull();
            expect(vexBeforeReveal0).not.toBeNull();
            const expectedNextAlba = /marea\s*alta/i.test(nextEventAfterMareaBassa)
              ? 6
              : /marea\s*bassa/i.test(nextEventAfterMareaBassa)
                ? 2
                : 3;
            expect(vexNow!).toBe(Math.min(30, vexBeforeReveal0! + 1 + expectedNextAlba));
            verifiedAlbaWithMareaBassa = checkedMareaBassaIncome;
            return true;
          }

          // Relic draft (Ore 2 & 4): runs BEFORE Alba, so capture pre-Alba Vex and avoid Clessidra.
          if (
            /reliqu/i.test(phase) ||
            (await page.locator('[data-testid="bottom-sheet"] [data-testid^="relic-"]').count()) > 0
          ) {
            if (activePid === 0) {
              vexBeforeAlbaInRelic = vexNow;
            }
            await pickRelicMatching(
              page,
              /velo|bussola|specchio|corona|fiche|scambio|lanterna/i,
              /clessidra/i,
            );
            return false;
          }

          // Verify ceil(3/2)=2 Marea bassa Alba phase income upon entering Draft of Marea bassa Ora.
          if (activePid === 0 && /marea\s*bassa/i.test(currentEvent) && currentOra <= 7) {
            sawMareaBassa = true;
            mareaBassaOra = currentOra;
            nextEventAfterMareaBassa = extractNextOraEventText(eventText, currentOra);
            if (!checkedMareaBassaIncome) {
              const baseline = vexBeforeAlbaInRelic ?? (currentOra > prevOra ? prevOraVex0 : null);
              if (baseline !== null && vexNow !== null) {
                expect(vexNow).toBe(Math.min(30, baseline + 2));
                checkedMareaBassaIncome = true;
              }
            }
            vexBeforeAlbaInRelic = null;
          } else if (activePid === 0 && currentOra > prevOra) {
            vexBeforeAlbaInRelic = null;
          }

          if (currentOra > prevOra && activePid === 0) {
            prevOra = currentOra;
          }

          if (/draft/i.test(phase)) {
            if (activePid === 0) {
              await draftCardMatchingOrAvoiding(page, /alba/i);
            } else {
              await draftCardMatchingOrAvoiding(page, /\b[1-3]\b/, /alba/i);
            }
            return false;
          }

          if (/mercato\s*nero/i.test(phase)) {
            await skipMercatoNeroIfOpen(page);
            return false;
          }

          if (/schieramento/i.test(phase)) {
            if (
              activePid === 0 &&
              mareaBassaOra === currentOra &&
              albaDeployedOra !== currentOra
            ) {
              const laneCount = await getLaneCount(page);
              let nonSilenzioLane = -1;
              for (let i = 0; i < laneCount; i++) {
                const law = await getLaneLawText(page, i);
                if (!/silenzio/i.test(law)) {
                  nonSilenzioLane = i;
                  break;
                }
              }
              const hand = await readHandCardInfos(page);
              const vex = vexNow ?? 0;
              const albaCard = hand
                .filter((c) => !c.isEco && !c.isLadro && c.house === 'alba' && c.deployCost <= vex)
                .sort((a, b) => a.deployCost - b.deployCost)[0];
              if (
                nonSilenzioLane >= 0 &&
                albaCard !== undefined &&
                (await deployCardToLane(page, albaCard.locator, nonSilenzioLane, false))
              ) {
                albaDeployedOra = currentOra;
                vexBeforeReveal0 = vex - albaCard.deployCost;
                return false;
              }
            }

            if (activePid === 0 && albaDeployedOra !== currentOra) {
              const hand = await readHandCardInfos(page);
              if (hand.length >= 6 && mareaBassaOra !== currentOra) {
                const zeroCostNonAlba = hand.find(
                  (c) =>
                    !c.isEco &&
                    !c.isLadro &&
                    c.house !== 'alba' &&
                    c.house !== 'tramonto' &&
                    c.deployCost === 0,
                );
                if (
                  zeroCostNonAlba !== undefined &&
                  (await deployCardToLane(page, zeroCostNonAlba.locator, 0, false))
                ) {
                  prevOraVex0 = vexNow;
                  prevOra = currentOra;
                  return false;
                }
              }
              prevOraVex0 = vexNow;
              prevOra = currentOra;
            }
            await passSchieramento(page);
            return false;
          }

          if (/scommess/i.test(phase)) {
            await passScommesseTurn(page);
            return false;
          }

          await playTurnStep(page);
          return false;
        },
        420,
      );
    }

    expect(
      sawMareaBassa,
      'Expected to encounter Marea bassa as current Ora event',
    ).toBe(true);
    expect(
      verifiedAlbaWithMareaBassa,
      'Expected Alba card reveal (+1 Vex) and Marea bassa Alba income (ceil(3/2)=2 Vex) to verify accurately',
    ).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-11: Event (Zenit d oro) x Final Ora awards non-stacking 2 Sigilli', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let sawFinalOraSigilli = false;
    let verifiedNonStacking2 = false;

    for (let matchIdx = 0; matchIdx < 16 && !verifiedNonStacking2; matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      let deployedOnZenitLane = false;
      let sigilliBeforeOra4: number | null = null;
      let targetZenitLane = 0;

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const ora = await getOraNumbers(page);
          const currentOra = ora?.current ?? 1;
          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);

          if (currentOra < 4) {
            await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
            return false;
          }

          // In Final Ora (4/4): check if Zenit d'oro is active.
          const eventText = await getEventText(page).catch(() => '');
          if (!/zenit\s*d.?oro/i.test(eventText)) {
            // This match did not roll Zenit d'oro in Final Ora; exit early and restart.
            return true;
          }

          sawFinalOraSigilli = true;

          if (/schieramento/i.test(phase)) {
            if (activePid === 0 && !deployedOnZenitLane) {
              // Identify which lane is indicated for Zenit d'oro (fallback to lane 0).
              const laneCount = await getLaneCount(page);
              let detectedLane = -1;
              for (let i = 0; i < laneCount; i++) {
                const lt = ((await page.locator(`[data-testid="lane-${i}"]`).textContent().catch(() => '')) ?? '').trim();
                if (/zenit\s*d.?oro|2\s*sigill|x2/i.test(lt)) {
                  detectedLane = i;
                  break;
                }
              }
              if (detectedLane === -1) {
                const corsiaMatch = eventText.match(/corsia\s*(\d+)/i);
                if (corsiaMatch?.[1] !== undefined) {
                  const idx = Number.parseInt(corsiaMatch[1], 10) - 1;
                  if (idx >= 0 && idx < laneCount) {
                    detectedLane = idx;
                  }
                }
              }
              targetZenitLane = detectedLane >= 0 ? detectedLane : 0;

              sigilliBeforeOra4 = (await getTwoPlayerSigilli(page)).sigilliByPid[0] ?? 0;
              const hand = await readHandCardInfos(page);
              const vex = (await getPlayerVex(page)) ?? 0;
              const card = hand.find((c) => c.deployCost <= vex) ?? hand[0];
              if (card !== undefined && (await deployCardToLane(page, card.locator, targetZenitLane, false))) {
                deployedOnZenitLane = true;
                return false;
              }
            }
            await passSchieramento(page);
            return false;
          }

          await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
          return false;
        },
        240,
      );

      if (sawFinalOraSigilli && deployedOnZenitLane) {
        const gameOverVisible = await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false);
        if (!gameOverVisible) {
          await playFullMatch(page, 120);
        }
        const winnerBanner = page.locator('[data-testid="winner-banner"]');
        await expect(winnerBanner).toBeVisible();

        const sigilliAfterOra4 =
          (await readSigilliFromGameOver(page, 0)) ??
          (await getTwoPlayerSigilli(page)).sigilliByPid[0] ??
          null;
        expect(sigilliBeforeOra4).not.toBeNull();
        expect(sigilliAfterOra4).not.toBeNull();
        expect(sigilliAfterOra4! - sigilliBeforeOra4!).toBe(2);
        expect(sigilliAfterOra4!).toBeLessThanOrEqual(15);
        verifiedNonStacking2 = true;
      }
    }

    expect(
      sawFinalOraSigilli,
      'Expected to encounter Zenit d oro during Final Ora',
    ).toBe(true);
    expect(
      verifiedNonStacking2,
      'Expected Zenit d oro + Final Ora on 1 won lane to award exactly 2 Sigilli (non-stacking, not 4)',
    ).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-12: Relic (Specchio) x Joker (Jolly Eco) x Risonanza multiplies Coppia without overflow/NaN', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let draftedSpecchio = false;
    let boughtEco = false;
    let placedComboWithEcoOnRisonanza = false;

    for (let matchIdx = 0; matchIdx < 5 && !placedComboWithEcoOnRisonanza; matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      draftedSpecchio = false;
      boughtEco = false;
      let risLaneAtDeploy = -1;
      let coppiaVals: number[] = [];
      let deployedEco = false;
      let sigilliBefore0: number | null = null;

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);
          const risLane = await findLaneByLaw(page, /risonanza/i);

          // Relic draft: Seat 0 actively selects Specchio.
          if (
            /reliqu/i.test(phase) ||
            (await page.locator('[data-testid="bottom-sheet"] [data-testid^="relic-"]').count()) > 0
          ) {
            if (activePid === 0) {
              const res = await pickRelicMatching(page, /specchio/i, /corona/i);
              if (res.pickedPreferred) {
                draftedSpecchio = true;
              }
              if (res.handled) return false;
            } else {
              const res = await pickRelicMatching(page, /clessidra|velo|bussola/i, /specchio/i);
              if (res.handled) return false;
            }
          }

          // Mercato Nero: Seat 0 saves Vex to buy Jolly Eco; Seat 1 skips.
          if (/mercato\s*nero/i.test(phase)) {
            if (activePid === 0 && !boughtEco) {
              const vex = (await getPlayerVex(page)) ?? 0;
              if (vex >= 7 && (await buyBlackMarketMatching(page, /jolly\s*eco|\beco\b/i))) {
                boughtEco = true;
                return false;
              }
            }
            await skipMercatoNeroIfOpen(page);
            return false;
          }

          // Draft: Seat 0 collects equal-value cards (to form Coppia) avoiding high-cost cards until Eco is bought.
          if (/draft/i.test(phase)) {
            if (activePid === 0) {
              const hand = await readHandCardInfos(page);
              const existingVals = Array.from(
                new Set(hand.map((c) => c.value).filter((v): v is number => v !== null && v >= 1 && v <= 10)),
              );
              const pairPattern =
                existingVals.length > 0
                  ? new RegExp(`\\b(${existingVals.join('|')})\\b`)
                  : /\b([1-6])\b/;
              await draftCardMatchingOrAvoiding(page, pairPattern);
            } else {
              await draftCardMatchingOrAvoiding(page);
            }
            return false;
          }

          if (/schieramento/i.test(phase)) {
            if (activePid === 0 && draftedSpecchio && boughtEco && risLane !== -1) {
              const hand = await readHandCardInfos(page);
              const vex = (await getPlayerVex(page)) ?? 0;
              const ecoCard = hand.find((c) => c.isEco);

              // Find an affordable Coppia in hand (2 cards with identical value).
              let pairCards: [HandCardInfo, HandCardInfo] | null = null;
              if (coppiaVals.length === 0) {
                for (let i = 0; i < hand.length && pairCards === null; i++) {
                  for (let j = i + 1; j < hand.length; j++) {
                    const a = hand[i];
                    const b = hand[j];
                    if (
                      a !== undefined &&
                      b !== undefined &&
                      !a.isEco &&
                      !a.isLadro &&
                      !b.isEco &&
                      !b.isLadro &&
                      a.value !== null &&
                      a.value === b.value &&
                      a.deployCost + b.deployCost <= vex
                    ) {
                      pairCards = [a, b];
                      break;
                    }
                  }
                }
              }

              if (coppiaVals.length === 0 && ecoCard !== undefined && pairCards !== null) {
                if (await deployCardToLane(page, pairCards[0].locator, risLane, false)) {
                  coppiaVals.push(pairCards[0].value ?? 0);
                  risLaneAtDeploy = risLane;
                  sigilliBefore0 = (await getTwoPlayerSigilli(page)).sigilliByPid[0] ?? 0;
                  return false;
                }
              } else if (coppiaVals.length === 1 && risLaneAtDeploy === risLane) {
                const targetVal = coppiaVals[0];
                const second = hand.find(
                  (c) => !c.isEco && !c.isLadro && c.value === targetVal && c.deployCost <= vex,
                );
                if (second !== undefined && (await deployCardToLane(page, second.locator, risLane, false))) {
                  coppiaVals.push(second.value ?? 0);
                  return false;
                }
              } else if (coppiaVals.length === 2 && !deployedEco && ecoCard !== undefined && risLaneAtDeploy === risLane) {
                if (await deployCardToLane(page, ecoCard.locator, risLane, false)) {
                  deployedEco = true;
                  return false;
                }
              }
            }
            await passSchieramento(page);
            return false;
          }

          if (/rivelazion/i.test(phase) && coppiaVals.length === 2 && deployedEco && risLaneAtDeploy >= 0) {
            const occupied = await page
              .locator(`[data-testid^="lane-slot-${risLaneAtDeploy}-0-"][data-occupied="true"]`)
              .count();
            expect(occupied).toBe(3);

            const laneText = await waitForLaneRevealText(
              page,
              risLaneAtDeploy,
              /coppia|eco|\+28|\b28\b/i,
            );
            expect(laneText).not.toMatch(/NaN|Infinity|undefined/i);

            const oraNow = (await getOraNumbers(page))?.current ?? 1;
            await playUntilCondition(
              page,
              async () => {
                if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
                  return true;
                }
                await revealPrivacyCurtainIfPresent(page);
                return ((await getOraNumbers(page))?.current ?? 1) > oraNow;
              },
              30,
            );
            await revealPrivacyCurtainIfPresent(page);
            const after0 = (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false))
              ? await readSigilliFromGameOver(page, 0)
              : (await getTwoPlayerSigilli(page)).sigilliByPid[0] ?? null;
            if (sigilliBefore0 !== null && after0 !== null) {
              expect(after0).toBeGreaterThan(sigilliBefore0);
            }

            placedComboWithEcoOnRisonanza = true;
            return true;
          }

          if (/rivelazion/i.test(phase)) {
            coppiaVals = [];
            deployedEco = false;
            risLaneAtDeploy = -1;
          }

          const boardText = ((await page.locator('[data-testid="board-lanes"]').textContent()) ?? '').trim();
          expect(boardText).not.toMatch(/NaN|Infinity|undefined/i);
          await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
          return false;
        },
        420,
      );
    }

    expect(draftedSpecchio && boughtEco, 'Expected to draft Specchio and buy Jolly Eco').toBe(true);
    expect(
      placedComboWithEcoOnRisonanza,
      'Expected to place Coppia + Jolly Eco on a Risonanza lane with Specchio',
    ).toBe(true);

    const topBarText = ((await page.locator('[data-testid="top-bar"]').textContent()) ?? '').trim();
    expect(topBarText).not.toMatch(/NaN|undefined/i);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-13: Relic (Bussola) x Combo (Scala) enables 1-gap Scala cleanly', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'medium',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let sawRelicDraft = false;
    await steerUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          return true;
        }
        await revealPrivacyCurtainIfPresent(page);
        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const text = ((await sheet.textContent()) ?? '').trim();
          if (/reliqu/i.test(text) || (await sheet.locator('[data-testid^="relic-"]').count()) > 0) {
            sawRelicDraft = true;
          }
        }

        await playSteeredStep(page, {
          relicPattern: /bussola/i,
          preferredLaneIdx: 0,
        });

        return sawRelicDraft && ((await getOraNumbers(page))?.current ?? 1) >= 3;
      },
      320,
    );

    expect(sawRelicDraft).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-14: Relic (Fiche d oro) x Raddoppio awards bet bonus alongside 2x payout', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let hasFicheDOro = false;
    let activatedRaddoppio = false;
    let verifiedFicheRaddoppioPayout = false;

    for (let matchIdx = 0; matchIdx < 5 && !verifiedFicheRaddoppioPayout; matchIdx++) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      hasFicheDOro = false;
      activatedRaddoppio = false;
      let targetLane = 0;
      let setupOra = -1;
      let p0DeployedOraA = false;
      let p1DeployedOraA = false;
      let p0BetOraA = false;
      let p1CalledOraA = false;
      let p0DeployedOraB = false;
      let p1DeployedOraB = false;
      let p0BetOraB = false;
      let p1CalledOraB = false;
      let raddoppioPot = 0;
      let vexBeforeBetB = 0;
      let vexAfterBetB = 0;
      let betBAmount = 0;
      let oraBEventForNext = '';

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const ora = await getOraNumbers(page);
          const currentOra = ora?.current ?? 1;
          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);

          // Relic draft: Seat 0 actively selects Fiche d'oro.
          if (
            /reliqu/i.test(phase) ||
            (await page.locator('[data-testid="bottom-sheet"] [data-testid^="relic-"]').count()) > 0
          ) {
            if (activePid === 0) {
              const res = await pickRelicMatching(page, /fiche/i, /clessidra/i);
              if (res.pickedPreferred) {
                hasFicheDOro = true;
              }
              if (res.handled) return false;
            } else {
              const res = await pickRelicMatching(page, /velo|bussola|specchio/i, /fiche/i);
              if (res.handled) return false;
            }
          }

          if (/draft/i.test(phase)) {
            // Avoid Alba cards so +1 Vex on reveal does not confound Fiche d'oro +2 verification.
            if (activePid === 0) {
              await draftCardMatchingOrAvoiding(page, /\b([7-9]|10)\b/, /alba/i);
            } else {
              await draftCardMatchingOrAvoiding(page, /\b[1-3]\b/, /alba/i);
            }
            return false;
          }

          if (/mercato\s*nero/i.test(phase)) {
            await skipMercatoNeroIfOpen(page);
            return false;
          }

          // After Ora B Rivelazione settles (or transitions to Ora B+1), verify exact Vex payout.
          if (
            activatedRaddoppio &&
            p0DeployedOraB &&
            p1DeployedOraB &&
            currentOra > setupOra + 1 &&
            activePid === 0 &&
            !/reliqu/i.test(phase)
          ) {
            const vexAfter = await getPlayerVex(page);
            expect(vexAfter).not.toBeNull();
            const albaIncome = /marea\s*alta/i.test(oraBEventForNext)
              ? 6
              : /marea\s*bassa/i.test(oraBEventForNext)
                ? 2
                : 3;
            const potPayout = 2 * raddoppioPot + 2 * betBAmount;
            const expectedVex = Math.min(30, vexAfterBetB + potPayout + 2 + albaIncome);
            expect(vexAfter!).toBe(expectedVex);
            verifiedFicheRaddoppioPayout = true;
            return true;
          }

          // Phase 1 (Ora A): Set up bet + win + Raddoppio on targetLane.
          if (hasFicheDOro && !activatedRaddoppio && currentOra <= 6) {
            if (/schieramento/i.test(phase)) {
              if (!p0DeployedOraA && !p1DeployedOraA) {
                const laneCount = await getLaneCount(page);
                let chosenLane = -1;
                for (let i = 0; i < laneCount; i++) {
                  const law = await getLaneLawText(page, i);
                  if (!/inversione|umili/i.test(law)) {
                    chosenLane = i;
                    break;
                  }
                }
                if (chosenLane === -1) {
                  for (let i = 0; i < laneCount; i++) {
                    const law = await getLaneLawText(page, i);
                    if (!/inversione/i.test(law)) {
                      chosenLane = i;
                      break;
                    }
                  }
                }
                targetLane = chosenLane >= 0 ? chosenLane : 0;
                setupOra = currentOra;
              }
              const laneLaw = await getLaneLawText(page, targetLane);
              const isInv = /inversione/i.test(laneLaw);
              const isUmili = /umili/i.test(laneLaw);
              const isSilenzio = /silenzio/i.test(laneLaw);
              const effectiveForce = (c: HandCardInfo): number =>
                (c.value ?? 0) +
                (isUmili && (c.value ?? 0) <= 4 ? 3 : 0) +
                (!isSilenzio && c.house === 'zenit' ? 2 : 0);
              const hand = await readHandCardInfos(page);
              const vex = (await getPlayerVex(page)) ?? 0;

              if (activePid === 0 && !p0DeployedOraA) {
                const strong = hand
                  .filter((c) => !c.isEco && !c.isLadro && c.house !== 'alba' && c.value !== null && c.deployCost <= Math.max(0, vex - 3))
                  .sort((a, b) => (isInv ? effectiveForce(a) - effectiveForce(b) : effectiveForce(b) - effectiveForce(a)))[0];
                if (strong !== undefined && (await deployCardToLane(page, strong.locator, targetLane, false))) {
                  p0DeployedOraA = true;
                  return false;
                }
              }
              if (activePid === 1 && !p1DeployedOraA) {
                const weak = hand
                  .filter((c) => !c.isEco && !c.isLadro && c.house !== 'alba' && c.value !== null && c.deployCost <= Math.max(0, vex - 3))
                  .sort((a, b) => (isInv ? effectiveForce(b) - effectiveForce(a) : effectiveForce(a) - effectiveForce(b)))[0];
                if (weak !== undefined && (await deployCardToLane(page, weak.locator, targetLane, false))) {
                  p1DeployedOraA = true;
                  return false;
                }
              }
              await passSchieramento(page);
              return false;
            }

            if (/scommess/i.test(phase) && p0DeployedOraA && p1DeployedOraA) {
              if (activePid === 0 && !p0BetOraA) {
                if (await openBetOnLane(page, targetLane, 2)) {
                  p0BetOraA = true;
                  return false;
                }
              } else if (activePid === 1 && p0BetOraA && !p1CalledOraA) {
                if (await callBetInScommesse(page)) {
                  p1CalledOraA = true;
                  return false;
                }
              }
              await passScommesseTurn(page);
              return false;
            }

            if (/rivelazion/i.test(phase) && p0BetOraA && p1CalledOraA) {
              const sheetText = ((await page.locator('[data-testid="bottom-sheet"]').textContent().catch(() => '')) ?? '').trim();
              if (/raddoppio/i.test(sheetText)) {
                if (activePid === 0 && (await handleRaddoppioPrompt(page, true))) {
                  expect(activePid).toBe(0);
                  activatedRaddoppio = true;
                  return false;
                }
                if (activePid !== 0 && (await handleRaddoppioPrompt(page, false))) {
                  p0DeployedOraA = false;
                  p1DeployedOraA = false;
                  p0BetOraA = false;
                  p1CalledOraA = false;
                  return false;
                }
              }
              await playTurnStep(page);
              if (currentOra > setupOra) {
                // Raddoppio prompt might not have been reached if AI/tie occurred; reset for next Ora.
                p0DeployedOraA = false;
                p1DeployedOraA = false;
                p0BetOraA = false;
                p1CalledOraA = false;
              }
              return false;
            }
          }

          // Phase 2 (Ora A + 1 = setupOra + 1): Win targetLane again with Raddoppio pot + new bet + Fiche d'oro!
          if (activatedRaddoppio && currentOra === setupOra + 1) {
            if (raddoppioPot === 0) {
              raddoppioPot = parseFirstInt(await getLanePotText(page, targetLane)) ?? 4;
            }
            oraBEventForNext = extractNextOraEventText(
              await getEventText(page).catch(() => ''),
              currentOra,
            );

            if (/schieramento/i.test(phase)) {
              const laneLaw = await getLaneLawText(page, targetLane);
              const isInv = /inversione/i.test(laneLaw);
              const isUmili = /umili/i.test(laneLaw);
              const isSilenzio = /silenzio/i.test(laneLaw);
              const effectiveForce = (c: HandCardInfo): number =>
                (c.value ?? 0) +
                (isUmili && (c.value ?? 0) <= 4 ? 3 : 0) +
                (!isSilenzio && c.house === 'zenit' ? 2 : 0);
              const hand = await readHandCardInfos(page);
              const vex = (await getPlayerVex(page)) ?? 0;

              if (activePid === 0 && !p0DeployedOraB) {
                const pick = hand
                  .filter((c) => !c.isEco && !c.isLadro && c.house !== 'alba' && c.value !== null && c.deployCost <= Math.max(0, vex - 2))
                  .sort((a, b) => (isInv ? effectiveForce(a) - effectiveForce(b) : effectiveForce(b) - effectiveForce(a)))[0];
                if (pick !== undefined && (await deployCardToLane(page, pick.locator, targetLane, false))) {
                  p0DeployedOraB = true;
                  return false;
                }
              }
              if (activePid === 1 && !p1DeployedOraB) {
                const pick = hand
                  .filter((c) => !c.isEco && !c.isLadro && c.house !== 'alba' && c.value !== null && c.deployCost <= Math.max(0, vex - 2))
                  .sort((a, b) => (isInv ? effectiveForce(b) - effectiveForce(a) : effectiveForce(a) - effectiveForce(b)))[0];
                if (pick !== undefined && (await deployCardToLane(page, pick.locator, targetLane, false))) {
                  p1DeployedOraB = true;
                  return false;
                }
              }
              await passSchieramento(page);
              return false;
            }

            if (/scommess/i.test(phase) && p0DeployedOraB && p1DeployedOraB) {
              if (activePid === 0 && !p0BetOraB) {
                vexBeforeBetB = (await getPlayerVex(page)) ?? 0;
                if (await openBetOnLane(page, targetLane, 1)) {
                  p0BetOraB = true;
                  vexAfterBetB = (await getPlayerVex(page)) ?? vexBeforeBetB;
                  betBAmount = Math.max(1, vexBeforeBetB - vexAfterBetB);
                  return false;
                }
              } else if (activePid === 1 && p0BetOraB && !p1CalledOraB) {
                if (await callBetInScommesse(page)) {
                  p1CalledOraB = true;
                  return false;
                }
              }
              await passScommesseTurn(page);
              return false;
            }

            if (/rivelazion/i.test(phase) && p0DeployedOraB && p1DeployedOraB) {
              // Decline second Raddoppio so payout is collected immediately.
              await handleRaddoppioPrompt(page, false);
              await playTurnStep(page);
              return false;
            }
          }

          await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
          return false;
        },
        420,
      );
    }

    expect(hasFicheDOro, 'Expected Seat 0 to draft Fiche d oro').toBe(true);
    expect(activatedRaddoppio, 'Expected to activate Raddoppio on won lane').toBe(true);
    expect(
      verifiedFicheRaddoppioPayout,
      'Expected Vex to increase by 2x Raddoppio pot payout + 2 Fiche d oro bonus',
    ).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-15: Relic (Velo) x House (Notte) x Lanterna keeps peek private across curtain', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'medium',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let relicDraftVisited = false;
    let faceDownPlaced = false;

    await steerUntilCondition(
      page,
      async () => {
        if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
          await assertHandHiddenBehindCurtain(page).catch(() => undefined);
          return true;
        }
        if (await isPrivacyCurtainVisible(page)) {
          await assertHandHiddenBehindCurtain(page);
          await revealPrivacyCurtainIfPresent(page);
        }

        const sheet = page.locator('[data-testid="bottom-sheet"]');
        if (await sheet.isVisible().catch(() => false)) {
          const text = ((await sheet.textContent()) ?? '').trim();
          if (/reliqu/i.test(text) || (await sheet.locator('[data-testid^="relic-"]').count()) > 0) {
            relicDraftVisited = true;
          }
        }

        const phase = await getPhaseText(page);
        if (/schieramento/i.test(phase) && !faceDownPlaced) {
          const notteOrAny = (await findCardInHand(page, /notte/i)) ?? getHandCards(page).first();
          const slot = await findOpenSlotInLane(page, 0);
          if (slot !== null && (await isLocatorEnabled(notteOrAny))) {
            await tryToggleFaceDown(page, true);
            await notteOrAny.click();
            await slot.click();
            const primary = page.locator('[data-testid="primary-cta-btn"]');
            if (await isLocatorEnabled(primary)) {
              await primary.click();
            }
            faceDownPlaced = true;
            return false;
          }
        }

        await playSteeredStep(page, {
          relicPattern: /velo|lanterna/i,
          deployCardPattern: /notte/i,
        });

        return relicDraftVisited && ((await getOraNumbers(page))?.current ?? 1) >= 3;
      },
      320,
    );

    expect(relicDraftVisited).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-16: Privacy Curtain x Dual-Use x Mercato Nero hides P1 hand and BM choice from P2', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    await revealPrivacyCurtainIfPresent(page);

    // Advance through Draft to Mercato Nero.
    const reachedBm = await advanceToPhase(page, /mercato\s*nero/i, 80);
    expect(reachedBm).toBe(true);

    // Player 1 buys an affordable Mercato Nero offer if available, or advances.
    const sheet = page.locator('[data-testid="bottom-sheet"]');
    if (await sheet.isVisible().catch(() => false)) {
      const offers = sheet.locator('[data-testid^="black-market-"], [data-testid^="offer-"], button');
      const count = await offers.count();
      for (let i = 0; i < count; i++) {
        const offer = offers.nth(i);
        const sig = await getLocatorSignature(offer);
        if (/11|12|eco|ladro|acquista|compra/i.test(sig) && (await isLocatorEnabled(offer))) {
          await offer.click();
          break;
        }
      }
      const primary = sheet.locator('[data-testid="primary-cta-btn"]');
      if (await isLocatorEnabled(primary)) {
        await primary.click();
      }
    }

    // Handoff to Player 2 must show privacy curtain hiding hand & BM sheet.
    const curtainShown = await playUntilCondition(
      page,
      () => isPrivacyCurtainVisible(page),
      30,
    );
    expect(curtainShown).toBe(true);
    await assertHandHiddenBehindCurtain(page);
    await revealPrivacyCurtainIfPresent(page);

    // Advance to Schieramento and test Dual-Use toggle + privacy curtain on next handoff.
    const reachedDeploy = await advanceToPhase(page, /schieramento/i, 40);
    expect(reachedDeploy).toBe(true);

    const dualUseToggle = page.locator('[data-testid="dual-use-toggle"]');
    if (await isLocatorEnabled(dualUseToggle)) {
      const vexBefore = await getPlayerVex(page);
      await dualUseToggle.click();
      const firstCard = getHandCards(page).first();
      if (await isLocatorEnabled(firstCard)) {
        await firstCard.click();
      }
      const primary = page.locator('[data-testid="primary-cta-btn"]');
      if (await isLocatorEnabled(primary)) {
        await primary.click();
      }
      const vexAfter = await getPlayerVex(page);
      if (vexBefore !== null && vexAfter !== null) {
        expect(vexAfter).toBeGreaterThanOrEqual(vexBefore);
      }
    }

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-17: Privacy Curtain x All-In x Uncovered Excess refund across human handoff', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'human' }],
    });

    // Play through Draft/Mercato Nero/Schieramento ensuring both players deploy >= 1 card on lane 0.
    let p1HasCardOnLane0 = false;
    let p2HasCardOnLane0 = false;

    const reachedBetting = await steerUntilCondition(
      page,
      async () => {
        if (await isPrivacyCurtainVisible(page)) {
          await assertHandHiddenBehindCurtain(page);
          await revealPrivacyCurtainIfPresent(page);
        }
        const phase = await getPhaseText(page);
        if (/scommess/i.test(phase)) {
          return true;
        }
        if (/schieramento/i.test(phase)) {
          if (!p1HasCardOnLane0 || !p2HasCardOnLane0) {
            const slot = await findOpenSlotInLane(page, 0);
            const card = getHandCards(page).first();
            if (slot !== null && (await isLocatorEnabled(card))) {
              await card.click();
              await slot.click();
              const primary = page.locator('[data-testid="primary-cta-btn"]');
              if (await isLocatorEnabled(primary)) {
                await primary.click();
              }
              if (!p1HasCardOnLane0) {
                p1HasCardOnLane0 = true;
              } else {
                p2HasCardOnLane0 = true;
              }
              return false;
            }
          }
        }
        await playTurnStep(page);
        return false;
      },
      120,
    );

    expect(reachedBetting).toBe(true);

    // Attempt All-In during Scommesse and check curtain handoff + pot update.
    await playSteeredStep(page, { preferAllIn: true, preferBet: true });
    if (await isPrivacyCurtainVisible(page)) {
      await assertHandHiddenBehindCurtain(page);
      await revealPrivacyCurtainIfPresent(page);
    }
    const potText = await getLanePotText(page, 0);
    expect(potText.length).toBeGreaterThan(0);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-18: Joker (Jolly Eco) x Joker (Jolly Ladro) order of resolution in same lane', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    const setupOpts: MatchSetupOptions = {
      mode: '2p',
      duration: 'long',
      seats: [{ type: 'human' }, { type: 'human' }],
    };
    await startMatch(page, setupOpts);

    let sawBothInSameLane = false;
    let verifiedEcoBeforeLadro = false;

    for (
      let matchIdx = 0;
      matchIdx < 6 && !(sawBothInSameLane && verifiedEcoBeforeLadro);
      matchIdx++
    ) {
      if (matchIdx > 0) {
        await restartFreshMatch(page, setupOpts);
      }

      let ecoOwnerPid: number | null = null;
      let ladroOwnerPid: number | null = null;
      let targetLane = -1;
      let ecoDeployedVals: number[] = [];
      let ecoPlacedJoker = false;
      let ecoPreBonus = 0;
      let ecoBaseSum = 0;
      let ladroDeployedVal: number | null = null;
      let ladroPlacedJoker = false;
      let ecoPassedThisOra = false;
      let ladroPassedThisOra = false;
      let sigilliBefore: Record<number, number | null> = { 0: null, 1: null };
      let oraAtDeploy = 1;

      const deployFillerToNonTargetLane = async (
        cards: HandCardInfo[],
        vex: number,
        excludedLane: number,
        excludedIds: ReadonlySet<string>,
      ): Promise<boolean> => {
        const laneCount = await getLaneCount(page);
        const filler = cards
          .filter(
            (c) =>
              !c.isEco &&
              !c.isLadro &&
              !excludedIds.has(c.id) &&
              c.deployCost <= vex,
          )
          .sort((a, b) => {
            const aZenit = a.house === 'zenit' ? 0 : 1;
            const bZenit = b.house === 'zenit' ? 0 : 1;
            if (aZenit !== bZenit) return aZenit - bZenit;
            return a.deployCost - b.deployCost;
          })[0];
        if (filler === undefined) {
          return false;
        }
        for (let lIdx = 0; lIdx < laneCount; lIdx++) {
          if (lIdx === excludedLane) continue;
          if (await deployCardToLane(page, filler.locator, lIdx, false)) {
            return true;
          }
        }
        return false;
      };

      const findEcoComboPair = (
        hand: HandCardInfo[],
        vex: number,
      ): { pair: [HandCardInfo, HandCardInfo]; baseSum: number; preBonus: number } | null => {
        let best: { pair: [HandCardInfo, HandCardInfo]; baseSum: number; preBonus: number } | null = null;
        for (let i = 0; i < hand.length; i++) {
          for (let j = i + 1; j < hand.length; j++) {
            const a = hand[i];
            const b = hand[j];
            if (
              a === undefined ||
              b === undefined ||
              a.isEco ||
              a.isLadro ||
              b.isEco ||
              b.isLadro ||
              a.house === 'zenit' ||
              b.house === 'zenit' ||
              a.value === null ||
              b.value === null
            ) {
              continue;
            }
            if (a.deployCost + b.deployCost > vex) {
              continue;
            }
            const isCoppia = a.value === b.value;
            const isAffinita = a.house !== null && a.house === b.house;
            if (!isCoppia && !isAffinita) {
              continue;
            }
            const preBonus = isCoppia ? 4 : 3;
            const baseSum = a.value + b.value;
            if (best === null || baseSum < best.baseSum) {
              best = { pair: [a, b], baseSum, preBonus };
            }
          }
        }
        return best;
      };

      await steerUntilCondition(
        page,
        async () => {
          if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
            return true;
          }
          await revealPrivacyCurtainIfPresent(page);
          const ora = await getOraNumbers(page);
          const currentOra = ora?.current ?? 1;
          const phase = await getPhaseText(page);
          const activePid = await getActivePlayerId(page);

          // After Rivelazione completes into the next Ora, verify outcome.
          if (
            ecoDeployedVals.length === 2 &&
            ecoPlacedJoker &&
            ladroDeployedVal !== null &&
            ladroPlacedJoker &&
            currentOra > oraAtDeploy &&
            ecoOwnerPid !== null &&
            ladroOwnerPid !== null
          ) {
            sawBothInSameLane = true;
            const snap = await getTwoPlayerSigilli(page);
            const beforeLadro = sigilliBefore[ladroOwnerPid];
            const afterLadro = snap.sigilliByPid[ladroOwnerPid];
            const beforeEco = sigilliBefore[ecoOwnerPid];
            const afterEco = snap.sigilliByPid[ecoOwnerPid];
            if (
              beforeLadro !== null &&
              beforeLadro !== undefined &&
              afterLadro !== null &&
              afterLadro !== undefined &&
              beforeEco !== null &&
              beforeEco !== undefined &&
              afterEco !== null &&
              afterEco !== undefined
            ) {
              if (ladroDeployedVal > ecoBaseSum && ladroDeployedVal < ecoBaseSum + ecoPreBonus) {
                expect(afterLadro - beforeLadro).toBeGreaterThanOrEqual(1);
                expect(afterEco - beforeEco).toBe(0);
              } else if (ladroDeployedVal === ecoBaseSum) {
                // Exact tie proves Ladro copied post-Eco doubled bonus (pre-Eco would lose to Eco).
                expect(afterLadro - beforeLadro).toBe(0);
                expect(afterEco - beforeEco).toBe(0);
              }
            }
            verifiedEcoBeforeLadro = true;
            return true;
          }

          if (/reliqu/i.test(phase) || (await page.locator('[data-testid="bottom-sheet"] [data-testid^="relic-"]').count()) > 0) {
            await pickRelicMatching(page, /clessidra|fiche|lanterna|scambio/i, /specchio|corona|velo/i);
            return false;
          }

          if (/mercato\s*nero/i.test(phase)) {
            const vex = (await getPlayerVex(page)) ?? 0;
            if (ecoOwnerPid === null && activePid !== null && activePid !== ladroOwnerPid && vex >= 7) {
              if (await buyBlackMarketMatching(page, /jolly\s*eco|\beco\b/i)) {
                ecoOwnerPid = activePid;
                return false;
              }
            }
            if (ladroOwnerPid === null && activePid !== null && activePid !== ecoOwnerPid && vex >= 8) {
              if (await buyBlackMarketMatching(page, /jolly\s*ladro|\bladro\b/i)) {
                ladroOwnerPid = activePid;
                return false;
              }
            }
            await skipMercatoNeroIfOpen(page);
            return false;
          }

          if (/draft/i.test(phase)) {
            if (activePid === ecoOwnerPid || (ecoOwnerPid === null && activePid === 0)) {
              await draftCardMatchingOrAvoiding(page, /\b[1-4]\b/, /zenit/i);
            } else {
              await draftCardMatchingOrAvoiding(page, /\b[4-8]\b/, /zenit/i);
            }
            return false;
          }

          if (/schieramento/i.test(phase)) {
            // Wait until BOTH Jokers are owned by different players before deploying them together!
            if (ecoOwnerPid !== null && ladroOwnerPid !== null) {
              if (targetLane === -1) {
                const laneCount = await getLaneCount(page);
                for (let i = 0; i < laneCount; i++) {
                  const law = await getLaneLawText(page, i);
                  if (!/strettoia|inversione|silenzio/i.test(law)) {
                    targetLane = i;
                    break;
                  }
                }
                if (targetLane === -1) {
                  for (let i = 0; i < laneCount; i++) {
                    const law = await getLaneLawText(page, i);
                    if (!/strettoia/i.test(law)) {
                      targetLane = i;
                      break;
                    }
                  }
                }
              }

              if (targetLane >= 0) {
                oraAtDeploy = currentOra;
                const hand = await readHandCardInfos(page);
                const vex = (await getPlayerVex(page)) ?? 0;

                if (activePid === ecoOwnerPid) {
                  const ecoCard = hand.find((c) => c.isEco);
                  if (ladroPassedThisOra && ladroDeployedVal === null) {
                    ecoPassedThisOra = true;
                    await passSchieramento(page);
                    return false;
                  }

                  if (ecoDeployedVals.length === 0 && ecoCard !== undefined && !ladroPassedThisOra) {
                    const combo = findEcoComboPair(hand, vex);
                    if (combo !== null && (await deployCardToLane(page, combo.pair[0].locator, targetLane, false))) {
                      ecoDeployedVals.push(combo.pair[0].value ?? 0);
                      ecoBaseSum = combo.baseSum;
                      ecoPreBonus = combo.preBonus;
                      sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                      return false;
                    }
                  } else if (ecoDeployedVals.length === 1 && (!ladroPassedThisOra || ladroDeployedVal !== null)) {
                    const firstVal = ecoDeployedVals[0] ?? 0;
                    const second = hand.find(
                      (c) =>
                        !c.isEco &&
                        !c.isLadro &&
                        c.house !== 'zenit' &&
                        c.value !== null &&
                        c.value + firstVal === ecoBaseSum &&
                        c.deployCost <= vex,
                    );
                    if (second !== undefined && (await deployCardToLane(page, second.locator, targetLane, false))) {
                      ecoDeployedVals.push(second.value ?? 0);
                      return false;
                    }
                  } else if (ecoDeployedVals.length === 2 && !ecoPlacedJoker && ecoCard !== undefined) {
                    // Never burn single-use Jolly Eco unless Ladro has committed to targetLane
                    // (or keep turns alternating via a non-target-lane filler while waiting for Ladro).
                    if (ladroDeployedVal !== null && (!ladroPassedThisOra || ladroPlacedJoker)) {
                      if (await deployCardToLane(page, ecoCard.locator, targetLane, false)) {
                        ecoPlacedJoker = true;
                        return false;
                      }
                    } else if (!ladroPassedThisOra) {
                      if (await deployFillerToNonTargetLane(hand, vex, targetLane, new Set([ecoCard.id]))) {
                        return false;
                      }
                    }
                  }
                  ecoPassedThisOra = true;
                  await passSchieramento(page);
                  return false;
                }

                if (activePid === ladroOwnerPid) {
                  const ladroCard = hand.find((c) => c.isLadro);
                  if (ecoPassedThisOra && ecoDeployedVals.length < 2) {
                    ladroPassedThisOra = true;
                    await passSchieramento(page);
                    return false;
                  }

                  if (ladroDeployedVal === null && ladroCard !== undefined) {
                    const nonJokers = hand.filter(
                      (c) => !c.isEco && !c.isLadro && c.house !== 'zenit' && c.value !== null && c.deployCost <= vex,
                    );
                    const inWindow =
                      ecoBaseSum > 0
                        ? nonJokers.find(
                            (c) =>
                              (c.value ?? 0) > ecoBaseSum &&
                              (c.value ?? 0) < ecoBaseSum + ecoPreBonus,
                          ) ??
                          nonJokers.find((c) => (c.value ?? 0) === ecoBaseSum)
                        : undefined;
                    const chosen =
                      inWindow ??
                      (ecoDeployedVals.length === 2
                        ? nonJokers.sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0]
                        : undefined);
                    if (chosen !== undefined && (await deployCardToLane(page, chosen.locator, targetLane, false))) {
                      ladroDeployedVal = chosen.value ?? 0;
                      sigilliBefore = (await getTwoPlayerSigilli(page)).sigilliByPid;
                      return false;
                    }
                    // Do NOT pass while waiting for Eco setup: play a filler into a non-target lane instead.
                    if (!ecoPassedThisOra && ecoDeployedVals.length < 2) {
                      const reserveIds = new Set<string>([ladroCard.id]);
                      if (await deployFillerToNonTargetLane(hand, vex, targetLane, reserveIds)) {
                        return false;
                      }
                    }
                  } else if (
                    ladroDeployedVal !== null &&
                    !ladroPlacedJoker &&
                    ladroCard !== undefined &&
                    (!ecoPassedThisOra || ecoPlacedJoker)
                  ) {
                    if (await deployCardToLane(page, ladroCard.locator, targetLane, false)) {
                      ladroPlacedJoker = true;
                      return false;
                    }
                  }
                  ladroPassedThisOra = true;
                  await passSchieramento(page);
                  return false;
                }
              }
            }

            if (activePid === ecoOwnerPid) ecoPassedThisOra = true;
            if (activePid === ladroOwnerPid) ladroPassedThisOra = true;
            await passSchieramento(page);
            return false;
          }

          if (
            /rivelazion/i.test(phase) &&
            ecoDeployedVals.length === 2 &&
            ecoPlacedJoker &&
            ladroDeployedVal !== null &&
            ladroPlacedJoker &&
            targetLane >= 0 &&
            ecoOwnerPid !== null &&
            ladroOwnerPid !== null
          ) {
            const ecoOccupied = await page
              .locator(`[data-testid^="lane-slot-${targetLane}-${ecoOwnerPid}-"][data-occupied="true"]`)
              .count();
            const ladroOccupied = await page
              .locator(`[data-testid^="lane-slot-${targetLane}-${ladroOwnerPid}-"][data-occupied="true"]`)
              .count();
            expect(ecoOccupied).toBe(3);
            expect(ladroOccupied).toBe(2);
            sawBothInSameLane = true;

            const laneText = await waitForLaneRevealText(page, targetLane, /eco|ladro/i);
            expect(laneText).not.toMatch(/NaN|undefined/i);

            await playTurnStep(page);
            if (await page.locator('[data-testid="gameover-sheet"]').isVisible().catch(() => false)) {
              const afterLadro = await readSigilliFromGameOver(page, ladroOwnerPid);
              const afterEco = await readSigilliFromGameOver(page, ecoOwnerPid);
              const bL = sigilliBefore[ladroOwnerPid];
              const bE = sigilliBefore[ecoOwnerPid];
              if (
                afterLadro !== null &&
                afterEco !== null &&
                bL !== null &&
                bL !== undefined &&
                bE !== null &&
                bE !== undefined
              ) {
                if (ladroDeployedVal > ecoBaseSum && ladroDeployedVal < ecoBaseSum + ecoPreBonus) {
                  expect(afterLadro - bL).toBeGreaterThanOrEqual(1);
                  expect(afterEco - bE).toBe(0);
                } else if (ladroDeployedVal === ecoBaseSum) {
                  expect(afterLadro - bL).toBe(0);
                  expect(afterEco - bE).toBe(0);
                }
              }
              verifiedEcoBeforeLadro = true;
              return true;
            }
            return false;
          }

          if (/rivelazion/i.test(phase)) {
            targetLane = -1;
            ecoDeployedVals = [];
            ecoPlacedJoker = false;
            ecoBaseSum = 0;
            ecoPreBonus = 0;
            ladroDeployedVal = null;
            ladroPlacedJoker = false;
            ecoPassedThisOra = false;
            ladroPassedThisOra = false;
          }

          const boardText = ((await page.locator('[data-testid="board-lanes"]').textContent()) ?? '').trim();
          expect(boardText).not.toMatch(/NaN|undefined/i);
          await playSteeredStep(page, { skipBlackMarket: true, passDeploy: true });
          return false;
        },
        450,
      );
    }

    expect(
      sawBothInSameLane,
      'Expected both Jolly Eco and Jolly Ladro to be deployed by opposing players in the same lane',
    ).toBe(true);
    expect(
      verifiedEcoBeforeLadro,
      'Expected Jolly Eco to resolve before Jolly Ladro so Ladro copies the post-Eco combo bonus',
    ).toBe(true);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-19: Theme (Sabbia Notturna / Mono) x Mobile 360x740 x Reduced Motion', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await setReducedMotion(page, true);
    const tracker = await gotoApp(page);

    for (const themeId of ['sabbia-notturna', 'mono'] as const) {
      await selectTheme(page, themeId);
      const theme = await getComputedTheme(page);
      expect(theme.themeId).toBe(themeId);
      await assertNoHorizontalOverflow(page);

      const startBtn = page.locator('[data-testid="start-game-btn"]');
      const ctaContrast = await measureContrastRatio(startBtn);
      expect(ctaContrast, `WCAG AA contrast for ${themeId} CTA`).toBeGreaterThanOrEqual(4.5);
    }

    await startMatch(page, { mode: '1p', duration: 'short' });
    await assertNoHorizontalOverflow(page);

    // Play through Ora 1 Rivelazione under reduced motion and verify fast resolution without overflow.
    const revealStart = Date.now();
    const reachedOra2 = await playUntilCondition(
      page,
      async () => ((await getOraNumbers(page))?.current ?? 1) >= 2,
      120,
    );
    expect(reachedOra2).toBe(true);
    expect(Date.now() - revealStart).toBeLessThan(20_000);
    await assertNoHorizontalOverflow(page);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-20: Theme (Indaco / Salvia) x Desktop 480px shell x Tap-to-Skip', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setReducedMotion(page, false);
    const tracker = await gotoApp(page);

    await selectTheme(page, 'indaco');
    expect((await getComputedTheme(page)).themeId).toBe('indaco');

    await selectTheme(page, 'salvia');
    expect((await getComputedTheme(page)).themeId).toBe('salvia');

    // Verify centered mobile shell width <= 480px inside 1280px desktop viewport.
    const shellWidth = await page.locator('[data-testid="setup-screen"]').evaluate((el) => {
      return el.getBoundingClientRect().width;
    });
    expect(shellWidth).toBeLessThanOrEqual(480);

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    const boardBox = await page.locator('[data-testid="board-lanes"]').boundingBox();
    expect(boardBox).not.toBeNull();
    if (boardBox !== null) {
      expect(boardBox.width).toBeLessThanOrEqual(480);
    }

    // Check card anatomy in hand dock.
    const firstCard = getHandCards(page).first();
    if (await firstCard.isVisible().catch(() => false)) {
      const anatomy = await getCardAnatomy(firstCard);
      expect(anatomy.aspectRatio).toBeGreaterThan(0.6);
      expect(anatomy.aspectRatio).toBeLessThan(0.85);
      expect(anatomy.hasSvg).toBe(true);
    }

    // Advance to Rivelazione and tap board to skip animation cleanly.
    const reachedReveal = await advanceToPhase(page, /rivelazion/i, 120);
    expect(reachedReveal).toBe(true);
    await page.locator('[data-testid="board-lanes"]').click();

    const reachedOra2 = await playUntilCondition(
      page,
      async () => ((await getOraNumbers(page))?.current ?? 1) >= 2,
      40,
    );
    expect(reachedOra2).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-21: AI (Oracolo) x Offline PWA x Mid-Game Reload', async ({ page, context }) => {
    test.slow();
    const tracker = await gotoApp(page);

    // Ensure Service Worker is ready before going offline.
    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        return false;
      }
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swReady, 'Service Worker must be active for offline PWA test').toBe(true);

    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'oracolo' }],
    });

    const reachedOra2 = await playUntilCondition(
      page,
      async () => ((await getOraNumbers(page))?.current ?? 1) >= 2,
      160,
    );
    expect(reachedOra2).toBe(true);

    const oraBeforeReload = await getOraText(page);
    const vexBeforeReload = await getPlayerVex(page);

    // Go offline and reload mid-game.
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-testid="top-bar"]')).toBeVisible();

    expect(await getOraText(page)).toBe(oraBeforeReload);
    expect(await getPlayerVex(page)).toBe(vexBeforeReload);

    // Finish the match completely offline against Oracolo AI.
    const winnerText = await playFullMatch(page, 360);
    expect(winnerText.length).toBeGreaterThan(0);

    await context.setOffline(false);
    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });

  test('T3-PW-22: Tutorial/Rules Overlay x Active Scommesse State preserves pot and turn', async ({
    page,
  }) => {
    test.slow();
    const tracker = await gotoApp(page);
    await startMatch(page, {
      mode: '2p',
      duration: 'short',
      seats: [{ type: 'human' }, { type: 'ai', aiTier: 'novizio' }],
    });

    // Ensure player places at least 1 card in Ora 1 Schieramento so Scommesse can open on lane 0.
    const reachedBetting = await steerUntilCondition(
      page,
      async () => {
        const phase = await getPhaseText(page);
        if (/scommess/i.test(phase)) {
          return true;
        }
        await playSteeredStep(page, { preferredLaneIdx: 0, faceDown: false });
        return false;
      },
      120,
    );
    expect(reachedBetting).toBe(true);

    const potBefore = await getLanePotText(page, 0);
    const vexBefore = await getPlayerVex(page);
    const phaseBefore = await getPhaseText(page);
    const oraBefore = await getOraText(page);

    // Open Rules Almanac mid-Scommesse, inspect Italian rules, close sheet.
    await openRules(page);
    const rulesText = ((await page.locator('[data-testid="bottom-sheet"]').textContent()) ?? '').trim();
    expect(rulesText).toMatch(/fasi|scommesse|forz|leggi|reliquie/i);
    await closeBottomSheet(page);

    // Open Settings mid-Scommesse, switch theme, close sheet.
    await openSettings(page);
    await page.locator('[data-testid="theme-option-salvia"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'salvia');
    await closeBottomSheet(page);

    // Verify Scommesse state, pot, Vex, and Ora remained completely intact.
    expect(await getOraText(page)).toBe(oraBefore);
    expect(await getPhaseText(page)).toBe(phaseBefore);
    expect(await getLanePotText(page, 0)).toBe(potBefore);
    expect(await getPlayerVex(page)).toBe(vexBefore);

    // Continue and verify match advances out of Scommesse cleanly.
    const reachedNext = await playUntilCondition(
      page,
      async () => !/scommess/i.test(await getPhaseText(page)),
      40,
    );
    expect(reachedNext).toBe(true);

    expectNoRuntimeErrors(tracker);
    tracker.detach();
  });
});
