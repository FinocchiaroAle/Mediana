import { MAX_OPEN_BET, MAX_RAISE_AMOUNT } from '../engine/constants.ts';
import type {
  AITier,
  Card,
  GameMode,
  PlayerSetupConfig,
  PublicGameView,
  PublicLaneView,
  RelicId,
} from '../engine/types.ts';
import type { AllModeStats, SetupConfigSelection, UserSettings } from '../storage/store.ts';
import { animateScoreRollup } from '../motion/choreographies.ts';
import { createGeometricAvatarSvg, DEFAULT_AVATAR, type AvatarConfig } from './avatar.ts';
import { createCardElement } from './cardComponent.ts';
import { createPokerChipStack } from './chips.ts';
import {
  AI_TIER_LABELS,
  DURATION_LABELS,
  HOUSE_LABELS,
  HOUSE_POWERS,
  LAW_INFO,
  MODE_LABELS,
  MODE_SUBLABELS,
  QUICK_GUIDE_SECTIONS,
  RELIC_INFO,
  THEMES,
  describeCardItalian,
  type ThemeId,
} from './i18n.ts';
import { createUiIconSvg } from './icons.ts';
import { computeLanePotTotal, computeVisiblePlayerForce } from './laneRow.ts';

export type HomeTab = 'home' | 'friends' | 'profile';

/**
 * Splits `total` Draft cards into centered balanced rows of <= 4 cards,
 * guaranteeing NO single orphan card left alone on the final row.
 */
export function computeBalancedDraftRows(cards: readonly Card[]): readonly (readonly Card[])[] {
  const n = cards.length;
  if (n <= 4) return n === 0 ? [] : [cards];

  const rowCounts: number[] = [];
  if (n === 5) rowCounts.push(3, 2);
  else if (n === 6) rowCounts.push(3, 3);
  else if (n === 7) rowCounts.push(4, 3);
  else if (n === 8) rowCounts.push(4, 4);
  else if (n === 9) rowCounts.push(3, 3, 3);
  else if (n === 10) rowCounts.push(4, 3, 3);
  else if (n === 11) rowCounts.push(4, 4, 3);
  else {
    let rem = n;
    while (rem > 0) {
      if (rem === 5) {
        rowCounts.push(3, 2);
        rem = 0;
      } else if (rem === 6) {
        rowCounts.push(3, 3);
        rem = 0;
      } else {
        const take = Math.min(4, rem);
        rowCounts.push(take);
        rem -= take;
      }
    }
  }

  const rows: Card[][] = [];
  let cursor = 0;
  for (const cnt of rowCounts) {
    rows.push(cards.slice(cursor, cursor + cnt));
    cursor += cnt;
  }
  return rows;
}

export interface SheetButtonSpec {
  readonly label: string;
  readonly testId: string;
  readonly variant?: 'primary' | 'danger' | 'ghost';
  readonly disabled?: boolean;
  readonly onClick: () => void;
}

