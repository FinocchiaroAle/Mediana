import { getDeployCost, MAX_SLOTS_DEFAULT, MAX_SLOTS_STRETTOIA } from '../engine/constants.ts';
import { evaluateLaneForce } from '../engine/force.ts';
import type {
  Card,
  LaneRevealBreakdown,
  LaneState,
  PlayerState,
  PublicGameView,
  PublicLaneView,
  PublicPlayerInfo,
} from '../engine/types.ts';
import { updateCardElement } from './cardElement.ts';
import { EVENT_INFO, HOUSE_LABELS, LAW_INFO } from './i18n.ts';
import { createPokerChipStack, createPokerChipSvg, createUiIconSvg } from './svg.ts';

export interface BoardUiState {
  readonly view: PublicGameView;
  readonly selectedCardId: string | null;
  readonly faceDownMode: boolean;
  readonly dualUseMode: boolean;
  readonly dualUseCardIds: readonly string[];
  readonly scambioMode: boolean;
  readonly scambioOwn: { readonly laneIndex: number; readonly cardId: string } | null;
  readonly lanternaMode: boolean;
  readonly isRevealing: boolean;
  readonly revealBreakdowns: readonly LaneRevealBreakdown[];
  readonly revealStepIndex: number;
  readonly phaseSheetCollapsed: boolean;
  readonly guideMessage: string;
}

