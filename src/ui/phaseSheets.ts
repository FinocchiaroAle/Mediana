import { MAX_OPEN_BET, MAX_RAISE_AMOUNT } from '../engine/constants.ts';
import type { Card, PublicGameView, RelicId } from '../engine/types.ts';
import type { AllModeStats, UserSettings } from '../storage/store.ts';
import { createCardElement } from './cardElement.ts';
import {
  describeCardItalian,
  HOUSE_LABELS,
  HOUSE_POWERS,
  MODE_LABELS,
  QUICK_GUIDE_SECTIONS,
  RELIC_INFO,
  THEMES,
  type ThemeId,
} from './i18n.ts';
import { createHouseSvg, createJokerSvg, createPokerChipStack, createUiIconSvg } from './svg.ts';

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
  readonly dismissible?: boolean;
  readonly onBack?: () => void;
  readonly content: HTMLElement;
  readonly primary?: SheetButtonSpec;
  readonly secondary?: SheetButtonSpec;
}): HTMLElement {
  const backdrop = document.createElement('div');
  backdrop.className = `sheet-backdrop${options.center ? ' sheet-backdrop--center' : ''}`;
  if (options.dismissible !== false && options.onBack !== undefined) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) options.onBack?.();
    });
  }

  const sheet = document.createElement('section');
  sheet.className = 'bottom-sheet bottom-sheet--entering';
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
  titleWrap.style.flex = '1';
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
  body.className = 'sheet-body';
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

