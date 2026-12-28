import type { AITier, DurationPreset, GameMode, PlayerSetupConfig } from '../engine/types.ts';
import { AI_TIER_LABELS, DURATION_LABELS, MODE_LABELS } from './i18n.ts';
import { createUiIconSvg } from './svg.ts';

export interface SetupConfigSelection {
  readonly mode: GameMode;
  readonly duration: DurationPreset;
  readonly seats: readonly PlayerSetupConfig[];
}

export interface SetupScreenCallbacks {
  readonly initial: SetupConfigSelection;
  readonly hasSavedMatch: boolean;
  readonly onResumeSaved: () => void;
  readonly onStart: (selection: SetupConfigSelection) => void;
  readonly onOpenTutorial: () => void;
  readonly onOpenRules: () => void;
  readonly onOpenSettings: () => void;
}

const MODE_TEST_ID: Readonly<Record<GameMode, string>> = {
  solitaire: 'mode-1p',
  '2p': 'mode-2p',
  '3p': 'mode-3p',
  '4p': 'mode-4p',
};

function defaultSeatsForMode(mode: GameMode, existing?: readonly PlayerSetupConfig[]): readonly PlayerSetupConfig[] {
  const count = mode === 'solitaire' ? 1 : mode === '2p' ? 2 : mode === '3p' ? 3 : 4;
  const seats: PlayerSetupConfig[] = [];
  for (let i = 0; i < count; i++) {
    const prev = existing?.[i];
    if (i === 0) {
      seats.push({
        name: prev?.name ?? 'Giocatore 1',
        seatType: 'human',
      });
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
        aiTier: 'novizio',
      });
    }
  }
  return seats;
}

