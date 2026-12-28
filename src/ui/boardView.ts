import { MAX_SLOTS_DEFAULT, MAX_SLOTS_STRETTOIA, getDeployCost } from '../engine/constants.ts';
import type {
  Card,
  LaneRevealBreakdown,
  PublicGameView,
  PublicLaneView,
  PublicPlayerInfo,
} from '../engine/types.ts';
import { estimatePublicLaneForce } from '../ai/shared.ts';
import { createCardElement } from './cardView.ts';
import {
  COMBO_LABELS,
  EVENT_INFO,
  LAW_INFO,
  PHASE_LABELS,
  RELIC_INFO,
} from './i18n.ts';
import { createSigilloSvg, createUiIconSvg, createVexChipSvg } from './svg.ts';

export interface BoardUiState {
  readonly view: PublicGameView;
  readonly isRevealing: boolean;
  readonly revealBreakdowns: readonly LaneRevealBreakdown[];
  readonly revealStepIndex: number;
  readonly revealStage?: 'flip' | 'suspense' | 'combo' | 'verdict';
  readonly showPrivacyCurtain: boolean;
  readonly nextHumanName: string | null;
  readonly selectedCardId: string | null;
  readonly selectedSlot: { readonly laneIndex: number; readonly slotIndex: number } | null;
  readonly faceDownMode: boolean;
  readonly dualUseMode: boolean;
  readonly dualUseCardIds: readonly string[];
  readonly scambioMode: boolean;
  readonly scambioOwn: { readonly laneIndex: number; readonly cardId: string } | null;
  readonly lanternaMode: boolean;
  readonly betLaneIndex: number | null;
  readonly betAmount: number | null;
  readonly betAllIn: boolean;
  readonly canStartBetOnAnyLane: boolean;
  readonly openableLanes: readonly number[];
  readonly phaseSheetCollapsed?: boolean;
}

export interface BoardCallbacks {
  readonly onOpenRules: () => void;
  readonly onOpenSettings: () => void;
  readonly onReopenPhaseSheet?: () => void;
  readonly onRevealPrivacy: () => void;
  readonly onSelectHandCard: (cardId: string) => void;
  readonly onClickOwnSlot: (laneIndex: number, slotIndex: number) => void;
  readonly onClickOpponentSlot: (
    laneIndex: number,
    targetPlayerId: number,
    slotIndex: number,
    cardId: string | null,
  ) => void;
  readonly onToggleFaceDown: () => void;
  readonly onToggleDualUse: () => void;
  readonly onToggleScambio: () => void;
  readonly onToggleLanterna: () => void;
  readonly onSelectBetLane: (laneIndex: number) => void;
  readonly onSelectBetAmount: (amount: number, allIn: boolean) => void;
  readonly onPrimaryAction: () => void;
  readonly onSecondaryAction: () => void;
  readonly onSkipReveal: () => void;
  readonly onNewGame: () => void;
}

function formatPotTotal(lane: PublicLaneView): number {
  let sum = 0;
  for (const amt of Object.values(lane.betsByPlayer)) {
    sum += amt;
  }
  if (lane.raddoppio !== null) {
    sum += lane.raddoppio.amount;
  }
  return sum;
}

function getOpponentPlayers(view: PublicGameView): readonly PublicPlayerInfo[] {
  return view.players.filter((p) => p.id !== view.viewerId);
}

