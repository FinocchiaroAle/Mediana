import { haptics } from '../audio/haptics.ts';
import { soundSynth } from '../audio/synth.ts';
import { aiWorkerClient } from '../ai/workerClient.ts';
import { getDeployCost } from '../engine/constants.ts';
import { canPlayerOpenLane, getHighestBet } from '../engine/betting.ts';
import { createInitialGame, stepGame, toPublicView } from '../engine/index.ts';
import type {
  Card,
  DomainEvent,
  GameAction,
  GameConfig,
  GameMode,
  GameState,
  LaneRevealBreakdown,
  RelicId,
} from '../engine/types.ts';
import { registerServiceWorker } from '../pwa/registerSw.ts';
import {
  clearActiveMatch,
  loadSavedMatch,
  loadSettings,
  loadSolitaireUnlocks,
  loadStats,
  recordMatchResult,
  resetStats,
  saveActiveMatch,
  saveSettings,
  unlockNextSolitaireReward,
} from '../storage/store.ts';
import { renderBoardView } from './boardView.ts';
import { createBottomSheet } from './bottomSheet.ts';
import { createCardElement } from './cardView.ts';
import {
  EVENT_INFO,
  LAW_INFO,
  MODE_LABELS,
  RELIC_INFO,
  RULES_SECTIONS,
  THEME_LABELS,
  type ThemeId,
} from './i18n.ts';
import { RevealSequencer, type RevealStage } from './revealSequencer.ts';
import { renderSetupScreen, type SetupConfigSelection } from './setupScreen.ts';
import { renderTutorialOverlay } from './tutorial.ts';

interface ControllerState {
  screen: 'setup' | 'game';
  gameState: GameState | null;
  theme: ThemeId;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  reducedMotion: boolean;
  lastSetup: SetupConfigSelection;
  lastRevealedHumanId: number | null;
  isRevealing: boolean;
  revealBreakdowns: readonly LaneRevealBreakdown[];
  revealStepIndex: number;
  revealStage: RevealStage;
  revealSequencer: RevealSequencer | null;
  aiTimerId: number | null;
  matchEpoch: number;
  activeOverlay: 'none' | 'rules' | 'settings' | 'tutorial';
  phaseSheetCollapsed: boolean;
  wasSheetOpen: boolean;
  recordedMatchEnd: boolean;
  pendingUpdateApply: (() => void) | null;
  draftSelectedCardId: string | null;
  bmSelectedCardId: string | null;
  relicSelectedId: RelicId | null;
  coronaLane: number | null;
  discardSelectedIds: string[];
  selectedCardId: string | null;
  selectedSlot: { laneIndex: number; slotIndex: number } | null;
  faceDownMode: boolean;
  dualUseMode: boolean;
  dualUseCardIds: string[];
  scambioMode: boolean;
  scambioOwn: { laneIndex: number; cardId: string } | null;
  lanternaMode: boolean;
  lanternaPeekText: string | null;
  betLaneIndex: number | null;
  betAmount: number | null;
  betAllIn: boolean;
  contestRaiseBy: number | null;
  contestAllIn: boolean;
  contestDualUseIds: string[];
  contestDualUseOpen: boolean;
}

export class MeridianaApp {
  private readonly root: HTMLElement;
  private state: ControllerState;

  constructor(root: HTMLElement) {
    this.root = root;
    const savedSettings = loadSettings();
    const savedMatch = loadSavedMatch();

    this.state = {
      screen: savedMatch !== null ? 'game' : 'setup',
      gameState: savedMatch !== null ? savedMatch.gameState : null,
      theme: savedSettings.theme,
      soundEnabled: savedSettings.soundEnabled,
      hapticsEnabled: savedSettings.hapticsEnabled,
      reducedMotion: savedSettings.reducedMotion,
      lastSetup: savedMatch?.lastSetup ?? {
        mode: '2p',
        duration: 'short',
        seats: [
          { name: 'Giocatore 1', seatType: 'human' },
          { name: 'IA 1', seatType: 'ai', aiTier: 'novizio' },
        ],
      },
      lastRevealedHumanId: savedMatch?.lastRevealedHumanId ?? null,
      isRevealing: false,
      revealBreakdowns: [],
      revealStepIndex: 0,
      revealStage: 'flip',
      revealSequencer: null,
      aiTimerId: null,
      matchEpoch: 0,
      activeOverlay: 'none',
      phaseSheetCollapsed: false,
      wasSheetOpen: false,
      recordedMatchEnd: false,
      pendingUpdateApply: null,
      draftSelectedCardId: null,
      bmSelectedCardId: null,
      relicSelectedId: null,
      coronaLane: null,
      discardSelectedIds: [],
      selectedCardId: null,
      selectedSlot: null,
      faceDownMode: false,
      dualUseMode: false,
      dualUseCardIds: [],
      scambioMode: false,
      scambioOwn: null,
      lanternaMode: false,
      lanternaPeekText: null,
      betLaneIndex: null,
      betAmount: null,
      betAllIn: false,
      contestRaiseBy: null,
      contestAllIn: false,
      contestDualUseIds: [],
      contestDualUseOpen: false,
    };

    this.applyTheme(this.state.theme);
    this.applyAudioAndMotionSettings();
    registerServiceWorker((applyUpdate) => {
      this.state.pendingUpdateApply = applyUpdate;
      this.render();
    });
    this.render();
    this.scheduleAiIfNeeded();
  }

