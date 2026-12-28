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
import { isReducedMotionActive } from '../motion/motionEngine.ts';
import { spring } from '../motion/spring.ts';
import { getCardChipColor } from './cardArt.ts';
import { LAW_INFO } from './i18n.ts';
import { createUiIconSvg } from './icons.ts';

interface LaneSunSnapshot {
  ratio: number;
  won: boolean;
  ora: number;
  cardIds: Set<string>;
  lastHeight: number;
}

const laneSunHistory = new Map<string, LaneSunSnapshot>();

function computeSunRatio(selfForce: number, goal: number): number {
  if (selfForce <= 0) return 0;
  const effectiveGoal = Math.max(1, goal);
  return Math.min(selfForce / effectiveGoal, 1.15) * 0.68;
}

/** Prototype burst() golden sparks when the sun crosses the horizon threshold. */
function burstHorizonSparks(rect: DOMRect): void {
  if (isReducedMotionActive() || typeof document === 'undefined') return;
  for (let i = 0; i < 36; i++) {
    const spark = document.createElement('i');
    spark.className = 'spark';
    spark.style.left = '0px';
    spark.style.top = '0px';
    document.body.append(spark);
    const q = Math.random() * 6.28;
    const d = 60 + Math.random() * 110;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height * 0.32;
    if (typeof spark.animate === 'function') {
      spark
        .animate(
          [
            { transform: `translate(${x}px,${y}px)`, opacity: 1 },
            {
              transform: `translate(${x + Math.cos(q) * d}px,${y + Math.sin(q) * d + 80}px) scale(0)`,
              opacity: 0,
            },
          ],
          { duration: 900, easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'forwards' },
        )
        .onfinish = () => spark.remove();
    } else {
      spark.remove();
    }
  }
}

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

/**
 * Renders each lane as a "Meridiana / Orizzonte" rising-sun arch column
 * matching docs/meridiana-prototipo.html (.col, .light, .sun, .goal, .n, .slots, .won).
 */