export function renderBoardView(ui: BoardUiState, cb: BoardCallbacks): HTMLElement {
  const { view } = ui;
  const viewer = view.players.find((p) => p.id === view.viewerId) ?? view.players[0]!;
  const opponents = getOpponentPlayers(view);

  const shell = document.createElement('div');
  shell.className = 'game-shell';

  // 1. Top bar
  const topBar = document.createElement('header');
  topBar.className = 'top-bar';
  topBar.setAttribute('data-testid', 'top-bar');
  const activePlayer = view.players.find((p) => p.id === view.activePlayerId);
  topBar.setAttribute(
    'data-active-seat',
    ui.isRevealing ? 'reveal' : (activePlayer?.seatType ?? 'human'),
  );

  const metaRow = document.createElement('div');
  metaRow.className = 'top-bar__meta';

  const oraEl = document.createElement('span');
  oraEl.className = 'top-bar__ora';
  oraEl.setAttribute('data-testid', 'ora-indicator');
  oraEl.textContent = `Ora ${view.ora}/${view.totalOre}`;

  const phaseEl = document.createElement('span');
  phaseEl.className = 'top-bar__phase';
  phaseEl.setAttribute('data-testid', 'phase-indicator');
  phaseEl.textContent = ui.isRevealing ? 'Rivelazione' : PHASE_LABELS[view.phase];

  const eventEl = document.createElement('span');
  eventEl.className = 'top-bar__event';
  eventEl.setAttribute('data-testid', 'event-indicator');
  const currEv = EVENT_INFO[view.currentEvent].name;
  const nextEv = view.nextEvent !== null ? EVENT_INFO[view.nextEvent].name : null;
  eventEl.textContent = nextEv !== null ? `${currEv} · Prossimo: ${nextEv}` : currEv;
  eventEl.title = EVENT_INFO[view.currentEvent].desc;

  const iconWrap = document.createElement('div');
  iconWrap.className = 'top-bar__icons';

  const rulesBtn = document.createElement('button');
  rulesBtn.type = 'button';
  rulesBtn.className = 'icon-btn icon-btn--sm';
  rulesBtn.setAttribute('data-testid', 'rules-btn');
  rulesBtn.setAttribute('aria-label', 'Apri regole');
  rulesBtn.append(createUiIconSvg('rules', 18));
  rulesBtn.addEventListener('click', cb.onOpenRules);

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'icon-btn icon-btn--sm';
  settingsBtn.setAttribute('data-testid', 'settings-btn');
  settingsBtn.setAttribute('aria-label', 'Apri impostazioni');
  settingsBtn.append(createUiIconSvg('settings', 18));
  settingsBtn.addEventListener('click', cb.onOpenSettings);

  iconWrap.append(rulesBtn, settingsBtn);
  metaRow.append(oraEl, phaseEl, eventEl, iconWrap);
  topBar.append(metaRow);

  if (opponents.length > 0) {
    const oppStrip = document.createElement('div');
    oppStrip.className = 'opponent-strip';
    for (const opp of opponents) {
      const chip = document.createElement('div');
      chip.className = 'opponent-chip';
      chip.setAttribute('data-testid', `opponent-chip-${opp.id}`);
      const isActive = opp.id === view.activePlayerId && !ui.isRevealing;
      if (isActive) {
        chip.classList.add('opponent-chip--active');
        chip.setAttribute('data-active', 'true');
        chip.setAttribute('aria-current', 'true');
      } else {
        chip.setAttribute('data-active', 'false');
      }
      const nameSpan = document.createElement('span');
      nameSpan.className = 'opponent-chip__name';
      nameSpan.textContent = opp.name;

      const statsSpan = document.createElement('span');
      statsSpan.className = 'opponent-chip__stats';
      statsSpan.textContent = `${opp.sigilli}S · ${opp.vex}V · ${opp.handCount}C`;

      chip.append(nameSpan, statsSpan);
      oppStrip.append(chip);
    }
    topBar.append(oppStrip);
  } else if (view.mode === 'solitaire') {
    const solBar = document.createElement('div');
    solBar.className = 'solitaire-goal-bar';
    solBar.textContent = `Custode · Obiettivo: ${viewer.sigilli}/${view.solitaireGoal} Sigilli`;
    topBar.append(solBar);
  }

  shell.append(topBar);

  // 2. Central Lanes Board
  const board = document.createElement('main');
  board.className = 'board-lanes';
  board.setAttribute('data-testid', 'board-lanes');
  board.setAttribute('data-lane-count', String(view.laneCount));
  if (ui.isRevealing) {
    board.classList.add('board-lanes--revealing');
    board.addEventListener('click', cb.onSkipReveal);
  }

  for (const lane of view.lanes) {
    const laneEl = document.createElement('section');
    laneEl.className = 'lane-card';
    laneEl.setAttribute('data-testid', `lane-${lane.index}`);
    const isZenitOro =
      view.ora === view.totalOre ||
      (view.currentEvent === 'zenit_doro' && view.zenitOroLane === lane.index);
    if (isZenitOro) {
      laneEl.classList.add('lane-card--double-sigillo');
    }

    const revealInfo = ui.isRevealing
      ? ui.revealBreakdowns.slice(0, ui.revealStepIndex + 1).find((b) => b.laneIndex === lane.index)
      : undefined;

    // Lane header
    const laneHeader = document.createElement('div');
    laneHeader.className = 'lane-card__header';

    const lawEl = document.createElement('span');
    lawEl.className = 'lane-law-chip';
    lawEl.setAttribute('data-testid', `lane-law-${lane.index}`);
    const currLawName = LAW_INFO[lane.currentLaw].name;
    const nextLawName = lane.nextLaw !== null ? LAW_INFO[lane.nextLaw].name : null;
    lawEl.textContent = nextLawName !== null ? `${currLawName} · Prossima: ${nextLawName}` : currLawName;
    lawEl.title = LAW_INFO[lane.currentLaw].desc;

    const badgesWrap = document.createElement('div');
    badgesWrap.className = 'lane-card__badges';

    if (isZenitOro) {
      const x2Badge = document.createElement('span');
      x2Badge.className = 'mini-pill mini-pill--gold';
      x2Badge.textContent = '×2 Sigilli';
      badgesWrap.append(x2Badge);
    }

    if (lane.raddoppio !== null) {
      const radBadge = document.createElement('span');
      radBadge.className = 'mini-pill mini-pill--gold';
      radBadge.textContent = `Raddoppio ${lane.raddoppio.amount}V`;
      badgesWrap.append(radBadge);
    }

    const potAmt = formatPotTotal(lane);
    const potEl = document.createElement('span');
    potEl.className = potAmt > 0 ? 'lane-pot-chip lane-pot-chip--dropped' : 'lane-pot-chip';
    potEl.setAttribute('data-testid', `lane-pot-${lane.index}`);
    potEl.append(createVexChipSvg(potAmt >= 10 ? 10 : potAmt >= 5 ? 5 : 1, 14));
    const potTxt = document.createElement('span');
    potTxt.textContent = `${potAmt} Vex`;
    potEl.append(potTxt);
    badgesWrap.append(potEl);

    if (view.mode === 'solitaire' && lane.custodeTarget !== undefined) {
      const targetBadge = document.createElement('span');
      targetBadge.className = 'mini-pill mini-pill--custode';
      targetBadge.setAttribute('data-testid', `custode-target-${lane.index}`);
      targetBadge.textContent = `Target ${lane.custodeTarget}`;
      badgesWrap.append(targetBadge);
    }

    const ownForce =
      (lane.slotsByPlayer[viewer.id]?.length ?? 0) > 0
        ? Math.round(estimatePublicLaneForce(lane, viewer, viewer.id))
        : 0;
    const forceEl = document.createElement('span');
    forceEl.className = 'lane-force-chip';
    forceEl.textContent = `Forza ${ownForce}`;
    badgesWrap.append(forceEl);

    laneHeader.append(lawEl, badgesWrap);
    laneEl.append(laneHeader);

    const maxSlots = lane.currentLaw === 'strettoia' ? MAX_SLOTS_STRETTOIA : MAX_SLOTS_DEFAULT;

    // Opponents slots row
    if (opponents.length > 0) {
      const oppGrid = document.createElement('div');
      oppGrid.className = 'lane-slots-row lane-slots-row--opponents';
      for (const opp of opponents) {
        const oppGroup = document.createElement('div');
        oppGroup.className = 'opp-lane-group';
        const oppCards = lane.slotsByPlayer[opp.id] ?? [];
        const isFolded = lane.foldedPlayers.includes(opp.id);
        if (isFolded) {
          oppGroup.classList.add('opp-lane-group--folded');
        }
        for (let s = 0; s < maxSlots; s++) {
          const pc = oppCards[s];
          const canLanternaTarget =
            ui.lanternaMode &&
            pc !== undefined &&
            pc.faceDown &&
            !pc.peekedByViewer;
          const canScambioTarget =
            ui.scambioMode &&
            ui.scambioOwn !== null &&
            ui.scambioOwn.laneIndex === lane.index &&
            pc !== undefined &&
            !pc.faceDown &&
            pc.card !== null;
          const interactive = canLanternaTarget || canScambioTarget;

          if (pc !== undefined) {
            const cardBtn = createCardElement({
              card: pc.card,
              faceDown: pc.faceDown,
              compact: true,
              interactive,
              testId: `lane-slot-${lane.index}-${opp.id}-${s}`,
              showFaceDownBadge: pc.peekedByViewer,
            });
            cardBtn.setAttribute('data-player-id', String(opp.id));
            cardBtn.setAttribute('data-owner', 'opponent');
            cardBtn.setAttribute('data-occupied', 'true');
            cardBtn.setAttribute('data-interactive', interactive ? 'true' : 'false');
            if (pc.faceDown) {
              cardBtn.setAttribute('data-face-down', 'true');
            }
            if (interactive) {
              cardBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                cb.onClickOpponentSlot(lane.index, opp.id, s, pc.card?.id ?? null);
              });
            }
            oppGroup.append(cardBtn);
          } else {
            const emptySlot = document.createElement('button');
            emptySlot.type = 'button';
            emptySlot.className = 'lane-slot lane-slot--empty lane-slot--compact';
            emptySlot.disabled = true;
            emptySlot.setAttribute('aria-disabled', 'true');
            emptySlot.setAttribute('data-testid', `lane-slot-${lane.index}-${opp.id}-${s}`);
            emptySlot.setAttribute('data-player-id', String(opp.id));
            emptySlot.setAttribute('data-owner', 'opponent');
            emptySlot.setAttribute('data-occupied', 'false');
            emptySlot.setAttribute('data-interactive', 'false');
            emptySlot.setAttribute('aria-label', `Spazio vuoto avversario corsia ${lane.index + 1}`);
            oppGroup.append(emptySlot);
          }
        }
        oppGrid.append(oppGroup);
      }
      laneEl.append(oppGrid);
    }

    // Own slots row
    const ownRow = document.createElement('div');
    ownRow.className = 'lane-slots-row lane-slots-row--self';
    const ownCards = lane.slotsByPlayer[viewer.id] ?? [];
    for (let s = 0; s < maxSlots; s++) {
      const pc = ownCards[s];
      if (pc !== undefined) {
        const canSelectScambioOwn =
          ui.scambioMode && !pc.faceDown && pc.card !== null;
        const isScambioPicked =
          ui.scambioOwn !== null &&
          ui.scambioOwn.laneIndex === lane.index &&
          ui.scambioOwn.cardId === pc.card?.id;
        const cardBtn = createCardElement({
          card: pc.card,
          faceDown: pc.faceDown,
          compact: true,
          interactive: canSelectScambioOwn,
          selected: isScambioPicked,
          testId: `lane-slot-${lane.index}-${viewer.id}-${s}`,
          showFaceDownBadge: true,
        });
        cardBtn.setAttribute('data-player-id', String(viewer.id));
        cardBtn.setAttribute('data-owner', 'self');
        cardBtn.setAttribute('data-occupied', 'true');
        cardBtn.setAttribute('data-interactive', canSelectScambioOwn ? 'true' : 'false');
        if (pc.faceDown) {
          cardBtn.setAttribute('data-face-down', 'true');
        }
        if (canSelectScambioOwn) {
          cardBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            cb.onClickOwnSlot(lane.index, s);
          });
        }
        ownRow.append(cardBtn);
      } else {
        const isSelectedSlot =
          ui.selectedSlot?.laneIndex === lane.index && ui.selectedSlot?.slotIndex === s;
        const canDeployHere =
          !ui.isRevealing &&
          view.phase === 'schieramento' &&
          view.activePlayerId === viewer.id &&
          !ui.scambioMode &&
          !ui.lanternaMode;
        const slotBtn = document.createElement('button');
        slotBtn.type = 'button';
        slotBtn.className = 'lane-slot lane-slot--empty';
        if (canDeployHere) {
          slotBtn.classList.add('lane-slot--targetable');
        }
        if (isSelectedSlot) {
          slotBtn.classList.add('lane-slot--selected');
        }
        slotBtn.setAttribute('data-testid', `lane-slot-${lane.index}-${viewer.id}-${s}`);
        slotBtn.setAttribute('data-player-id', String(viewer.id));
        slotBtn.setAttribute('data-owner', 'self');
        slotBtn.setAttribute('data-occupied', 'false');
        slotBtn.setAttribute('data-interactive', canDeployHere ? 'true' : 'false');
        if (!canDeployHere) {
          slotBtn.disabled = true;
          slotBtn.setAttribute('aria-disabled', 'true');
        }
        slotBtn.setAttribute(
          'aria-label',
          `Tuo spazio ${s + 1} in corsia ${lane.index + 1}`,
        );
        if (canDeployHere) {
          slotBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            cb.onClickOwnSlot(lane.index, s);
          });
        }
        ownRow.append(slotBtn);
      }
    }
    laneEl.append(ownRow);

    if (revealInfo !== undefined) {
      const revealBanner = document.createElement('div');
      revealBanner.className = 'lane-reveal-banner';
      const comboTexts: string[] = [];
      for (const ps of revealInfo.playerScores) {
        for (const c of ps.combos) {
          comboTexts.push(`${COMBO_LABELS[c.name]} +${c.bonus}`);
        }
      }
      const winnerName =
        revealInfo.winnerId !== null
          ? view.players.find((p) => p.id === revealInfo.winnerId)?.name ?? `G${revealInfo.winnerId + 1}`
          : revealInfo.isTie
            ? 'Parità'
            : 'Nessun vincitore';
      const custodeInfo =
        revealInfo.custodeTotal !== undefined
          ? ` (Custode ${revealInfo.custodeTotal}, rinforzo +${revealInfo.custodeReinforcement ?? 0})`
          : '';
      const comboSummary = comboTexts.length > 0 ? ` · ${comboTexts.join(', ')}` : '';
      revealBanner.textContent = `Esito: ${winnerName}${custodeInfo}${comboSummary}`;
      laneEl.append(revealBanner);
    }

    board.append(laneEl);
  }
  shell.append(board);

  // 3. Bottom Hand Dock
  const dock = document.createElement('footer');
  dock.className = 'hand-dock';
  dock.setAttribute('data-testid', 'hand-dock');
  if (ui.showPrivacyCurtain) {
    dock.setAttribute('aria-hidden', 'true');
    dock.setAttribute('inert', '');
  }

  // Player status & relics strip
  const statusRow = document.createElement('div');
  statusRow.className = 'dock-status-row';

  const vexStat = document.createElement('span');
  vexStat.className = 'dock-stat dock-stat--vex';
  vexStat.setAttribute('aria-label', `Vex: ${viewer.vex}`);
  vexStat.append(createVexChipSvg(viewer.vex >= 10 ? 10 : viewer.vex >= 5 ? 5 : 1, 16));
  const vexNum = document.createElement('span');
  vexNum.textContent = `${viewer.vex} Vex`;
  vexStat.append(vexNum);

  const sigStat = document.createElement('span');
  sigStat.className = 'dock-stat dock-stat--sigilli';
  sigStat.setAttribute('aria-label', `Sigilli: ${viewer.sigilli}`);
  sigStat.append(createSigilloSvg(16));
  const sigNum = document.createElement('span');
  sigNum.textContent = `${viewer.sigilli} Sigilli`;
  sigStat.append(sigNum);

  statusRow.append(vexStat, sigStat);

  if (viewer.relics.length > 0) {
    const relicStrip = document.createElement('div');
    relicStrip.className = 'dock-relics';
    for (const r of viewer.relics) {
      const chip = document.createElement('span');
      chip.className = 'mini-pill';
      chip.textContent =
        r.id === 'corona' && r.coronaLane !== undefined
          ? `${RELIC_INFO[r.id].name} (C${r.coronaLane + 1})`
          : RELIC_INFO[r.id].name;
      chip.title = RELIC_INFO[r.id].desc;
      relicStrip.append(chip);
    }
    statusRow.append(relicStrip);
  }
  dock.append(statusRow);

  // Hand cards (suppressed behind privacy curtain)
  if (!ui.showPrivacyCurtain) {
    const handScroll = document.createElement('div');
    handScroll.className = 'hand-scroll';
    const isMySchieramento =
      !ui.isRevealing && view.phase === 'schieramento' && view.activePlayerId === viewer.id;
    const isMyBetting =
      !ui.isRevealing && view.phase === 'scommesse' && view.activePlayerId === viewer.id;

    for (const card of view.viewerHand) {
      const selected =
        ui.selectedCardId === card.id || ui.dualUseCardIds.includes(card.id);
      const dualSelected = ui.dualUseCardIds.includes(card.id);
      const canClick =
        (isMySchieramento || (isMyBetting && ui.dualUseMode)) &&
        (ui.dualUseMode ? card.id !== ui.selectedCardId : true);
      const cardEl = createCardElement({
        card,
        selected,
        dualUseSelected: dualSelected,
        interactive: canClick,
        testId: `hand-card-${card.id}`,
      });
      if (canClick) {
        cardEl.addEventListener('click', () => cb.onSelectHandCard(card.id));
      }
      handScroll.append(cardEl);
    }
    dock.append(handScroll);
  }

  // Contextual action controls
  const actionRow = document.createElement('div');
  actionRow.className = 'dock-controls';

  const isViewerTurn = !ui.isRevealing && view.activePlayerId === viewer.id;

  if (ui.isRevealing) {
    const pri = document.createElement('button');
    pri.type = 'button';
    pri.className = 'btn btn--primary';
    pri.setAttribute('data-testid', 'primary-cta-btn');
    pri.setAttribute('aria-label', 'Salta animazione rivelazione');
    pri.textContent = 'Continua';
    pri.addEventListener('click', cb.onSkipReveal);
    actionRow.append(pri);
  } else if (view.phase === 'schieramento' && isViewerTurn) {
    const selectedCard: Card | undefined = view.viewerHand.find((c) => c.id === ui.selectedCardId);
    const isJoker =
      selectedCard?.kind === 'jolly_eco' || selectedCard?.kind === 'jolly_ladro';
    const hasScambio =
      view.mode !== 'solitaire' &&
      !viewer.usedScambioThisOra &&
      view.legalActions.some((a) => a.type === 'USE_SCAMBIO');
    const hasLanterna =
      view.mode !== 'solitaire' &&
      !viewer.usedLanternaThisOra &&
      view.legalActions.some((a) => a.type === 'USE_LANTERNA');

    const toolsWrap = document.createElement('div');
    toolsWrap.className = 'dock-tools';

    const faceDownBtn = document.createElement('button');
    faceDownBtn.type = 'button';
    faceDownBtn.className = 'pill-btn pill-btn--sm';
    if (ui.faceDownMode) {
      faceDownBtn.classList.add('pill-btn--active');
    }
    faceDownBtn.setAttribute('data-testid', 'face-down-toggle');
    faceDownBtn.setAttribute('aria-pressed', ui.faceDownMode ? 'true' : 'false');
    faceDownBtn.setAttribute('aria-label', 'Gioca carta coperta');
    faceDownBtn.textContent = 'Coperta';
    faceDownBtn.disabled = viewer.usedFaceDownThisOra || isJoker;
    if (faceDownBtn.disabled) {
      faceDownBtn.setAttribute('aria-disabled', 'true');
    }
    faceDownBtn.addEventListener('click', cb.onToggleFaceDown);
    toolsWrap.append(faceDownBtn);

    const dualBtn = document.createElement('button');
    dualBtn.type = 'button';
    dualBtn.className = 'pill-btn pill-btn--sm';
    if (ui.dualUseMode) {
      dualBtn.classList.add('pill-btn--active');
    }
    dualBtn.setAttribute('data-testid', 'dual-use-toggle');
    dualBtn.setAttribute('aria-pressed', ui.dualUseMode ? 'true' : 'false');
    dualBtn.setAttribute('aria-label', 'Uso doppio: scarta carte per +1 Vex ciascuna');
    dualBtn.textContent =
      ui.dualUseCardIds.length > 0
        ? `Uso doppio (+${ui.dualUseCardIds.length}V)`
        : 'Uso doppio';
    dualBtn.disabled = view.viewerHand.length === 0;
    if (dualBtn.disabled) {
      dualBtn.setAttribute('aria-disabled', 'true');
    }
    dualBtn.addEventListener('click', cb.onToggleDualUse);
    toolsWrap.append(dualBtn);

    if (hasScambio) {
      const scambioBtn = document.createElement('button');
      scambioBtn.type = 'button';
      scambioBtn.className = 'pill-btn pill-btn--sm';
      if (ui.scambioMode) {
        scambioBtn.classList.add('pill-btn--active');
      }
      scambioBtn.setAttribute('data-testid', 'relic-action-scambio');
      scambioBtn.setAttribute('aria-label', 'Usa Reliquia Scambio');
      scambioBtn.append(createUiIconSvg('swap', 14), document.createTextNode(' Scambio'));
      scambioBtn.addEventListener('click', cb.onToggleScambio);
      toolsWrap.append(scambioBtn);
    }

    if (hasLanterna) {
      const lantBtn = document.createElement('button');
      lantBtn.type = 'button';
      lantBtn.className = 'pill-btn pill-btn--sm';
      if (ui.lanternaMode) {
        lantBtn.classList.add('pill-btn--active');
      }
      lantBtn.setAttribute('data-testid', 'relic-action-lanterna');
      lantBtn.setAttribute('aria-label', 'Usa Reliquia Lanterna');
      lantBtn.append(createUiIconSvg('eye', 14), document.createTextNode(' Lanterna'));
      lantBtn.addEventListener('click', cb.onToggleLanterna);
      toolsWrap.append(lantBtn);
    }
    dock.append(toolsWrap);

    const deployCost = selectedCard !== undefined ? getDeployCost(selectedCard) : 0;
    const chipsNeeded = Math.max(0, deployCost - ui.dualUseCardIds.length);
    const canConfirmDeploy =
      selectedCard !== undefined &&
      ui.selectedSlot !== null &&
      viewer.vex >= chipsNeeded &&
      ui.dualUseCardIds.length <= deployCost;

    const secBtn = document.createElement('button');
    secBtn.type = 'button';
    secBtn.className = 'btn btn--secondary';
    secBtn.setAttribute('data-testid', 'secondary-cta-btn');
    secBtn.setAttribute('aria-label', 'Passa schieramento');
    secBtn.textContent = 'Passa';
    secBtn.addEventListener('click', cb.onSecondaryAction);

    const priBtn = document.createElement('button');
    priBtn.type = 'button';
    priBtn.className = 'btn btn--primary';
    priBtn.setAttribute('data-testid', 'primary-cta-btn');
    priBtn.setAttribute('aria-label', 'Conferma schieramento');
    priBtn.textContent =
      selectedCard !== undefined && deployCost > 0
        ? `Conferma (${chipsNeeded}V)`
        : 'Conferma';
    priBtn.disabled = !canConfirmDeploy;
    if (priBtn.disabled) {
      priBtn.setAttribute('aria-disabled', 'true');
    }
    priBtn.addEventListener('click', cb.onPrimaryAction);

    actionRow.append(secBtn, priBtn);
  } else if (
    view.phase === 'scommesse' &&
    view.bettingSubPhase === 'outer' &&
    isViewerTurn
  ) {
    // Lane selector & bet amounts directly accessible in dock
    const betBar = document.createElement('div');
    betBar.className = 'dock-bet-bar';

    const laneRow = document.createElement('div');
    laneRow.className = 'dock-tools';
    for (const lane of view.lanes) {
      const openable = ui.openableLanes.includes(lane.index);
      const lBtn = document.createElement('button');
      lBtn.type = 'button';
      lBtn.className = 'pill-btn pill-btn--sm';
      if (ui.betLaneIndex === lane.index) {
        lBtn.classList.add('pill-btn--active');
      }
      lBtn.setAttribute('data-testid', `bet-lane-${lane.index}`);
      lBtn.setAttribute('aria-label', `Scommetti su corsia ${lane.index + 1}`);
      lBtn.textContent = `Corsia ${lane.index + 1}`;
      lBtn.disabled = !openable;
      if (!openable) {
        lBtn.setAttribute('aria-disabled', 'true');
      }
      lBtn.addEventListener('click', () => cb.onSelectBetLane(lane.index));
      laneRow.append(lBtn);
    }
    betBar.append(laneRow);

    const amtRow = document.createElement('div');
    amtRow.className = 'dock-tools';
    const maxBudget = viewer.vex + ui.dualUseCardIds.length;
    for (let amt = 1; amt <= 5; amt++) {
      const aBtn = document.createElement('button');
      aBtn.type = 'button';
      aBtn.className = 'pill-btn pill-btn--sm';
      if (!ui.betAllIn && ui.betAmount === amt) {
        aBtn.classList.add('pill-btn--active');
      }
      aBtn.setAttribute('data-testid', `bet-amount-${amt}`);
      aBtn.setAttribute('aria-label', `Punta ${amt} Vex`);
      aBtn.textContent = `${amt} Vex`;
      const affordable = maxBudget >= amt && ui.openableLanes.length > 0;
      aBtn.disabled = !affordable;
      if (!affordable) {
        aBtn.setAttribute('aria-disabled', 'true');
      }
      aBtn.addEventListener('click', () => cb.onSelectBetAmount(amt, false));
      amtRow.append(aBtn);
    }
    const allInBtn = document.createElement('button');
    allInBtn.type = 'button';
    allInBtn.className = 'pill-btn pill-btn--sm';
    if (ui.betAllIn) {
      allInBtn.classList.add('pill-btn--active');
    }
    allInBtn.setAttribute('data-testid', 'bet-all-in');
    allInBtn.setAttribute('aria-label', 'All-in con tutti i Vex');
    allInBtn.textContent = 'All-in';
    const canAllIn = maxBudget >= 1 && ui.openableLanes.length > 0;
    allInBtn.disabled = !canAllIn;
    if (!canAllIn) {
      allInBtn.setAttribute('aria-disabled', 'true');
    }
    allInBtn.addEventListener('click', () => cb.onSelectBetAmount(viewer.vex, true));
    amtRow.append(allInBtn);

    const duBtn = document.createElement('button');
    duBtn.type = 'button';
    duBtn.className = 'pill-btn pill-btn--sm';
    if (ui.dualUseMode) {
      duBtn.classList.add('pill-btn--active');
    }
    duBtn.setAttribute('data-testid', 'dual-use-toggle');
    duBtn.setAttribute('aria-pressed', ui.dualUseMode ? 'true' : 'false');
    duBtn.setAttribute('aria-label', 'Uso doppio per puntata');
    duBtn.textContent =
      ui.dualUseCardIds.length > 0
        ? `Uso doppio (+${ui.dualUseCardIds.length}V)`
        : 'Uso doppio';
    duBtn.disabled = view.viewerHand.length === 0;
    duBtn.addEventListener('click', cb.onToggleDualUse);
    amtRow.append(duBtn);

    betBar.append(amtRow);
    dock.append(betBar);

    const secBtn = document.createElement('button');
    secBtn.type = 'button';
    secBtn.className = 'btn btn--secondary';
    secBtn.setAttribute('data-testid', 'secondary-cta-btn');
    secBtn.setAttribute('aria-label', 'Passa scommesse');
    secBtn.textContent = 'Passa';
    secBtn.addEventListener('click', cb.onSecondaryAction);

    const priBtn = document.createElement('button');
    priBtn.type = 'button';
    priBtn.className = 'btn btn--primary';
    priBtn.setAttribute('data-testid', 'primary-cta-btn');
    priBtn.setAttribute('aria-label', 'Apri puntata');
    priBtn.textContent = ui.betAllIn ? 'Apri All-in' : 'Apri';
    const ready =
      ui.betLaneIndex !== null &&
      ui.openableLanes.includes(ui.betLaneIndex) &&
      (ui.betAllIn ? maxBudget >= 1 : ui.betAmount !== null && maxBudget >= ui.betAmount);
    priBtn.disabled = !ready;
    if (priBtn.disabled) {
      priBtn.setAttribute('aria-disabled', 'true');
    }
    priBtn.addEventListener('click', cb.onPrimaryAction);

    actionRow.append(secBtn, priBtn);
  } else if (ui.phaseSheetCollapsed && isViewerTurn && cb.onReopenPhaseSheet !== undefined) {
    const reopenBtn = document.createElement('button');
    reopenBtn.type = 'button';
    reopenBtn.className = 'btn btn--primary';
    reopenBtn.setAttribute('data-testid', 'primary-cta-btn');
    reopenBtn.setAttribute('aria-label', `Apri ${PHASE_LABELS[view.phase]}`);
    reopenBtn.textContent = `Apri ${PHASE_LABELS[view.phase]}`;
    reopenBtn.addEventListener('click', cb.onReopenPhaseSheet);
    actionRow.append(reopenBtn);
  } else {
    const waitingInfo = document.createElement('p');
    waitingInfo.className = 'dock-waiting-text';
    waitingInfo.textContent =
      view.phase === 'game_over'
        ? 'Partita conclusa'
        : `Turno di ${view.players.find((p) => p.id === view.activePlayerId)?.name ?? '...'}`;
    actionRow.append(waitingInfo);
  }

  dock.append(actionRow);
  shell.append(dock);

  // 4. Pass-and-Play Privacy Curtain
  if (ui.showPrivacyCurtain) {
    const curtain = document.createElement('div');
    curtain.className = 'privacy-curtain';
    curtain.setAttribute('data-testid', 'privacy-curtain');
    curtain.setAttribute('role', 'dialog');
    curtain.setAttribute('aria-modal', 'true');
    curtain.setAttribute('aria-label', 'Schermata di passaggio turno');

    const card = document.createElement('div');
    card.className = 'privacy-curtain__card';

    const title = document.createElement('h2');
    title.textContent = `Passa il telefono a ${ui.nextHumanName ?? 'prossimo giocatore'}`;

    const desc = document.createElement('p');
    desc.textContent = 'Mano, carte coperte e scelte private sono nascoste.';

    const revealBtn = document.createElement('button');
    revealBtn.type = 'button';
    revealBtn.className = 'btn btn--primary btn--lg';
    revealBtn.setAttribute('data-testid', 'privacy-reveal-btn');
    revealBtn.setAttribute(
      'aria-label',
      `Rivela turno di ${ui.nextHumanName ?? 'giocatore'}`,
    );
    revealBtn.textContent = 'Rivela il mio turno';
    revealBtn.addEventListener('click', cb.onRevealPrivacy);

    card.append(title, desc, revealBtn);
    curtain.append(card);
    shell.append(curtain);
  }

  // 5. Game Over Sheet
  if (view.phase === 'game_over' && !ui.isRevealing) {
    const goOverlay = document.createElement('div');
    goOverlay.className = 'sheet-backdrop';

    const goSheet = document.createElement('section');
    goSheet.className = 'bottom-sheet gameover-sheet';
    goSheet.setAttribute('data-testid', 'gameover-sheet');
    goSheet.setAttribute('role', 'dialog');
    goSheet.setAttribute('aria-modal', 'true');
    goSheet.setAttribute('aria-label', 'Risultato partita');

    const banner = document.createElement('h2');
    banner.className = 'gameover-banner';
    banner.setAttribute('data-testid', 'winner-banner');

    if (view.mode === 'solitaire') {
      const won = (view.winnerIds ?? []).includes(0);
      banner.textContent = won
        ? 'Vittoria contro il Custode!'
        : 'Sconfitta contro il Custode';
    } else if (view.isDraw) {
      banner.textContent = 'Pareggio!';
    } else {
      const winners = (view.winnerIds ?? [])
        .map((id) => view.players.find((p) => p.id === id)?.name ?? `Giocatore ${id + 1}`)
        .join(' & ');
      banner.textContent = `Vince ${winners}!`;
    }

    const summaryList = document.createElement('ul');
    summaryList.className = 'gameover-standings';
    const sorted = view.players.slice().sort((a, b) => {
      if (b.sigilli !== a.sigilli) {
        return b.sigilli - a.sigilli;
      }
      return b.vex - a.vex;
    });
    for (const p of sorted) {
      const li = document.createElement('li');
      li.className = 'gameover-standing-item';
      li.textContent =
        view.mode === 'solitaire'
          ? `${p.name}: ${p.sigilli} / ${view.solitaireGoal} Sigilli · ${p.vex} Vex`
          : `${p.name}: ${p.sigilli} Sigilli · ${p.vex} Vex`;
      summaryList.append(li);
    }

    const newGameBtn = document.createElement('button');
    newGameBtn.type = 'button';
    newGameBtn.className = 'btn btn--primary btn--lg';
    newGameBtn.setAttribute('data-testid', 'new-game-btn');
    newGameBtn.setAttribute('aria-label', 'Torna al menu per una nuova partita');
    newGameBtn.textContent = 'Nuova Partita';
    newGameBtn.addEventListener('click', cb.onNewGame);

    goSheet.append(banner, summaryList, newGameBtn);
    goOverlay.append(goSheet);
    shell.append(goOverlay);
  }

  return shell;
}