  private applyTheme(theme: ThemeId): void {
    this.state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor !== null) {
      const themeColors: Readonly<Record<ThemeId, string>> = {
        'pastello-alba': '#C86D51',
        'sabbia-notturna': '#171513',
        salvia: '#4D7C5F',
        ardesia: '#121619',
        indaco: '#5B5EA6',
        mono: '#141414',
      };
      metaThemeColor.setAttribute('content', themeColors[theme]);
    }
  }

  private clearTimers(): void {
    if (this.state.revealSequencer !== null) {
      this.state.revealSequencer.skip();
      this.state.revealSequencer = null;
    }
    if (this.state.aiTimerId !== null) {
      window.clearTimeout(this.state.aiTimerId);
      this.state.aiTimerId = null;
    }
  }

  private applyAudioAndMotionSettings(): void {
    soundSynth.setEnabled(this.state.soundEnabled);
    haptics.setEnabled(this.state.hapticsEnabled);
    document.documentElement.setAttribute(
      'data-reduced-motion',
      this.state.reducedMotion ? 'true' : 'false',
    );
  }

  private resetTransientSelections(): void {
    this.state.phaseSheetCollapsed = false;
    this.state.draftSelectedCardId = null;
    this.state.bmSelectedCardId = null;
    this.state.relicSelectedId = null;
    this.state.coronaLane = null;
    this.state.discardSelectedIds = [];
    this.state.selectedCardId = null;
    this.state.selectedSlot = null;
    this.state.faceDownMode = false;
    this.state.dualUseMode = false;
    this.state.dualUseCardIds = [];
    this.state.scambioMode = false;
    this.state.scambioOwn = null;
    this.state.lanternaMode = false;
    this.state.betLaneIndex = null;
    this.state.betAmount = null;
    this.state.betAllIn = false;
    this.state.contestRaiseBy = null;
    this.state.contestAllIn = false;
    this.state.contestDualUseIds = [];
    this.state.contestDualUseOpen = false;
  }

  private persistSettings(): void {
    saveSettings({
      theme: this.state.theme,
      soundEnabled: this.state.soundEnabled,
      hapticsEnabled: this.state.hapticsEnabled,
      reducedMotion: this.state.reducedMotion,
    });
  }

  private persistMatch(): void {
    const gs = this.state.gameState;
    if (gs === null || gs.phase === 'game_over') {
      clearActiveMatch();
      return;
    }
    saveActiveMatch({
      version: 1,
      gameState: gs,
      lastRevealedHumanId: this.state.lastRevealedHumanId,
      lastSetup: this.state.lastSetup,
    });
  }

  private handleGameOverPersistence(gs: GameState): void {
    if (this.state.recordedMatchEnd || gs.phase !== 'game_over') {
      return;
    }
    this.state.recordedMatchEnd = true;
    clearActiveMatch();

    const p0 = gs.players.find((p) => p.id === 0) ?? gs.players[0];
    if (p0 === undefined) {
      return;
    }
    const outcome: 'won' | 'lost' | 'drawn' = gs.isDraw
      ? 'drawn'
      : (gs.winnerIds ?? []).includes(p0.id)
        ? 'won'
        : 'lost';
    recordMatchResult(gs.mode, outcome, p0.sigilli);
    if (gs.mode === 'solitaire' && outcome === 'won') {
      unlockNextSolitaireReward();
    }
  }

  private startMatch(selection: SetupConfigSelection): void {
    this.clearTimers();
    this.resetTransientSelections();
    this.state.lastSetup = selection;
    this.state.recordedMatchEnd = false;

    const unlocks =
      selection.mode === 'solitaire' ? loadSolitaireUnlocks() : null;

    const config: GameConfig = {
      mode: selection.mode,
      duration: selection.duration,
      seed: (Date.now() ^ 0x5f3759df) >>> 0,
      players: selection.seats,
      ...(unlocks !== null
        ? {
            unlockedRelics: unlocks.unlockedRelics,
            unlockedJokers: unlocks.unlockedJokers,
          }
        : {}),
    };

    this.state.gameState = createInitialGame(config);
    this.state.matchEpoch += 1;
    this.state.screen = 'game';
    this.state.lastRevealedHumanId = null;
    this.state.isRevealing = false;
    this.state.revealBreakdowns = [];
    this.state.revealStepIndex = 0;
    this.state.activeOverlay = 'none';
    this.persistMatch();
    this.render();
    this.scheduleAiIfNeeded();
  }

  private isMultiHumanMatch(gs: GameState): boolean {
    return gs.players.filter((p) => p.seatType === 'human').length >= 2;
  }

  private shouldShowPrivacyCurtain(gs: GameState): boolean {
    if (this.state.isRevealing || gs.phase === 'game_over') {
      return false;
    }
    if (!this.isMultiHumanMatch(gs)) {
      return false;
    }
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    if (active === undefined || active.seatType !== 'human') {
      return false;
    }
    return this.state.lastRevealedHumanId !== active.id;
  }

  private dispatchAction(action: GameAction): void {
    const gs = this.state.gameState;
    if (gs === null) {
      return;
    }
    const res = stepGame(gs, action);
    if (res.error !== undefined) {
      return;
    }

    this.state.gameState = res.state;
    this.resetTransientSelections();
    if (res.state.phase === 'game_over') {
      this.handleGameOverPersistence(res.state);
    } else {
      this.persistMatch();
    }

    if (action.type === 'DEPLOY_CARD' || action.type === 'DRAFT_PICK') {
      soundSynth.playDeploy();
      haptics.tap();
    } else if (action.type === 'BET_OPEN' || action.type === 'BET_CALL' || action.type === 'BET_RAISE') {
      soundSynth.playChip();
      haptics.confirm();
    } else if (action.type === 'BET_FOLD') {
      soundSynth.playFold();
      haptics.tap();
    }

    const revealed = res.events
      .filter((e): e is Extract<DomainEvent, { type: 'LANE_REVEALED' }> => e.type === 'LANE_REVEALED')
      .map((e) => e.breakdown);

    if (revealed.length > 0) {
      this.startRevealSequence(revealed);
    } else {
      this.render();
      this.scheduleAiIfNeeded();
    }
  }

  private startRevealSequence(breakdowns: readonly LaneRevealBreakdown[]): void {
    this.clearTimers();
    this.state.isRevealing = true;
    this.state.revealBreakdowns = breakdowns;
    this.state.revealStepIndex = 0;
    this.state.revealStage = 'flip';

    const seq = new RevealSequencer(breakdowns, this.state.reducedMotion, {
      onUpdate: (prog) => {
        this.state.revealStepIndex = prog.laneStepIndex;
        this.state.revealStage = prog.stage;
        this.render();
      },
      onComplete: () => {
        this.state.revealSequencer = null;
        this.state.isRevealing = false;
        this.state.revealBreakdowns = [];
        this.state.revealStepIndex = 0;
        this.render();
        this.scheduleAiIfNeeded();
      },
    });
    this.state.revealSequencer = seq;
    this.render();
    seq.start();
  }

  private finishRevealSequence(): void {
    if (!this.state.isRevealing) {
      return;
    }
    if (this.state.revealSequencer !== null) {
      this.state.revealSequencer.skip();
    } else {
      this.state.isRevealing = false;
      this.state.revealBreakdowns = [];
      this.state.revealStepIndex = 0;
      this.render();
      this.scheduleAiIfNeeded();
    }
  }

  private scheduleAiIfNeeded(): void {
    const gs = this.state.gameState;
    if (
      this.state.screen !== 'game' ||
      gs === null ||
      this.state.isRevealing ||
      gs.phase === 'game_over'
    ) {
      return;
    }
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    if (active === undefined || active.seatType !== 'ai') {
      return;
    }
    if (this.state.aiTimerId !== null) {
      window.clearTimeout(this.state.aiTimerId);
    }
    const epochAtSchedule = this.state.matchEpoch;
    const delayMs = active.aiTier === 'oracolo' ? 20 : 0;
    this.state.aiTimerId = window.setTimeout(() => {
      this.state.aiTimerId = null;
      const latest = this.state.gameState;
      if (
        latest === null ||
        this.state.matchEpoch !== epochAtSchedule ||
        this.state.isRevealing ||
        latest.phase === 'game_over'
      ) {
        return;
      }
      const p = latest.players.find((pl) => pl.id === latest.activePlayerId);
      if (p === undefined || p.seatType !== 'ai') {
        return;
      }
      const view = toPublicView(latest, p.id);
      if (view.legalActions.length === 0) {
        return;
      }
      const expectedOra = latest.ora;
      const expectedPhase = latest.phase;
      const expectedPlayer = p.id;
      const seed = (latest.rngState ^ ((p.id + 1) * 2654435761)) >>> 0;

      void aiWorkerClient
        .chooseActionAsync(view, p.aiTier ?? 'novizio', seed)
        .then((chosen) => {
          const current = this.state.gameState;
          if (
            current === null ||
            this.state.matchEpoch !== epochAtSchedule ||
            this.state.isRevealing ||
            current.ora !== expectedOra ||
            current.phase !== expectedPhase ||
            current.activePlayerId !== expectedPlayer
          ) {
            return;
          }
          this.dispatchAction(chosen);
        });
    }, delayMs);
  }

  private getCurrentViewerId(gs: GameState): number {
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    if (active !== undefined && active.seatType === 'human') {
      return active.id;
    }
    const firstHuman = gs.players.find((p) => p.seatType === 'human');
    return firstHuman?.id ?? gs.activePlayerId;
  }

  private renderOverlaySheet(): HTMLElement | null {
    if (this.state.activeOverlay === 'tutorial') {
      return renderTutorialOverlay(() => {
        this.state.activeOverlay = 'none';
        this.render();
      });
    }

    if (this.state.activeOverlay === 'rules') {
      const container = document.createElement('div');
      container.className = 'rules-almanac';
      for (const sec of RULES_SECTIONS) {
        const block = document.createElement('article');
        block.className = 'rules-section';
        const h3 = document.createElement('h3');
        h3.textContent = sec.title;
        block.append(h3);
        for (const pText of sec.body) {
          const p = document.createElement('p');
          p.textContent = pText;
          block.append(p);
        }
        container.append(block);
      }

      const lawBlock = document.createElement('article');
      lawBlock.className = 'rules-section';
      const lh3 = document.createElement('h3');
      lh3.textContent = 'Riepilogo Leggi, Eventi e Reliquie';
      lawBlock.append(lh3);
      for (const info of Object.values(LAW_INFO)) {
        const p = document.createElement('p');
        p.textContent = `${info.name}: ${info.desc}`;
        lawBlock.append(p);
      }
      for (const ev of Object.values(EVENT_INFO)) {
        const p = document.createElement('p');
        p.textContent = `Evento ${ev.name}: ${ev.desc}`;
        lawBlock.append(p);
      }
      container.append(lawBlock);

      return createBottomSheet({
        title: 'Regole di Meridiana',
        dismissible: true,
        content: container,
        onClose: () => {
          const p = this.state.gameState?.phase;
          if (
            p === 'draft' ||
            p === 'mercato_nero' ||
            p === 'relic_draft' ||
            p === 'discard_excess' ||
            p === 'raddoppio_choice' ||
            (p === 'scommesse' && this.state.gameState?.bettingSubPhase === 'contest')
          ) {
            this.state.phaseSheetCollapsed = true;
          }
          this.state.activeOverlay = 'none';
          this.render();
        },
      });
    }

    if (this.state.activeOverlay === 'settings') {
      const container = document.createElement('div');
      container.className = 'settings-panel';

      const themeTitle = document.createElement('h3');
      themeTitle.textContent = 'Tema visivo';
      const themeGrid = document.createElement('div');
      themeGrid.className = 'theme-grid';

      const themes: readonly ThemeId[] = [
        'pastello-alba',
        'sabbia-notturna',
        'salvia',
        'ardesia',
        'indaco',
        'mono',
      ];
      for (const t of themes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill-btn';
        if (this.state.theme === t) {
          btn.classList.add('pill-btn--active');
        }
        btn.setAttribute('data-testid', `theme-option-${t}`);
        btn.setAttribute('aria-pressed', this.state.theme === t ? 'true' : 'false');
        btn.textContent = THEME_LABELS[t].name;
        btn.addEventListener('click', () => {
          this.applyTheme(t);
          this.persistSettings();
          this.render();
        });
        themeGrid.append(btn);
      }

      container.append(themeTitle, themeGrid);

      const prefsTitle = document.createElement('h3');
      prefsTitle.textContent = 'Audio, vibrazione e movimento';
      const prefsRow = document.createElement('div');
      prefsRow.className = 'dock-tools';

      const soundToggle = document.createElement('button');
      soundToggle.type = 'button';
      soundToggle.className = `pill-btn${this.state.soundEnabled ? ' pill-btn--active' : ''}`;
      soundToggle.setAttribute('data-testid', 'toggle-sound');
      soundToggle.setAttribute('role', 'switch');
      soundToggle.setAttribute('aria-checked', String(this.state.soundEnabled));
      soundToggle.setAttribute('aria-label', 'Effetti audio');
      soundToggle.textContent = `Effetti audio: ${this.state.soundEnabled ? 'Attivi' : 'Disattivati'}`;
      soundToggle.addEventListener('click', () => {
        this.state.soundEnabled = !this.state.soundEnabled;
        this.applyAudioAndMotionSettings();
        this.persistSettings();
        if (this.state.soundEnabled) {
          soundSynth.playSelect();
        }
        this.render();
      });

      const hapticsToggle = document.createElement('button');
      hapticsToggle.type = 'button';
      hapticsToggle.className = `pill-btn${this.state.hapticsEnabled ? ' pill-btn--active' : ''}`;
      hapticsToggle.setAttribute('data-testid', 'toggle-haptics');
      hapticsToggle.setAttribute('role', 'switch');
      hapticsToggle.setAttribute('aria-checked', String(this.state.hapticsEnabled));
      hapticsToggle.setAttribute('aria-label', 'Vibrazione tattile');
      hapticsToggle.textContent = `Vibrazione: ${this.state.hapticsEnabled ? 'Attiva' : 'Disattivata'}`;
      hapticsToggle.addEventListener('click', () => {
        this.state.hapticsEnabled = !this.state.hapticsEnabled;
        this.applyAudioAndMotionSettings();
        this.persistSettings();
        haptics.tap();
        this.render();
      });

      const motionToggle = document.createElement('button');
      motionToggle.type = 'button';
      motionToggle.className = `pill-btn${this.state.reducedMotion ? ' pill-btn--active' : ''}`;
      motionToggle.setAttribute('data-testid', 'toggle-reduced-motion');
      motionToggle.setAttribute('role', 'switch');
      motionToggle.setAttribute('aria-checked', String(this.state.reducedMotion));
      motionToggle.setAttribute('aria-label', 'Riduci animazioni');
      motionToggle.textContent = `Riduci animazioni: ${this.state.reducedMotion ? 'Sì' : 'No'}`;
      motionToggle.addEventListener('click', () => {
        this.state.reducedMotion = !this.state.reducedMotion;
        this.applyAudioAndMotionSettings();
        this.persistSettings();
        this.render();
      });

      prefsRow.append(soundToggle, hapticsToggle, motionToggle);
      container.append(prefsTitle, prefsRow);

      // Tutorial launcher inside Settings
      const tutBtn = document.createElement('button');
      tutBtn.type = 'button';
      tutBtn.className = 'btn btn--ghost';
      tutBtn.textContent = 'Apri Tutorial (2 min)';
      tutBtn.addEventListener('click', () => {
        this.state.activeOverlay = 'tutorial';
        this.render();
      });
      container.append(tutBtn);

      // Mode statistics (1p, 2p, 3p, 4p)
      const statsTitle = document.createElement('h3');
      statsTitle.textContent = 'Statistiche per modalità';
      const statsGrid = document.createElement('div');
      statsGrid.className = 'stats-grid';
      const allStats = loadStats();
      const modes: readonly GameMode[] = ['solitaire', '2p', '3p', '4p'];
      for (const m of modes) {
        const st = allStats[m];
        const card = document.createElement('div');
        card.className = 'stat-card';
        const label = document.createElement('strong');
        label.textContent = MODE_LABELS[m];
        const line = document.createElement('span');
        line.textContent = `Partite: ${st.played} · Vinte: ${st.won} · Record: ${st.bestSigilli}S`;
        card.append(label, line);
        statsGrid.append(card);
      }

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'pill-btn pill-btn--sm';
      resetBtn.textContent = 'Azzera statistiche';
      resetBtn.addEventListener('click', () => {
        resetStats();
        this.render();
      });

      // Solitaire unlocks
      const unlocks = loadSolitaireUnlocks();
      const unlockTitle = document.createElement('h3');
      unlockTitle.textContent = 'Sblocchi Solitario';
      const unlockText = document.createElement('p');
      unlockText.className = 'sheet-copy';
      const relicNames = unlocks.unlockedRelics.map((r) => RELIC_INFO[r].name).join(', ');
      const jokerNames = unlocks.unlockedJokers
        .map((j) => (j === 'jolly_eco' ? 'Jolly Eco' : 'Jolly Ladro'))
        .join(', ');
      unlockText.textContent = `Reliquie: ${relicNames} · Jolly: ${jokerNames}`;

      container.append(statsTitle, statsGrid, resetBtn, unlockTitle, unlockText);

      if (this.state.screen === 'game') {
        const exitBtn = document.createElement('button');
        exitBtn.type = 'button';
        exitBtn.className = 'btn btn--secondary';
        exitBtn.textContent = 'Torna al menu principale';
        exitBtn.addEventListener('click', () => {
          this.clearTimers();
          clearActiveMatch();
          this.state.activeOverlay = 'none';
          this.state.screen = 'setup';
          this.state.gameState = null;
          this.render();
        });
        container.append(exitBtn);
      }

      return createBottomSheet({
        title: 'Impostazioni',
        dismissible: true,
        content: container,
        onClose: () => {
          const p = this.state.gameState?.phase;
          if (
            p === 'draft' ||
            p === 'mercato_nero' ||
            p === 'relic_draft' ||
            p === 'discard_excess' ||
            p === 'raddoppio_choice' ||
            (p === 'scommesse' && this.state.gameState?.bettingSubPhase === 'contest')
          ) {
            this.state.phaseSheetCollapsed = true;
          }
          this.state.activeOverlay = 'none';
          this.render();
        },
      });
    }

    return null;
  }

  private renderPhaseSheet(gs: GameState, viewerId: number): HTMLElement | null {
    if (
      this.state.isRevealing ||
      this.state.phaseSheetCollapsed ||
      this.shouldShowPrivacyCurtain(gs)
    ) {
      return null;
    }
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    if (active === undefined || active.seatType !== 'human' || active.id !== viewerId) {
      return null;
    }

    const view = toPublicView(gs, viewerId);

    switch (view.phase) {
      case 'draft': {
        const grid = document.createElement('div');
        grid.className = 'market-grid';
        for (const card of view.draftMarket) {
          const cardBtn = createCardElement({
            card,
            selected: this.state.draftSelectedCardId === card.id,
            testId: `market-card-${card.id}`,
          });
          cardBtn.addEventListener('click', () => {
            this.state.draftSelectedCardId = card.id;
            this.render();
          });
          grid.append(cardBtn);
        }
        const needCount = view.ora === 1 ? 5 : 3;
        return createBottomSheet({
          title: `Draft · Ora ${view.ora}/${view.totalOre}`,
          subtitle: `Scegli una carta (${active.hand.length}/${needCount === 5 ? 5 : 'max 8'} in mano)`,
          dismissible: false,
          content: grid,
          primaryLabel: 'Pesca carta',
          primaryDisabled: this.state.draftSelectedCardId === null,
          onPrimary: () => {
            if (this.state.draftSelectedCardId !== null) {
              this.dispatchAction({
                type: 'DRAFT_PICK',
                playerId: viewerId,
                cardId: this.state.draftSelectedCardId,
              });
            }
          },
        });
      }

      case 'mercato_nero': {
        const grid = document.createElement('div');
        grid.className = 'market-grid';
        for (const card of view.blackMarketOffers) {
          const wrap = document.createElement('div');
          wrap.className = 'bm-offer-wrap';
          const affordable = active.vex >= card.marketCost;
          const cardBtn = createCardElement({
            card,
            selected: this.state.bmSelectedCardId === card.id,
            interactive: affordable,
            testId: `black-market-${card.id}`,
          });
          if (affordable) {
            cardBtn.addEventListener('click', () => {
              this.state.bmSelectedCardId = card.id;
              this.render();
            });
          }
          const priceTag = document.createElement('span');
          priceTag.className = 'bm-price-tag';
          priceTag.textContent = `${card.marketCost} Vex`;
          wrap.append(cardBtn, priceTag);
          grid.append(wrap);
        }
        return createBottomSheet({
          title: 'Mercato Nero',
          subtitle: `Hai ${active.vex} Vex · Costo di gioco già pagato`,
          dismissible: false,
          content: grid,
          primaryLabel: 'Compra',
          primaryDisabled: this.state.bmSelectedCardId === null,
          onPrimary: () => {
            if (this.state.bmSelectedCardId !== null) {
              this.dispatchAction({
                type: 'BUY_BLACK_MARKET',
                playerId: viewerId,
                cardId: this.state.bmSelectedCardId,
              });
            }
          },
          secondaryLabel: 'Salta',
          onSecondary: () => {
            this.dispatchAction({
              type: 'BUY_BLACK_MARKET',
              playerId: viewerId,
              cardId: null,
            });
          },
        });
      }

      case 'relic_draft': {
        const owned = new Set(active.relics.map((r) => r.id));
        const wrap = document.createElement('div');
        wrap.className = 'relic-list';

        for (const rId of view.relicOffers) {
          const alreadyOwned = owned.has(rId);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'relic-offer-btn';
          if (this.state.relicSelectedId === rId) {
            btn.classList.add('relic-offer-btn--selected');
          }
          btn.setAttribute('data-testid', `relic-${rId}`);
          btn.disabled = alreadyOwned;
          if (alreadyOwned) {
            btn.setAttribute('aria-disabled', 'true');
          }

          const title = document.createElement('strong');
          title.textContent = RELIC_INFO[rId].name;
          const desc = document.createElement('span');
          desc.textContent = RELIC_INFO[rId].desc;
          btn.append(title, desc);

          if (!alreadyOwned) {
            btn.addEventListener('click', () => {
              this.state.relicSelectedId = rId;
              if (rId === 'corona' && this.state.coronaLane === null) {
                this.state.coronaLane = 0;
              }
              this.render();
            });
          }
          wrap.append(btn);
        }

        if (this.state.relicSelectedId === 'corona') {
          const lanePick = document.createElement('div');
          lanePick.className = 'dock-tools';
          const lbl = document.createElement('span');
          lbl.textContent = 'Corsia per Corona:';
          lanePick.append(lbl);
          for (let i = 0; i < view.laneCount; i++) {
            const lb = document.createElement('button');
            lb.type = 'button';
            lb.className = 'pill-btn pill-btn--sm';
            if (this.state.coronaLane === i) {
              lb.classList.add('pill-btn--active');
            }
            lb.textContent = `Corsia ${i + 1}`;
            lb.addEventListener('click', () => {
              this.state.coronaLane = i;
              this.render();
            });
            lanePick.append(lb);
          }
          wrap.append(lanePick);
        }

        const ready =
          this.state.relicSelectedId !== null &&
          (this.state.relicSelectedId !== 'corona' || this.state.coronaLane !== null);

        return createBottomSheet({
          title: `Scegli una Reliquia · Ora ${view.ora}`,
          subtitle: 'Effetto permanente per il resto della partita',
          dismissible: false,
          content: wrap,
          primaryLabel: 'Scegli Reliquia',
          primaryDisabled: !ready,
          onPrimary: () => {
            if (this.state.relicSelectedId === null) {
              return;
            }
            this.dispatchAction({
              type: 'PICK_RELIC',
              playerId: viewerId,
              relicId: this.state.relicSelectedId,
              ...(this.state.relicSelectedId === 'corona' && this.state.coronaLane !== null
                ? { coronaLane: this.state.coronaLane }
                : {}),
            });
          },
        });
      }

      case 'discard_excess': {
        const needed = active.hand.length - 8;
        const grid = document.createElement('div');
        grid.className = 'market-grid';
        for (const card of active.hand) {
          const picked = this.state.discardSelectedIds.includes(card.id);
          const cardBtn = createCardElement({
            card,
            selected: picked,
            interactive: !picked && this.state.discardSelectedIds.length < needed,
            testId: `hand-card-${card.id}`,
          });
          if (!picked && this.state.discardSelectedIds.length < needed) {
            cardBtn.addEventListener('click', () => {
              this.state.discardSelectedIds = [...this.state.discardSelectedIds, card.id];
              this.render();
            });
          }
          grid.append(cardBtn);
        }
        return createBottomSheet({
          title: 'Mano oltre il limite (max 8)',
          subtitle: `Seleziona ${needed} ${needed === 1 ? 'carta' : 'carte'} da scartare (${this.state.discardSelectedIds.length}/${needed})`,
          dismissible: false,
          content: grid,
          primaryLabel: 'Scarta',
          primaryDisabled: this.state.discardSelectedIds.length !== needed,
          onPrimary: () => {
            this.dispatchAction({
              type: 'DISCARD_EXCESS',
              playerId: viewerId,
              cardIds: this.state.discardSelectedIds,
            });
          },
          secondaryLabel: 'Ripristina',
          secondaryDisabled: this.state.discardSelectedIds.length === 0,
          onSecondary: () => {
            this.state.discardSelectedIds = [];
            this.render();
          },
        });
      }

      case 'raddoppio_choice': {
        const pending = view.pendingRaddoppio;
        if (pending === null) {
          return null;
        }
        const p = document.createElement('p');
        p.className = 'sheet-copy';
        p.textContent = `Hai vinto ${pending.amount} Vex in Corsia ${pending.laneIndex + 1}. Puoi lasciarli come Raddoppio per la prossima Ora (2× se vinci ancora, 1× su parità, persi se perdi o non giochi carte).`;

        return createBottomSheet({
          title: 'Raddoppio di Corsia',
          dismissible: false,
          content: p,
          primaryLabel: 'Lascia come Raddoppio',
          onPrimary: () => {
            this.dispatchAction({
              type: 'CHOOSE_RADDOPPIO',
              playerId: viewerId,
              laneIndex: pending.laneIndex,
              leaveOnLane: true,
            });
          },
          secondaryLabel: 'Incassa subito',
          onSecondary: () => {
            this.dispatchAction({
              type: 'CHOOSE_RADDOPPIO',
              playerId: viewerId,
              laneIndex: pending.laneIndex,
              leaveOnLane: false,
            });
          },
        });
      }

      case 'scommesse': {
        if (view.bettingSubPhase !== 'contest' || view.contestedLaneIndex === null) {
          return null;
        }
        const lane = view.lanes[view.contestedLaneIndex];
        const rawLane = gs.lanes[view.contestedLaneIndex];
        if (lane === undefined || rawLane === undefined) {
          return null;
        }
        const highest = getHighestBet(rawLane);
        const myBet = lane.betsByPlayer[viewerId] ?? 0;
        const toCall = Math.max(0, highest - myBet);
        const duCount = this.state.contestDualUseIds.length;
        const maxBudget = active.vex + duCount;
        const canRaise =
          lane.raiseCount === 0 &&
          view.legalActions.some((a) => a.type === 'BET_RAISE');

        const content = document.createElement('div');
        content.className = 'contest-panel';

        const info = document.createElement('p');
        info.className = 'sheet-copy';
        info.textContent = `Puntata attuale: ${highest} Vex · Tua puntata: ${myBet} Vex · Per vedere: ${toCall} Vex (hai ${active.vex} Vex)`;
        content.append(info);

        if (canRaise) {
          const raiseRow = document.createElement('div');
          raiseRow.className = 'dock-tools';
          for (let r = 1; r <= 3; r++) {
            const rb = document.createElement('button');
            rb.type = 'button';
            rb.className = 'pill-btn pill-btn--sm';
            if (!this.state.contestAllIn && this.state.contestRaiseBy === r) {
              rb.classList.add('pill-btn--active');
            }
            rb.setAttribute('data-testid', `bet-raise-${r}`);
            rb.setAttribute('aria-label', `Rilancia +${r} Vex`);
            rb.textContent = `Rilancia +${r}`;
            const affordable = maxBudget >= toCall + r;
            rb.disabled = !affordable;
            if (!affordable) {
              rb.setAttribute('aria-disabled', 'true');
            }
            rb.addEventListener('click', () => {
              this.state.contestAllIn = false;
              this.state.contestRaiseBy = this.state.contestRaiseBy === r ? null : r;
              this.render();
            });
            raiseRow.append(rb);
          }
          const allInBtn = document.createElement('button');
          allInBtn.type = 'button';
          allInBtn.className = 'pill-btn pill-btn--sm';
          if (this.state.contestAllIn) {
            allInBtn.classList.add('pill-btn--active');
          }
          allInBtn.setAttribute('data-testid', 'bet-all-in');
          allInBtn.setAttribute('aria-label', 'Rilancia All-in');
          allInBtn.textContent = 'All-in';
          allInBtn.disabled = active.vex <= toCall && active.vex + active.hand.length <= toCall;
          allInBtn.addEventListener('click', () => {
            this.state.contestRaiseBy = null;
            this.state.contestAllIn = !this.state.contestAllIn;
            this.render();
          });
          raiseRow.append(allInBtn);
          content.append(raiseRow);
        }

        if (active.hand.length > 0) {
          const duToggle = document.createElement('button');
          duToggle.type = 'button';
          duToggle.className = 'pill-btn pill-btn--sm';
          if (this.state.contestDualUseOpen) {
            duToggle.classList.add('pill-btn--active');
          }
          duToggle.setAttribute('data-testid', 'dual-use-toggle');
          duToggle.textContent =
            duCount > 0 ? `Uso doppio (+${duCount}V)` : 'Uso doppio (scarta carte)';
          duToggle.addEventListener('click', () => {
            this.state.contestDualUseOpen = !this.state.contestDualUseOpen;
            this.render();
          });
          content.append(duToggle);

          if (this.state.contestDualUseOpen) {
            const duGrid = document.createElement('div');
            duGrid.className = 'market-grid';
            for (const c of active.hand) {
              const sel = this.state.contestDualUseIds.includes(c.id);
              const btn = createCardElement({
                card: c,
                compact: true,
                dualUseSelected: sel,
                testId: `hand-card-${c.id}`,
              });
              btn.addEventListener('click', () => {
                if (sel) {
                  this.state.contestDualUseIds = this.state.contestDualUseIds.filter(
                    (id) => id !== c.id,
                  );
                } else {
                  this.state.contestDualUseIds = [...this.state.contestDualUseIds, c.id];
                }
                this.render();
              });
              duGrid.append(btn);
            }
            content.append(duGrid);
          }
        }

        const isRaising = this.state.contestAllIn || this.state.contestRaiseBy !== null;
        const canConfirmCallOrRaise =
          isRaising
            ? this.state.contestAllIn ||
              (this.state.contestRaiseBy !== null &&
                maxBudget >= toCall + this.state.contestRaiseBy)
            : active.vex + active.hand.length >= 1 || toCall === 0;

        return createBottomSheet({
          title: `Contesa · Corsia ${lane.index + 1}`,
          dismissible: false,
          content,
          primaryLabel: this.state.contestAllIn
            ? 'Rilancia All-in'
            : this.state.contestRaiseBy !== null
              ? `Rilancia +${this.state.contestRaiseBy}`
              : toCall > 0
                ? `Chiama (${Math.min(toCall, active.vex + duCount)}V)`
                : 'Vedi',
          primaryDisabled: !canConfirmCallOrRaise,
          onPrimary: () => {
            if (this.state.contestAllIn) {
              const raiseBy = Math.max(1, active.vex - toCall);
              this.dispatchAction({
                type: 'BET_RAISE',
                playerId: viewerId,
                laneIndex: lane.index,
                raiseBy,
                allIn: true,
                dualUseDiscardIds:
                  active.vex > toCall ? [] : this.state.contestDualUseIds.slice(0, Math.max(0, toCall + 1 - active.vex)),
              });
            } else if (this.state.contestRaiseBy !== null) {
              const needed = toCall + this.state.contestRaiseBy;
              const autoDu =
                this.state.contestDualUseIds.length > 0
                  ? this.state.contestDualUseIds.slice(0, needed)
                  : active.hand.slice(0, Math.max(0, needed - active.vex)).map((c) => c.id);
              this.dispatchAction({
                type: 'BET_RAISE',
                playerId: viewerId,
                laneIndex: lane.index,
                raiseBy: this.state.contestRaiseBy,
                allIn: false,
                dualUseDiscardIds: autoDu,
              });
            } else {
              const usedDu =
                this.state.contestDualUseIds.length > 0
                  ? this.state.contestDualUseIds.slice(0, toCall)
                  : active.vex >= toCall
                    ? []
                    : active.hand.slice(0, Math.min(active.hand.length, toCall - active.vex)).map((c) => c.id);
              this.dispatchAction({
                type: 'BET_CALL',
                playerId: viewerId,
                laneIndex: lane.index,
                dualUseDiscardIds: usedDu,
              });
            }
          },
          secondaryLabel: 'Lascia',
          onSecondary: () => {
            this.dispatchAction({
              type: 'BET_FOLD',
              playerId: viewerId,
              laneIndex: lane.index,
            });
          },
        });
      }

      default:
        return null;
    }
  }

  private renderUpdateBanner(): HTMLElement | null {
    const apply = this.state.pendingUpdateApply;
    if (apply === null) {
      return null;
    }
    const banner = document.createElement('div');
    banner.className = 'update-banner';
    banner.setAttribute('data-testid', 'update-banner');
    banner.setAttribute('role', 'status');

    const text = document.createElement('span');
    text.className = 'update-banner__text';
    text.textContent = 'Nuova versione disponibile';

    const actions = document.createElement('div');
    actions.className = 'dock-tools';

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'btn btn--secondary btn--compact';
    dismissBtn.setAttribute('aria-label', 'Chiudi avviso aggiornamento');
    dismissBtn.textContent = 'Dopo';
    dismissBtn.addEventListener('click', () => {
      this.state.pendingUpdateApply = null;
      this.render();
    });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--primary btn--compact';
    btn.textContent = 'Aggiorna ora';
    btn.addEventListener('click', () => apply());

    actions.append(btn, dismissBtn);
    banner.append(text, actions);
    return banner;
  }

  public render(): void {
    this.root.replaceChildren();

    const updateBanner = this.renderUpdateBanner();
    if (updateBanner !== null) {
      this.root.append(updateBanner);
    }

    if (this.state.screen === 'setup' || this.state.gameState === null) {
      const setup = renderSetupScreen({
        initial: this.state.lastSetup,
        hasSavedMatch: false,
        onResumeSaved: () => {},
        onStart: (sel) => this.startMatch(sel),
        onOpenTutorial: () => {
          this.state.activeOverlay = 'tutorial';
          this.render();
        },
        onOpenRules: () => {
          this.state.activeOverlay = 'rules';
          this.render();
        },
        onOpenSettings: () => {
          this.state.activeOverlay = 'settings';
          this.render();
        },
      });
      this.root.append(setup);
      const overlay = this.renderOverlaySheet();
      if (overlay !== null) {
        if (!this.state.wasSheetOpen) {
          overlay.classList.add('sheet-backdrop--entering');
          overlay.querySelector('.bottom-sheet')?.classList.add('bottom-sheet--entering');
        }
        this.state.wasSheetOpen = true;
        this.root.append(overlay);
      } else {
        this.state.wasSheetOpen = false;
      }
      return;
    }

    const gs = this.state.gameState;
    const viewerId = this.getCurrentViewerId(gs);
    const view = toPublicView(gs, viewerId);
    const showPrivacy = this.shouldShowPrivacyCurtain(gs);
    const nextHuman = gs.players.find((p) => p.id === gs.activePlayerId);
    const openableLanes = view.lanes
      .filter((l) => canPlayerOpenLane(gs, viewerId, l.index))
      .map((l) => l.index);

    const boardEl = renderBoardView(
      {
        view,
        isRevealing: this.state.isRevealing,
        revealBreakdowns: this.state.revealBreakdowns,
        revealStepIndex: this.state.revealStepIndex,
        showPrivacyCurtain: showPrivacy,
        nextHumanName: nextHuman?.name ?? null,
        selectedCardId: this.state.selectedCardId,
        selectedSlot: this.state.selectedSlot,
        faceDownMode: this.state.faceDownMode,
        dualUseMode: this.state.dualUseMode,
        dualUseCardIds: this.state.dualUseCardIds,
        scambioMode: this.state.scambioMode,
        scambioOwn: this.state.scambioOwn,
        lanternaMode: this.state.lanternaMode,
        betLaneIndex: this.state.betLaneIndex,
        betAmount: this.state.betAmount,
        betAllIn: this.state.betAllIn,
        canStartBetOnAnyLane: openableLanes.length > 0,
        openableLanes,
        phaseSheetCollapsed: this.state.phaseSheetCollapsed,
      },
      {
        onOpenRules: () => {
          this.state.activeOverlay = 'rules';
          this.render();
        },
        onOpenSettings: () => {
          this.state.activeOverlay = 'settings';
          this.render();
        },
        onReopenPhaseSheet: () => {
          this.state.phaseSheetCollapsed = false;
          this.render();
        },
        onRevealPrivacy: () => {
          if (nextHuman !== undefined) {
            this.state.lastRevealedHumanId = nextHuman.id;
            this.persistMatch();
          }
          this.render();
        },
        onSelectHandCard: (cardId) => {
          soundSynth.playSelect();
          haptics.tap();
          if (this.state.dualUseMode) {
            if (cardId === this.state.selectedCardId) {
              return;
            }
            if (this.state.dualUseCardIds.includes(cardId)) {
              this.state.dualUseCardIds = this.state.dualUseCardIds.filter((id) => id !== cardId);
            } else {
              this.state.dualUseCardIds = [...this.state.dualUseCardIds, cardId];
            }
            this.render();
            return;
          }
          if (this.state.selectedCardId === cardId) {
            this.state.selectedCardId = null;
            this.state.selectedSlot = null;
          } else {
            this.state.selectedCardId = cardId;
            const c = view.viewerHand.find((h) => h.id === cardId);
            if (c !== undefined && (c.kind === 'jolly_eco' || c.kind === 'jolly_ladro')) {
              this.state.faceDownMode = false;
            }
          }
          this.render();
        },
        onClickOwnSlot: (laneIndex, slotIndex) => {
          if (this.state.scambioMode) {
            const pc = view.lanes[laneIndex]?.slotsByPlayer[viewerId]?.[slotIndex];
            if (pc !== undefined && !pc.faceDown && pc.card !== null) {
              this.state.scambioOwn = { laneIndex, cardId: pc.card.id };
              this.render();
            }
            return;
          }
          if (this.state.selectedCardId !== null) {
            this.state.selectedSlot = { laneIndex, slotIndex };
            this.render();
          } else {
            this.state.selectedSlot = { laneIndex, slotIndex };
            this.render();
          }
        },
        onClickOpponentSlot: (laneIndex, targetPlayerId, slotIndex, cardId) => {
          if (this.state.lanternaMode) {
            const actualCard = gs.lanes[laneIndex]?.slotsByPlayer[targetPlayerId]?.[slotIndex]?.card;
            this.dispatchAction({
              type: 'USE_LANTERNA',
              playerId: viewerId,
              laneIndex,
              targetPlayerId,
              targetSlotIndex: slotIndex,
            });
            if (actualCard !== undefined) {
              this.state.lanternaPeekText = `Lanterna: carta coperta è ${actualCard.value} ${actualCard.house ?? ''}`;
            }
            return;
          }
          if (
            this.state.scambioMode &&
            this.state.scambioOwn !== null &&
            this.state.scambioOwn.laneIndex === laneIndex &&
            cardId !== null
          ) {
            this.dispatchAction({
              type: 'USE_SCAMBIO',
              playerId: viewerId,
              laneIndex,
              ownCardId: this.state.scambioOwn.cardId,
              targetPlayerId,
              targetCardId: cardId,
            });
          }
        },
        onToggleFaceDown: () => {
          this.state.faceDownMode = !this.state.faceDownMode;
          this.render();
        },
        onToggleDualUse: () => {
          this.state.dualUseMode = !this.state.dualUseMode;
          this.state.scambioMode = false;
          this.state.lanternaMode = false;
          this.render();
        },
        onToggleScambio: () => {
          this.state.scambioMode = !this.state.scambioMode;
          this.state.scambioOwn = null;
          this.state.dualUseMode = false;
          this.state.lanternaMode = false;
          this.render();
        },
        onToggleLanterna: () => {
          this.state.lanternaMode = !this.state.lanternaMode;
          this.state.dualUseMode = false;
          this.state.scambioMode = false;
          this.render();
        },
        onSelectBetLane: (laneIndex) => {
          this.state.betLaneIndex = laneIndex;
          this.render();
        },
        onSelectBetAmount: (amount, allIn) => {
          this.state.betAllIn = allIn;
          this.state.betAmount = amount;
          if (this.state.betLaneIndex === null && openableLanes[0] !== undefined) {
            this.state.betLaneIndex = openableLanes[0];
          }
          this.render();
        },
        onPrimaryAction: () => {
          if (view.phase === 'schieramento') {
            if (this.state.selectedCardId !== null && this.state.selectedSlot !== null) {
              const card: Card | undefined = view.viewerHand.find(
                (c) => c.id === this.state.selectedCardId,
              );
              const cost = card !== undefined ? getDeployCost(card) : 0;
              this.dispatchAction({
                type: 'DEPLOY_CARD',
                playerId: viewerId,
                laneIndex: this.state.selectedSlot.laneIndex,
                cardId: this.state.selectedCardId,
                faceDown: this.state.faceDownMode,
                dualUseDiscardIds: this.state.dualUseCardIds.slice(0, cost),
              });
            }
          } else if (
            view.phase === 'scommesse' &&
            view.bettingSubPhase === 'outer' &&
            this.state.betLaneIndex !== null
          ) {
            const p = gs.players.find((pl) => pl.id === viewerId)!;
            if (this.state.betAllIn) {
              this.dispatchAction({
                type: 'BET_OPEN',
                playerId: viewerId,
                laneIndex: this.state.betLaneIndex,
                amount: p.vex > 0 ? p.vex : 1,
                allIn: true,
                dualUseDiscardIds:
                  p.vex > 0 ? [] : this.state.dualUseCardIds.slice(0, 1),
              });
            } else if (this.state.betAmount !== null) {
              const du = this.state.dualUseCardIds.slice(0, this.state.betAmount);
              this.dispatchAction({
                type: 'BET_OPEN',
                playerId: viewerId,
                laneIndex: this.state.betLaneIndex,
                amount: this.state.betAmount,
                allIn: false,
                dualUseDiscardIds: du,
              });
            }
          }
        },
        onSecondaryAction: () => {
          if (view.phase === 'schieramento') {
            this.dispatchAction({ type: 'PASS_SCHIERAMENTO', playerId: viewerId });
          } else if (view.phase === 'scommesse' && view.bettingSubPhase === 'outer') {
            this.dispatchAction({ type: 'BET_PASS', playerId: viewerId });
          }
        },
        onSkipReveal: () => this.finishRevealSequence(),
        onNewGame: () => {
          this.clearTimers();
          clearActiveMatch();
          this.state.screen = 'setup';
          this.state.gameState = null;
          this.render();
        },
      },
    );

    this.root.append(boardEl);

    if (this.state.lanternaPeekText !== null) {
      const toast = document.createElement('div');
      toast.className = 'peek-toast';
      toast.textContent = this.state.lanternaPeekText;
      const closeToast = document.createElement('button');
      closeToast.type = 'button';
      closeToast.className = 'pill-btn pill-btn--sm';
      closeToast.textContent = 'OK';
      closeToast.addEventListener('click', () => {
        this.state.lanternaPeekText = null;
        this.render();
      });
      toast.append(closeToast);
      this.root.append(toast);
    }

    const overlay = this.renderOverlaySheet();
    if (overlay !== null) {
      overlay.classList.add('sheet-backdrop--overlay');
      if (!this.state.wasSheetOpen) {
        overlay.classList.add('sheet-backdrop--entering');
        overlay.querySelector('.bottom-sheet')?.classList.add('bottom-sheet--entering');
      }
      this.state.wasSheetOpen = true;
      this.root.append(overlay);
    } else {
      const phaseSheet = this.renderPhaseSheet(gs, viewerId);
      if (phaseSheet !== null) {
        if (!this.state.wasSheetOpen) {
          phaseSheet.classList.add('sheet-backdrop--entering');
          phaseSheet.querySelector('.bottom-sheet')?.classList.add('bottom-sheet--entering');
        }
        this.state.wasSheetOpen = true;
        this.root.append(phaseSheet);
      } else {
        this.state.wasSheetOpen = false;
      }
    }
  }
}