export function buildBottomSheet(options: {
  readonly title: string;
  readonly subtitle?: string;
  readonly testId?: string;
  readonly center?: boolean;
  readonly belowTopBar?: boolean;
  readonly draftBody?: boolean;
  readonly dismissible?: boolean;
  readonly onBack?: () => void;
  readonly content: HTMLElement;
  readonly primary?: SheetButtonSpec;
  readonly secondary?: SheetButtonSpec;
}): HTMLElement {
  const backdrop = document.createElement('div');
  backdrop.className = `sheet-backdrop${options.center ? ' sheet-backdrop--center' : ''}${
    options.belowTopBar ? ' sheet-backdrop--below-topbar' : ''
  }`;
  if (options.dismissible !== false && options.onBack !== undefined) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) options.onBack?.();
    });
  }

  const sheet = document.createElement('section');
  sheet.className = 'bottom-sheet';
  sheet.setAttribute('data-testid', options.testId ?? 'bottom-sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', options.title);

  const header = document.createElement('header');
  header.className = 'sheet-header';

  if (options.onBack !== undefined) {
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'icon-btn';
    backBtn.setAttribute('data-testid', 'sheet-back-btn');
    backBtn.setAttribute('aria-label', 'Torna indietro');
    backBtn.append(createUiIconSvg('back', 20));
    backBtn.addEventListener('click', options.onBack);
    header.append(backBtn);
  }

  const titleWrap = document.createElement('div');
  titleWrap.className = 'sheet-title-wrap';
  const h = document.createElement('h2');
  h.className = 'sheet-title';
  h.textContent = options.title;
  titleWrap.append(h);
  if (options.subtitle !== undefined) {
    const sub = document.createElement('p');
    sub.className = 'sheet-subtitle';
    sub.textContent = options.subtitle;
    titleWrap.append(sub);
  }
  header.append(titleWrap);

  const body = document.createElement('div');
  body.className = `sheet-body${options.draftBody ? ' sheet-body--draft' : ''}`;
  body.append(options.content);

  sheet.append(header, body);

  if (options.primary !== undefined || options.secondary !== undefined) {
    const footer = document.createElement('footer');
    footer.className = 'sheet-footer';
    const appendBtn = (spec: SheetButtonSpec) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn--full${
        spec.variant === 'primary'
          ? ' btn--primary'
          : spec.variant === 'danger'
            ? ' btn--danger'
            : ' btn--ghost'
      }`;
      b.setAttribute('data-testid', spec.testId);
      b.textContent = spec.label;
      b.disabled = Boolean(spec.disabled);
      b.addEventListener('click', spec.onClick);
      footer.append(b);
    };
    if (options.secondary !== undefined) appendBtn(options.secondary);
    if (options.primary !== undefined) appendBtn(options.primary);
    sheet.append(footer);
  }

  backdrop.append(sheet);
  return backdrop;
}

const SHOWCASE_CARDS: readonly Card[] = [
  { id: 'home-alba-7', kind: 'standard', house: 'alba', value: 7, marketCost: 0 },
  { id: 'home-zenit-12', kind: 'black_market', house: 'zenit', value: 12, marketCost: 8 },
  { id: 'home-tramonto-9', kind: 'standard', house: 'tramonto', value: 9, marketCost: 0 },
];

export function renderHomeScreen(cb: {
  readonly activeTab: HomeTab;
  readonly displayName?: string;
  readonly avatar?: AvatarConfig;
  readonly pendingRequestsCount?: number;
  readonly hasSavedMatch: boolean;
  readonly savedSubtitle: string | null;
  readonly onContinue: () => void;
  readonly onOpenNewGame: () => void;
  readonly onOpenTutorial: () => void;
  readonly onOpenSettings: () => void;
  readonly onSelectTab: (tab: HomeTab) => void;
  readonly renderProfileBody?: () => HTMLElement;
  readonly renderFriendsBody?: () => HTMLElement;
}): HTMLElement {
  const screen = document.createElement('div');
  screen.className = 'screen home-screen';
  screen.setAttribute('data-testid', 'home-screen');

  const header = document.createElement('header');
  header.className = 'home-header';

  const profilePill = document.createElement('button');
  profilePill.type = 'button';
  profilePill.className = 'home-profile-pill';
  profilePill.setAttribute('data-testid', 'home-profile-pill');
  profilePill.setAttribute('aria-label', 'Apri profilo');
  profilePill.append(
    createGeometricAvatarSvg(cb.avatar ?? DEFAULT_AVATAR, 32),
    document.createTextNode(cb.displayName ?? 'Ospite'),
  );
  profilePill.addEventListener('click', () => cb.onSelectTab('profile'));

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'icon-btn';
  settingsBtn.setAttribute('data-testid', 'settings-btn');
  settingsBtn.setAttribute('aria-label', 'Apri impostazioni');
  settingsBtn.append(createUiIconSvg('settings', 20));
  settingsBtn.addEventListener('click', cb.onOpenSettings);

  header.append(profilePill, settingsBtn);

  const hero = document.createElement('main');
  hero.className = 'home-hero';

  if (cb.activeTab === 'home') {
    const brandCenter = document.createElement('div');
    brandCenter.className = 'home-brand';
    brandCenter.append(createUiIconSvg('sun', 28));
    const title = document.createElement('h1');
    title.className = 'brand-title';
    title.textContent = 'Meridiana';
    brandCenter.append(title);

    const showcase = document.createElement('div');
    showcase.className = 'home-fan-showcase';
    showcase.setAttribute('aria-hidden', 'true');
    SHOWCASE_CARDS.forEach((card, idx) => {
      const cardEl = createCardElement({ card, size: 'hand', interactive: false });
      cardEl.tabIndex = -1;
      cardEl.classList.add('home-showcase-card', `home-showcase-card--${idx + 1}`);
      showcase.append(cardEl);
    });
    const tagline = document.createElement('p');
    tagline.className = 'home-tagline';
    tagline.textContent = 'Scegli le carte, controlla le fasce, punta le tue fiche.';
    hero.append(brandCenter, showcase, tagline);
  } else if (cb.activeTab === 'profile' && cb.renderProfileBody !== undefined) {
    hero.style.justifyContent = 'flex-start';
    hero.style.overflowY = 'auto';
    hero.append(cb.renderProfileBody());
  } else if (cb.activeTab === 'friends' && cb.renderFriendsBody !== undefined) {
    hero.style.justifyContent = 'flex-start';
    hero.style.overflowY = 'auto';
    hero.append(cb.renderFriendsBody());
  } else {
    const box = document.createElement('div');
    box.className = 'info-box';
    box.style.width = '100%';
    const st = document.createElement('strong');
    st.textContent = cb.activeTab === 'profile' ? 'Profilo Ospite' : 'Amici';
    const desc = document.createElement('span');
    desc.textContent =
      cb.activeTab === 'profile'
        ? 'I dati e le vittorie vengono salvati sul dispositivo.'
        : 'Cerca amici per nome utente o codice amico.';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn btn--primary btn--full';
    backBtn.setAttribute('data-testid', 'tab-back-home-btn');
    backBtn.textContent = 'Torna alla Home';
    backBtn.addEventListener('click', () => cb.onSelectTab('home'));
    box.append(st, desc, backBtn);
    hero.append(box);
  }

  const actions = document.createElement('footer');
  actions.className = 'home-actions';

  if (cb.activeTab === 'home') {
    if (cb.hasSavedMatch) {
      const contBtn = document.createElement('button');
      contBtn.type = 'button';
      contBtn.className = 'btn btn--primary btn--full';
      contBtn.setAttribute('data-testid', 'continue-game-btn');
      contBtn.append(
        createUiIconSvg('play', 18),
        document.createTextNode(
          cb.savedSubtitle !== null ? `Continua · ${cb.savedSubtitle}` : 'Continua Partita',
        ),
      );
      contBtn.addEventListener('click', cb.onContinue);
      actions.append(contBtn);
    }

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = cb.hasSavedMatch ? 'btn btn--full' : 'btn btn--primary btn--full';
    playBtn.setAttribute('data-testid', 'play-btn');
    playBtn.append(createUiIconSvg('cards', 18), document.createTextNode('Gioca'));
    playBtn.addEventListener('click', cb.onOpenNewGame);
    actions.append(playBtn);

    const row = document.createElement('div');
    row.className = 'home-actions-row';

    const learnBtn = document.createElement('button');
    learnBtn.type = 'button';
    learnBtn.className = 'btn btn--ghost';
    learnBtn.setAttribute('data-testid', 'learn-btn');
    learnBtn.append(createUiIconSvg('sparkles', 18), document.createTextNode('Impara giocando'));
    learnBtn.addEventListener('click', cb.onOpenTutorial);

    const labLink = document.createElement('button');
    labLink.type = 'button';
    labLink.className = 'btn btn--ghost';
    labLink.setAttribute('data-testid', 'open-lab-btn');
    labLink.append(createUiIconSvg('info', 18), document.createTextNode('Laboratorio'));
    labLink.addEventListener('click', () => {
      window.location.href = './lab/';
    });

    row.append(learnBtn, labLink);
    actions.append(row);
  }

  // Bottom Home Navigation Bar (Home, Amici, Profilo — hidden automatically during match)
  const bottomNav = document.createElement('nav');
  bottomNav.className = 'bottom-nav';
  bottomNav.setAttribute('aria-label', 'Menu principale');
  bottomNav.setAttribute('data-testid', 'home-bottom-nav');

  const tabs: readonly { readonly id: HomeTab; readonly label: string; readonly icon: 'home' | 'user' | 'bot' }[] = [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'friends', label: 'Amici', icon: 'bot' },
    { id: 'profile', label: 'Profilo', icon: 'user' },
  ];
  for (const t of tabs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `nav-tab${cb.activeTab === t.id ? ' nav-tab--active' : ''}`;
    b.setAttribute('data-testid', `nav-tab-${t.id}`);
    b.setAttribute('aria-current', cb.activeTab === t.id ? 'page' : 'false');
    b.append(createUiIconSvg(t.icon, 18), document.createTextNode(t.label));
    if (t.id === 'friends' && (cb.pendingRequestsCount ?? 0) > 0) {
      const badge = document.createElement('span');
      badge.className = 'nav-badge tabular';
      badge.setAttribute('data-testid', 'friends-pending-badge');
      badge.textContent = String(cb.pendingRequestsCount);
      b.append(badge);
    }
    b.addEventListener('click', () => cb.onSelectTab(t.id));
    bottomNav.append(b);
  }
  actions.append(bottomNav);

  screen.append(header, hero, actions);
  return screen;
}

const MODE_TEST_IDS: Readonly<Record<GameMode, string>> = {
  solitaire: 'mode-1p',
  '2p': 'mode-2p',
  '3p': 'mode-3p',
  '4p': 'mode-4p',
};

function normalizeSeats(
  mode: GameMode,
  previous?: readonly PlayerSetupConfig[],
): readonly PlayerSetupConfig[] {
  const count = mode === 'solitaire' ? 1 : mode === '2p' ? 2 : mode === '3p' ? 3 : 4;
  const seats: PlayerSetupConfig[] = [];
  for (let i = 0; i < count; i++) {
    const prev = previous?.[i];
    if (i === 0) {
      seats.push({ name: 'Giocatore 1', seatType: 'human' });
    } else if (prev !== undefined) {
      seats.push({
        name: prev.seatType === 'human' ? `Giocatore ${i + 1}` : `IA ${i}`,
        seatType: prev.seatType,
        ...(prev.seatType === 'ai' ? { aiTier: prev.aiTier ?? 'novizio' } : {}),
      });
    } else {
      seats.push({
        name: `IA ${i}`,
        seatType: 'ai',
        aiTier: i === 2 ? 'stratega' : 'novizio',
      });
    }
  }
  return seats;
}

export function renderNewGameSheet(options: {
  readonly initial: SetupConfigSelection;
  readonly onStart: (selection: SetupConfigSelection) => void;
  readonly onClose: () => void;
}): HTMLElement {
  let state: SetupConfigSelection = {
    mode: options.initial.mode,
    duration: options.initial.duration,
    seats: normalizeSeats(options.initial.mode, options.initial.seats),
    advancedRules: options.initial.advancedRules ?? false,
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) options.onClose();
  });

  const sheet = document.createElement('section');
  sheet.className = 'bottom-sheet';
  sheet.setAttribute('data-testid', 'new-game-sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', 'Configura nuova partita');

  const rebuild = (): void => {
    sheet.replaceChildren();

    const header = document.createElement('header');
    header.className = 'sheet-header';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'icon-btn';
    backBtn.setAttribute('data-testid', 'sheet-back-btn');
    backBtn.setAttribute('aria-label', 'Torna indietro');
    backBtn.append(createUiIconSvg('back', 20));
    backBtn.addEventListener('click', options.onClose);

    const titleWrap = document.createElement('div');
    titleWrap.className = 'sheet-title-wrap';
    const title = document.createElement('h2');
    title.className = 'sheet-title';
    title.textContent = 'Nuova Partita';
    titleWrap.append(title);
    header.append(backBtn, titleWrap);

    const body = document.createElement('div');
    body.className = 'sheet-body';

    // Mode section
    const modeSec = document.createElement('div');
    const modeLbl = document.createElement('p');
    modeLbl.className = 'section-label';
    modeLbl.textContent = 'Modalità';
    const modeGrid = document.createElement('div');
    modeGrid.className = 'seg-grid';
    (['solitaire', '2p', '3p', '4p'] as const).forEach((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `seg-btn${state.mode === m ? ' seg-btn--active' : ''}`;
      btn.setAttribute('data-testid', MODE_TEST_IDS[m]);
      btn.setAttribute('aria-pressed', state.mode === m ? 'true' : 'false');
      const mainT = document.createElement('span');
      mainT.textContent = MODE_LABELS[m];
      const subT = document.createElement('small');
      subT.textContent = MODE_SUBLABELS[m];
      btn.append(mainT, subT);
      btn.addEventListener('click', () => {
        state = { ...state, mode: m, seats: normalizeSeats(m, state.seats) };
        rebuild();
      });
      modeGrid.append(btn);
    });
    modeSec.append(modeLbl, modeGrid);
    body.append(modeSec);

    // Duration section
    const durSec = document.createElement('div');
    const durLbl = document.createElement('p');
    durLbl.className = 'section-label';
    durLbl.textContent = 'Durata';
    const durGrid = document.createElement('div');
    durGrid.className = 'seg-grid seg-grid--3';
    (['short', 'medium', 'long'] as const).forEach((d) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `seg-btn${state.duration === d ? ' seg-btn--active' : ''}`;
      btn.setAttribute('data-testid', `duration-${d}`);
      btn.setAttribute('aria-pressed', state.duration === d ? 'true' : 'false');
      const mainT = document.createElement('span');
      mainT.textContent = DURATION_LABELS[d].name;
      const subT = document.createElement('small');
      subT.textContent = DURATION_LABELS[d].turns;
      btn.append(mainT, subT);
      btn.addEventListener('click', () => {
        state = { ...state, duration: d };
        rebuild();
      });
      durGrid.append(btn);
    });
    durSec.append(durLbl, durGrid);
    body.append(durSec);

    if (state.mode !== 'solitaire') {
      const seatSec = document.createElement('div');
      const seatLbl = document.createElement('p');
      seatLbl.className = 'section-label';
      seatLbl.textContent = 'Giocatori & IA';
      const list = document.createElement('div');
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = 'var(--space-2)';

      state.seats.forEach((seat, idx) => {
        const row = document.createElement('div');
        row.className = 'seat-row';
        const lbl = document.createElement('span');
        lbl.className = 'seat-row__label';
        lbl.textContent = idx === 0 ? 'Tu (Giocatore 1)' : `Posto ${idx + 1}`;
        const ctrls = document.createElement('div');
        ctrls.className = 'seat-row__controls';

        if (idx === 0) {
          const youTag = document.createElement('span');
          youTag.className = 'pill';
          youTag.append(createUiIconSvg('user', 14), document.createTextNode('Umano'));
          ctrls.append(youTag);
        } else {
          const toggle = document.createElement('button');
          toggle.type = 'button';
          toggle.className = 'btn btn--ghost';
          toggle.setAttribute('data-testid', `seat-toggle-${idx}`);
          toggle.append(
            createUiIconSvg(seat.seatType === 'human' ? 'user' : 'bot', 16),
            document.createTextNode(seat.seatType === 'human' ? 'Umano' : 'IA'),
          );
          toggle.addEventListener('click', () => {
            const nextSeats = state.seats.map((s, sIdx) =>
              sIdx !== idx
                ? s
                : {
                    name: s.seatType === 'human' ? `IA ${idx}` : `Giocatore ${idx + 1}`,
                    seatType: s.seatType === 'human' ? ('ai' as const) : ('human' as const),
                    ...(s.seatType === 'human' ? { aiTier: 'novizio' as const } : {}),
                  },
            );
            state = { ...state, seats: nextSeats };
            rebuild();
          });
          ctrls.append(toggle);

          if (seat.seatType === 'ai') {
            const sel = document.createElement('select');
            sel.className = 'select-pill';
            sel.setAttribute('data-testid', `seat-tier-${idx}`);
            sel.setAttribute('aria-label', `Difficoltà Posto ${idx + 1}`);
            (['novizio', 'stratega', 'oracolo'] as const).forEach((t) => {
              const opt = document.createElement('option');
              opt.value = t;
              opt.textContent = AI_TIER_LABELS[t];
              opt.selected = (seat.aiTier ?? 'novizio') === t;
              sel.append(opt);
            });
            sel.addEventListener('change', () => {
              const tier = sel.value as AITier;
              const nextSeats = state.seats.map((s, sIdx) =>
                sIdx === idx ? { ...s, aiTier: tier } : s,
              );
              state = { ...state, seats: nextSeats };
            });
            ctrls.append(sel);
          }
        }
        row.append(lbl, ctrls);
        list.append(row);
      });
      seatSec.append(seatLbl, list);
      body.append(seatSec);
    }

    // Advanced Rules Toggle (OFF by default)
    const advRow = document.createElement('div');
    advRow.className = 'toggle-row';
    const advInfo = document.createElement('div');
    advInfo.className = 'toggle-row__info';
    const advTitle = document.createElement('strong');
    advTitle.textContent = 'Regole avanzate';
    const advDesc = document.createElement('span');
    advDesc.textContent = 'Leggi speciali di fascia, Eventi globali e Raddoppio';
    advInfo.append(advTitle, advDesc);

    const advSwitch = document.createElement('button');
    advSwitch.type = 'button';
    advSwitch.className = 'switch-btn';
    advSwitch.setAttribute('role', 'switch');
    advSwitch.setAttribute('aria-checked', state.advancedRules ? 'true' : 'false');
    advSwitch.setAttribute('data-testid', 'advanced-rules-toggle');
    advSwitch.setAttribute('aria-label', 'Attiva regole avanzate');
    const track = document.createElement('span');
    track.className = 'switch-track';
    const thumb = document.createElement('span');
    thumb.className = 'switch-thumb';
    track.append(thumb);
    advSwitch.append(track);
    advSwitch.addEventListener('click', () => {
      state = { ...state, advancedRules: !state.advancedRules };
      rebuild();
    });
    advRow.append(advInfo, advSwitch);
    body.append(advRow);

    const footer = document.createElement('footer');
    footer.className = 'sheet-footer';
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn btn--primary btn--full';
    startBtn.setAttribute('data-testid', 'start-game-btn');
    startBtn.append(createUiIconSvg('play', 18), document.createTextNode('Inizia Partita'));
    startBtn.addEventListener('click', () => options.onStart(state));
    footer.append(startBtn);

    sheet.append(header, body, footer);
  };

  rebuild();
  backdrop.append(sheet);
  return backdrop;
}

/**
 * Draft Sheet:
 * - Balanced rows (never orphan 1 card on last row).
 * - Generous top padding so selected lifted card is NEVER clipped at top.
 * - Shows visible current-hand strip & keeps fixed Confirm button (NO Pause inside Draft!).
 */
export function renderDraftSheet(
  view: PublicGameView,
  selectedCardId: string | null,
  onSelect: (id: string) => void,
  onConfirm: () => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = 'var(--space-3)';

  const rowsWrap = document.createElement('div');
  rowsWrap.className = 'draft-rows';
  const rows = computeBalancedDraftRows(view.draftMarket);
  for (const rowCards of rows) {
    const rowEl = document.createElement('div');
    rowEl.className = 'draft-row';
    for (const card of rowCards) {
      const cBtn = createCardElement({
        card,
        size: 'draft',
        selected: selectedCardId === card.id,
        testId: `market-card-${card.id}`,
      });
      cBtn.addEventListener('click', () => onSelect(card.id));
      rowEl.append(cBtn);
    }
    rowsWrap.append(rowEl);
  }

  // Visible compact current hand pinned at top inside Draft so player always sees synergies
  const handBox = document.createElement('div');
  handBox.className = 'draft-hand-preview';
  const handTitle = document.createElement('span');
  handTitle.className = 'section-label';
  handTitle.style.marginBottom = '2px';
  handTitle.textContent = `Mano attuale (${view.viewerHand.length}/8)`;
  const handStrip = document.createElement('div');
  handStrip.className = 'draft-hand-preview__cards';
  if (view.viewerHand.length === 0) {
    const empty = document.createElement('span');
    empty.style.fontSize = 'var(--text-xs)';
    empty.style.color = 'var(--text-muted)';
    empty.textContent = 'Nessuna carta ancora in mano.';
    handStrip.append(empty);
  } else {
    for (const hCard of view.viewerHand) {
      const mini = createCardElement({ card: hCard, size: 'lane', interactive: false });
      handStrip.append(mini);
    }
  }
  handBox.append(handTitle, handStrip);
  wrap.append(handBox, rowsWrap);

  return buildBottomSheet({
    title: `Draft · Turno ${view.ora}/${view.totalOre}`,
    subtitle: 'Scegli una carta per la tua mano',
    belowTopBar: true,
    draftBody: true,
    dismissible: false,
    content: wrap,
    primary: {
      label: 'Pesca carta',
      testId: 'primary-cta-btn',
      variant: 'primary',
      disabled: selectedCardId === null,
      onClick: onConfirm,
    },
  });
}

export function renderBlackMarketSheet(
  view: PublicGameView,
  selectedCardId: string | null,
  onSelect: (id: string) => void,
  onBuy: () => void,
  onSkip: () => void,
): HTMLElement {
  const viewer = view.players.find((p) => p.id === view.viewerId)!;
  const rowsEl = document.createElement('div');
  rowsEl.className = 'draft-rows';
  const rowEl = document.createElement('div');
  rowEl.className = 'draft-row';

  for (const card of view.blackMarketOffers) {
    const col = document.createElement('div');
    col.style.display = 'flex';
    col.style.flexDirection = 'column';
    col.style.alignItems = 'center';
    col.style.gap = 'var(--space-1)';
    const affordable = viewer.vex >= card.marketCost;
    const cBtn = createCardElement({
      card,
      size: 'draft',
      selected: selectedCardId === card.id,
      interactive: affordable,
      dimmed: !affordable,
      testId: `black-market-${card.id}`,
    });
    if (affordable) cBtn.addEventListener('click', () => onSelect(card.id));

    const price = document.createElement('span');
    price.className = 'pill tabular';
    price.append(createPokerChipStack(card.marketCost, 28), document.createTextNode(`${card.marketCost}V`));
    col.append(cBtn, price);
    rowEl.append(col);
  }
  rowsEl.append(rowEl);

  return buildBottomSheet({
    title: 'Mercato Nero',
    subtitle: `Hai ${viewer.vex} Vex · Posa gratuita in fascia`,
    belowTopBar: true,
    draftBody: true,
    dismissible: false,
    content: rowsEl,
    secondary: { label: 'Salta', testId: 'secondary-cta-btn', variant: 'ghost', onClick: onSkip },
    primary: {
      label: 'Acquista',
      testId: 'primary-cta-btn',
      variant: 'primary',
      disabled: selectedCardId === null,
      onClick: onBuy,
    },
  });
}

export function renderRelicDraftSheet(
  view: PublicGameView,
  selectedRelic: RelicId | null,
  coronaLane: number | null,
  onPickRelic: (id: RelicId) => void,
  onPickCoronaLane: (laneIdx: number) => void,
  onConfirm: () => void,
): HTMLElement {
  const viewer = view.players.find((p) => p.id === view.viewerId)!;
  const owned = new Set(viewer.relics.map((r) => r.id));
  const list = document.createElement('div');
  list.className = 'relic-list';

  for (const rId of view.relicOffers) {
    const alreadyOwned = owned.has(rId);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `relic-item${selectedRelic === rId ? ' relic-item--selected' : ''}`;
    btn.setAttribute('data-testid', `relic-${rId}`);
    btn.disabled = alreadyOwned;
    const t = document.createElement('strong');
    t.textContent = RELIC_INFO[rId].name;
    const d = document.createElement('span');
    d.style.fontSize = 'var(--text-xs)';
    d.style.color = 'var(--text-muted)';
    d.textContent = RELIC_INFO[rId].desc;
    btn.append(t, d);
    if (!alreadyOwned) btn.addEventListener('click', () => onPickRelic(rId));
    list.append(btn);
  }

  if (selectedRelic === 'corona') {
    const laneRow = document.createElement('div');
    laneRow.className = 'seg-grid seg-grid--3';
    for (let i = 0; i < view.laneCount; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `seg-btn${coronaLane === i ? ' seg-btn--active' : ''}`;
      b.textContent = `Fascia ${i + 1}`;
      b.addEventListener('click', () => onPickCoronaLane(i));
      laneRow.append(b);
    }
    list.append(laneRow);
  }

  const ready = selectedRelic !== null && (selectedRelic !== 'corona' || coronaLane !== null);

  return buildBottomSheet({
    title: `Scegli Reliquia · Turno ${view.ora}`,
    subtitle: 'Bonus permanente per tutta la partita',
    dismissible: false,
    content: list,
    primary: {
      label: 'Conferma Reliquia',
      testId: 'primary-cta-btn',
      variant: 'primary',
      disabled: !ready,
      onClick: onConfirm,
    },
  });
}

export function renderBettingSheet(options: {
  readonly view: PublicGameView;
  readonly openableLanes: readonly number[];
  readonly selectedLane: number | null;
  readonly selectedAmount: number | null;
  readonly allIn: boolean;
  readonly onSelectLane: (laneIndex: number) => void;
  readonly onSelectAmount: (amount: number, allIn: boolean) => void;
  readonly onOpenBet: () => void;
  readonly onPassOuter: () => void;
  readonly onCall: () => void;
  readonly onRaise: (raiseBy: number, allIn: boolean) => void;
  readonly onFold: () => void;
}): HTMLElement {
  const { view } = options;
  const viewer = view.players.find((p) => p.id === view.viewerId)!;
  const body = document.createElement('div');
  body.style.display = 'flex';
  body.style.flexDirection = 'column';
  body.style.gap = 'var(--space-2)';

  if (view.bettingSubPhase === 'outer') {
    const laneList = document.createElement('div');
    laneList.className = 'bet-lane-list';
    for (const lIdx of options.openableLanes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bet-lane-btn${options.selectedLane === lIdx ? ' bet-lane-btn--active' : ''}`;
      btn.setAttribute('data-testid', `bet-lane-${lIdx}`);
      const lbl = document.createElement('span');
      lbl.textContent = `Fascia ${lIdx + 1}`;
      const cnt = (view.lanes[lIdx]?.slotsByPlayer[viewer.id] ?? []).length;
      const info = document.createElement('span');
      info.className = 'pill tabular';
      info.textContent = `${cnt} ${cnt === 1 ? 'carta tua' : 'carte tue'}`;
      btn.append(lbl, info);
      btn.addEventListener('click', () => options.onSelectLane(lIdx));
      laneList.append(btn);
    }
    body.append(laneList);

    if (options.openableLanes.length > 0 && viewer.vex > 0) {
      const amtGrid = document.createElement('div');
      amtGrid.className = 'seg-grid seg-grid--3';
      const maxChip = Math.min(MAX_OPEN_BET, viewer.vex);
      for (let v = 1; v <= maxChip; v++) {
        const b = document.createElement('button');
        b.type = 'button';
        const isSel = !options.allIn && options.selectedAmount === v;
        b.className = `seg-btn${isSel ? ' seg-btn--active' : ''}`;
        b.setAttribute('data-testid', `bet-amount-${v}`);
        b.append(createPokerChipStack(v, 28), document.createTextNode(`${v} Vex`));
        b.addEventListener('click', () => options.onSelectAmount(v, false));
        amtGrid.append(b);
      }
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = `seg-btn${options.allIn ? ' seg-btn--active' : ''}`;
      allBtn.setAttribute('data-testid', 'bet-allin-btn');
      allBtn.textContent = `All-in (${viewer.vex})`;
      allBtn.addEventListener('click', () => options.onSelectAmount(viewer.vex, true));
      amtGrid.append(allBtn);
      body.append(amtGrid);
    }

    const canBet =
      options.selectedLane !== null &&
      ((options.allIn && viewer.vex > 0) ||
        (options.selectedAmount !== null && viewer.vex >= options.selectedAmount));

    return buildBottomSheet({
      title: 'Scommesse',
      subtitle:
        options.openableLanes.length > 0
          ? `Hai ${viewer.vex} Vex · Scegli fascia e puntata`
          : 'Nessuna fascia scommettibile in questo Turno',
      belowTopBar: true,
      dismissible: false,
      content: body,
      secondary: { label: 'Passa', testId: 'secondary-cta-btn', variant: 'ghost', onClick: options.onPassOuter },
      primary: {
        label: options.allIn ? `All-in (${viewer.vex})` : `Punta ${options.selectedAmount ?? 1} Vex`,
        testId: 'primary-cta-btn',
        variant: 'primary',
        disabled: !canBet,
        onClick: options.onOpenBet,
      },
    });
  }

  const cIdx = view.contestedLaneIndex ?? 0;
  const lane = view.lanes[cIdx]!;
  let highest = 0;
  for (const a of Object.values(lane.betsByPlayer)) {
    if (a > highest) highest = a;
  }
  const myCur = lane.betsByPlayer[viewer.id] ?? 0;
  const toCall = Math.max(0, highest - myCur);
  const canRaise =
    view.mode !== 'solitaire' &&
    lane.raiseCount === 0 &&
    !lane.allInPlayers.includes(viewer.id) &&
    viewer.vex > toCall;

  const summary = document.createElement('div');
  summary.className = 'info-box';
  const s1 = document.createElement('strong');
  s1.textContent = `Fascia ${cIdx + 1} · Puntata attiva: ${highest} Vex`;
  const s2 = document.createElement('span');
  s2.textContent = `Per restare in gioco servono ${Math.min(toCall, viewer.vex)} Vex (hai ${viewer.vex} Vex)`;
  summary.append(s1, s2);
  body.append(summary);

  if (canRaise) {
    const raiseRow = document.createElement('div');
    raiseRow.className = 'seg-grid seg-grid--3';
    for (let r = 1; r <= MAX_RAISE_AMOUNT; r++) {
      if (viewer.vex >= toCall + r) {
        const rb = document.createElement('button');
        rb.type = 'button';
        rb.className = 'seg-btn';
        rb.setAttribute('data-testid', `bet-raise-${r}`);
        rb.textContent = `Rilancia +${r}`;
        rb.addEventListener('click', () => options.onRaise(r, false));
        raiseRow.append(rb);
      }
    }
    body.append(raiseRow);
  }

  return buildBottomSheet({
    title: `Risposta · Fascia ${cIdx + 1}`,
    subtitle: 'Vedi la puntata, rilancia o lascia il piatto',
    belowTopBar: true,
    dismissible: false,
    content: body,
    secondary: { label: 'Lascia', testId: 'bet-fold-btn', variant: 'danger', onClick: options.onFold },
    primary: {
      label: toCall > 0 ? `Vedi (${Math.min(toCall, viewer.vex)} Vex)` : 'Controlla',
      testId: 'primary-cta-btn',
      variant: 'primary',
      onClick: options.onCall,
    },
  });
}