export function renderSetupScreen(callbacks: SetupScreenCallbacks): HTMLElement {
  let state: SetupConfigSelection = {
    mode: callbacks.initial.mode,
    duration: callbacks.initial.duration,
    seats: defaultSeatsForMode(callbacks.initial.mode, callbacks.initial.seats),
  };

  const root = document.createElement('main');
  root.className = 'setup-screen';
  root.setAttribute('data-testid', 'setup-screen');
  root.setAttribute('aria-label', 'Meridiana — Configurazione partita');

  const render = (): void => {
    root.replaceChildren();

    const header = document.createElement('header');
    header.className = 'setup-header';

    const brand = document.createElement('div');
    brand.className = 'setup-brand';
    const h1 = document.createElement('h1');
    h1.className = 'setup-title';
    h1.textContent = 'Meridiana';
    const tagline = document.createElement('p');
    tagline.className = 'setup-tagline';
    tagline.textContent = 'Carte, fasce, scommesse · 1–4 giocatori';
    brand.append(h1, tagline);

    const headerActions = document.createElement('div');
    headerActions.className = 'setup-header__actions';

    const tutorialBtn = document.createElement('button');
    tutorialBtn.type = 'button';
    tutorialBtn.className = 'btn btn--ghost btn--compact';
    tutorialBtn.setAttribute('data-testid', 'tutorial-btn');
    tutorialBtn.setAttribute('aria-label', 'Apri tutorial interattivo');
    tutorialBtn.textContent = 'Tutorial';
    tutorialBtn.addEventListener('click', callbacks.onOpenTutorial);

    const rulesBtn = document.createElement('button');
    rulesBtn.type = 'button';
    rulesBtn.className = 'icon-btn';
    rulesBtn.setAttribute('data-testid', 'rules-btn');
    rulesBtn.setAttribute('aria-label', 'Apri regole del gioco');
    rulesBtn.append(createUiIconSvg('rules', 20));
    rulesBtn.addEventListener('click', callbacks.onOpenRules);

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'icon-btn';
    settingsBtn.setAttribute('data-testid', 'settings-btn');
    settingsBtn.setAttribute('aria-label', 'Apri impostazioni e temi');
    settingsBtn.append(createUiIconSvg('settings', 20));
    settingsBtn.addEventListener('click', callbacks.onOpenSettings);

    headerActions.append(tutorialBtn, rulesBtn, settingsBtn);
    header.append(brand, headerActions);
    root.append(header);

    if (callbacks.hasSavedMatch) {
      const resumeCard = document.createElement('div');
      resumeCard.className = 'setup-card setup-card--resume';
      const resumeText = document.createElement('span');
      resumeText.textContent = 'Partita in corso salvata';
      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'btn btn--secondary';
      resumeBtn.setAttribute('data-testid', 'resume-game-btn');
      resumeBtn.textContent = 'Riprendi';
      resumeBtn.addEventListener('click', callbacks.onResumeSaved);
      resumeCard.append(resumeText, resumeBtn);
      root.append(resumeCard);
    }

    // Mode section
    const modeSection = document.createElement('section');
    modeSection.className = 'setup-card';
    const modeHeading = document.createElement('h2');
    modeHeading.className = 'setup-card__title';
    modeHeading.textContent = 'Modalità';
    const modeGrid = document.createElement('div');
    modeGrid.className = 'pill-grid pill-grid--2';

    const modes: readonly GameMode[] = ['solitaire', '2p', '3p', '4p'];
    for (const m of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn';
      if (state.mode === m) {
        btn.classList.add('pill-btn--active');
      }
      btn.setAttribute('data-testid', MODE_TEST_ID[m]);
      btn.setAttribute('aria-pressed', state.mode === m ? 'true' : 'false');
      btn.textContent = MODE_LABELS[m];
      btn.addEventListener('click', () => {
        state = {
          ...state,
          mode: m,
          seats: defaultSeatsForMode(m, state.seats),
        };
        render();
      });
      modeGrid.append(btn);
    }
    modeSection.append(modeHeading, modeGrid);
    root.append(modeSection);

    // Duration section
    const durSection = document.createElement('section');
    durSection.className = 'setup-card';
    const durHeading = document.createElement('h2');
    durHeading.className = 'setup-card__title';
    durHeading.textContent = 'Durata';
    const durGrid = document.createElement('div');
    durGrid.className = 'pill-grid pill-grid--3';

    const durations: readonly DurationPreset[] = ['short', 'medium', 'long'];
    for (const d of durations) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn';
      if (state.duration === d) {
        btn.classList.add('pill-btn--active');
      }
      btn.setAttribute('data-testid', `duration-${d}`);
      btn.setAttribute('aria-pressed', state.duration === d ? 'true' : 'false');
      btn.textContent = DURATION_LABELS[d];
      btn.addEventListener('click', () => {
        state = { ...state, duration: d };
        render();
      });
      durGrid.append(btn);
    }
    durSection.append(durHeading, durGrid);
    root.append(durSection);

    // Seats section
    const seatsSection = document.createElement('section');
    seatsSection.className = 'setup-card';
    const seatsHeading = document.createElement('h2');
    seatsHeading.className = 'setup-card__title';
    seatsHeading.textContent = state.mode === 'solitaire' ? 'Sfida contro il Custode' : 'Giocatori al tavolo';
    seatsSection.append(seatsHeading);

    const seatList = document.createElement('div');
    seatList.className = 'seat-list';
    state.seats.forEach((seat, idx) => {
      const row = document.createElement('div');
      row.className = 'seat-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'seat-row__name';
      nameEl.textContent =
        seat.seatType === 'human' ? `Giocatore ${idx + 1}` : `Posto ${idx + 1}`;

      const controls = document.createElement('div');
      controls.className = 'seat-row__controls';

      if (state.mode === 'solitaire') {
        const fixed = document.createElement('span');
        fixed.className = 'seat-row__badge';
        fixed.textContent = 'Umano vs Custode';
        controls.append(fixed);
      } else {
        const typeBtn = document.createElement('button');
        typeBtn.type = 'button';
        typeBtn.className = 'pill-btn pill-btn--sm';
        typeBtn.setAttribute('data-testid', `seat-type-${idx}`);
        typeBtn.setAttribute('data-seat-type', seat.seatType);
        typeBtn.setAttribute(
          'aria-label',
          `Tipo posto ${idx + 1}: ${seat.seatType === 'human' ? 'Umano' : 'IA'}`,
        );
        typeBtn.textContent = seat.seatType === 'human' ? 'Umano' : 'IA';
        typeBtn.addEventListener('click', () => {
          const nextSeats = state.seats.map((s, sIdx) => {
            if (sIdx !== idx) {
              return s;
            }
            if (s.seatType === 'human') {
              return { name: `IA ${idx + 1}`, seatType: 'ai' as const, aiTier: 'novizio' as const };
            }
            return { name: `Giocatore ${idx + 1}`, seatType: 'human' as const };
          });
          // Ensure at least 1 human seat? Actually allow any mix, though warn or allow all-AI too
          state = { ...state, seats: nextSeats };
          render();
        });
        controls.append(typeBtn);

        if (seat.seatType === 'ai') {
          const tierSelect = document.createElement('select');
          tierSelect.className = 'select-input';
          tierSelect.setAttribute('data-testid', `seat-ai-tier-${idx}`);
          tierSelect.setAttribute('aria-label', `Livello IA posto ${idx + 1}`);
          const tiers: readonly AITier[] = ['novizio', 'stratega', 'oracolo'];
          for (const t of tiers) {
            const opt = document.createElement('option');
            opt.value = t;
            opt.textContent = AI_TIER_LABELS[t];
            if ((seat.aiTier ?? 'novizio') === t) {
              opt.selected = true;
            }
            tierSelect.append(opt);
          }
          tierSelect.addEventListener('change', () => {
            const chosen = tierSelect.value as AITier;
            const nextSeats = state.seats.map((s, sIdx) =>
              sIdx === idx ? { ...s, aiTier: chosen } : s,
            );
            state = { ...state, seats: nextSeats };
          });
          controls.append(tierSelect);
        }
      }

      row.append(nameEl, controls);
      seatList.append(row);
    });
    seatsSection.append(seatList);
    root.append(seatsSection);

    // Primary start CTA
    const footer = document.createElement('div');
    footer.className = 'setup-footer';
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn btn--primary btn--lg';
    startBtn.setAttribute('data-testid', 'start-game-btn');
    startBtn.setAttribute('aria-label', 'Inizia nuova partita');
    startBtn.textContent = 'Inizia Partita';
    startBtn.addEventListener('click', () => callbacks.onStart(state));
    footer.append(startBtn);
    root.append(footer);
  };

  render();
  return root;
}