export interface BoardCallbacks {
  readonly getCardNode: (card: Card) => HTMLButtonElement;
  readonly onOpenPause: () => void;
  readonly onReopenPhaseSheet: () => void;
  readonly onSelectHandCard: (cardId: string) => void;
  readonly onTapLane: (laneIndex: number) => void;
  readonly onTapOwnCardInLane: (laneIndex: number, cardId: string) => void;
  readonly onTapOpponentCardInLane: (
    laneIndex: number,
    targetPlayerId: number,
    slotIndex: number,
    cardId: string | null,
  ) => void;
  readonly onToggleFaceDown: () => void;
  readonly onToggleDualUse: () => void;
  readonly onToggleScambio: () => void;
  readonly onToggleLanterna: () => void;
  readonly onPrimaryAction: () => void;
  readonly onSecondaryAction: () => void;
  readonly onSkipReveal: () => void;
  readonly onAttachCardInteractions?: (btn: HTMLButtonElement, card: Card, allowDrag: boolean) => void;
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

function computeVisibleForce(
  lane: PublicLaneView,
  playerId: number,
  players: readonly PublicPlayerInfo[],
): number {
  const pcs = lane.slotsByPlayer[playerId] ?? [];
  const visibleCards = pcs
    .filter((pc) => pc.card !== null)
    .map((pc) => ({
      card: pc.card!,
      ownerId: pc.ownerId,
      faceDown: pc.faceDown,
      peekedBy: [] as readonly number[],
    }));
  if (visibleCards.length === 0) return 0;

  const synLane: LaneState = {
    index: lane.index,
    currentLaw: lane.currentLaw,
    nextLaw: lane.nextLaw,
    slotsByPlayer: { [playerId]: visibleCards },
    betsByPlayer: lane.betsByPlayer,
    foldedPlayers: lane.foldedPlayers,
    allInPlayers: lane.allInPlayers,
    raiseCount: lane.raiseCount,
    bettingClosed: lane.bettingClosed,
    raddoppio: lane.raddoppio,
  };
  const synPlayers: PlayerState[] = players.map((p) => ({
    id: p.id,
    name: p.name,
    seatType: p.seatType,
    ...(p.aiTier !== undefined ? { aiTier: p.aiTier } : {}),
    vex: p.vex,
    sigilli: p.sigilli,
    hand: [],
    relics: p.relics,
    usedFaceDownThisOra: p.usedFaceDownThisOra,
    usedScambioThisOra: p.usedScambioThisOra,
    usedLanternaThisOra: p.usedLanternaThisOra,
    passedSchieramento: p.passedSchieramento,
  }));
  return evaluateLaneForce(synLane, synPlayers).find((s) => s.playerId === playerId)?.totalForce ?? 0;
}

function makeOppCardBack(testId: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'm-card m-card--compact m-card--back';
  btn.disabled = true;
  btn.setAttribute('aria-disabled', 'true');
  btn.setAttribute('data-testid', testId);
  btn.setAttribute('data-owner', 'opponent');
  btn.setAttribute('data-face-down', 'true');
  btn.setAttribute('data-occupied', 'true');
  btn.setAttribute('aria-label', 'Carta coperta avversaria');
  btn.textContent = '';
  const dot = document.createElement('span');
  dot.style.width = '10px';
  dot.style.height = '10px';
  dot.style.borderRadius = '50%';
  dot.style.border = '2px solid currentColor';
  btn.append(dot);
  return btn;
}

export function renderGameBoard(ui: BoardUiState, cb: BoardCallbacks): HTMLElement {
  const { view } = ui;
  const viewer = view.players.find((p) => p.id === view.viewerId) ?? view.players[0]!;
  const opponents = view.players.filter((p) => p.id !== viewer.id);
  const activePlayer = view.players.find((p) => p.id === view.activePlayerId);
  const isViewerTurn = !ui.isRevealing && view.activePlayerId === viewer.id;

  const shell = document.createElement('div');
  shell.className = 'screen game-shell';
  shell.setAttribute('data-testid', 'game-board');

  // Atmospheric progression backdrop layer
  const dayWash = document.createElement('div');
  dayWash.className = 'day-backdrop';
  const progressRatio = Math.max(0, 1 - (view.ora - 1) / Math.max(1, view.totalOre - 1));
  dayWash.style.opacity = String((progressRatio * 0.85).toFixed(2));
  shell.append(dayWash);

  // 1. Compact Top Bar (Turn X/Y, Opponents with SVG icons, Pause)
  const topBar = document.createElement('header');
  topBar.className = 'top-bar';
  topBar.setAttribute('data-testid', 'top-bar');
  topBar.setAttribute(
    'data-active-seat',
    ui.isRevealing ? 'reveal' : (activePlayer?.seatType ?? 'human'),
  );

  const leftCol = document.createElement('div');
  leftCol.className = 'top-bar__left';

  const metaRow = document.createElement('div');
  metaRow.className = 'top-bar__meta';

  const turnEl = document.createElement('span');
  turnEl.className = 'pill pill--accent tabular';
  turnEl.setAttribute('data-testid', 'turn-indicator');
  turnEl.textContent = `Turno ${view.ora}/${view.totalOre}`;

  const phaseEl = document.createElement('span');
  phaseEl.className = 'pill';
  phaseEl.setAttribute('data-testid', 'phase-indicator');
  phaseEl.textContent = ui.isRevealing
    ? 'Rivelazione'
    : view.phase === 'schieramento'
      ? 'Schiera'
      : view.phase === 'scommesse'
        ? 'Scommesse'
        : view.phase === 'draft'
          ? 'Draft'
          : view.phase === 'mercato_nero'
            ? 'Mercato'
            : 'Reliquia';
  metaRow.append(turnEl, phaseEl);

  if (view.rules?.enableEvents) {
    const ev = document.createElement('span');
    ev.className = 'pill';
    ev.setAttribute('data-testid', 'event-indicator');
    ev.textContent = EVENT_INFO[view.currentEvent].name;
    ev.title = EVENT_INFO[view.currentEvent].desc;
    metaRow.append(ev);
  } else if (view.mode === 'solitaire') {
    const cust = document.createElement('span');
    cust.className = 'pill tabular';
    cust.textContent = `Obiettivo ${viewer.sigilli}/${view.solitaireGoal}`;
    metaRow.append(cust);
  }
  leftCol.append(metaRow);

  if (opponents.length > 0) {
    const oppStrip = document.createElement('div');
    oppStrip.className = 'top-bar__opponents';
    opponents.forEach((opp) => {
      const pill = document.createElement('div');
      pill.className = `opp-pill${opponents.length >= 2 ? ' opp-pill--compact' : ''}${
        opp.id === view.activePlayerId ? ' opp-pill--active' : ''
      }`;
      pill.setAttribute('data-testid', `opponent-chip-${opp.id}`);

      const name = document.createElement('span');
      name.className = 'opp-pill__name';
      name.textContent =
        opponents.length >= 3
          ? opp.name.replace('Giocatore ', 'G').replace('IA ', 'IA')
          : opp.name;

      const metrics = document.createElement('span');
      metrics.className = 'opp-pill__metrics tabular';

      const sigPair = document.createElement('span');
      sigPair.className = 'metric-pair';
      sigPair.setAttribute('aria-label', `${opp.sigilli} Sigilli`);
      sigPair.append(createUiIconSvg('sigillo', 12), document.createTextNode(String(opp.sigilli)));

      const vexPair = document.createElement('span');
      vexPair.className = 'metric-pair';
      vexPair.setAttribute('aria-label', `${opp.vex} Vex`);
      vexPair.append(
        opponents.length >= 2
          ? createPokerChipSvg(opp.vex >= 10 ? 10 : opp.vex >= 5 ? 5 : 1, 12)
          : createPokerChipStack(opp.vex, 13),
        document.createTextNode(String(opp.vex)),
      );

      if (opponents.length >= 3) {
        metrics.append(sigPair, vexPair);
      } else {
        const handPair = document.createElement('span');
        handPair.className = 'metric-pair';
        handPair.setAttribute('aria-label', `${opp.handCount} carte in mano`);
        handPair.append(createUiIconSvg('cards', 12), document.createTextNode(String(opp.handCount)));
        metrics.append(sigPair, vexPair, handPair);
      }
      pill.append(name, metrics);
      oppStrip.append(pill);
    });
    leftCol.append(oppStrip);
  }

  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'icon-btn';
  pauseBtn.setAttribute('data-testid', 'pause-btn');
  pauseBtn.setAttribute('aria-label', 'Apri menu pausa');
  pauseBtn.append(createUiIconSvg('pause', 20));
  pauseBtn.addEventListener('click', cb.onOpenPause);

  topBar.append(leftCol, pauseBtn);
  shell.append(topBar);

  // 2. Center Lanes Arena (3 vertical Marvel Snap columns in 1-3p, 2x2 grid in 4p)
  const arena = document.createElement('main');
  arena.className = `board-arena board-arena--${view.laneCount === 4 ? '4' : '3'}`;
  arena.setAttribute('data-testid', 'board-arena');
  arena.setAttribute('data-lane-count', String(view.laneCount));
  if (ui.isRevealing) {
    arena.addEventListener('click', cb.onSkipReveal);
  }

  const selectedHandCard: Card | undefined = view.viewerHand.find((c) => c.id === ui.selectedCardId);

  for (const lane of view.lanes) {
    const pod = document.createElement('section');
    pod.className = 'lane-pod';
    pod.setAttribute('data-testid', `lane-${lane.index}`);
    pod.setAttribute('data-lane-index', String(lane.index));

    const tint = document.createElement('div');
    tint.className = 'lane-pod__tint';
    pod.append(tint);

    const isDouble =
      view.ora === view.totalOre ||
      (view.rules?.enableEvents === true &&
        view.currentEvent === 'zenit_doro' &&
        view.zenitOroLane === lane.index);
    if (isDouble) {
      pod.classList.add('lane-pod--double-sigillo');
    }

    const revealBd = ui.isRevealing
      ? ui.revealBreakdowns.slice(0, ui.revealStepIndex + 1).find((b) => b.laneIndex === lane.index)
      : undefined;

    const myCards = lane.slotsByPlayer[viewer.id] ?? [];
    const maxSlots = lane.currentLaw === 'strettoia' ? MAX_SLOTS_STRETTOIA : MAX_SLOTS_DEFAULT;
    const canDropOnLane =
      view.phase === 'schieramento' &&
      isViewerTurn &&
      selectedHandCard !== undefined &&
      !ui.dualUseMode &&
      myCards.length < maxSlots;

    if (canDropOnLane) {
      pod.classList.add('lane-pod--drop-target');
    }

    const selfForce =
      revealBd?.playerScores.find((ps) => ps.playerId === viewer.id)?.totalForce ??
      computeVisibleForce(lane, viewer.id, view.players);

    let oppBestForce = 0;
    if (view.mode === 'solitaire') {
      oppBestForce = revealBd?.custodeTotal ?? lane.custodeTarget ?? 0;
    } else if (revealBd !== undefined) {
      for (const ps of revealBd.playerScores) {
        if (ps.playerId !== viewer.id && ps.totalForce > oppBestForce) {
          oppBestForce = ps.totalForce;
        }
      }
    } else {
      for (const opp of opponents) {
        const f = computeVisibleForce(lane, opp.id, view.players);
        if (f > oppBestForce) oppBestForce = f;
      }
    }

    if (selfForce > oppBestForce) {
      pod.classList.add('lane-pod--leading-self');
    } else if (oppBestForce > selfForce) {
      pod.classList.add('lane-pod--leading-opp');
    }

    // Top of lane: optional Law + opponent cards
    const topZone = document.createElement('div');
    topZone.className = 'lane-top-row';

    if (view.rules?.enableLaws) {
      const lawBadge = document.createElement('div');
      lawBadge.className = 'lane-law-badge';
      lawBadge.setAttribute('data-testid', `lane-law-${lane.index}`);
      lawBadge.textContent = LAW_INFO[lane.currentLaw].name;
      lawBadge.title = LAW_INFO[lane.currentLaw].desc;
      topZone.append(lawBadge);
    }

    const oppZone = document.createElement('div');
    oppZone.className = 'lane-opp-zone';

    if (view.mode === 'solitaire') {
      const targetPill = document.createElement('div');
      targetPill.className = 'lane-law-badge tabular';
      targetPill.setAttribute('data-testid', `custode-target-${lane.index}`);
      targetPill.textContent = `Custode ${lane.custodeTarget ?? 0}`;
      oppZone.append(targetPill);
    } else if (opponents.length === 1) {
      const opp = opponents[0]!;
      const row = document.createElement('div');
      row.className = 'lane-opp-row';
      const oppPcs = lane.slotsByPlayer[opp.id] ?? [];
      for (let s = 0; s < maxSlots; s++) {
        const pc = oppPcs[s];
        const canLant = ui.lanternaMode && pc !== undefined && pc.faceDown && !pc.peekedByViewer;
        const canScambio =
          ui.scambioMode &&
          ui.scambioOwn?.laneIndex === lane.index &&
          pc !== undefined &&
          !pc.faceDown &&
          pc.card !== null;

        if (pc !== undefined) {
          let btn: HTMLButtonElement;
          if (pc.card !== null) {
            btn = cb.getCardNode(pc.card);
            updateCardElement(btn, {
              card: pc.card,
              faceDown: pc.faceDown,
              compact: true,
              interactive: canLant || canScambio,
              testId: `lane-slot-${lane.index}-${opp.id}-${s}`,
              showFaceDownBadge: pc.peekedByViewer,
            });
            cb.onAttachCardInteractions?.(btn, pc.card, false);
          } else {
            btn = makeOppCardBack(`lane-slot-${lane.index}-${opp.id}-${s}`);
          }
          btn.setAttribute('data-owner', 'opponent');
          btn.setAttribute('data-occupied', 'true');
          if (canLant || canScambio) {
            btn.disabled = false;
            btn.removeAttribute('aria-disabled');
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              cb.onTapOpponentCardInLane(lane.index, opp.id, s, pc.card?.id ?? null);
            });
          }
          row.append(btn);
        } else {
          const empty = document.createElement('button');
          empty.type = 'button';
          empty.className = 'lane-slot lane-slot--opp';
          empty.disabled = true;
          empty.setAttribute('aria-hidden', 'true');
          empty.setAttribute('data-testid', `lane-slot-${lane.index}-${opp.id}-${s}`);
          row.append(empty);
        }
      }
      oppZone.append(row);
    } else {
      const summary = document.createElement('div');
      summary.className = 'lane-opp-summary';
      for (const opp of opponents) {
        const oppCount = (lane.slotsByPlayer[opp.id] ?? []).length;
        const f =
          revealBd?.playerScores.find((ps) => ps.playerId === opp.id)?.totalForce ??
          computeVisibleForce(lane, opp.id, view.players);
        const tag = document.createElement('span');
        tag.className = 'pill tabular';
        tag.style.fontSize = '0.66rem';
        tag.style.padding = '2px 6px';
        tag.textContent = `${opp.name.replace('Giocatore ', 'G')}: ${f} (${oppCount})`;
        summary.append(tag);
      }
      oppZone.append(summary);
    }