export function renderDiscardExcessSheet(
  view: PublicGameView,
  selectedIds: readonly string[],
  onToggleCard: (id: string) => void,
  onConfirm: () => void,
): HTMLElement {
  const needed = Math.max(1, view.viewerHand.length - 8);
  const rowsEl = document.createElement('div');
  rowsEl.className = 'draft-rows';
  for (const rowCards of computeBalancedDraftRows(view.viewerHand)) {
    const r = document.createElement('div');
    r.className = 'draft-row';
    for (const card of rowCards) {
      const btn = createCardElement({
        card,
        size: 'draft',
        selected: selectedIds.includes(card.id),
        testId: `discard-card-${card.id}`,
      });
      btn.addEventListener('click', () => onToggleCard(card.id));
      r.append(btn);
    }
    rowsEl.append(r);
  }
  return buildBottomSheet({
    title: 'Limite mano (max 8)',
    subtitle: `Seleziona ${needed} ${needed === 1 ? 'carta' : 'carte'} da scartare`,
    belowTopBar: true,
    draftBody: true,
    dismissible: false,
    content: rowsEl,
    primary: {
      label: `Scarta (${selectedIds.length}/${needed})`,
      testId: 'primary-cta-btn',
      variant: 'primary',
      disabled: selectedIds.length !== needed,
      onClick: onConfirm,
    },
  });
}