export function renderHorizontalLaneRow(
  input: LaneRowInput,
  cb: LaneRowCallbacks,
): HTMLElement {
  const { view, lane, viewerId, canDropOnLane, revealBd } = input;
  const opponents = view.players.filter((p) => p.id !== viewerId);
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

  const isWon =
    input.isForcedRevealWin === 'win' ||
    (input.isForcedRevealWin !== 'loss' && selfForce > oppBestForce && selfForce > 0);

  const leadingState = isWon
    ? 'self'
    : input.isForcedRevealWin === 'loss' || oppBestForce > selfForce
      ? 'opp'
      : 'tie';

  const col = document.createElement('section');
  col.className = `col lane-row${isWon ? ' won' : ''}${
    leadingState === 'self'
      ? ' lane-row--leading-self'
      : leadingState === 'opp'
        ? ' lane-row--leading-opp'
        : ''
  }${canDropOnLane ? ' lane-row--drop-target' : ''}${
    isDouble ? ' lane-row--double-sigillo' : ''
  }${view.laneCount === 4 ? ' lane-row--compact4p' : ''}`;
  col.setAttribute('data-testid', `lane-${lane.index}`);
  col.setAttribute('data-lane-index', String(lane.index));

  // Rising light & sun layers (solidary translateY driven by spring)
  const lightEl = document.createElement('div');
  lightEl.className = 'light';

  const sunEl = document.createElement('div');
  sunEl.className = 'sun';

  // Horizon dashed threshold ("supera N") — integrates Custode / opponent score without duplication
  const goalEl = document.createElement('div');
  goalEl.className = 'goal tabular';
  goalEl.textContent = `supera ${oppBestForce}`;
  if (view.mode === 'solitaire') {
    goalEl.setAttribute('data-testid', `custode-target-${lane.index}`);
  }

  // Player score at top: 14%
  const scoreEl = document.createElement('div');
  scoreEl.className = 'n lane-duel__self tabular';
  scoreEl.setAttribute('data-testid', `lane-score-${lane.index}`);
  scoreEl.setAttribute('aria-label', `${selfForce} contro ${oppBestForce}`);
  scoreEl.textContent = String(selfForce);

  col.append(lightEl, sunEl, goalEl, scoreEl);

  // Subtle top metadata pill only when pot > 0, active law, or ×2 Sigilli
  const pot = computeLanePotTotal(lane);
  if (pot > 0 || view.rules?.enableLaws || isDouble) {
    const metaBar = document.createElement('div');
    metaBar.className = 'col__meta';
    if (pot > 0) {
      const potTag = document.createElement('span');
      potTag.className = 'col__tag col__tag--pot tabular';
      potTag.setAttribute('aria-label', `Piatto ${pot} Vex`);
      potTag.textContent = `${pot}V`;
      metaBar.append(potTag);
    }
    if (view.rules?.enableLaws) {
      const lawTag = document.createElement('span');
      lawTag.className = 'col__tag';
      lawTag.setAttribute('data-testid', `lane-law-${lane.index}`);
      lawTag.textContent = LAW_INFO[lane.currentLaw].name;
      metaBar.append(lawTag);
    } else if (isDouble) {
      const dblTag = document.createElement('span');
      dblTag.className = 'col__tag col__tag--double tabular';
      dblTag.textContent = '×2';
      metaBar.append(dblTag);
    }
    col.append(metaBar);
  }

  // Opponent played-card indicators right under horizon (supports Scambio / Lanterna taps)
  if (opponents.length >= 1) {
    const oppRow = document.createElement('div');
    oppRow.className = 'col__opp-row';
    let hasOppCards = false;

    for (const opp of opponents) {
      const oppCards = lane.slotsByPlayer[opp.id] ?? [];
      oppCards.forEach((pc, sIdx) => {
        hasOppCards = true;
        const shown = pc.card;
        const canPeek = input.lanternaMode && shown === null;
        const canSwap = input.scambioMode && input.scambioOwn !== null && shown !== null;
        const pip = document.createElement('div');
        pip.className = `col__opp-pip tabular${canPeek || canSwap ? ' col__opp-pip--target' : ''}`;
        pip.setAttribute('data-testid', `lane-${lane.index}-opp-${opp.id}-slot-${sIdx}`);
        if (shown !== null) {
          pip.style.setProperty('--c', getCardChipColor(shown));
          pip.textContent =
            shown.kind === 'jolly_eco' ? 'E' : shown.kind === 'jolly_ladro' ? 'L' : String(shown.value);
        } else {
          pip.classList.add('col__opp-pip--hidden');
          pip.textContent = '?';
        }
        if (canPeek || canSwap) {
          pip.onclick = (e) => {
            e.stopPropagation();
            cb.onTapOpponentCardInLane(lane.index, opp.id, sIdx, shown?.id ?? null);
          };
        }
        oppRow.append(pip);
      });
    }

    if (hasOppCards) {
      col.append(oppRow);
    }
  }

  // 4-player expand button (meets >= 48px touch floor cleanly inside column)
  if (view.laneCount === 4) {
    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'icon-btn lane-expand-btn';
    expBtn.setAttribute('data-testid', `expand-lane-${lane.index}`);
    expBtn.setAttribute('aria-label', `Espandi Fascia ${lane.index + 1}`);
    expBtn.append(createUiIconSvg('expand', 18));
    expBtn.onclick = (e) => {
      e.stopPropagation();
      cb.onExpand4pLane(lane.index);
    };
    col.append(expBtn);
  }

  // Bottom played card chips (.slots -> .chip)
  const slotsEl = document.createElement('div');
  slotsEl.className = 'slots lane-slots--self';
  const myCards = lane.slotsByPlayer[viewerId] ?? [];

  const historyKey = `${view.mode}-${view.laneCount}-${lane.index}`;
  const prev = laneSunHistory.get(historyKey);
  const resetForNewTurn = prev === undefined || prev.ora !== view.ora || myCards.length === 0;
  const prevRatio = resetForNewTurn ? 0 : prev.ratio;
  const prevWon = resetForNewTurn ? false : prev.won;
  const prevCardIds = resetForNewTurn ? new Set<string>() : prev.cardIds;
  const prevHeight = prev?.lastHeight ?? 260;

  const nextCardIds = new Set<string>();
  for (const pc of myCards) {
    if (pc.card === null) continue;
    nextCardIds.add(pc.card.id);
    const chip = document.createElement('div');
    const isScambioSrc = input.scambioOwn?.cardId === pc.card.id;
    const canSelectSwap = input.scambioMode && !pc.faceDown;
    chip.className = `chip tabular${isScambioSrc ? ' chip--selected' : ''}${
      canSelectSwap ? ' chip--interactive' : ''
    }`;
    chip.style.setProperty('--c', getCardChipColor(pc.card));
    chip.setAttribute('data-testid', `lane-${lane.index}-self-card-${pc.card.id}`);
    chip.setAttribute('data-owner', 'self');
    const valStr =
      pc.card.kind === 'jolly_eco'
        ? 'E'
        : pc.card.kind === 'jolly_ladro'
          ? 'L'
          : String(pc.card.value);
    chip.textContent = pc.faceDown ? `${valStr} •` : valStr;

    if (canSelectSwap) {
      chip.onclick = (e) => {
        e.stopPropagation();
        cb.onTapOwnCardInLane(lane.index, pc.card!.id);
      };
    }

    if (!prevCardIds.has(pc.card.id)) {
      spring(
        (p) => {
          chip.style.transform = `scale(${p.toFixed(3)})`;
        },
        1.7,
        1,
        320,
        14,
      );
    }

    slotsEl.append(chip);
  }
  col.append(slotsEl);

  // Sync rising light & sun with prototype spring (k=70, d=11)
  const targetRatio = computeSunRatio(selfForce, oppBestForce);
  const initY = prevHeight * (1 - prevRatio);
  if (prevRatio === 0) {
    lightEl.style.transform = 'translateY(100%)';
    sunEl.style.transform = `translateY(${Math.max(prevHeight, 400)}px)`;
  } else {
    lightEl.style.transform = `translateY(${initY.toFixed(1)}px)`;
    sunEl.style.transform = `translateY(${initY.toFixed(1)}px)`;
  }

  laneSunHistory.set(historyKey, {
    ratio: targetRatio,
    won: isWon,
    ora: view.ora,
    cardIds: nextCardIds,
    lastHeight: prevHeight,
  });

  const applySunPosition = (): void => {
    const H = col.clientHeight > 0 ? col.clientHeight : prevHeight;
    const snap = laneSunHistory.get(historyKey);
    if (snap !== undefined) snap.lastHeight = H;

    const fromY = H * (1 - prevRatio);
    const toY = H * (1 - targetRatio);

    if (Math.abs(fromY - toY) > 0.5) {
      spring(
        (y) => {
          const t = `translateY(${y.toFixed(1)}px)`;
          lightEl.style.transform = t;
          sunEl.style.transform = t;
        },
        fromY,
        toY,
        70,
        11,
      );
    } else {
      const t = `translateY(${toY.toFixed(1)}px)`;
      lightEl.style.transform = t;
      sunEl.style.transform = t;
    }

    if (isWon && !prevWon && selfForce > 0) {
      const rect = col.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        burstHorizonSparks(rect);
      }
    }
  };

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(applySunPosition);
  } else {
    applySunPosition();
  }

  if (canDropOnLane) {
    col.onclick = () => cb.onTapLane(lane.index);
  } else if (view.laneCount === 4) {
    col.onclick = () => cb.onExpand4pLane(lane.index);
  } else {
    col.onclick = null;
  }

  attachLongPressExplain(col, () =>
    cb.onLongPressExplainLane(lane.index, view.mode === 'solitaire'),
  );
  return col;
}
