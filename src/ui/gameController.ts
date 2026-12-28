import { aiWorkerClient } from '../ai/workerClient.ts';
import { haptics } from '../audio/haptics.ts';
import { soundSynth } from '../audio/synth.ts';
import { getDeployCost, MAX_OPEN_BET } from '../engine/constants.ts';
import { createInitialGame, stepGame, toPublicView } from '../engine/index.ts';
import type {
  Card,
  DomainEvent,
  GameAction,
  GameState,
  LaneRevealBreakdown,
  PublicGameView,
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
  type AllModeStats,
  type SetupConfigSelection,
  type UserSettings,
} from '../storage/store.ts';
import { captureCardRects, flipAnimateCards, shakeHorizontal } from './animEngine.ts';
import {
  animateScoreRollup,
  flyPokerChipsToLane,
  playComboHopAndRollup,
  playDealStagger,
  playDeploySlam,
  playEndGameCascade,
  playLaneWinBurst,
  playPhaseBanner,
} from './choreography.ts';
import { attachCardGestures } from './dragController.ts';
import { renderGameBoard } from './gameBoard.ts';
import { renderHomeScreen } from './homeScreen.ts';
import { THEMES, type ThemeId } from './i18n.ts';
import { renderNewGameSheet } from './newGameSheet.ts';
import {
  renderBettingSheet,
  renderBlackMarketSheet,
  renderCardInspectorSheet,
  renderDiscardExcessSheet,
  renderDraftSheet,
  renderGameOverSheet,
  renderGuideSheet,
  renderPauseModal,
  renderPrivacyCurtain,
  renderRaddoppioSheet,
  renderRelicDraftSheet,
  renderSettingsSheet,
} from './phaseSheets.ts';
import {
  createTutorialGameState,
  renderSpotlightOverlay,
  resolveTutorialStep,
} from './playableTutorial.ts';
import { AppRouter } from './router.ts';

type OverlayKind = 'none' | 'new_game' | 'pause' | 'guide' | 'settings' | 'inspector';

export class MeridianaApp {
  private readonly root: HTMLElement;
  private readonly fxOverlay: HTMLElement;
  private readonly cardRegistry = new Map<string, HTMLButtonElement>();
  private readonly router: AppRouter;

  private screen: 'home' | 'game' = 'home';
  private overlay: OverlayKind = 'none';
  private inspectorCard: Card | null = null;
  private confirmRestart = false;

  private gameState: GameState | null = null;
  private lastSetup: SetupConfigSelection = {
    mode: '2p',
    duration: 'short',
    seats: [
      { name: 'Giocatore 1', seatType: 'human' },
      { name: 'IA 1', seatType: 'ai', aiTier: 'novizio' },
    ],
    advancedRules: false,
  };
  private lastRevealedHumanId: number | null = null;
  private matchEpoch = 0;

  private settings: UserSettings = loadSettings();
  private stats: AllModeStats = loadStats();
  private phaseSheetCollapsed = false;
  private knownHandIds = new Set<string>();
  private tutorialActive = false;
  private tutorialPassedSchieramento = false;

  // Selections
  private draftSelectedCardId: string | null = null;
  private bmSelectedCardId: string | null = null;
  private relicSelectedId: RelicId | null = null;
  private coronaLane: number | null = null;
  private discardSelectedIds: string[] = [];
  private selectedCardId: string | null = null;
  private faceDownMode = false;
  private dualUseMode = false;
  private dualUseCardIds: string[] = [];
  private scambioMode = false;
  private scambioOwn: { laneIndex: number; cardId: string } | null = null;
  private lanternaMode = false;
  private betLaneIndex: number | null = null;
  private betAmount: number | null = 1;
  private betAllIn = false;

  // Reveal choreography
  private isRevealing = false;
  private revealBreakdowns: readonly LaneRevealBreakdown[] = [];
  private revealStepIndex = 0;
  private revealTimerId: number | null = null;
  private aiTimerId: number | null = null;

  // Toast & PWA update banner
  private toastMessage: string | null = null;
  private toastTimerId: number | null = null;
  private updateReadyHandler: (() => void) | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.fxOverlay = document.createElement('div');
    this.fxOverlay.id = 'fx-overlay';
    document.body.append(this.fxOverlay);

    this.router = new AppRouter(() => this.handleSystemBack());

    this.applyTheme(this.settings.theme);
    soundSynth.setEnabled(this.settings.soundEnabled);
    haptics.setEnabled(this.settings.hapticsEnabled);
    document.documentElement.setAttribute(
      'data-reduced-motion',
      this.settings.reducedMotion ? 'true' : 'false',
    );

    registerServiceWorker((applyUpdate) => {
      this.updateReadyHandler = applyUpdate;
      this.render();
    });