export function renderRaddoppioSheet(
  view: PublicGameView,
  onDecide: (leaveOnLane: boolean) => void,
): HTMLElement {
  const pend = view.pendingRaddoppio!;
  const info = document.createElement('div');
  info.className = 'info-box';
  const strong = document.createElement('strong');
  strong.textContent = `Hai vinto ${pend.amount} Vex nella Fascia ${pend.laneIndex + 1}`;
  const span = document.createElement('span');
  span.textContent = 'Se lasci il piatto sul tavolo e rivinci questa fascia al prossimo Turno, incassi il doppio.';
  info.append(strong, span);

  return buildBottomSheet({
    title: 'Raddoppio',
    content: info,
    dismissible: false,
    secondary: {
      label: `Incassa ${pend.amount} Vex`,
      testId: 'secondary-cta-btn',
      variant: 'ghost',
      onClick: () => onDecide(false),
    },
    primary: {
      label: 'Lascia come Raddoppio ×2',
      testId: 'primary-cta-btn',
      variant: 'primary',
      onClick: () => onDecide(true),
    },
  });
}

export function renderPauseModal(options: {
  readonly confirmRestart: boolean;
  readonly onResume: () => void;
  readonly onOpenGuide: () => void;
  readonly onOpenSettings: () => void;
  readonly onRequestRestart: () => void;
  readonly onConfirmRestart: () => void;
  readonly onExitHome: () => void;
}): HTMLElement {
  const list = document.createElement('div');
  list.style.display = 'flex';
  list.style.flexDirection = 'column';
  list.style.gap = 'var(--space-2)';

  const makeBtn = (
    label: string,
    icon: Parameters<typeof createUiIconSvg>[0],
    testId: string,
    variant: 'primary' | 'danger' | 'ghost' | 'default',
    onClick: () => void,
  ) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn btn--full${
      variant === 'primary'
        ? ' btn--primary'
        : variant === 'danger'
          ? ' btn--danger'
          : variant === 'ghost'
            ? ' btn--ghost'
            : ''
    }`;
    b.setAttribute('data-testid', testId);
    b.append(createUiIconSvg(icon, 18), document.createTextNode(label));
    b.addEventListener('click', onClick);
    return b;
  };

  list.append(
    makeBtn('Continua', 'play', 'pause-resume-btn', 'primary', options.onResume),
    makeBtn('Come si gioca', 'book', 'pause-guide-btn', 'default', options.onOpenGuide),
    makeBtn('Impostazioni', 'settings', 'pause-settings-btn', 'default', options.onOpenSettings),
    !options.confirmRestart
      ? makeBtn('Ricomincia partita', 'restart', 'pause-restart-btn', 'ghost', options.onRequestRestart)
      : makeBtn('Conferma ricomincia', 'restart', 'pause-restart-confirm-btn', 'danger', options.onConfirmRestart),
    makeBtn('Esci alla Home', 'home', 'pause-home-btn', 'ghost', options.onExitHome),
  );

  return buildBottomSheet({
    title: 'Pausa',
    subtitle: 'La partita si salva automaticamente',
    testId: 'pause-sheet',
    center: true,
    onBack: options.onResume,
    content: list,
  });
}

export function renderGuideSheet(onClose: () => void): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = 'var(--space-2)';
  for (const sec of QUICK_GUIDE_SECTIONS) {
    const card = document.createElement('div');
    card.className = 'info-box';
    const t = document.createElement('strong');
    t.textContent = sec.title;
    const p = document.createElement('span');
    p.textContent = sec.summary;
    card.append(t, p);
    wrap.append(card);
  }
  return buildBottomSheet({
    title: 'Come si gioca',
    testId: 'guide-sheet',
    onBack: onClose,
    content: wrap,
    primary: { label: 'Chiudi', testId: 'guide-close-btn', variant: 'primary', onClick: onClose },
  });
}

export function renderSettingsSheet(options: {
  readonly settings: UserSettings;
  readonly musicEnabled: boolean;
  readonly stats: AllModeStats;
  readonly accountSummary?: string;
  readonly onTheme: (id: ThemeId) => void;
  readonly onToggleMusic: () => void;
  readonly onToggleSound: () => void;
  readonly onToggleHaptics: () => void;
  readonly onToggleReducedMotion: () => void;
  readonly onOpenAccount?: () => void;
  readonly onResetStats: () => void;
  readonly onClose: () => void;
}): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = 'var(--space-3)';

  const themeLbl = document.createElement('p');
  themeLbl.className = 'section-label';
  themeLbl.textContent = 'Tema visivo';

  const tGrid = document.createElement('div');
  tGrid.className = 'theme-grid';
  for (const t of THEMES) {
    const active = options.settings.theme === t.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `theme-card${active ? ' theme-card--active' : ''}`;
    card.setAttribute('data-testid', `theme-option-${t.id}`);
    card.setAttribute('aria-pressed', active ? 'true' : 'false');

    const dots = document.createElement('div');
    dots.className = 'theme-dots';
    for (const hex of t.swatches) {
      const dot = document.createElement('span');
      dot.className = 'theme-dot';
      dot.style.background = hex;
      dots.append(dot);
    }

    const name = document.createElement('span');
    name.className = 'theme-card__name';
    name.textContent = t.name;

    card.append(dots, name);
    if (active) {
      const chk = document.createElement('span');
      chk.className = 'theme-card__check';
      chk.append(createUiIconSvg('check', 13));
      card.append(chk);
    }
    card.addEventListener('click', () => options.onTheme(t.id));
    tGrid.append(card);
  }
  wrap.append(themeLbl, tGrid);

  const makeSwitchRow = (
    title: string,
    sub: string,
    checked: boolean,
    testId: string,
    onClick: () => void,
  ) => {
    const row = document.createElement('div');
    row.className = 'toggle-row';
    const info = document.createElement('div');
    info.className = 'toggle-row__info';
    const st = document.createElement('strong');
    st.textContent = title;
    const sp = document.createElement('span');
    sp.textContent = sub;
    info.append(st, sp);

    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'switch-btn';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', checked ? 'true' : 'false');
    sw.setAttribute('data-testid', testId);
    sw.setAttribute('aria-label', title);
    const tr = document.createElement('span');
    tr.className = 'switch-track';
    const th = document.createElement('span');
    th.className = 'switch-thumb';
    tr.append(th);
    sw.append(tr);
    sw.addEventListener('click', onClick);
    row.append(info, sw);
    return row;
  };

  wrap.append(
    makeSwitchRow('Musica ambiente', 'Accordi caldi in sottofondo', options.musicEnabled, 'toggle-music-btn', options.onToggleMusic),
    makeSwitchRow('Effetti audio', 'Suoni tattili Web Audio', options.settings.soundEnabled, 'toggle-sound-btn', options.onToggleSound),
    makeSwitchRow('Vibrazione', 'Feedback aptico sui tocchi', options.settings.hapticsEnabled, 'toggle-haptics-btn', options.onToggleHaptics),
    makeSwitchRow('Animazioni ridotte', 'Dissolvenze brevi essenziali', options.settings.reducedMotion, 'toggle-motion-btn', options.onToggleReducedMotion),
  );

  if (options.onOpenAccount !== undefined) {
    const accBtn = document.createElement('button');
    accBtn.type = 'button';
    accBtn.className = 'btn btn--ghost btn--full';
    accBtn.setAttribute('data-testid', 'settings-account-btn');
    accBtn.append(createUiIconSvg('user', 18), document.createTextNode(`Account · ${options.accountSummary ?? 'Ospite'}`));
    accBtn.addEventListener('click', options.onOpenAccount);
    wrap.append(accBtn);
  }

  const stLbl = document.createElement('p');
  stLbl.className = 'section-label';
  stLbl.textContent = 'Statistiche locali';
  const stGrid = document.createElement('div');
  stGrid.className = 'stats-grid tabular';
  (['solitaire', '2p', '3p', '4p'] as const).forEach((m) => {
    const st = options.stats[m];
    const box = document.createElement('div');
    box.className = 'info-box';
    const t = document.createElement('strong');
    t.textContent = MODE_LABELS[m];
    const s = document.createElement('span');
    s.textContent = `${st.won}/${st.played} vinte · Top ${st.bestSigilli}`;
    box.append(t, s);
    stGrid.append(box);
  });
  const verBox = document.createElement('p');
  verBox.className = 'sheet-subtitle tabular';
  verBox.style.textAlign = 'center';
  verBox.textContent = 'Meridiana · Versione 1.1.0';
  wrap.append(stLbl, stGrid, verBox);

  return buildBottomSheet({
    title: 'Impostazioni',
    testId: 'settings-sheet',
    onBack: options.onClose,
    content: wrap,
    secondary: { label: 'Azzera dati', testId: 'reset-stats-btn', variant: 'ghost', onClick: options.onResetStats },
    primary: { label: 'Fatto', testId: 'settings-close-btn', variant: 'primary', onClick: options.onClose },
  });
}

export function renderCardInspectorSheet(card: Card, onClose: () => void): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.gap = 'var(--space-3)';

  const bigCard = createCardElement({ card, size: 'inspect', interactive: false });

  const desc = document.createElement('div');
  desc.className = 'info-box';
  desc.style.width = '100%';
  const hTitle = document.createElement('strong');
  hTitle.textContent =
    card.house !== null
      ? `Casata ${HOUSE_LABELS[card.house]} · Valore ${card.value}`
      : card.kind === 'jolly_eco'
        ? 'Jolly Eco'
        : 'Jolly Ladro';
  const p = document.createElement('span');
  p.textContent = card.house !== null ? HOUSE_POWERS[card.house].full : describeCardItalian(card);
  desc.append(hTitle, p);
  wrap.append(bigCard, desc);

  return buildBottomSheet({
    title: card.house !== null ? `${card.value} ${HOUSE_LABELS[card.house]}` : 'Scheda Carta',
    testId: 'card-inspector-sheet',
    center: true,
    onBack: onClose,
    content: wrap,
    primary: { label: 'Chiudi', testId: 'inspector-close-btn', variant: 'primary', onClick: onClose },
  });
}

export function renderLaneInspectorSheet(
  view: PublicGameView,
  lane: PublicLaneView,
  isCustodeFocus: boolean,
  onClose: () => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = 'var(--space-2)';

  if (isCustodeFocus || view.mode === 'solitaire') {
    const cBox = document.createElement('div');
    cBox.className = 'info-box';
    const ct = document.createElement('strong');
    ct.textContent = `Custode · Bersaglio attuale ${lane.custodeTarget ?? 0}`;
    const cd = document.createElement('span');
    cd.textContent =
      'Il Custode non gioca carte: alla Rivelazione estrae un rinforzo segreto {0, 0, 2, 2, 4, 4}. Supera la sua somma per conquistare il Sigillo!';
    cBox.append(ct, cd);
    wrap.append(cBox);
  }

  if (view.rules?.enableLaws) {
    const lBox = document.createElement('div');
    lBox.className = 'info-box';
    const lt = document.createElement('strong');
    lt.textContent = `Legge: ${LAW_INFO[lane.currentLaw].name}`;
    const ld = document.createElement('span');
    ld.textContent = LAW_INFO[lane.currentLaw].desc;
    lBox.append(lt, ld);
    wrap.append(lBox);
  }

  const pot = computeLanePotTotal(lane);
  const pBox = document.createElement('div');
  pBox.className = 'info-box';
  const pt = document.createElement('strong');
  pt.textContent = `Fascia ${lane.index + 1} · Piatto ${pot} Vex`;
  const pd = document.createElement('span');
  pd.textContent =
    view.ora === view.totalOre
      ? 'Ultimo Turno: questa fascia vale 2 Sigilli!'
      : 'Chi totalizza più Forza alla Rivelazione conquista 1 Sigillo e il piatto.';
  pBox.append(pt, pd);
  wrap.append(pBox);

  // Player-by-player card details (essential for compact 4p expansion!)
  for (const player of view.players) {
    const rowBox = document.createElement('div');
    rowBox.className = 'info-box';
    const f = computeVisiblePlayerForce(lane, player.id, view.players);
    const hdr = document.createElement('strong');
    hdr.textContent = `${player.name} · Forza ${f}`;
    const cardsRow = document.createElement('div');
    cardsRow.className = 'lane-slots';
    const slots = lane.slotsByPlayer[player.id] ?? [];
    if (slots.length === 0) {
      const none = document.createElement('span');
      none.textContent = 'Nessuna carta schierata';
      cardsRow.append(none);
    } else {
      for (const pc of slots) {
        cardsRow.append(
          createCardElement({
            card: pc.card,
            size: 'lane',
            faceDown: pc.card === null || pc.faceDown,
            interactive: false,
            showFaceDownBadge: pc.faceDown && pc.card !== null,
          }),
        );
      }
    }
    rowBox.append(hdr, cardsRow);
    wrap.append(rowBox);
  }

  return buildBottomSheet({
    title: isCustodeFocus ? 'Il Custode' : `Dettaglio Fascia ${lane.index + 1}`,
    testId: 'lane-inspector-sheet',
    center: true,
    onBack: onClose,
    content: wrap,
    primary: { label: 'Chiudi', testId: 'inspector-close-btn', variant: 'primary', onClick: onClose },
  });
}

export interface GameOverRewardSummary {
  readonly xpGained: number;
  readonly level: number;
  readonly newlyUnlockedLabels: readonly string[];
}

export function renderGameOverSheet(
  view: PublicGameView,
  onRematch: () => void,
  onHome: () => void,
  rewardSummary?: GameOverRewardSummary | null,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = 'var(--space-2)';

  const list = document.createElement('ul');
  list.className = 'standings-list tabular';
  const sorted = view.players.slice().sort((a, b) =>
    b.sigilli !== a.sigilli ? b.sigilli - a.sigilli : b.vex - a.vex,
  );
  const winnersSet = new Set(view.winnerIds ?? []);
  for (const p of sorted) {
    const li = document.createElement('li');
    li.className = `standing-row${winnersSet.has(p.id) ? ' standing-row--winner' : ''}`;
    const left = document.createElement('span');
    left.textContent = p.name;
    const right = document.createElement('span');
    const sigNum = document.createElement('strong');
    sigNum.textContent = '0';
    animateScoreRollup(sigNum, p.sigilli, 380);
    const vexNum = document.createElement('span');
    vexNum.textContent = '0';
    animateScoreRollup(vexNum, p.vex, 380);
    right.append(sigNum, document.createTextNode(' Sigilli · '), vexNum, document.createTextNode(' Vex'));
    li.append(left, right);
    list.append(li);
  }
  wrap.append(list);

  if (rewardSummary !== undefined && rewardSummary !== null) {
    const xpBox = document.createElement('div');
    xpBox.className = 'info-box';
    const xpTop = document.createElement('strong');
    xpTop.textContent = `+${rewardSummary.xpGained} Esperienza · Livello ${rewardSummary.level}`;
    xpBox.append(xpTop);
    if (rewardSummary.newlyUnlockedLabels.length > 0) {
      const med = document.createElement('span');
      med.textContent = `Obiettivi sbloccati: ${rewardSummary.newlyUnlockedLabels.join(', ')}`;
      xpBox.append(med);
    }
    wrap.append(xpBox);
  }

  let headline = 'Partita conclusa';
  if (view.mode === 'solitaire') {
    headline = winnersSet.has(0) ? 'Vittoria contro il Custode!' : 'Il Custode resiste';
  } else if (view.isDraw) {
    headline = 'Pareggio!';
  } else {
    const names = (view.winnerIds ?? [])
      .map((id) => view.players.find((p) => p.id === id)?.name ?? '')
      .filter(Boolean)
      .join(' & ');
    headline = `Vince ${names}!`;
  }

  return buildBottomSheet({
    title: headline,
    subtitle: 'Riepilogo finale',
    testId: 'gameover-sheet',
    center: true,
    dismissible: false,
    content: wrap,
    secondary: { label: 'Home', testId: 'gameover-home-btn', variant: 'ghost', onClick: onHome },
    primary: { label: 'Rivincita', testId: 'new-game-btn', variant: 'primary', onClick: onRematch },
  });
}

export function renderPrivacyCurtain(playerName: string, onReveal: () => void): HTMLElement {
  const curtain = document.createElement('div');
  curtain.className = 'privacy-curtain';
  curtain.setAttribute('data-testid', 'privacy-curtain');
  curtain.setAttribute('role', 'dialog');
  curtain.setAttribute('aria-modal', 'true');
  const card = document.createElement('div');
  card.className = 'privacy-card';
  const h = document.createElement('h2');
  h.className = 'sheet-title';
  h.textContent = `Passa il telefono a ${playerName}`;
  const p = document.createElement('p');
  p.className = 'sheet-subtitle';
  p.textContent = 'Mano e carte coperte sono nascoste.';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn--primary btn--full';
  btn.setAttribute('data-testid', 'privacy-reveal-btn');
  btn.textContent = 'Mostra il mio turno';
  btn.addEventListener('click', onReveal);
  card.append(h, p, btn);
  curtain.append(card);
  return curtain;
}
