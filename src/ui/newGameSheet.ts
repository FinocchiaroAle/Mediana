import type { AITier, GameMode, PlayerSetupConfig } from '../engine/types.ts';
import type { SetupConfigSelection } from '../storage/store.ts';
import { AI_TIER_LABELS, DURATION_LABELS, MODE_LABELS, MODE_SUBLABELS } from './i18n.ts';
import { createUiIconSvg } from './svg.ts';

export interface NewGameSheetCallbacks {
  readonly initial: SetupConfigSelection;
  readonly onStart: (selection: SetupConfigSelection) => void;
  readonly onClose: () => void;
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

export function renderNewGameSheet(cb: NewGameSheetCallbacks): HTMLElement {
  let state: SetupConfigSelection = {
    mode: cb.initial.mode,
    duration: cb.initial.duration,
    seats: normalizeSeats(cb.initial.mode, cb.initial.seats),
    advancedRules: cb.initial.advancedRules ?? false,
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) cb.onClose();
  });

  const sheet = document.createElement('section');
  sheet.className = 'bottom-sheet bottom-sheet--entering';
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
    backBtn.addEventListener('click', cb.onClose);

    const titleWrap = document.createElement('div');
    titleWrap.style.flex = '1';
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
      btn.setAttribute('aria-label', `${MODE_LABELS[m]}, ${MODE_SUBLABELS[m]}`);
      const mainT = document.createElement('span');
      mainT.textContent = MODE_LABELS[m];
      const subT = document.createElement('small');
      subT.style.fontWeight = '500';
      subT.style.opacity = '0.82';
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
      btn.setAttribute('aria-label', `${DURATION_LABELS[d].name} (${DURATION_LABELS[d].turns})`);
      const mainT = document.createElement('span');
      mainT.textContent = DURATION_LABELS[d].name;
      const subT = document.createElement('small');
      subT.style.fontWeight = '500';
      subT.style.opacity = '0.82';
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

    // Seats & AI Difficulty section
    if (state.mode !== 'solitaire') {
      const seatSec = document.createElement('div');
      const seatLbl = document.createElement('p');
      seatLbl.className = 'section-label';
      seatLbl.textContent = 'Giocatori & IA';
      const list = document.createElement('div');
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = '6px';

      state.seats.forEach((seat, idx) => {
        const row = document.createElement('div');
        row.className = 'seat-row';

        const nameEl = document.createElement('span');
        nameEl.className = 'seat-row__label';
        nameEl.textContent = idx === 0 ? 'Tu (Giocatore 1)' : `Posto ${idx + 1}`;
        row.append(nameEl);

        if (idx === 0) {
          const pill = document.createElement('span');
          pill.className = 'pill';
          pill.append(createUiIconSvg('user', 14), document.createTextNode('Umano'));
          row.append(pill);
        } else {
          const ctrls = document.createElement('div');
          ctrls.className = 'seat-row__controls';

          const typeBtn = document.createElement('button');
          typeBtn.type = 'button';
          typeBtn.className = `pill`;
          typeBtn.style.minHeight = '48px';
          typeBtn.style.border = '0';
          typeBtn.style.cursor = 'pointer';
          typeBtn.setAttribute('data-testid', `seat-type-${idx}`);
          typeBtn.setAttribute(
            'aria-label',
            `Posto ${idx + 1}: ${seat.seatType === 'human' ? 'Umano' : 'IA'}`,
          );
          typeBtn.append(
            createUiIconSvg(seat.seatType === 'human' ? 'user' : 'bot', 14),
            document.createTextNode(seat.seatType === 'human' ? 'Umano' : 'IA'),
          );
          typeBtn.addEventListener('click', () => {
            const nextType = seat.seatType === 'human' ? 'ai' : 'human';
            const updated = state.seats.map((s, sIdx) =>
              sIdx === idx
                ? nextType === 'human'
                  ? { name: `Giocatore ${idx + 1}`, seatType: 'human' as const }
                  : { name: `IA ${idx}`, seatType: 'ai' as const, aiTier: s.aiTier ?? 'novizio' }
                : s,
            );
            state = { ...state, seats: updated };
            rebuild();
          });
          ctrls.append(typeBtn);

          if (seat.seatType === 'ai') {
            const select = document.createElement('select');
            select.className = 'select-pill';
            select.setAttribute('data-testid', `seat-ai-tier-${idx}`);
            select.setAttribute('aria-label', `Difficoltà IA posto ${idx + 1}`);
            (['novizio', 'stratega', 'oracolo'] as readonly AITier[]).forEach((tier) => {
              const opt = document.createElement('option');
              opt.value = tier;
              opt.textContent = AI_TIER_LABELS[tier];
              opt.selected = (seat.aiTier ?? 'novizio') === tier;
              select.append(opt);
            });
            select.addEventListener('change', () => {
              const val = select.value as AITier;
              const updated = state.seats.map((s, sIdx) =>
                sIdx === idx ? { ...s, aiTier: val } : s,
              );
              state = { ...state, seats: updated };
            });
            ctrls.append(select);
          }

          row.append(ctrls);
        }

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
    startBtn.setAttribute('aria-label', 'Inizia la partita');
    startBtn.append(createUiIconSvg('play', 18), document.createTextNode('Inizia Partita'));
    startBtn.addEventListener('click', () => cb.onStart(state));
    footer.append(startBtn);

    sheet.append(header, body, footer);
  };

  rebuild();
  backdrop.append(sheet);
  return backdrop;
}
