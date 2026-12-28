import { createInitialGame } from '../engine/index.ts';
import type { Card, GameState } from '../engine/types.ts';

export type TutorialStepId =
  | 'select'
  | 'deploy1'
  | 'select2'
  | 'combo'
  | 'pass_to_bet'
  | 'bet'
  | 'reveal'
  | 'done';

export interface TutorialStepSpec {
  readonly id: TutorialStepId;
  readonly label: string;
  readonly hint: string; // Strictly <= 12 words
  readonly targetSelector: string;
  readonly expectedCardId?: string;
  readonly expectedLaneIndex?: number;
}

export const TUTORIAL_CARDS: readonly Card[] = [
  { id: 'tut-alba-2a', kind: 'standard', house: 'alba', value: 2, marketCost: 0 },
  { id: 'tut-alba-2b', kind: 'standard', house: 'alba', value: 2, marketCost: 0 },
  { id: 'tut-tramonto-5', kind: 'standard', house: 'tramonto', value: 5, marketCost: 0 },
];

const TUTORIAL_STEPS: Readonly<Record<TutorialStepId, TutorialStepSpec>> = {
  select: {
    id: 'select',
    label: 'Passo 1 di 6',
    hint: 'Tocca il 2 Alba nella tua mano.',
    targetSelector: '[data-testid="hand-card-tut-alba-2a"]',
    expectedCardId: 'tut-alba-2a',
  },
  deploy1: {
    id: 'deploy1',
    label: 'Passo 2 di 6',
    hint: 'Tocca o trascina sulla Fascia 1.',
    targetSelector: '[data-testid="lane-0"]',
    expectedLaneIndex: 0,
  },
  select2: {
    id: 'select2',
    label: 'Passo 3 di 6',
    hint: 'Seleziona il secondo 2 Alba per la Coppia.',
    targetSelector: '[data-testid="hand-card-tut-alba-2b"]',
    expectedCardId: 'tut-alba-2b',
  },
  combo: {
    id: 'combo',
    label: 'Passo 3 di 6',
    hint: 'Posalo in Fascia 1 per fare Coppia +4.',
    targetSelector: '[data-testid="lane-0"]',
    expectedLaneIndex: 0,
  },
  pass_to_bet: {
    id: 'pass_to_bet',
    label: 'Passo 4 di 6',
    hint: 'Premi Passa per aprire le Scommesse.',
    targetSelector: '[data-testid="secondary-cta-btn"]',
  },
  bet: {
    id: 'bet',
    label: 'Passo 5 di 6',
    hint: 'Scegli fascia e fiche, poi premi Punta.',
    targetSelector: '[data-testid="bottom-sheet"] [data-testid="primary-cta-btn"]',
  },
  reveal: {
    id: 'reveal',
    label: 'Passo 6 di 6',
    hint: 'Tocca la plancia per completare la Rivelazione.',
    targetSelector: '[data-testid="board-arena"]',
  },
  done: {
    id: 'done',
    label: 'Completato',
    hint: 'Perfetto! Hai vinto la tua prima fascia.',
    targetSelector: '[data-testid="gameover-sheet"], [data-testid="hand-dock"]',
  },
};

export function createTutorialGameState(): GameState {
  const base = createInitialGame({
    mode: '2p',
    duration: 'short',
    seed: 4242,
    players: [
      { name: 'Tu', seatType: 'human' },
      { name: 'Guida', seatType: 'ai', aiTier: 'novizio' },
    ],
    rules: {
      enableEvents: false,
      enableLaws: false,
      enableRaddoppio: false,
    },
  });

  const players = base.players.map((p, idx) =>
    idx === 0
      ? {
          ...p,
          vex: 10,
          hand: TUTORIAL_CARDS,
        }
      : {
          ...p,
          vex: 6,
          hand: [{ id: 'tut-opp-1', kind: 'standard' as const, house: 'notte' as const, value: 1, marketCost: 0 }],
        },
  );

  const lanes = base.lanes.map((l, idx) =>
    idx === 0
      ? {
          ...l,
          slotsByPlayer: {
            1: [
              {
                card: { id: 'tut-opp-2', kind: 'standard' as const, house: 'zenit' as const, value: 2, marketCost: 0 },
                ownerId: 1,
                faceDown: false,
                peekedBy: [] as readonly number[],
              },
            ],
          },
        }
      : l,
  );

  return {
    ...base,
    phase: 'schieramento',
    firstPlayerId: 0,
    activePlayerId: 0,
    draftMarket: [],
    draftQueue: [],
    blackMarketOffers: [],
    blackMarketQueue: [],
    players,
    lanes,
  };
}