    this.render();
  }

  private handleSystemBack(): void {
    if (this.overlay === 'inspector' || this.overlay === 'new_game') {
      this.inspectorCard = null;
      this.overlay = 'none';
      this.render();
      return;
    }
    if (this.overlay === 'guide' || this.overlay === 'settings') {
      this.overlay = this.screen === 'game' ? 'pause' : 'none';
      this.render();
      return;
    }
    if (this.overlay === 'pause') {
      this.confirmRestart = false;
      this.overlay = 'none';
      this.render();
      return;
    }
    if (this.screen === 'game') {
      if (this.tutorialActive) {
        this.exitTutorial();
        return;
      }
      this.persistMatch();
      this.clearTimers();
      this.screen = 'home';
      this.overlay = 'none';
      this.render();
    }
  }

  private openOverlay(kind: OverlayKind): void {
    this.overlay = kind;
    this.router.push(kind === 'none' ? 'home' : kind);
    this.render();
  }

  private closeOverlayTo(next: OverlayKind = 'none'): void {
    this.inspectorCard = null;
    this.confirmRestart = false;
    this.overlay = next;
    this.router.popSilently();
    this.render();
  }

  private getCardNode = (card: Card): HTMLButtonElement => {
    let el = this.cardRegistry.get(card.id);
    if (el === undefined) {
      el = document.createElement('button');
      el.type = 'button';
      this.cardRegistry.set(card.id, el);
    }
    return el;
  };

  private getHoveredLane = (clientX: number, clientY: number): number | null => {
    const pods = document.querySelectorAll<HTMLElement>('[data-lane-index]');
    for (const pod of pods) {
      const r = pod.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        const idx = Number.parseInt(pod.dataset.laneIndex ?? '', 10);
        return Number.isNaN(idx) ? null : idx;
      }
    }
    return null;
  };

  private applyTheme(theme: ThemeId): void {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = THEMES.find((t) => t.id === theme) ?? THEMES[0]!;
    let themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta === null) {
      themeMeta = document.createElement('meta');
      themeMeta.name = 'theme-color';
      document.head.append(themeMeta);
    }
    themeMeta.content = meta.themeColor;
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    if (this.toastTimerId !== null) window.clearTimeout(this.toastTimerId);
    this.toastTimerId = window.setTimeout(() => {
      this.toastMessage = null;
      this.render();
    }, 1800);
    this.render();
  }

  private clearTimers(): void {
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    if (this.revealTimerId !== null) {
      window.clearTimeout(this.revealTimerId);
      this.revealTimerId = null;
    }
    this.isRevealing = false;
    this.revealBreakdowns = [];
    this.revealStepIndex = 0;
  }

  private resetSelections(): void {
    this.draftSelectedCardId = null;
    this.bmSelectedCardId = null;
    this.relicSelectedId = null;
    this.coronaLane = null;
    this.discardSelectedIds = [];
    this.selectedCardId = null;
    this.faceDownMode = false;
    this.dualUseMode = false;
    this.dualUseCardIds = [];
    this.scambioMode = false;
    this.scambioOwn = null;
    this.lanternaMode = false;
    this.betLaneIndex = null;
    this.betAmount = 1;
    this.betAllIn = false;
    this.phaseSheetCollapsed = false;
  }

  private startNewMatch(setup: SetupConfigSelection): void {
    this.clearTimers();
    this.matchEpoch += 1;
    this.lastSetup = setup;
    this.cardRegistry.clear();
    this.knownHandIds.clear();
    const unlocks = loadSolitaireUnlocks();
    const adv = Boolean(setup.advancedRules);
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;

    this.gameState = createInitialGame({
      mode: setup.mode,
      duration: setup.duration,
      seed,
      players: setup.seats,
      ...(setup.mode === 'solitaire'
        ? {
            unlockedRelics: unlocks.unlockedRelics,
            unlockedJokers: unlocks.unlockedJokers,
          }
        : {}),
      rules: {
        enableEvents: adv,
        enableLaws: adv,
        enableRaddoppio: adv,
      },
    });
    this.lastRevealedHumanId = null;
    this.tutorialActive = false;
    this.tutorialPassedSchieramento = false;
    this.screen = 'game';
    this.overlay = 'none';
    this.router.push('game');
    this.resetSelections();
    this.persistMatch();
    this.render();
    this.scheduleAiIfNeeded();
  }

  private persistMatch(): void {
    if (!this.tutorialActive && this.gameState !== null && this.gameState.phase !== 'game_over') {
      saveActiveMatch({
        version: 1,
        gameState: this.gameState,
        lastRevealedHumanId: this.lastRevealedHumanId,
        lastSetup: this.lastSetup,
      });
    }
  }

  private startPlayableTutorial(): void {
    this.clearTimers();
    this.matchEpoch += 1;
    this.cardRegistry.clear();
    this.knownHandIds.clear();
    this.resetSelections();
    this.tutorialActive = true;
    this.tutorialPassedSchieramento = false;
    this.gameState = createTutorialGameState();
    this.lastRevealedHumanId = null;
    this.screen = 'game';
    this.overlay = 'none';
    this.router.push('game');
    this.render();
  }

  private exitTutorial(): void {
    this.clearTimers();
    this.tutorialActive = false;
    this.tutorialPassedSchieramento = false;
    this.gameState = null;
    this.router.clearAllSilently();
    this.screen = 'home';
    this.overlay = 'none';
    this.render();
  }

  private attemptDeploy(cardId: string, laneIndex: number): boolean {
    if (this.gameState === null) return false;
    const gs = this.gameState;
    const viewerId = this.getViewerId(gs);
    const view = toPublicView(gs, viewerId);
    const card = view.viewerHand.find((c) => c.id === cardId);
    if (card === undefined) return false;

    const viewer = view.players.find((p) => p.id === viewerId)!;
    const cost = getDeployCost(card);
    const needed = Math.max(0, cost - this.dualUseCardIds.length);
    if (viewer.vex < needed) {
      soundSynth.playError();
      haptics.tap();
      const el = this.cardRegistry.get(cardId);
      if (el !== undefined) shakeHorizontal(el);
      this.showToast(`Servono ${needed} Vex`);
      return false;
    }

    const faceDown = card.kind === 'jolly_eco' || card.kind === 'jolly_ladro' ? false : this.faceDownMode;
    const legal = view.legalActions.some(
      (a) =>
        a.type === 'DEPLOY_CARD' &&
        a.cardId === card.id &&
        a.laneIndex === laneIndex &&
        a.faceDown === faceDown,
    );
    if (!legal) {
      soundSynth.playError();
      haptics.tap();
      const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${laneIndex}"]`);
      if (laneEl !== null) shakeHorizontal(laneEl);
      this.showToast('Fascia piena o mossa non valida');
      return false;
    }

    this.dispatchAction({
      type: 'DEPLOY_CARD',
      playerId: viewerId,
      laneIndex,
      cardId: card.id,
      faceDown,
      dualUseDiscardIds: this.dualUseCardIds.slice(0, cost),
    });
    return true;
  }

  private dispatchAction(action: GameAction): void {
    if (this.gameState === null) return;
    const prevPhase = this.gameState.phase;
    const res = stepGame(this.gameState, action);
    if (res.error !== undefined) {
      soundSynth.playError();
      this.showToast('Mossa non consentita');
      return;
    }

    this.gameState = res.state;
    this.resetSelections();

    if (res.state.phase === 'game_over') {
      if (!this.tutorialActive) {
        clearActiveMatch();
        const firstHuman = res.state.players.find((p) => p.seatType === 'human') ?? res.state.players[0]!;
        const winners = res.state.winnerIds ?? [];
        const outcome = res.state.isDraw
          ? 'drawn'
          : winners.includes(firstHuman.id)
            ? 'won'
            : 'lost';
        this.stats = recordMatchResult(res.state.mode, outcome, firstHuman.sigilli);
        if (res.state.mode === 'solitaire' && outcome === 'won') {
          unlockNextSolitaireReward();
        }
      }
    } else {
      this.persistMatch();
    }

    // In tutorial, after placing the 2nd card (Coppia), auto-pass Schieramento for both to jump straight into Betting
    if (
      this.tutorialActive &&
      res.state.phase === 'schieramento' &&
      (res.state.lanes[0]?.slotsByPlayer[0]?.length ?? 0) >= 2 &&
      !this.tutorialPassedSchieramento
    ) {
      this.tutorialPassedSchieramento = true;
      let tutState = res.state;
      for (let guard = 0; guard < 4 && tutState.phase === 'schieramento'; guard++) {
        const nextRes = stepGame(tutState, {
          type: 'PASS_SCHIERAMENTO',
          playerId: tutState.activePlayerId,
        });
        if (nextRes.error !== undefined) break;
        tutState = nextRes.state;
      }
      this.gameState = tutState;
      this.resetSelections();
      soundSynth.playCombo(1);
      this.render();
      return;
    }

    if (action.type === 'DEPLOY_CARD') {
      soundSynth.playCardSlam();
      haptics.tap();
    } else if (action.type === 'DRAFT_PICK') {
      soundSynth.playDeploy();
      haptics.tap();
    } else if (action.type === 'BET_OPEN' || action.type === 'BET_CALL' || action.type === 'BET_RAISE') {
      soundSynth.playChip();
      haptics.confirm();
      const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${action.laneIndex}"]`);
      const walletEl = document.querySelector<HTMLElement>('[data-testid="player-vex"]');
      const amt = action.type === 'BET_OPEN' ? action.amount : action.type === 'BET_RAISE' ? action.raiseBy : 1;
      flyPokerChipsToLane(this.fxOverlay, walletEl, laneEl, amt);
    } else if (action.type === 'BET_FOLD') {
      soundSynth.playFold();
      haptics.tap();
    }

    const reveals = res.events
      .filter((e): e is Extract<DomainEvent, { type: 'LANE_REVEALED' }> => e.type === 'LANE_REVEALED')
      .map((e) => e.breakdown);

    if (reveals.length > 0) {
      this.startReveal(reveals);
    } else {
      this.render();
      if (action.type === 'DEPLOY_CARD') {
        const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${action.laneIndex}"]`);
        const cardEl = this.cardRegistry.get(action.cardId) ?? null;
        const cardHouse = cardEl?.dataset.house as Card['house'] | undefined;
        playDeploySlam(this.fxOverlay, laneEl, cardEl, cardHouse ?? null);
      }
      if (prevPhase !== 'schieramento' && res.state.phase === 'schieramento') {
        playPhaseBanner(this.fxOverlay, `Turno ${res.state.ora}/${res.state.totalOre}`);
      }
      if (res.state.phase === 'game_over') {
        playEndGameCascade(this.fxOverlay);
      }
      this.scheduleAiIfNeeded();
    }
  }

  private startReveal(breakdowns: readonly LaneRevealBreakdown[]): void {
    this.clearTimers();
    this.isRevealing = true;
    this.revealBreakdowns = breakdowns;
    this.revealStepIndex = 0;
    this.render();

    const triggerStepEffects = (idx: number) => {
      const bd = this.revealBreakdowns[idx];
      if (bd === undefined) return;
      soundSynth.playFlip();
      const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${bd.laneIndex}"]`);
      const scoreEl = document.querySelector<HTMLElement>(
        `[data-testid="lane-score-${bd.laneIndex}"] .lane-score-self`,
      );
      const viewerId = this.gameState !== null ? this.getViewerId(this.gameState) : 0;
      const myScore = bd.playerScores.find((ps) => ps.playerId === viewerId);
      if (myScore !== undefined && myScore.combos.length > 0) {
        playComboHopAndRollup(laneEl, scoreEl, myScore.totalForce, idx);
      } else if (scoreEl !== null && myScore !== undefined) {
        animateScoreRollup(scoreEl, myScore.totalForce);
      }
      if (bd.winnerId !== null) {
        const targetEl =
          bd.winnerId === viewerId
            ? document.querySelector<HTMLElement>('[data-testid="player-sigilli"]')
            : document.querySelector<HTMLElement>(`[data-testid="opponent-chip-${bd.winnerId}"]`);
        playLaneWinBurst(this.fxOverlay, laneEl, targetEl);
      }
    };

    triggerStepEffects(0);
    const stepTime = this.settings.reducedMotion ? 90 : 680;
    const advance = (): void => {
      if (!this.isRevealing) return;
      if (this.revealStepIndex + 1 < this.revealBreakdowns.length) {
        this.revealStepIndex += 1;
        this.render();
        triggerStepEffects(this.revealStepIndex);
        this.revealTimerId = window.setTimeout(advance, stepTime);
      } else {
        this.finishReveal();
      }
    };
    this.revealTimerId = window.setTimeout(advance, stepTime);
  }

  private finishReveal(): void {
    if (!this.isRevealing) return;
    if (this.revealTimerId !== null) {
      window.clearTimeout(this.revealTimerId);
      this.revealTimerId = null;
    }
    this.isRevealing = false;
    this.revealBreakdowns = [];
    this.revealStepIndex = 0;
    soundSynth.playWin();
    haptics.win();
    this.render();
    if (this.gameState !== null && this.gameState.phase === 'game_over') {
      playEndGameCascade(this.fxOverlay);
    }
    this.scheduleAiIfNeeded();
  }

  private scheduleAiIfNeeded(): void {
    const gs = this.gameState;
    if (this.screen !== 'game' || gs === null || this.isRevealing || gs.phase === 'game_over') {
      return;
    }
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    if (active === undefined || active.seatType !== 'ai') return;

    if (this.aiTimerId !== null) window.clearTimeout(this.aiTimerId);
    const epoch = this.matchEpoch;
    const delay = active.aiTier === 'oracolo' ? 40 : 120;

    this.aiTimerId = window.setTimeout(() => {
      this.aiTimerId = null;
      const latest = this.gameState;
      if (latest === null || this.matchEpoch !== epoch || this.isRevealing || latest.phase === 'game_over') {
        return;
      }
      const p = latest.players.find((pl) => pl.id === latest.activePlayerId);
      if (p === undefined || p.seatType !== 'ai') return;
      const view = toPublicView(latest, p.id);
      if (view.legalActions.length === 0) return;

      const seed = (latest.rngState ^ ((p.id + 1) * 2654435761)) >>> 0;
      void aiWorkerClient.chooseActionAsync(view, p.aiTier ?? 'novizio', seed).then((chosen) => {
        const cur = this.gameState;
        if (
          cur === null ||
          this.matchEpoch !== epoch ||
          this.isRevealing ||
          cur.ora !== latest.ora ||
          cur.phase !== latest.phase ||
          cur.activePlayerId !== p.id
        ) {
          return;
        }
        this.dispatchAction(chosen);
      });
    }, delay);
  }

  private getViewerId(gs: GameState): number {
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    if (active !== undefined && active.seatType === 'human') return active.id;
    return gs.players.find((p) => p.seatType === 'human')?.id ?? 0;
  }

  private shouldShowCurtain(gs: GameState): boolean {
    if (this.isRevealing || gs.phase === 'game_over') return false;
    const humans = gs.players.filter((p) => p.seatType === 'human');
    if (humans.length <= 1) return false;
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    return active !== undefined && active.seatType === 'human' && this.lastRevealedHumanId !== active.id;
  }

  private computeGuideMessage(view: PublicGameView): string {
    if (this.isRevealing) return 'Tocca per velocizzare';
    if (view.activePlayerId !== view.viewerId) {
      const name = view.players.find((p) => p.id === view.activePlayerId)?.name ?? 'IA';
      return `Attendi ${name}…`;
    }
    if (this.dualUseMode) return 'Tocca carte (+1 Vex)';
    if (this.scambioMode) {
      return this.scambioOwn === null ? 'Tocca una tua carta' : 'Tocca carta avversaria';
    }
    if (this.lanternaMode) return 'Tocca carta coperta';
    if (this.selectedCardId !== null) return 'Trascina o tocca una fascia';
    if (view.phase === 'schieramento') return 'Scegli una carta';
    if (view.phase === 'draft') return 'Scegli dal mercato';
    if (view.phase === 'mercato_nero') return 'Mercato nero o Salta';
    if (view.phase === 'scommesse') return 'Apri o rispondi';
    return 'Pronto al turno successivo';
  }

  private renderOverlay(): HTMLElement | null {
    if (this.overlay === 'new_game') {
      return renderNewGameSheet({
        initial: this.lastSetup,
        onStart: (sel) => this.startNewMatch(sel),
        onClose: () => this.closeOverlayTo('none'),
      });
    }

    if (this.overlay === 'pause') {
      return renderPauseModal({
        confirmRestart: this.confirmRestart,
        onResume: () => this.closeOverlayTo('none'),
        onOpenGuide: () => this.openOverlay('guide'),
        onOpenSettings: () => this.openOverlay('settings'),
        onRequestRestart: () => {
          this.confirmRestart = true;
          this.render();
        },
        onConfirmRestart: () => {
          this.confirmRestart = false;
          this.startNewMatch(this.lastSetup);
        },
        onExitHome: () => {
          this.confirmRestart = false;
          this.persistMatch();
          this.clearTimers();
          this.router.clearAllSilently();
          this.overlay = 'none';
          this.screen = 'home';
          this.render();
        },
      });
    }

    if (this.overlay === 'guide') {
      return renderGuideSheet(() => this.closeOverlayTo(this.screen === 'game' ? 'pause' : 'none'));
    }

    if (this.overlay === 'settings') {
      return renderSettingsSheet({
        settings: this.settings,
        stats: this.stats,
        onTheme: (id) => {
          this.settings = { ...this.settings, theme: id };
          saveSettings(this.settings);
          this.applyTheme(id);
          this.render();
        },
        onToggleSound: () => {
          const next = !this.settings.soundEnabled;
          this.settings = { ...this.settings, soundEnabled: next };
          soundSynth.setEnabled(next);
          saveSettings(this.settings);
          if (next) soundSynth.playSelect();
          this.render();
        },
        onToggleHaptics: () => {
          const next = !this.settings.hapticsEnabled;
          this.settings = { ...this.settings, hapticsEnabled: next };
          haptics.setEnabled(next);
          saveSettings(this.settings);
          if (next) haptics.tap();
          this.render();
        },
        onToggleReducedMotion: () => {
          const next = !this.settings.reducedMotion;
          this.settings = { ...this.settings, reducedMotion: next };
          document.documentElement.setAttribute('data-reduced-motion', next ? 'true' : 'false');
          saveSettings(this.settings);
          this.render();
        },
        onResetStats: () => {
          this.stats = resetStats();
          this.render();
        },
        onClose: () => this.closeOverlayTo(this.screen === 'game' ? 'pause' : 'none'),
      });
    }

    if (this.overlay === 'inspector' && this.inspectorCard !== null) {
      return renderCardInspectorSheet(this.inspectorCard, () => this.closeOverlayTo('none'));
    }

    return null;
  }

  private renderPhaseSheet(gs: GameState, viewerId: number): HTMLElement | null {
    if (this.isRevealing || this.phaseSheetCollapsed || this.shouldShowCurtain(gs)) {
      return null;
    }
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    if (active === undefined || active.seatType !== 'human' || active.id !== viewerId) {
      return null;
    }
    const view = toPublicView(gs, viewerId);

    switch (view.phase) {
      case 'draft':
        return renderDraftSheet(
          view,
          this.draftSelectedCardId,
          (id) => {
            this.draftSelectedCardId = id;
            soundSynth.playSelect();
            this.render();
          },
          () => {
            if (this.draftSelectedCardId !== null) {
              this.dispatchAction({
                type: 'DRAFT_PICK',
                playerId: viewerId,
                cardId: this.draftSelectedCardId,
              });
            }
          },
          () => this.openOverlay('pause'),
        );

      case 'mercato_nero':
        return renderBlackMarketSheet(
          view,
          this.bmSelectedCardId,
          (id) => {
            this.bmSelectedCardId = id;
            soundSynth.playSelect();
            this.render();
          },
          () => {
            if (this.bmSelectedCardId !== null) {
              this.dispatchAction({
                type: 'BUY_BLACK_MARKET',
                playerId: viewerId,
                cardId: this.bmSelectedCardId,
              });
            }
          },
          () => {
            this.dispatchAction({
              type: 'BUY_BLACK_MARKET',
              playerId: viewerId,
              cardId: null,
            });
          },
        );

      case 'relic_draft':
        return renderRelicDraftSheet(
          view,
          this.relicSelectedId,
          this.coronaLane,
          (rId) => {
            this.relicSelectedId = rId;
            if (rId === 'corona' && this.coronaLane === null) this.coronaLane = 0;
            soundSynth.playSelect();
            this.render();
          },
          (laneIdx) => {
            this.coronaLane = laneIdx;
            this.render();
          },
          () => {
            if (this.relicSelectedId !== null) {
              this.dispatchAction({
                type: 'PICK_RELIC',
                playerId: viewerId,
                relicId: this.relicSelectedId,
                ...(this.relicSelectedId === 'corona' && this.coronaLane !== null
                  ? { coronaLane: this.coronaLane }
                  : {}),
              });
            }
          },
        );

      case 'scommesse': {
        const openable = Array.from(
          new Set(
            view.legalActions
              .filter((a): a is Extract<GameAction, { type: 'BET_OPEN' }> => a.type === 'BET_OPEN')
              .map((a) => a.laneIndex),
          ),
        );
        if (view.bettingSubPhase === 'outer' && this.betLaneIndex === null && openable[0] !== undefined) {
          this.betLaneIndex = openable[0];
        }
        return renderBettingSheet({
          view,
          openableLanes: openable,
          selectedLane: this.betLaneIndex,
          selectedAmount: this.betAmount,
          allIn: this.betAllIn,
          onSelectLane: (lIdx) => {
            this.betLaneIndex = lIdx;
            this.render();
          },
          onSelectAmount: (amt, allIn) => {
            this.betAmount = Math.min(MAX_OPEN_BET, amt);
            this.betAllIn = allIn;
            this.render();
          },
          onOpenBet: () => {
            if (this.betLaneIndex !== null) {
              const vex = active.vex;
              this.dispatchAction({
                type: 'BET_OPEN',
                playerId: viewerId,
                laneIndex: this.betLaneIndex,
                amount: this.betAllIn ? Math.max(1, vex) : (this.betAmount ?? 1),
                allIn: this.betAllIn,
                dualUseDiscardIds: [],
              });
            }
          },
          onPassOuter: () => this.dispatchAction({ type: 'BET_PASS', playerId: viewerId }),
          onCall: () =>
            this.dispatchAction({
              type: 'BET_CALL',
              playerId: viewerId,
              laneIndex: view.contestedLaneIndex ?? 0,
              dualUseDiscardIds: [],
            }),
          onRaise: (raiseBy, allIn) =>
            this.dispatchAction({
              type: 'BET_RAISE',
              playerId: viewerId,
              laneIndex: view.contestedLaneIndex ?? 0,
              raiseBy,
              allIn,
              dualUseDiscardIds: [],
            }),
          onFold: () =>
            this.dispatchAction({
              type: 'BET_FOLD',
              playerId: viewerId,
              laneIndex: view.contestedLaneIndex ?? 0,
            }),
          onPause: () => this.openOverlay('pause'),
        });
      }

      case 'discard_excess':
        return renderDiscardExcessSheet(
          view,
          this.discardSelectedIds,
          (id) => {
            this.discardSelectedIds = this.discardSelectedIds.includes(id)
              ? this.discardSelectedIds.filter((x) => x !== id)
              : [...this.discardSelectedIds, id];
            this.render();
          },
          () =>
            this.dispatchAction({
              type: 'DISCARD_EXCESS',
              playerId: viewerId,
              cardIds: this.discardSelectedIds,
            }),
        );

      case 'raddoppio_choice':
        return renderRaddoppioSheet(view, (leave) =>
          this.dispatchAction({
            type: 'CHOOSE_RADDOPPIO',
            playerId: viewerId,
            laneIndex: view.pendingRaddoppio!.laneIndex,
            leaveOnLane: leave,
          }),
        );

      default:
        return null;
    }
  }

  public render(): void {
    const prevRects = captureCardRects(this.cardRegistry);
    this.root.replaceChildren();

    let newlyAddedHandEls: HTMLElement[] = [];

    if (this.screen === 'home' || this.gameState === null) {
      const saved = loadSavedMatch();
      const home = renderHomeScreen({
        hasSavedMatch: saved !== null,
        savedSubtitle:
          saved !== null
            ? `Turno ${saved.gameState.ora}/${saved.gameState.totalOre}`
            : null,
        onContinue: () => {
          const payload = loadSavedMatch();
          if (payload !== null) {
            this.gameState = payload.gameState;
            this.lastRevealedHumanId = payload.lastRevealedHumanId;
            this.lastSetup = payload.lastSetup;
            this.screen = 'game';
            this.overlay = 'none';
            this.router.push('game');
            this.render();
            this.scheduleAiIfNeeded();
          }
        },
        onOpenNewGame: () => this.openOverlay('new_game'),
        onOpenTutorial: () => this.startPlayableTutorial(),
        onOpenSettings: () => this.openOverlay('settings'),
      });
      this.root.append(home);
    } else {
      const gs = this.gameState;
      const viewerId = this.getViewerId(gs);
      const view = toPublicView(gs, viewerId);

      const board = renderGameBoard(
        {
          view,
          selectedCardId: this.selectedCardId,
          faceDownMode: this.faceDownMode,
          dualUseMode: this.dualUseMode,
          dualUseCardIds: this.dualUseCardIds,
          scambioMode: this.scambioMode,
          scambioOwn: this.scambioOwn,
          lanternaMode: this.lanternaMode,
          isRevealing: this.isRevealing,
          revealBreakdowns: this.revealBreakdowns,
          revealStepIndex: this.revealStepIndex,
          phaseSheetCollapsed: this.phaseSheetCollapsed,
          guideMessage: this.computeGuideMessage(view),
        },
        {
          getCardNode: this.getCardNode,
          onAttachCardInteractions: (btn, card, allowDrag) => {
            attachCardGestures(btn, card, allowDrag, {
              fxOverlay: this.fxOverlay,
              getHoveredLane: this.getHoveredLane,
              onDropOnLane: (cId, laneIdx) => this.attemptDeploy(cId, laneIdx),
              onLongPressInspect: (c) => {
                this.inspectorCard = c;
                this.openOverlay('inspector');
              },
            });
          },
          onOpenPause: () => {
            this.confirmRestart = false;
            this.openOverlay('pause');
          },
          onReopenPhaseSheet: () => {
            this.phaseSheetCollapsed = false;
            this.render();
          },
          onSelectHandCard: (cardId) => {
            soundSynth.playSelect();
            haptics.tap();
            if (this.dualUseMode) {
              if (cardId === this.selectedCardId) return;
              this.dualUseCardIds = this.dualUseCardIds.includes(cardId)
                ? this.dualUseCardIds.filter((id) => id !== cardId)
                : [...this.dualUseCardIds, cardId];
              this.render();
              return;
            }
            this.selectedCardId = this.selectedCardId === cardId ? null : cardId;
            const c = view.viewerHand.find((h) => h.id === cardId);
            if (c !== undefined && (c.kind === 'jolly_eco' || c.kind === 'jolly_ladro')) {
              this.faceDownMode = false;
            }
            this.render();
          },
          onTapLane: (laneIndex) => {
            if (this.selectedCardId === null) return;
            this.attemptDeploy(this.selectedCardId, laneIndex);
          },
          onTapOwnCardInLane: (laneIndex, cardId) => {
            if (!this.scambioMode) return;
            this.scambioOwn = { laneIndex, cardId };
            this.render();
          },
          onTapOpponentCardInLane: (laneIndex, targetPlayerId, slotIndex, cardId) => {
            if (this.lanternaMode) {
              const actual = gs.lanes[laneIndex]?.slotsByPlayer[targetPlayerId]?.[slotIndex]?.card;
              this.dispatchAction({
                type: 'USE_LANTERNA',
                playerId: viewerId,
                laneIndex,
                targetPlayerId,
                targetSlotIndex: slotIndex,
              });
              if (actual !== undefined) {
                this.showToast(`Lanterna: ${actual.value} ${actual.house ?? ''}`);
              }
              return;
            }
            if (this.scambioMode && this.scambioOwn !== null && cardId !== null) {
              this.dispatchAction({
                type: 'USE_SCAMBIO',
                playerId: viewerId,
                laneIndex,
                ownCardId: this.scambioOwn.cardId,
                targetPlayerId,
                targetCardId: cardId,
              });
            }
          },
          onToggleFaceDown: () => {
            soundSynth.playTap();
            this.faceDownMode = !this.faceDownMode;
            this.render();
          },
          onToggleDualUse: () => {
            soundSynth.playTap();
            this.dualUseMode = !this.dualUseMode;
            this.scambioMode = false;
            this.lanternaMode = false;
            this.render();
          },
          onToggleScambio: () => {
            soundSynth.playTap();
            this.scambioMode = !this.scambioMode;
            this.scambioOwn = null;
            this.dualUseMode = false;
            this.lanternaMode = false;
            this.render();
          },
          onToggleLanterna: () => {
            soundSynth.playTap();
            this.lanternaMode = !this.lanternaMode;
            this.dualUseMode = false;
            this.scambioMode = false;
            this.render();
          },
          onPrimaryAction: () => {},
          onSecondaryAction: () => {
            if (view.phase === 'schieramento') {
              soundSynth.playTap();
              this.dispatchAction({ type: 'PASS_SCHIERAMENTO', playerId: viewerId });
            }
          },
          onSkipReveal: () => this.finishReveal(),
        },
      );

      if (this.isRevealing) {
        const vig = document.createElement('div');
        vig.className = 'reveal-vignette reveal-vignette--active';
        this.root.append(vig);
      }
      this.root.append(board);

      // Track newly dealt hand cards for stagger entry
      const nextIds = new Set(view.viewerHand.map((c) => c.id));
      newlyAddedHandEls = view.viewerHand
        .filter((c) => !this.knownHandIds.has(c.id))
        .map((c) => this.cardRegistry.get(c.id))
        .filter((el): el is HTMLButtonElement => el !== undefined);
      this.knownHandIds = nextIds;

      if (this.shouldShowCurtain(gs)) {
        const nextH = gs.players.find((p) => p.id === gs.activePlayerId);
        this.root.append(
          renderPrivacyCurtain(nextH?.name ?? 'Giocatore', () => {
            if (nextH !== undefined) {
              this.lastRevealedHumanId = nextH.id;
              this.persistMatch();
            }
            this.render();
          }),
        );
      } else if (gs.phase === 'game_over' && !this.isRevealing) {
        this.root.append(
          renderGameOverSheet(
            view,
            () => this.startNewMatch(this.lastSetup),
            () => {
              this.clearTimers();
              this.router.clearAllSilently();
              this.screen = 'home';
              this.overlay = 'none';
              this.render();
            },
          ),
        );
      } else {
        const phaseSheet = this.renderPhaseSheet(gs, viewerId);
        if (phaseSheet !== null) this.root.append(phaseSheet);
      }

      if (this.tutorialActive) {
        const tStep = resolveTutorialStep(
          gs,
          this.selectedCardId,
          this.isRevealing,
          this.tutorialPassedSchieramento,
        );
        this.root.append(
          renderSpotlightOverlay(tStep, () => {
            if (tStep.id === 'done') {
              this.exitTutorial();
            } else {
              this.exitTutorial();
            }
          }),
        );
      }
    }

    const overlayEl = this.renderOverlay();
    if (overlayEl !== null) {
      this.root.append(overlayEl);
    }

    if (this.toastMessage !== null) {
      const toast = document.createElement('div');
      toast.className = 'micro-toast';
      toast.setAttribute('data-testid', 'micro-toast');
      toast.setAttribute('role', 'status');
      toast.textContent = this.toastMessage;
      this.root.append(toast);
    }

    if (this.updateReadyHandler !== null) {
      const banner = document.createElement('div');
      banner.className = 'micro-toast';
      banner.style.pointerEvents = 'auto';
      banner.style.bottom = '16px';
      banner.setAttribute('data-testid', 'update-banner');
      const txt = document.createElement('span');
      txt.textContent = 'Aggiornamento pronto ';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill pill--accent';
      btn.style.border = '0';
      btn.style.cursor = 'pointer';
      btn.textContent = 'Ricarica';
      btn.addEventListener('click', () => this.updateReadyHandler?.());
      banner.append(txt, btn);
      this.root.append(banner);
    }

    // Persistent card FLIP & deal choreography
    flipAnimateCards(this.cardRegistry, prevRects, 'soft');
    if (newlyAddedHandEls.length > 0) {
      playDealStagger(newlyAddedHandEls);
    }
  }
}