    topZone.append(oppZone);

    // Mid comparison bar (clear scores + poker chip pot)
    const midBar = document.createElement('div');
    midBar.className = 'lane-mid-bar';

    const scoreDuel = document.createElement('div');
    scoreDuel.className = 'lane-score-duel tabular';
    scoreDuel.setAttribute('data-testid', `lane-score-${lane.index}`);

    const selfScoreEl = document.createElement('span');
    selfScoreEl.className = 'lane-score-self';
    selfScoreEl.textContent = String(selfForce);

    const vsEl = document.createElement('span');
    vsEl.style.opacity = '0.45';
    vsEl.style.fontSize = '0.68rem';
    vsEl.textContent = 'vs';

    const oppScoreEl = document.createElement('span');
    oppScoreEl.className = 'lane-score-opp';
    oppScoreEl.textContent = String(oppBestForce);

    scoreDuel.append(selfScoreEl, vsEl, oppScoreEl);

    const potTotal = formatPotTotal(lane);
    const potChip = document.createElement('div');
    potChip.className = 'lane-pot-chip tabular';
    potChip.setAttribute('data-testid', `lane-pot-${lane.index}`);
    if (potTotal > 0 || isDouble) {
      if (potTotal > 0) {
        potChip.append(createPokerChipStack(potTotal, 15), document.createTextNode(String(potTotal)));
      }
      if (isDouble) {
        const x2 = document.createElement('span');
        x2.textContent = '×2';
        x2.style.color = 'var(--house-zenit)';
        potChip.append(x2);
      }
    }