export function renderDraftSheet(
  view: PublicGameView,
  selectedCardId: string | null,
  onSelect: (id: string) => void,
  onConfirm: () => void,
  onPause: () => void,
): HTMLElement {
  const viewer = view.players.find((p) => p.id === view.viewerId)!;
  const grid = document.createElement('div');
  grid.className = 'market-grid';
  for (const card of view.draftMarket) {
    const cBtn = createCardElement({
      card,
      selected: selectedCardId === card.id,
      testId: `market-card-${card.id}`,
    });
    cBtn.addEventListener('click', () => onSelect(card.id));
    grid.append(cBtn);
  }
  return buildBottomSheet({
    title: `Draft · Turno ${view.ora}/${view.totalOre}`,
    subtitle: `Scegli una carta (${viewer.handCount} in mano, max 8)`,
    dismissible: false,
    content: grid,
    secondary: { label: 'Pausa', testId: 'sheet-pause-btn', variant: 'ghost', onClick: onPause },
    primary: {
      label: 'Pesca',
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
  const grid = document.createElement('div');
  grid.className = 'market-grid';
  for (const card of view.blackMarketOffers) {
    const col = document.createElement('div');
    col.className = 'bm-offer';
    const affordable = viewer.vex >= card.marketCost;
    const cBtn = createCardElement({
      card,
      selected: selectedCardId === card.id,
      interactive: affordable,
      testId: `black-market-${card.id}`,
    });
    if (affordable) {
      cBtn.addEventListener('click', () => onSelect(card.id));
    }
    const price = document.createElement('span');
    price.className = 'pill tabular';
    price.append(createPokerChipStack(card.marketCost, 14), document.createTextNode(`${card.marketCost} Vex`));
    col.append(cBtn, price);
    grid.append(col);
  }
  return buildBottomSheet({
    title: 'Mercato Nero',
    subtitle: `Hai ${viewer.vex} Vex · Posa gratuita in fascia`,
    dismissible: false,
    content: grid,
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
    d.style.fontSize = '0.8rem';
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
  readonly onPause: () => void;
}): HTMLElement {
  const { view } = options;
  const viewer = view.players.find((p) => p.id === view.viewerId)!;
  const body = document.createElement('div');
  body.style.display = 'flex';
  body.style.flexDirection = 'column';
  body.style.gap = '10px';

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
      const myLaneCards = (view.lanes[lIdx]?.slotsByPlayer[viewer.id] ?? []).length;
      const info = document.createElement('span');
      info.className = 'pill tabular';
      info.textContent = `${myLaneCards} ${myLaneCards === 1 ? 'carta tua' : 'carte tue'}`;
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
        b.append(createPokerChipStack(v, 16), document.createTextNode(`${v} Vex`));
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
          ? `Hai ${viewer.vex} Vex · Scegli una fascia e punta`
          : 'Nessuna fascia scommettibile in questo Turno',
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

  // Contest response sub-phase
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
  summary.className = 'stat-card';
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
    subtitle: 'Vedi la puntata, rilancia oppure lascia il piatto',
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
  const grid = document.createElement('div');
  grid.className = 'market-grid';
  for (const card of view.viewerHand) {
    const btn = createCardElement({
      card,
      selected: selectedIds.includes(card.id),
      testId: `discard-card-${card.id}`,
    });
    btn.addEventListener('click', () => onToggleCard(card.id));
    grid.append(btn);
  }
  return buildBottomSheet({
    title: `Limite mano (max 8)`,
    subtitle: `Seleziona ${needed} ${needed === 1 ? 'carta' : 'carte'} da scartare`,
    dismissible: false,
    content: grid,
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
  info.className = 'stat-card';
  const strong = document.createElement('strong');
  strong.textContent = `Hai vinto ${pend.amount} Vex nella Fascia ${pend.laneIndex + 1}`;
  const span = document.createElement('span');
  span.textContent = 'Se lasci il piatto sul tavolo e rivinci questa fascia al prossimo Turno, incassi il doppio!';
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
  list.style.gap = '8px';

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
  );

  if (!options.confirmRestart) {
    list.append(
      makeBtn('Ricomincia partita', 'restart', 'pause-restart-btn', 'ghost', options.onRequestRestart),
    );
  } else {
    list.append(
      makeBtn('Conferma ricomincia', 'restart', 'pause-restart-confirm-btn', 'danger', options.onConfirmRestart),
    );
  }

  list.append(makeBtn('Esci alla Home', 'home', 'pause-home-btn', 'ghost', options.onExitHome));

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
  wrap.style.gap = '8px';
  for (const sec of QUICK_GUIDE_SECTIONS) {
    const card = document.createElement('div');
    card.className = 'stat-card';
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
  readonly stats: AllModeStats;
  readonly onTheme: (id: ThemeId) => void;
  readonly onToggleSound: () => void;
  readonly onToggleHaptics: () => void;
  readonly onToggleReducedMotion: () => void;
  readonly onResetStats: () => void;
  readonly onClose: () => void;
}): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '12px';

  // Theme cards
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
    card.setAttribute('aria-label', `Tema ${t.name}`);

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

  // Audio, Haptics, Reduced Motion switches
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
    makeSwitchRow('Effetti audio', 'Suoni tattili sintetizzati', options.settings.soundEnabled, 'toggle-sound-btn', options.onToggleSound),
    makeSwitchRow('Vibrazione', 'Feedback aptico sui tocchi', options.settings.hapticsEnabled, 'toggle-haptics-btn', options.onToggleHaptics),
    makeSwitchRow('Riduci animazioni', 'Transizioni minimali rapide', options.settings.reducedMotion, 'toggle-motion-btn', options.onToggleReducedMotion),
  );

  // Stats grid
  const stLbl = document.createElement('p');
  stLbl.className = 'section-label';
  stLbl.textContent = 'Statistiche';
  const stGrid = document.createElement('div');
  stGrid.className = 'stats-grid tabular';
  (['solitaire', '2p', '3p', '4p'] as const).forEach((m) => {
    const st = options.stats[m];
    const box = document.createElement('div');
    box.className = 'stat-card';
    box.setAttribute('data-testid', `stats-${m}`);
    const t = document.createElement('strong');
    t.textContent = MODE_LABELS[m];
    const s = document.createElement('span');
    s.textContent = `${st.won}/${st.played} vinte · Top ${st.bestSigilli}`;
    box.append(t, s);
    stGrid.append(box);
  });
  wrap.append(stLbl, stGrid);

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
  wrap.style.gap = '12px';

  const bigCard = createCardElement({ card, interactive: false });
  bigCard.style.width = '112px';

  const desc = document.createElement('div');
  desc.className = 'stat-card';
  desc.style.width = '100%';
  const hTitle = document.createElement('strong');
  if (card.house !== null) {
    hTitle.append(createHouseSvg(card.house, 16), document.createTextNode(` Casata ${HOUSE_LABELS[card.house]} · Valore ${card.value}`));
    hTitle.style.display = 'flex';
    hTitle.style.alignItems = 'center';
    hTitle.style.gap = '6px';
  } else if (card.kind === 'jolly_eco' || card.kind === 'jolly_ladro') {
    hTitle.append(createJokerSvg(card.kind, 16), document.createTextNode(card.kind === 'jolly_eco' ? ' Jolly Eco' : ' Jolly Ladro'));
  }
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

export function renderGameOverSheet(
  view: PublicGameView,
  onRematch: () => void,
  onHome: () => void,
): HTMLElement {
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
    right.setAttribute('data-rollup-target', String(p.sigilli));
    right.textContent = `${p.sigilli} Sigilli · ${p.vex} Vex`;
    li.append(left, right);
    list.append(li);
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
    content: list,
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
  curtain.setAttribute('aria-label', `Passa a ${playerName}`);

  const card = document.createElement('div');
  card.className = 'privacy-card';

  const h = document.createElement('h2');
  h.className = 'sheet-title';
  h.textContent = `Passa il telefono a ${playerName}`;

  const p = document.createElement('p');
  p.className = 'sheet-subtitle';
  p.textContent = 'Mano e carte coperte sono protette.';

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