export function resolveTutorialStep(
  gs: GameState,
  selectedCardId: string | null,
  isRevealing: boolean,
  hasPassedSchieramento: boolean,
): TutorialStepSpec {
  if (isRevealing) return TUTORIAL_STEPS.reveal;
  if (gs.ora > 1 || gs.phase === 'game_over' || (hasPassedSchieramento && gs.phase !== 'scommesse')) {
    return TUTORIAL_STEPS.done;
  }
  if (gs.phase === 'scommesse') return TUTORIAL_STEPS.bet;

  const myCardsInLane0 = gs.lanes[0]?.slotsByPlayer[0]?.length ?? 0;
  if (myCardsInLane0 === 0) {
    return selectedCardId === 'tut-alba-2a' ? TUTORIAL_STEPS.deploy1 : TUTORIAL_STEPS.select;
  }
  if (myCardsInLane0 === 1) {
    return selectedCardId === 'tut-alba-2b' ? TUTORIAL_STEPS.combo : TUTORIAL_STEPS.select2;
  }
  return TUTORIAL_STEPS.pass_to_bet;
}

export function renderSpotlightOverlay(
  step: TutorialStepSpec,
  onExit: () => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'spotlight-overlay';
  wrap.setAttribute('data-testid', 'tutorial-spotlight');
  wrap.setAttribute('data-tutorial-step', step.id);

  const cutout = document.createElement('div');
  cutout.className = 'spotlight-cutout';

  const banner = document.createElement('div');
  banner.className = 'spotlight-banner';
  banner.setAttribute('role', 'status');

  const copy = document.createElement('div');
  copy.className = 'spotlight-banner__copy';
  const lbl = document.createElement('strong');
  lbl.textContent = step.label;
  const msg = document.createElement('span');
  msg.textContent = step.hint;
  copy.append(lbl, msg);

  const exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'btn btn--ghost';
  exitBtn.setAttribute('data-testid', 'tutorial-exit-btn');
  exitBtn.textContent = step.id === 'done' ? 'Fine' : 'Salta';
  exitBtn.addEventListener('click', onExit);

  banner.append(copy, exitBtn);
  wrap.append(cutout, banner);

  // Position cutout cleanly over target element after DOM mount
  requestAnimationFrame(() => {
    const target = document.querySelector<HTMLElement>(step.targetSelector);
    if (target === null) {
      cutout.style.opacity = '0';
      banner.style.top = '72px';
      return;
    }
    const r = target.getBoundingClientRect();
    const pad = 6;
    cutout.style.left = `${Math.max(4, r.left - pad)}px`;
    cutout.style.top = `${Math.max(4, r.top - pad)}px`;
    cutout.style.width = `${r.width + pad * 2}px`;
    cutout.style.height = `${r.height + pad * 2}px`;
    cutout.style.opacity = '1';

    // Place banner away from the highlighted target so it never obscures it
    const placeBottom = r.top < window.innerHeight * 0.45;
    if (placeBottom) {
      banner.style.top = 'auto';
      banner.style.bottom = `${Math.max(16, window.innerHeight - r.bottom - 96)}px`;
      if (r.bottom > window.innerHeight * 0.72) {
        banner.style.bottom = 'auto';
        banner.style.top = '64px';
      }
    } else {
      banner.style.bottom = 'auto';
      banner.style.top = '64px';
    }
  });

  return wrap;
}