    midBar.append(scoreDuel, potChip);

    // Player slots
    const selfZone = document.createElement('div');
    selfZone.className = 'lane-self-zone';

    for (let s = 0; s < maxSlots; s++) {
      const pc = myCards[s];
      if (pc !== undefined && pc.card !== null) {
        const canPickScambio = ui.scambioMode && !pc.faceDown;
        const btn = cb.getCardNode(pc.card);
        updateCardElement(btn, {
          card: pc.card,
          faceDown: pc.faceDown,
          compact: true,
          interactive: canPickScambio,
          selected: ui.scambioOwn?.laneIndex === lane.index && ui.scambioOwn.cardId === pc.card.id,
          testId: `lane-slot-${lane.index}-${viewer.id}-${s}`,
          showFaceDownBadge: pc.faceDown,
        });
        btn.setAttribute('data-owner', 'self');
        btn.setAttribute('data-occupied', 'true');
        cb.onAttachCardInteractions?.(btn, pc.card, false);
        if (canPickScambio) {
          btn.disabled = false;
          btn.removeAttribute('aria-disabled');
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            cb.onTapOwnCardInLane(lane.index, pc.card!.id);
          });
        }
        selfZone.append(btn);
      } else {
        const slotBtn = document.createElement('button');
        slotBtn.type = 'button';
        slotBtn.className = `lane-slot${canDropOnLane ? ' lane-slot--highlight' : ''}`;
        slotBtn.setAttribute('data-testid', `lane-slot-${lane.index}-${viewer.id}-${s}`);
        slotBtn.setAttribute('data-owner', 'self');
        slotBtn.setAttribute('data-occupied', 'false');
        slotBtn.setAttribute('aria-label', `Fascia ${lane.index + 1}, spazio ${s + 1}`);
        if (view.phase === 'schieramento' && isViewerTurn) {
          slotBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            cb.onTapLane(lane.index);
          });
        } else {
          slotBtn.disabled = true;
          slotBtn.setAttribute('aria-disabled', 'true');
        }
        selfZone.append(slotBtn);
      }
    }

    if (view.phase === 'schieramento' && isViewerTurn) {
      pod.addEventListener('click', () => cb.onTapLane(lane.index));
    }

    pod.append(topZone, midBar, selfZone);
    arena.append(pod);
  }

  shell.append(arena);

  // 3. Bottom Dock: always-visible Guide Strip + Fanned Hand + Wallet + Max 2 Buttons
  const dock = document.createElement('footer');
  dock.className = 'bottom-dock';
  dock.setAttribute('data-testid', 'hand-dock');

  const guideStrip = document.createElement('div');
  guideStrip.className = 'guide-strip';
  const guideText = document.createElement('p');
  guideText.className = 'guide-strip__text';
  guideText.setAttribute('data-testid', 'guide-text');
  guideText.textContent = ui.guideMessage;
  guideStrip.append(guideText);

  if (view.phase === 'schieramento' && isViewerTurn) {
    const tools = document.createElement('div');
    tools.className = 'dock-tools';

    const isJoker =
      selectedHandCard?.kind === 'jolly_eco' || selectedHandCard?.kind === 'jolly_ladro';
    const faceDownBtn = document.createElement('button');
    faceDownBtn.type = 'button';
    faceDownBtn.className = `tool-chip${ui.faceDownMode ? ' tool-chip--active' : ''}`;
    faceDownBtn.setAttribute('data-testid', 'face-down-toggle');
    faceDownBtn.setAttribute('aria-pressed', ui.faceDownMode ? 'true' : 'false');
    faceDownBtn.setAttribute('aria-label', 'Schiera la carta coperta');
    faceDownBtn.disabled = viewer.usedFaceDownThisOra || isJoker;
    faceDownBtn.textContent = 'Coperta';
    faceDownBtn.addEventListener('click', cb.onToggleFaceDown);

    const dualBtn = document.createElement('button');
    dualBtn.type = 'button';
    dualBtn.className = `tool-chip${ui.dualUseMode ? ' tool-chip--active' : ''}`;
    dualBtn.setAttribute('data-testid', 'dual-use-toggle');
    dualBtn.setAttribute('aria-pressed', ui.dualUseMode ? 'true' : 'false');
    dualBtn.setAttribute('aria-label', 'Uso doppio: scarta carte dalla mano per +1 Vex ciascuna');
    dualBtn.disabled = view.viewerHand.length === 0;
    dualBtn.textContent =
      ui.dualUseCardIds.length > 0 ? `+${ui.dualUseCardIds.length} Vex` : 'Scarta +1V';
    dualBtn.addEventListener('click', cb.onToggleDualUse);

    tools.append(faceDownBtn, dualBtn);
    guideStrip.append(tools);
  }
  dock.append(guideStrip);

  // Hand fan
  const fan = document.createElement('div');
  fan.className = `hand-fan${view.viewerHand.length >= 6 ? ' hand-fan--dense' : ''}`;
  fan.setAttribute('data-testid', 'hand-fan');

  const totalCards = view.viewerHand.length;
  const mid = (totalCards - 1) / 2;
  view.viewerHand.forEach((card, idx) => {
    const isSel = card.id === ui.selectedCardId;
    const isDual = ui.dualUseCardIds.includes(card.id);
    const interactive =
      view.phase === 'schieramento' &&
      isViewerTurn &&
      !(ui.dualUseMode && card.id === ui.selectedCardId);

    const cardEl = cb.getCardNode(card);
    updateCardElement(cardEl, {
      card,
      selected: isSel,
      dualUseSelected: isDual,
      interactive,
      testId: `hand-card-${card.id}`,
    });
    cardEl.setAttribute('data-house-label', card.house !== null ? HOUSE_LABELS[card.house] : 'Jolly');

    const slotWrap = document.createElement('div');
    slotWrap.className = 'hand-fan__slot';
    if (!isSel) {
      const offset = idx - mid;
      const rot = offset * 3.2;
      const dropY = Math.abs(offset) * 1.8;
      slotWrap.style.transform = `translateY(${dropY.toFixed(1)}px) rotate(${rot.toFixed(1)}deg)`;
    } else {
      slotWrap.style.zIndex = '5';
    }

    if (interactive) {
      cardEl.addEventListener('click', () => cb.onSelectHandCard(card.id));
    }
    cb.onAttachCardInteractions?.(cardEl, card, interactive && !ui.dualUseMode);

    slotWrap.append(cardEl);
    fan.append(slotWrap);
  });
  dock.append(fan);

  // Footer wallet (stacked poker chips + Sigilli) & max 2 action buttons
  const footer = document.createElement('div');
  footer.className = 'dock-footer';

  const wallet = document.createElement('div');
  wallet.className = 'dock-wallet tabular';
  wallet.setAttribute('data-testid', 'player-wallet');

  const vexPill = document.createElement('span');
  vexPill.className = 'wallet-pill';
  vexPill.setAttribute('data-testid', 'player-vex');
  vexPill.setAttribute('aria-label', `${viewer.vex} fiche Vex`);
  vexPill.append(createPokerChipStack(viewer.vex, 18), document.createTextNode(`${viewer.vex} Vex`));

  const sigPill = document.createElement('span');
  sigPill.className = 'wallet-pill';
  sigPill.setAttribute('data-testid', 'player-sigilli');
  sigPill.setAttribute('aria-label', `${viewer.sigilli} Sigilli`);
  sigPill.append(createUiIconSvg('sigillo', 15), document.createTextNode(String(viewer.sigilli)));

  wallet.append(vexPill, sigPill);

  const ctas = document.createElement('div');
  ctas.className = 'dock-cta-group';

  if (ui.isRevealing) {
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'btn btn--primary btn--sm';
    skipBtn.setAttribute('data-testid', 'primary-cta-btn');
    skipBtn.textContent = 'Avanti';
    skipBtn.addEventListener('click', cb.onSkipReveal);
    ctas.append(skipBtn);
  } else if (ui.phaseSheetCollapsed && isViewerTurn) {
    const openSheetBtn = document.createElement('button');
    openSheetBtn.type = 'button';
    openSheetBtn.className = 'btn btn--primary btn--sm';
    openSheetBtn.setAttribute('data-testid', 'primary-cta-btn');
    openSheetBtn.textContent = 'Apri Azioni';
    openSheetBtn.addEventListener('click', cb.onReopenPhaseSheet);
    ctas.append(openSheetBtn);
  } else if (view.phase === 'schieramento' && isViewerTurn) {
    const passBtn = document.createElement('button');
    passBtn.type = 'button';
    passBtn.className = 'btn btn--ghost btn--sm';
    passBtn.setAttribute('data-testid', 'secondary-cta-btn');
    passBtn.textContent = 'Passa';
    passBtn.addEventListener('click', cb.onSecondaryAction);
    ctas.append(passBtn);

    if (
      view.mode !== 'solitaire' &&
      !viewer.usedScambioThisOra &&
      view.legalActions.some((a) => a.type === 'USE_SCAMBIO')
    ) {
      const scBtn = document.createElement('button');
      scBtn.type = 'button';
      scBtn.className = `btn btn--sm${ui.scambioMode ? ' btn--primary' : ''}`;
      scBtn.setAttribute('data-testid', 'relic-action-scambio');
      scBtn.append(createUiIconSvg('swap', 16), document.createTextNode('Scambio'));
      scBtn.addEventListener('click', cb.onToggleScambio);
      ctas.append(scBtn);
    } else if (
      view.mode !== 'solitaire' &&
      !viewer.usedLanternaThisOra &&
      view.legalActions.some((a) => a.type === 'USE_LANTERNA')
    ) {
      const lBtn = document.createElement('button');
      lBtn.type = 'button';
      lBtn.className = `btn btn--sm${ui.lanternaMode ? ' btn--primary' : ''}`;
      lBtn.setAttribute('data-testid', 'relic-action-lanterna');
      lBtn.append(createUiIconSvg('eye', 16), document.createTextNode('Lanterna'));
      lBtn.addEventListener('click', cb.onToggleLanterna);
      ctas.append(lBtn);
    }
  } else if (!isViewerTurn && view.phase !== 'game_over') {
    const waitEl = document.createElement('span');
    waitEl.className = 'pill';
    waitEl.textContent = `Turno di ${activePlayer?.name ?? 'IA'}…`;
    ctas.append(waitEl);
  }

  footer.append(wallet, ctas);
  dock.append(footer);
  shell.append(dock);

  // Subtle card deploy cost hint when selected
  if (selectedHandCard !== undefined && getDeployCost(selectedHandCard) > viewer.vex + ui.dualUseCardIds.length) {
    guideText.textContent = `Servono ${getDeployCost(selectedHandCard)} Vex (usa Scarta +1V)`;
  }

  return shell;
}
