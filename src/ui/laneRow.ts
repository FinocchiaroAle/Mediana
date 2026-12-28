import { MAX_SLOTS_DEFAULT, MAX_SLOTS_STRETTOIA } from '../engine/constants.ts';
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
import { attachLongPressExplain } from '../motion/gestureDrag.ts';
import { updateCardElement } from './cardComponent.ts';
import { createPokerChipStack } from './chips.ts';
import { LAW_INFO } from './i18n.ts';
import { createUiIconSvg } from './icons.ts';

export function computeLanePotTotal(lane: PublicLaneView): number {
  let sum = 0;
  for (const amt of Object.values(lane.betsByPlayer)) {
    sum += amt;
  }
  if (lane.raddoppio !== null) {
    sum += lane.raddoppio.amount;
  }
  return sum;
}

export function computeVisiblePlayerForce(
  lane: PublicLaneView,
  playerId: number,
  players: readonly PublicPlayerInfo[],
): number {
  const pcs = lane.slotsByPlayer[playerId] ?? [];
  const visible = pcs
    .filter((pc) => pc.card !== null)
    .map((pc) => ({
      card: pc.card!,
      ownerId: pc.ownerId,
      faceDown: pc.faceDown,
      peekedBy: [] as readonly number[],
    }));
  if (visible.length === 0) return 0;

  const synLane: LaneState = {
    index: lane.index,
    currentLaw: lane.currentLaw,
    nextLaw: lane.nextLaw,
    slotsByPlayer: { [playerId]: visible },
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

function makeEmptySlot(
  isDropHighlight: boolean,
  isOpponent: boolean,
  testId?: string,
  onClick?: () => void,
): HTMLElement {
  const el = document.createElement(onClick !== undefined ? 'button' : 'div');
  if (el instanceof HTMLButtonElement) {
    el.type = 'button';
    el.setAttribute('aria-label', 'Spazio libero nella fascia');
    el.onclick = onClick;
  }
  el.className = `lane-slot${isOpponent ? ' lane-slot--opp' : ''}${
    isDropHighlight ? ' lane-slot--highlight' : ''
  }`;
  if (testId !== undefined) el.setAttribute('data-testid', testId);
  return el;
}

export interface LaneRowCallbacks {
  readonly getCardNode: (card: Card) => HTMLButtonElement;
  readonly onTapLane: (laneIndex: number) => void;
  readonly onExpand4pLane: (laneIndex: number) => void;
  readonly onTapOwnCardInLane: (laneIndex: number, cardId: string) => void;
  readonly onTapOpponentCardInLane: (
    laneIndex: number,
    targetPlayerId: number,
    slotIndex: number,
    cardId: string | null,
  ) => void;
  readonly onLongPressExplainLane: (laneIndex: number, isCustodeTarget: boolean) => void;
}

export interface LaneRowInput {
  readonly view: PublicGameView;
  readonly lane: PublicLaneView;
  readonly viewerId: number;
  readonly canDropOnLane: boolean;
  readonly revealBd?: LaneRevealBreakdown;
  readonly scambioMode: boolean;
  readonly scambioOwn: { readonly laneIndex: number; readonly cardId: string } | null;
  readonly lanternaMode: boolean;
  readonly isForcedRevealWin?: 'win' | 'loss' | 'tie';
}

export function renderHorizontalLaneRow(
  input: LaneRowInput,
  cb: LaneRowCallbacks,
): HTMLElement {
  const { view, lane, viewerId, canDropOnLane, revealBd } = input;
  const opponents = view.players.filter((p) => p.id !== viewerId);
  const maxSlots = lane.currentLaw === 'strettoia' ? MAX_SLOTS_STRETTOIA : MAX_SLOTS_DEFAULT;
  const isDouble =
    view.ora === view.totalOre ||
    (view.rules?.enableEvents === true &&
      view.currentEvent === 'zenit_doro' &&
      view.zenitOroLane === lane.index);

  const selfForce =
    revealBd?.playerScores.find((ps) => ps.playerId === viewerId)?.totalForce ??
    computeVisiblePlayerForce(lane, viewerId, view.players);

  let oppBestForce = 0;
  if (view.mode === 'solitaire') {
    oppBestForce = revealBd?.custodeTotal ?? lane.custodeTarget ?? 0;
  } else if (revealBd !== undefined) {
    for (const ps of revealBd.playerScores) {
      if (ps.playerId !== viewerId && ps.totalForce > oppBestForce) oppBestForce = ps.totalForce;
    }
  } else {
    for (const opp of opponents) {
      const f = computeVisiblePlayerForce(lane, opp.id, view.players);
      if (f > oppBestForce) oppBestForce = f;
    }
  }

  const leadingState =
    input.isForcedRevealWin === 'win' || selfForce > oppBestForce
      ? 'self'
      : input.isForcedRevealWin === 'loss' || oppBestForce > selfForce
        ? 'opp'
        : 'tie';

  const row = document.createElement('section');
  row.className = `lane-row${
    leadingState === 'self'
      ? ' lane-row--leading-self'
      : leadingState === 'opp'
        ? ' lane-row--leading-opp'
        : ''
  }${canDropOnLane ? ' lane-row--drop-target' : ''}${
    isDouble ? ' lane-row--double-sigillo' : ''
  }${view.laneCount === 4 ? ' lane-row--compact4p' : ''}`;
  row.setAttribute('data-testid', `lane-${lane.index}`);
  row.setAttribute('data-lane-index', String(lane.index));

  const tint = document.createElement('div');
  tint.className = 'lane-row__tint';
  row.append(tint);

  // Left card tracks container
  const tracks = document.createElement('div');
  tracks.className = 'lane-row__tracks';

  // Top track: Opponent (1v1 cards), 3p/4p compact opponents summary, or Solitaire Custode bar
  if (view.mode === 'solitaire') {
    const custodeBar = document.createElement('div');
    custodeBar.className = 'lane-custode-bar';
    custodeBar.setAttribute('data-testid', `custode-target-${lane.index}`);

    const lbl = document.createElement('span');
    lbl.className = 'lane-custode-bar__label';
    lbl.append(createUiIconSvg('bag', 18), document.createTextNode('Custode'));

    const targetNum = document.createElement('strong');
    targetNum.className = 'lane-custode-bar__num tabular';
    targetNum.textContent = String(oppBestForce);

    custodeBar.append(lbl, targetNum);
    attachLongPressExplain(custodeBar, () => cb.onLongPressExplainLane(lane.index, true));
    tracks.append(custodeBar);
  } else if (opponents.length === 1) {
    const opp = opponents[0]!;
    const oppSlots = document.createElement('div');
    oppSlots.className = 'lane-slots lane-slots--opp';
    const oppCards = lane.slotsByPlayer[opp.id] ?? [];

    for (let s = 0; s < maxSlots; s++) {
      const pc = oppCards[s];
      if (pc === undefined) {
        oppSlots.append(makeEmptySlot(false, true));
      } else {
        const revealedCard = revealBd?.playerScores
          .find((ps) => ps.playerId === opp.id)
          ?.cards.find((_, idx) => idx === s);
        const shown = revealedCard ?? pc.card;
        const canPeek = input.lanternaMode && shown === null;
        const canSwap = input.scambioMode && input.scambioOwn !== null && shown !== null;
        const cardBtn = shown !== null ? cb.getCardNode(shown) : document.createElement('button');
        updateCardElement(cardBtn, {
          card: shown,
          size: 'lane',
          faceDown: shown === null,
          interactive: canPeek || canSwap,
          dimmed: input.isForcedRevealWin === 'win',
          testId: `lane-${lane.index}-opp-${opp.id}-slot-${s}`,
        });
        cardBtn.setAttribute('data-owner', 'opponent');
        if (canPeek || canSwap) {
          cardBtn.onclick = (e) => {
            e.stopPropagation();
            cb.onTapOpponentCardInLane(lane.index, opp.id, s, shown?.id ?? null);
          };
        } else {
          cardBtn.onclick = null;
        }
        oppSlots.append(cardBtn);
      }
    }
    tracks.append(oppSlots);
  } else {
    // 3p or 4p: compact non-overlapping opponent pills + tap-to-expand indicator in 4p
    const multiOpp = document.createElement('div');
    multiOpp.className = 'lane-multi-opp';
    for (const opp of opponents) {
      const f = computeVisiblePlayerForce(lane, opp.id, view.players);
      const cnt = (lane.slotsByPlayer[opp.id] ?? []).length;
      const chip = document.createElement('span');
      chip.className = 'pill tabular';
      const shortName = opp.name.replace('Giocatore ', 'G').replace('IA ', 'IA');
      chip.textContent = `${shortName}: ${f} (${cnt})`;
      multiOpp.append(chip);
    }
    if (view.laneCount === 4) {
      const expBtn = document.createElement('button');
      expBtn.type = 'button';
      expBtn.className = 'icon-btn lane-expand-btn';
      expBtn.setAttribute('data-testid', `expand-lane-${lane.index}`);
      expBtn.setAttribute('aria-label', `Espandi Fascia ${lane.index + 1}`);
      expBtn.append(createUiIconSvg('expand', 16));
      expBtn.onclick = (e) => {
        e.stopPropagation();
        cb.onExpand4pLane(lane.index);
      };
      multiOpp.append(expBtn);
    }
    tracks.append(multiOpp);
  }

  // Bottom track: Player's own horizontal card slots (>= 40x54px)
  const selfSlots = document.createElement('div');
  selfSlots.className = 'lane-slots lane-slots--self';
  const myCards = lane.slotsByPlayer[viewerId] ?? [];

  for (let s = 0; s < maxSlots; s++) {
    const pc = myCards[s];
    if (pc === undefined) {
      selfSlots.append(
        makeEmptySlot(
          canDropOnLane,
          false,
          `lane-${lane.index}-slot-${s}`,
          canDropOnLane ? () => cb.onTapLane(lane.index) : undefined,
        ),
      );
    } else if (pc.card !== null) {
      const cardBtn = cb.getCardNode(pc.card);
      const isScambioSrc = input.scambioOwn?.cardId === pc.card.id;
      const canSelectSwap = input.scambioMode && !pc.faceDown;
      updateCardElement(cardBtn, {
        card: pc.card,
        size: 'lane',
        faceDown: pc.faceDown,
        selected: isScambioSrc,
        interactive: canSelectSwap,
        dimmed: input.isForcedRevealWin === 'loss',
        showFaceDownBadge: pc.faceDown,
        testId: `lane-${lane.index}-self-card-${pc.card.id}`,
      });
      cardBtn.setAttribute('data-owner', 'self');
      cardBtn.onclick = canSelectSwap
        ? (e) => {
            e.stopPropagation();
            cb.onTapOwnCardInLane(lane.index, pc.card!.id);
          }
        : null;
      selfSlots.append(cardBtn);
    }
  }
  tracks.append(selfSlots);

  // Right column: Large duel score ("tu contro lui" >= 24px), poker chip pot (>= 28px), Law/Double tag
  const rightCol = document.createElement('div');
  rightCol.className = 'lane-row__score';

  const duel = document.createElement('div');
  duel.className = 'lane-duel tabular';
  duel.setAttribute('data-testid', `lane-score-${lane.index}`);
  duel.setAttribute('aria-label', `${selfForce} contro ${oppBestForce}`);

  const selfScoreEl = document.createElement('strong');
  selfScoreEl.className = 'lane-duel__self';
  selfScoreEl.textContent = String(selfForce);

  const oppScoreWrap = document.createElement('span');
  oppScoreWrap.className = 'lane-duel__opp';
  oppScoreWrap.textContent = `vs ${oppBestForce}`;

  duel.append(selfScoreEl, oppScoreWrap);
  rightCol.append(duel);

  const pot = computeLanePotTotal(lane);
  if (pot > 0) {
    const potEl = document.createElement('div');
    potEl.className = 'lane-pot tabular';
    potEl.setAttribute('aria-label', `Piatto ${pot} Vex`);
    potEl.append(createPokerChipStack(pot, 28));
    const potNum = document.createElement('span');
    potNum.textContent = `${pot}V`;
    potEl.append(potNum);
    rightCol.append(potEl);
  }

  if (view.rules?.enableLaws) {
    const lawPill = document.createElement('span');
    lawPill.className = 'pill';
    lawPill.setAttribute('data-testid', `lane-law-${lane.index}`);
    lawPill.textContent = LAW_INFO[lane.currentLaw].name;
    rightCol.append(lawPill);
  } else if (isDouble) {
    const dbl = document.createElement('span');
    dbl.className = 'pill pill--accent tabular';
    dbl.textContent = '×2';
    rightCol.append(dbl);
  }

  row.append(tracks, rightCol);

  if (canDropOnLane) {
    row.onclick = () => cb.onTapLane(lane.index);
  } else if (view.laneCount === 4) {
    row.onclick = () => cb.onExpand4pLane(lane.index);
  } else {
    row.onclick = null;
  }

  attachLongPressExplain(row, () => cb.onLongPressExplainLane(lane.index, false));
  return row;
}
