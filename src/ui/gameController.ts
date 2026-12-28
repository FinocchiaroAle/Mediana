import { aiWorkerClient } from '../ai/workerClient.ts';
import { haptics } from '../audio/haptics.ts';
import { soundSynth } from '../audio/synth.ts';
import {
  getDeployCost,
  MAX_OPEN_BET,
  MAX_SLOTS_DEFAULT,
  MAX_SLOTS_STRETTOIA,
} from '../engine/constants.ts';
import { createInitialGame, stepGame, toPublicView } from '../engine/index.ts';
import type {
  Card,
  ComboName,
  DomainEvent,
  GameAction,
  GameState,
  House,
  LaneRevealBreakdown,
  PublicGameView,
  RelicId,
} from '../engine/types.ts';
import {
  animateFlip,
  captureRects,
  horizontalErrorShake,
  motionEngine,
} from '../motion/motionEngine.ts';
import {
  playBetChipsArc,
  playComboLink,
  playDeployImpact,
  playEndGameRain,
  playFaceDownFlipDeploy,
  playLaneDefeat,
  playLaneVictory,
  playRevealLaneStep,
  playTurnSunArc,
} from '../motion/choreographies.ts';
import { attachCardGestures } from '../motion/gestureDrag.ts';
import { isReducedMotionActive } from '../motion/motionEngine.ts';
import { spring } from '../motion/spring.ts';
import { registerServiceWorker } from '../pwa/registerSw.ts';
import {
  clearActiveMatch,
  loadMusicEnabled,
  loadSavedMatch,
  loadSessionMode,
  loadSettings,
  loadSolitaireUnlocks,
  loadStats,
  recordMatchResult,
  resetStats,
  saveActiveMatch,
  saveMusicEnabled,
  saveSessionMode,
  saveSettings,
  unlockNextSolitaireReward,
  type AllModeStats,
  type SetupConfigSelection,
  type UserSettings,
} from '../storage/store.ts';
import { createPokerChipStack } from './chips.ts';
import { renderHandFan, syncHandSelectionInPlace } from './handFan.ts';
import { COMBO_LABELS, EVENT_INFO, HOUSE_LABELS, HOUSE_POWERS, THEMES, type ThemeId } from './i18n.ts';
import { createUiIconSvg } from './icons.ts';
import { renderHorizontalLaneRow } from './laneRow.ts';
import {
  createTutorialGameState,
  renderSpotlightOverlay,
  resolveTutorialStep,
} from './playableTutorial.ts';
import { AppRouter } from './router.ts';
import {
  renderBettingSheet,
  renderBlackMarketSheet,
  renderCardInspectorSheet,
  renderDiscardExcessSheet,
  renderGameOverSheet,
  renderGuideSheet,
  renderHomeScreen,
  renderLaneInspectorSheet,
  renderNewGameSheet,
  renderPauseModal,
  renderPrivacyCurtain,
  renderRaddoppioSheet,
  renderRelicDraftSheet,
  renderSettingsSheet,
  type GameOverRewardSummary,
  type HomeTab,
} from './sheets.ts';
import { renderSplashOverlay } from './splash.ts';
import { renderWelcomeScreen } from './welcomeScreen.ts';
import { playScreenTransition } from '../motion/choreographies.ts';
import {
  backendService,
  BackendError,
  type AccountProfile,
  type AccountSessionData,
  type FriendSnapshot,
  type FriendSummary,
} from '../backend/backendService.ts';
import {
  computeLevelInfo,
  EMPTY_PROGRESSION,
  loadProgression,
  mergeProfilesLossless,
  recordProgressionAfterMatch,
  saveProgression,
  type ProgressionProfile,
} from '../progression/profileData.ts';
import { renderAuthSheet, type AuthMode } from './authScreens.ts';
import {
  renderFriendsTabBody,
  renderFriendDetailSheet,
  type LeaderboardSort,
} from './friendsScreen.ts';
import { renderProfileTabBody } from './profileScreen.ts';
import { DEFAULT_AVATAR } from './avatar.ts';

type OverlayKind =
  | 'none'
  | 'new_game'
  | 'pause'
  | 'guide'
  | 'settings'
  | 'inspector_card'
  | 'inspector_lane'
  | 'auth'
  | 'friend_detail';

export class MeridianaApp {
  private readonly root: HTMLElement;
  private readonly fxOverlay: HTMLElement;
  private readonly skyWash: HTMLElement;
  private readonly cardRegistry = new Map<string, HTMLButtonElement>();
  private readonly router: AppRouter;

  private screen: 'home' | 'game' = 'home';
  private homeTab: HomeTab = 'home';
  private overlay: OverlayKind = 'none';
  private inspectorCard: Card | null = null;
  private inspectorLaneIdx: number | null = null;
  private inspectorCustodeFocus = false;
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
  private musicEnabled: boolean = loadMusicEnabled();
  private stats: AllModeStats = loadStats();
  private progression: ProgressionProfile = loadProgression();
  private accountSession: AccountProfile | null = null;
  private authOverlayMode: AuthMode = 'login';
  private friendSnapshot: FriendSnapshot = { friends: [], requests: [] };
  private friendsLoading = false;
  private friendsError: string | null = null;
  private leaderboardSort: LeaderboardSort = 'wins';
  private selectedFriend: FriendSummary | null = null;
  private profileEditMode = false;
  private deleteConfirmMode = false;

  private matchStartMs = Date.now();
  private matchCombos = new Set<ComboName>();
  private matchHouses = new Set<House>();
  private matchUsedJolly = false;
  private matchBetsWon = 0;
  private matchAllInWin = false;
  private lastGameOverRewards: GameOverRewardSummary | null = null;

  private showSplash = false;
  private knownHandIds = new Set<string>();
  private pendingDealCardIds = new Set<string>();
  private lastHandScrollLeft = 0;
  private tutorialActive = false;
  private tutorialPassedSchieramento = false;

  // Selections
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

  // Reveal sequencing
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

    const grain = document.createElement('div');
    grain.className = 'table-grain';
    this.skyWash = document.createElement('div');
    this.skyWash.className = 'sky-wash';
    this.fxOverlay = document.createElement('div');
    this.fxOverlay.id = 'fx-overlay';
    document.body.append(grain, this.skyWash, this.fxOverlay);

    this.router = new AppRouter(() => this.handleSystemBack());

    this.applyTheme(this.settings.theme);
    soundSynth.setEnabled(this.settings.soundEnabled);
    soundSynth.setMusicEnabled(this.musicEnabled);
    haptics.setEnabled(this.settings.hapticsEnabled);
    document.documentElement.setAttribute(
      'data-reduced-motion',
      this.settings.reducedMotion ? 'true' : 'false',
    );
    window.addEventListener('pointerdown', () => soundSynth.unlockAmbientFromGesture(), {
      once: true,
      passive: true,
    });

    try {
      this.showSplash =
        sessionStorage.getItem('meridiana:splash_seen') !== '1' && !this.settings.reducedMotion;
    } catch {
      this.showSplash = false;
    }

    registerServiceWorker((applyUpdate) => {
      this.updateReadyHandler = applyUpdate;
      this.render();
    });

    this.render();
    void this.hydrateSession();
  }

  private async hydrateSession(): Promise<void> {
    const sess = await backendService.getCurrentSession();
    if (sess !== null) {
      this.applyAuthenticatedSession(sess, false);
      await this.refreshFriends(false);
    }
  }

  private applyAuthenticatedSession(sess: AccountSessionData, transitionHome = true): void {
    const merged = mergeProfilesLossless({
      guest: this.progression,
      cloud: sess.progression,
      guestStats: this.stats,
      cloudStats: sess.stats,
      guestUnlocks: loadSolitaireUnlocks(),
      cloudUnlocks: sess.unlocks,
      cloudAvatar: sess.profile.avatar,
    });
    this.accountSession = {
      ...sess.profile,
      avatar: merged.avatar,
      xp: merged.progression.xp,
      level: computeLevelInfo(merged.progression.xp).level,
    };
    this.progression = merged.progression;
    this.stats = merged.stats;
    saveProgression(this.progression);
    try {
      localStorage.setItem('meridiana:stats', JSON.stringify(this.stats));
      localStorage.setItem('meridiana:unlocks', JSON.stringify(merged.unlocks));
    } catch {
      // Ignore
    }
    saveSessionMode('account');
    this.overlay = 'none';
    this.profileEditMode = false;
    this.deleteConfirmMode = false;
    this.render();
    if (transitionHome) {
      playScreenTransition(this.root.querySelector<HTMLElement>('[data-testid="home-screen"]'));
    }
  }

  private async refreshFriends(showSpinner = true): Promise<void> {
    if (this.accountSession === null) return;
    if (showSpinner) {
      this.friendsLoading = true;
      this.friendsError = null;
      this.render();
    }
    try {
      this.friendSnapshot = await backendService.loadFriends();
      this.friendsError = null;
    } catch (err) {
      this.friendsError =
        err instanceof BackendError ? err.message : 'Impossibile caricare gli amici.';
    } finally {
      this.friendsLoading = false;
      this.render();
    }
  }

  private async syncCloudIfSignedIn(): Promise<void> {
    if (this.accountSession === null) return;
    try {
      await backendService.syncProgress({
        progression: this.progression,
        stats: this.stats,
        unlocks: loadSolitaireUnlocks(),
        settings: this.settings,
      });
    } catch {
      // Local save is already durable; cloud sync will catch up next time online
    }
  }

  private handleSystemBack(): void {
    if (
      this.overlay === 'inspector_card' ||
      this.overlay === 'inspector_lane' ||
      this.overlay === 'new_game' ||
      this.overlay === 'auth' ||
      this.overlay === 'friend_detail'
    ) {
      this.inspectorCard = null;
      this.inspectorLaneIdx = null;
      this.selectedFriend = null;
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
    if (this.screen === 'home' && this.homeTab !== 'home') {
      this.homeTab = 'home';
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
    this.toastMessage = null;
    this.overlay = kind;
    this.router.push(kind === 'none' ? 'home' : kind === 'inspector_card' || kind === 'inspector_lane' ? 'inspector' : kind);
    this.render();
  }

  private closeOverlayTo(next: OverlayKind = 'none'): void {
    this.inspectorCard = null;
    this.inspectorLaneIdx = null;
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

  private getValidDropTarget = (clientX: number, clientY: number) => {
    if (this.gameState === null) return null;
    const pods = document.querySelectorAll<HTMLElement>('.lane-row--drop-target[data-lane-index]');
    for (const pod of pods) {
      const r = pod.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        const laneIndex = Number.parseInt(pod.dataset.laneIndex ?? '', 10);
        if (Number.isNaN(laneIndex)) return null;
        const emptySlot = pod.querySelector<HTMLElement>('.lane-slots--self .lane-slot--highlight');
        return {
          laneIndex,
          targetRect: emptySlot?.getBoundingClientRect() ?? null,
        };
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

  private syncSkyPhase(gs: GameState | null): void {
    if (gs === null) {
      this.skyWash.style.setProperty('--sky-phase', 'var(--sky-alba)');
      return;
    }
    const p = gs.totalOre <= 1 ? 0 : (gs.ora - 1) / (gs.totalOre - 1);
    const v =
      p < 0.3
        ? 'var(--sky-alba)'
        : p < 0.65
          ? 'var(--sky-zenit)'
          : p < 0.9
            ? 'var(--sky-tramonto)'
            : 'var(--sky-notte)';
    this.skyWash.style.setProperty('--sky-phase', v);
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
    motionEngine.skipAll();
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
        ? { unlockedRelics: unlocks.unlockedRelics, unlockedJokers: unlocks.unlockedJokers }
        : {}),
      rules: { enableEvents: adv, enableLaws: adv, enableRaddoppio: adv },
    });
    this.knownHandIds.clear();
    this.pendingDealCardIds.clear();
    this.lastHandScrollLeft = 0;
    this.lastRevealedHumanId = null;
    this.tutorialActive = false;
    this.tutorialPassedSchieramento = false;
    this.autoResolveDraftPhase();
    this.matchStartMs = Date.now();
    this.matchCombos.clear();
    this.matchHouses.clear();
    this.matchUsedJolly = false;
    this.matchBetsWon = 0;
    this.matchAllInWin = false;
    this.lastGameOverRewards = null;
    this.toastMessage = null;
    this.screen = 'game';
    this.overlay = 'none';
    this.router.push('game');
    this.resetSelections();
    this.persistMatch();
    this.syncSkyPhase(this.gameState);
    this.render();
    this.scheduleAiIfNeeded();
  }

  /**
   * Fix 1: Replaces manual Draft selection with automatic random dealing from
   * the engine's already-shuffled deck/market, queuing newly dealt viewer cards
   * for staggered spring deal animation.
   */
  private autoResolveDraftPhase(): void {
    if (this.gameState === null || this.tutorialActive) return;
    if (this.gameState.phase !== 'draft') return;

    const viewerId = this.getViewerId(this.gameState);
    const beforeIds = new Set(
      (this.gameState.players.find((p) => p.id === viewerId)?.hand ?? []).map((c) => c.id),
    );

    let safety = 0;
    while (
      this.gameState.phase === 'draft' &&
      this.gameState.draftMarket.length > 0 &&
      safety < 64
    ) {
      safety += 1;
      const topCard = this.gameState.draftMarket[0]!;
      const res = stepGame(this.gameState, {
        type: 'DRAFT_PICK',
        playerId: this.gameState.activePlayerId,
        cardId: topCard.id,
      });
      if (res.error !== undefined) break;
      this.gameState = res.state;
    }

    const afterHand = this.gameState.players.find((p) => p.id === viewerId)?.hand ?? [];
    for (const c of afterHand) {
      if (!beforeIds.has(c.id)) {
        this.pendingDealCardIds.add(c.id);
      }
    }
  }

  /**
   * Fix 1: Prototype spring deal animation (~70ms stagger, flight + rotation + scale).
   */
  private playSpringDealSequence(cardEls: readonly HTMLButtonElement[]): void {
    if (cardEls.length === 0) return;
    if (isReducedMotionActive()) {
      for (const el of cardEls) {
        delete el.dataset.dealing;
        el.style.opacity = '';
        el.style.transform = '';
      }
      return;
    }

    cardEls.forEach((el, idx) => {
      const dir = idx % 2 === 0 ? -1 : 1;
      const startX = dir * 32;
      const startY = -130;
      const startRot = dir * 14;
      el.dataset.dealing = 'true';
      el.style.opacity = '0';
      el.style.transform = `translate3d(${startX}px, ${startY}px, 0) rotate(${startRot}deg) scale(0.68)`;

      window.setTimeout(() => {
        if (!el.isConnected) {
          delete el.dataset.dealing;
          return;
        }
        soundSynth.playDeploy();
        spring(
          (p) => {
            const inv = 1 - p;
            const op = Math.min(1, Math.max(0, p * 2.4));
            el.style.opacity = op.toFixed(3);
            el.style.transform = `translate3d(${(startX * inv).toFixed(1)}px, ${(startY * inv).toFixed(1)}px, 0) rotate(${(startRot * inv).toFixed(2)}deg) scale(${(0.68 + 0.32 * p).toFixed(4)})`;
          },
          0,
          1,
          120,
          14,
          () => {
            delete el.dataset.dealing;
            el.style.opacity = '';
            el.style.transform = '';
          },
        );
      }, idx * 70);
    });
  }

  /**
   * Fix 3: Zero-flicker selection state updater.
   * Updates ONLY classes, aria attributes, guide text, lane drop targets, and
   * dock button states in-place — completely bypassing render() / replaceChildren().
   */
  private updateSelectionUI(): void {
    if (this.gameState === null || this.screen !== 'game') return;
    if (this.tutorialActive) {
      this.render();
      return;
    }
    const gs = this.gameState;
    const viewerId = this.getViewerId(gs);
    const view = toPublicView(gs, viewerId);
    const viewer = view.players.find((p) => p.id === view.viewerId) ?? view.players[0]!;
    const isViewerTurn = !this.isRevealing && view.activePlayerId === viewer.id;

    // 1. Hand cards: classList + aria-selected + spring transform only (no DOM/SVG rebuild)
    const fanEl = this.root.querySelector<HTMLElement>('[data-testid="hand-fan"]');
    syncHandSelectionInPlace(fanEl, {
      selectedCardId: this.selectedCardId,
      dualUseSelectedIds: this.dualUseCardIds,
      dualUseMode: this.dualUseMode,
      interactive: view.phase === 'schieramento' && isViewerTurn,
    });

    // 2. Guide strip text in-place (mutate Text node value directly to avoid even text-node replacement)
    const guideEl = this.root.querySelector<HTMLElement>('[data-testid="guide-message"]');
    if (guideEl !== null) {
      const nextGuide = this.computeGuideMessage(view);
      if (guideEl.firstChild !== null && guideEl.firstChild.nodeType === Node.TEXT_NODE) {
        if (guideEl.firstChild.nodeValue !== nextGuide) {
          guideEl.firstChild.nodeValue = nextGuide;
        }
      } else if (guideEl.textContent !== nextGuide) {
        guideEl.textContent = nextGuide;
      }
    }

    // 3. Lane drop targets & click handlers in-place (zero column/sun rebuild)
    for (const lane of view.lanes) {
      const laneEl = this.root.querySelector<HTMLElement>(`[data-testid="lane-${lane.index}"]`);
      if (laneEl === null) continue;
      const myCards = lane.slotsByPlayer[viewer.id] ?? [];
      const maxSlots = lane.currentLaw === 'strettoia' ? MAX_SLOTS_STRETTOIA : MAX_SLOTS_DEFAULT;
      const canDropOnLane =
        view.phase === 'schieramento' &&
        isViewerTurn &&
        this.selectedCardId !== null &&
        !this.dualUseMode &&
        myCards.length < maxSlots;

      laneEl.classList.toggle('lane-row--drop-target', canDropOnLane);
      if (canDropOnLane) {
        laneEl.onclick = () => {
          if (this.selectedCardId !== null) this.attemptDeploy(this.selectedCardId, lane.index);
        };
      } else if (view.laneCount === 4) {
        laneEl.onclick = () => {
          this.inspectorLaneIdx = lane.index;
          this.inspectorCustodeFocus = false;
          this.openOverlay('inspector_lane');
        };
      } else {
        laneEl.onclick = null;
      }
    }

    // 4. Dock action buttons (Coperta / Scarta +1V) toggled in-place without node creation
    const selCard = view.viewerHand.find((c) => c.id === this.selectedCardId);
    const needsDual = selCard !== undefined && getDeployCost(selCard) > viewer.vex;
    const showDual = needsDual || this.dualUseMode;

    const dualBtn = this.root.querySelector<HTMLButtonElement>('[data-testid="toggle-dual-use-btn"]');
    if (dualBtn !== null) {
      dualBtn.hidden = !showDual;
      dualBtn.classList.toggle('btn--primary', this.dualUseMode);
      dualBtn.classList.toggle('btn--ghost', !this.dualUseMode);
      dualBtn.setAttribute('aria-pressed', this.dualUseMode ? 'true' : 'false');
      const nextDualText =
        this.dualUseCardIds.length > 0 ? `+${this.dualUseCardIds.length}V` : 'Scarta +1V';
      if (dualBtn.firstChild !== null && dualBtn.firstChild.nodeType === Node.TEXT_NODE) {
        if (dualBtn.firstChild.nodeValue !== nextDualText) {
          dualBtn.firstChild.nodeValue = nextDualText;
        }
      } else if (dualBtn.textContent !== nextDualText) {
        dualBtn.textContent = nextDualText;
      }
    }

    const fdBtn = this.root.querySelector<HTMLButtonElement>('[data-testid="toggle-facedown-btn"]');
    if (fdBtn !== null) {
      const canFaceDown =
        !viewer.usedFaceDownThisOra &&
        (selCard === undefined || (selCard.kind !== 'jolly_eco' && selCard.kind !== 'jolly_ladro'));
      fdBtn.hidden = showDual;
      fdBtn.disabled = !canFaceDown;
      fdBtn.classList.toggle('btn--primary', this.faceDownMode);
      fdBtn.classList.toggle('btn--ghost', !this.faceDownMode);
      fdBtn.setAttribute('aria-pressed', this.faceDownMode ? 'true' : 'false');
    }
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
    this.toastMessage = null;
    this.tutorialActive = true;
    this.tutorialPassedSchieramento = false;
    this.gameState = createTutorialGameState();
    this.lastRevealedHumanId = null;
    this.screen = 'game';
    this.overlay = 'none';
    this.router.push('game');
    this.syncSkyPhase(this.gameState);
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
    this.syncSkyPhase(null);
    this.render();
  }

  private attemptDeploy(cardId: string, laneIndex: number): boolean {
    if (this.gameState === null) return false;
    const gs = this.gameState;
    const viewerId = this.getViewerId(gs);
    const view = toPublicView(gs, viewerId);
    const card = view.viewerHand.find((c) => c.id === cardId);
    if (card === undefined) return false;

    if (this.tutorialActive) {
      const step = resolveTutorialStep(
        gs,
        this.selectedCardId,
        this.isRevealing,
        this.tutorialPassedSchieramento,
      );
      if (step.expectedLaneIndex !== undefined && laneIndex !== step.expectedLaneIndex) {
        soundSynth.playTap();
        const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${laneIndex}"]`);
        if (laneEl !== null) horizontalErrorShake(laneEl);
        this.showToast('Posala nella Fascia 1 evidenziata');
        return false;
      }
      if (step.id === 'pass_to_bet') {
        this.showToast('Premi Passa per scommettere');
        return false;
      }
    }

    const viewer = view.players.find((p) => p.id === viewerId)!;
    const cost = getDeployCost(card);
    const needed = Math.max(0, cost - this.dualUseCardIds.length);
    if (viewer.vex < needed) {
      soundSynth.playError();
      haptics.tap();
      const el = this.cardRegistry.get(cardId);
      if (el !== undefined) horizontalErrorShake(el);
      this.showToast(`Servono ${needed} Vex (scarta carte per +1V)`);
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
      if (laneEl !== null) horizontalErrorShake(laneEl);
      this.showToast('Fascia piena o carta non giocabile qui');
      return false;
    }

    const cardEl = this.cardRegistry.get(card.id);
    const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${laneIndex}"]`);
    if (cardEl !== undefined && laneEl !== null) {
      const a = cardEl.getBoundingClientRect();
      const to = laneEl.getBoundingClientRect();
      const clone = cardEl.cloneNode(true) as HTMLElement;
      clone.style.cssText = `position:fixed;left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;margin:0;z-index:85;pointer-events:none;`;
      document.body.append(clone);
      const dx = to.left + to.width / 2 - a.left - a.width / 2;
      const dy = to.bottom - 60 - a.top - a.height / 2;
      spring(
        (p) => {
          clone.style.transform = `translate(${(dx * p).toFixed(1)}px,${(dy * p - Math.sin(Math.min(p, 1) * Math.PI) * 90).toFixed(1)}px) rotate(${((1 - p) * -12).toFixed(1)}deg) scale(${(1 - 0.65 * p).toFixed(3)})`;
        },
        0,
        1,
        110,
        16,
        () => clone.remove(),
      );
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(18);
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
    const prevTurn = this.gameState.ora;
    if (action.type === 'DEPLOY_CARD' && action.playerId === 0) {
      const deployedCard = this.gameState.players[action.playerId]?.hand.find((c) => c.id === action.cardId);
      if (deployedCard !== undefined) {
        if (deployedCard.house !== null) this.matchHouses.add(deployedCard.house);
        if (deployedCard.kind === 'jolly_eco' || deployedCard.kind === 'jolly_ladro') {
          this.matchUsedJolly = true;
        }
      }
    }

    const res = stepGame(this.gameState, action);
    if (res.error !== undefined) {
      soundSynth.playError();
      this.showToast('Mossa non consentita in questo momento');
      return;
    }

    this.gameState = res.state;
    this.autoResolveDraftPhase();
    this.resetSelections();
    this.syncSkyPhase(this.gameState);

    const reveals = res.events
      .filter((e): e is Extract<DomainEvent, { type: 'LANE_REVEALED' }> => e.type === 'LANE_REVEALED')
      .map((e) => e.breakdown);

    const firstHumanId =
      res.state.players.find((p) => p.seatType === 'human')?.id ?? res.state.players[0]!.id;
    for (const bd of reveals) {
      const hs = bd.playerScores.find((ps) => ps.playerId === firstHumanId);
      if (hs !== undefined) {
        for (const c of hs.combos) this.matchCombos.add(c.name);
      }
      if (bd.winnerId === firstHumanId && bd.potAwarded > 0) {
        this.matchBetsWon += 1;
        if (res.state.lanes[bd.laneIndex]?.allInPlayers.includes(firstHumanId)) {
          this.matchAllInWin = true;
        }
      }
    }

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
        const totalPlayedAll =
          this.stats.solitaire.played +
          this.stats['2p'].played +
          this.stats['3p'].played +
          this.stats['4p'].played;
        const durationSec = Math.max(1, Math.round((Date.now() - this.matchStartMs) / 1000));
        const progRes = recordProgressionAfterMatch(
          {
            mode: res.state.mode,
            outcome,
            sigilli: firstHuman.sigilli,
            durationSec,
            betsWonDelta: this.matchBetsWon,
            hadAllInWin: this.matchAllInWin,
            usedJolly: this.matchUsedJolly,
            combosActivated: Array.from(this.matchCombos),
            housesPlayed: Array.from(this.matchHouses),
          },
          totalPlayedAll,
        );
        this.progression = progRes.profile;
        const lvl = computeLevelInfo(this.progression.xp).level;
        this.lastGameOverRewards = {
          xpGained: progRes.xpGained,
          level: lvl,
          newlyUnlockedLabels: progRes.newlyUnlocked.map((a) => a.title),
        };
        if (this.accountSession !== null) {
          this.accountSession = {
            ...this.accountSession,
            xp: this.progression.xp,
            level: lvl,
          };
          void this.syncCloudIfSignedIn();
        }
      }
    } else {
      this.persistMatch();
    }

    // Tutorial: keep guide progression strictly on-rails without blocking
    if (this.tutorialActive && action.type === 'PASS_SCHIERAMENTO') {
      this.tutorialPassedSchieramento = true;
      let tutState = res.state;
      if (tutState.phase === 'schieramento' && tutState.activePlayerId !== 0) {
        const aiPass = stepGame(tutState, {
          type: 'PASS_SCHIERAMENTO',
          playerId: tutState.activePlayerId,
        });
        if (aiPass.error === undefined) tutState = aiPass.state;
      }
      this.gameState = tutState;
      this.resetSelections();
      soundSynth.playCombo(1);
      this.render();
      return;
    }

    if (action.type === 'DRAFT_PICK') {
      soundSynth.playDeploy();
      haptics.tap();
    } else if (action.type === 'BET_OPEN' || action.type === 'BET_CALL' || action.type === 'BET_RAISE') {
      const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${action.laneIndex}"]`);
      const walletEl = document.querySelector<HTMLElement>('[data-testid="player-vex"]');
      const amt = action.type === 'BET_OPEN' ? action.amount : action.type === 'BET_RAISE' ? action.raiseBy : 1;
      playBetChipsArc(this.fxOverlay, walletEl, laneEl, amt);
    } else if (action.type === 'BET_FOLD') {
      soundSynth.playFold();
      haptics.tap();
    }

    // reveals already extracted before progression hook above

    if (reveals.length > 0) {
      this.startReveal(reveals);
    } else {
      this.render();
      if (action.type === 'DEPLOY_CARD') {
        const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${action.laneIndex}"]`);
        const cardEl = this.cardRegistry.get(action.cardId) ?? null;
        const cardHouse = cardEl?.dataset.house as Card['house'] | undefined;
        if (action.faceDown) {
          playFaceDownFlipDeploy(cardEl);
        } else {
          playDeployImpact(this.fxOverlay, laneEl, cardEl, cardHouse ?? null);
        }
      }
      if (res.state.ora > prevTurn && res.state.phase !== 'game_over') {
        playTurnSunArc(this.fxOverlay, res.state.ora, res.state.totalOre);
      }
      if (res.state.phase === 'game_over') {
        playEndGameRain(this.fxOverlay);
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

    const triggerStep = (idx: number) => {
      const bd = this.revealBreakdowns[idx];
      if (bd === undefined) return;
      const laneEl = document.querySelector<HTMLElement>(`[data-testid="lane-${bd.laneIndex}"]`);
      playRevealLaneStep(laneEl);

      const scoreEl = document.querySelector<HTMLElement>(
        `[data-testid="lane-score-${bd.laneIndex}"] .lane-duel__self`,
      );
      const viewerId = this.gameState !== null ? this.getViewerId(this.gameState) : 0;
      const myScore = bd.playerScores.find((ps) => ps.playerId === viewerId);
      if (myScore !== undefined && myScore.combos.length > 0) {
        const label = myScore.combos.map((c) => COMBO_LABELS[c.name]).join(' + ');
        playComboLink(this.fxOverlay, laneEl, scoreEl, label, myScore.totalForce, idx);
      }
      if (bd.winnerId === viewerId) {
        const targetEl = document.querySelector<HTMLElement>('[data-testid="player-sigilli"]');
        playLaneVictory(this.fxOverlay, laneEl, targetEl);
      } else if (bd.winnerId !== null) {
        playLaneDefeat(laneEl);
      }
    };

    triggerStep(0);
    const stepMs = this.settings.reducedMotion ? 90 : 700;
    const advance = (): void => {
      if (!this.isRevealing) return;
      if (this.revealStepIndex + 1 < this.revealBreakdowns.length) {
        this.revealStepIndex += 1;
        this.render();
        triggerStep(this.revealStepIndex);
        this.revealTimerId = window.setTimeout(advance, stepMs);
      } else {
        this.finishReveal();
      }
    };
    this.revealTimerId = window.setTimeout(advance, stepMs);
  }

  private finishReveal(): void {
    if (!this.isRevealing) return;
    motionEngine.skipAll();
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
      playEndGameRain(this.fxOverlay);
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
    if (this.isRevealing) return 'Tocca la plancia per saltare';
    if (view.activePlayerId !== view.viewerId) {
      const name = view.players.find((p) => p.id === view.activePlayerId)?.name ?? 'IA';
      return `Attendi ${name}…`;
    }
    if (this.dualUseMode) return 'Tocca carte da scartare (+1 Vex)';
    if (this.scambioMode) {
      return this.scambioOwn === null ? 'Tocca tua carta scoperta' : 'Tocca carta avversaria';
    }
    if (this.lanternaMode) return 'Tocca carta coperta';
    const sel = view.viewerHand.find((c) => c.id === this.selectedCardId);
    if (sel !== undefined) {
      const viewer = view.players.find((p) => p.id === view.viewerId)!;
      const cost = getDeployCost(sel);
      if (cost > viewer.vex + this.dualUseCardIds.length) {
        return `Servono ${cost} Vex · usa Scarta +1V`;
      }
      if (sel.kind === 'jolly_eco') {
        return 'Jolly Eco · raddoppia la tua combo più alta';
      }
      if (sel.kind === 'jolly_ladro') {
        return 'Jolly Ladro · copia la miglior combo avversaria';
      }
      if (sel.house !== null) {
        return `${HOUSE_LABELS[sel.house]} · ${HOUSE_POWERS[sel.house].full}`;
      }
      return 'Trascina o tocca una fascia';
    }
    if (view.phase === 'schieramento') return 'Scegli una carta o Passa';
    if (view.phase === 'draft') return 'Scegli una carta dal Draft';
    if (view.phase === 'mercato_nero') return 'Compra o Salta';
    if (view.phase === 'scommesse') return 'Apri o rispondi';
    return 'Turno pronto';
  }

  private renderOverlay(view: PublicGameView | null): HTMLElement | null {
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
          this.syncSkyPhase(null);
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
        musicEnabled: this.musicEnabled,
        stats: this.stats,
        accountSummary: this.accountSession?.username ?? 'Ospite',
        onOpenAccount: () => {
          if (this.accountSession === null) {
            this.authOverlayMode = 'login';
            this.overlay = 'auth';
            this.render();
          } else {
            this.clearTimers();
            this.screen = 'home';
            this.homeTab = 'profile';
            this.closeOverlayTo('none');
          }
        },
        onTheme: (id) => {
          this.settings = { ...this.settings, theme: id };
          saveSettings(this.settings);
          this.applyTheme(id);
          this.render();
        },
        onToggleMusic: () => {
          const next = !this.musicEnabled;
          this.musicEnabled = next;
          soundSynth.setMusicEnabled(next);
          saveMusicEnabled(next);
          if (next) soundSynth.playSelect();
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
    if (this.overlay === 'inspector_card' && this.inspectorCard !== null) {
      return renderCardInspectorSheet(this.inspectorCard, () => this.closeOverlayTo('none'));
    }
    if (this.overlay === 'inspector_lane' && this.inspectorLaneIdx !== null && view !== null) {
      const lane = view.lanes[this.inspectorLaneIdx];
      if (lane !== undefined) {
        return renderLaneInspectorSheet(view, lane, this.inspectorCustodeFocus, () =>
          this.closeOverlayTo('none'),
        );
      }
    }
    if (this.overlay === 'auth') {
      return renderAuthSheet({
        initialMode: this.authOverlayMode,
        guestProgression: this.progression,
        settings: this.settings,
        onAuthenticated: (sess) => {
          this.applyAuthenticatedSession(sess, true);
          this.showToast(`Bentornato, ${sess.profile.username}!`);
          void this.refreshFriends(false);
        },
        onClose: () => this.closeOverlayTo('none'),
      });
    }
    if (this.overlay === 'friend_detail' && this.selectedFriend !== null) {
      const targetFriend = this.selectedFriend;
      return renderFriendDetailSheet({
        friend: targetFriend,
        selfName: this.accountSession?.username ?? 'Tu',
        selfStats: this.stats,
        selfLevel: computeLevelInfo(this.progression.xp).level,
        onRemove: () => {
          void backendService.removeFriend(targetFriend.id).then(async () => {
            this.selectedFriend = null;
            this.closeOverlayTo('none');
            this.showToast(`${targetFriend.username} rimosso dagli amici`);
            await this.refreshFriends(false);
          });
        },
        onBlock: () => {
          void backendService.blockUser(targetFriend.id).then(async () => {
            this.selectedFriend = null;
            this.closeOverlayTo('none');
            this.showToast(`${targetFriend.username} bloccato`);
            await this.refreshFriends(false);
          });
        },
        onClose: () => {
          this.selectedFriend = null;
          this.closeOverlayTo('none');
        },
      });
    }
    return null;
  }

  private renderPhaseSheet(gs: GameState, viewerId: number): HTMLElement | null {
    if (this.isRevealing || this.shouldShowCurtain(gs)) return null;
    if (this.tutorialActive && gs.ora > 1) return null;
    const active = gs.players.find((p) => p.id === gs.activePlayerId);
    if (active === undefined || active.seatType !== 'human' || active.id !== viewerId) {
      return null;
    }
    const view = toPublicView(gs, viewerId);

    switch (view.phase) {
      case 'draft':
        return null;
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
          () =>
            this.dispatchAction({
              type: 'BUY_BLACK_MARKET',
              playerId: viewerId,
              cardId: null,
            }),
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
              this.dispatchAction({
                type: 'BET_OPEN',
                playerId: viewerId,
                laneIndex: this.betLaneIndex,
                amount: this.betAllIn ? Math.max(1, active.vex) : (this.betAmount ?? 1),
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

  private renderMatchBoard(gs: GameState, view: PublicGameView): {
    readonly board: HTMLElement;
    readonly newlyAddedHandEls: HTMLButtonElement[];
  } {
    const viewer = view.players.find((p) => p.id === view.viewerId) ?? view.players[0]!;
    const opponents = view.players.filter((p) => p.id !== viewer.id);
    const activePlayer = view.players.find((p) => p.id === view.activePlayerId);
    const isViewerTurn = !this.isRevealing && view.activePlayerId === viewer.id;

    const shell = document.createElement('div');
    shell.className = 'screen game-shell';
    shell.setAttribute('data-testid', 'game-board');

    // Zone 1: Top Bar (48px)
    const topBar = document.createElement('header');
    topBar.className = 'top-bar';
    topBar.setAttribute('data-testid', 'top-bar');
    topBar.setAttribute(
      'data-active-seat',
      this.isRevealing ? 'reveal' : (activePlayer?.seatType ?? 'human'),
    );

    const infoWrap = document.createElement('div');
    infoWrap.className = 'top-bar__info';

    const turnRow = document.createElement('div');
    turnRow.className = 'top-bar__turn';

    const turnPill = document.createElement('span');
    turnPill.className = 'pill pill--accent tabular';
    turnPill.setAttribute('data-testid', 'turn-indicator');
    turnPill.textContent = `Turno ${view.ora}/${view.totalOre}`;

    const phasePill = document.createElement('span');
    phasePill.className = 'pill';
    phasePill.setAttribute('data-testid', 'phase-indicator');
    phasePill.textContent =
      view.phase === 'game_over'
        ? 'Finale'
        : this.isRevealing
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
    turnRow.append(turnPill, phasePill);

    if (view.rules?.enableEvents) {
      const ev = document.createElement('span');
      ev.className = 'pill';
      ev.setAttribute('data-testid', 'event-indicator');
      ev.textContent = EVENT_INFO[view.currentEvent].name;
      turnRow.append(ev);
    }

    const oppWrap = document.createElement('div');
    oppWrap.className = 'top-bar__opponents';
    if (view.mode === 'solitaire') {
      const goalChip = document.createElement('span');
      goalChip.className = 'opp-chip tabular';
      goalChip.textContent = `Obiettivo ${viewer.sigilli}/${view.solitaireGoal}`;
      oppWrap.append(goalChip);
    } else if (opponents.length === 1) {
      const opp = opponents[0]!;
      const chip = document.createElement('span');
      chip.className = `opp-chip tabular${opp.id === view.activePlayerId ? ' opp-chip--active' : ''}`;
      chip.setAttribute('data-testid', `opponent-chip-${opp.id}`);

      const n = document.createElement('span');
      n.className = 'opp-chip__name';
      n.textContent = opp.name;

      const sStat = document.createElement('span');
      sStat.className = 'opp-chip__stat';
      sStat.setAttribute('aria-label', `${opp.sigilli} Sigilli`);
      sStat.append(createUiIconSvg('sigillo', 13), document.createTextNode(String(opp.sigilli)));

      const vStat = document.createElement('span');
      vStat.className = 'opp-chip__stat';
      vStat.setAttribute('aria-label', `${opp.vex} Vex`);
      vStat.append(createUiIconSvg('coin', 13), document.createTextNode(String(opp.vex)));

      chip.append(n, sStat, vStat);
      oppWrap.append(chip);
    } else {
      const activeOpp = opponents.find((o) => o.id === view.activePlayerId);
      const chip = document.createElement('span');
      chip.className = `opp-chip tabular${activeOpp !== undefined ? ' opp-chip--active' : ''}`;
      chip.setAttribute('data-testid', 'opponent-chip-summary');
      chip.append(
        createUiIconSvg('bot', 14),
        document.createTextNode(
          activeOpp !== undefined ? `Turno: ${activeOpp.name}` : `${opponents.length} avversari`,
        ),
      );
      oppWrap.append(chip);
    }

    infoWrap.append(turnRow, oppWrap);

    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'icon-btn';
    pauseBtn.setAttribute('data-testid', 'pause-btn');
    pauseBtn.setAttribute('aria-label', 'Apri menu pausa');
    pauseBtn.append(createUiIconSvg('pause', 20));
    pauseBtn.addEventListener('click', () => {
      this.confirmRestart = false;
      this.openOverlay('pause');
    });

    topBar.append(infoWrap, pauseBtn);
    shell.append(topBar);

    // Zone 2: Horizontal Stacked Lanes Arena
    const arena = document.createElement('main');
    arena.className = 'board-arena';
    arena.setAttribute('data-testid', 'board-arena');
    arena.setAttribute('data-lane-count', String(view.laneCount));
    if (this.isRevealing) {
      arena.addEventListener('click', () => this.finishReveal());
    }

    for (const lane of view.lanes) {
      const revealBd = this.isRevealing
        ? this.revealBreakdowns.slice(0, this.revealStepIndex + 1).find((b) => b.laneIndex === lane.index)
        : undefined;
      const myCards = lane.slotsByPlayer[viewer.id] ?? [];
      const maxSlots = lane.currentLaw === 'strettoia' ? MAX_SLOTS_STRETTOIA : MAX_SLOTS_DEFAULT;
      const canDropOnLane =
        view.phase === 'schieramento' &&
        isViewerTurn &&
        this.selectedCardId !== null &&
        !this.dualUseMode &&
        myCards.length < maxSlots;

      const laneEl = renderHorizontalLaneRow(
        {
          view,
          lane,
          viewerId: viewer.id,
          canDropOnLane,
          ...(revealBd !== undefined ? { revealBd } : {}),
          scambioMode: this.scambioMode,
          scambioOwn: this.scambioOwn,
          lanternaMode: this.lanternaMode,
        },
        {
          getCardNode: this.getCardNode,
          onTapLane: (lIdx) => {
            if (this.selectedCardId !== null) this.attemptDeploy(this.selectedCardId, lIdx);
          },
          onExpand4pLane: (lIdx) => {
            this.inspectorLaneIdx = lIdx;
            this.inspectorCustodeFocus = false;
            this.openOverlay('inspector_lane');
          },
          onTapOwnCardInLane: (lIdx, cardId) => {
            if (!this.scambioMode) return;
            this.scambioOwn = { laneIndex: lIdx, cardId };
            this.render();
          },
          onTapOpponentCardInLane: (lIdx, targetPlayerId, slotIndex, cardId) => {
            if (this.lanternaMode) {
              const actual = gs.lanes[lIdx]?.slotsByPlayer[targetPlayerId]?.[slotIndex]?.card;
              this.dispatchAction({
                type: 'USE_LANTERNA',
                playerId: viewer.id,
                laneIndex: lIdx,
                targetPlayerId,
                targetSlotIndex: slotIndex,
              });
              if (actual !== undefined) this.showToast(`Lanterna: ${actual.value} ${actual.house ?? ''}`);
              return;
            }
            if (this.scambioMode && this.scambioOwn !== null && cardId !== null) {
              this.dispatchAction({
                type: 'USE_SCAMBIO',
                playerId: viewer.id,
                laneIndex: lIdx,
                ownCardId: this.scambioOwn.cardId,
                targetPlayerId,
                targetCardId: cardId,
              });
            }
          },
          onLongPressExplainLane: (lIdx, isCustodeFocus) => {
            this.inspectorLaneIdx = lIdx;
            this.inspectorCustodeFocus = isCustodeFocus;
            this.openOverlay('inspector_lane');
          },
        },
      );
      arena.append(laneEl);
    }
    shell.append(arena);

    // Zone 3: Guide Strip (24px)
    const guide = document.createElement('div');
    guide.className = 'guide-strip';
    const guideText = document.createElement('p');
    guideText.className = 'guide-strip__text';
    guideText.setAttribute('data-testid', 'guide-message');
    guideText.textContent = this.computeGuideMessage(view);
    guide.append(guideText);
    shell.append(guide);

    // Zone 4 & 5: Bottom Hand Fan (108px+) & Wallet/Actions Bar (56px)
    const dock = document.createElement('section');
    dock.className = 'hand-dock';
    dock.setAttribute('data-testid', 'hand-dock');

    const vh = typeof window !== 'undefined' ? window.innerHeight || 640 : 640;
    const vw = typeof window !== 'undefined' ? window.innerWidth || 360 : 360;
    const cardW = vh >= 880 ? 76 : vh >= 760 ? 72 : 64;
    const cardH = vh >= 880 ? 108 : vh >= 760 ? 102 : 92;
    const fanWidth = Math.min(480, vw) - 34;

    const fan = renderHandFan({
      cards: view.viewerHand,
      selectedCardId: this.selectedCardId,
      dualUseSelectedIds: this.dualUseCardIds,
      dualUseMode: this.dualUseMode,
      interactive: view.phase === 'schieramento' && isViewerTurn,
      containerWidth: fanWidth,
      cardW,
      cardH,
      callbacks: {
        getCardNode: this.getCardNode,
        onSelectCard: (cardId) => {
          soundSynth.playSelect();
          haptics.tap();
          if (this.dualUseMode) {
            if (cardId === this.selectedCardId) return;
            this.dualUseCardIds = this.dualUseCardIds.includes(cardId)
              ? this.dualUseCardIds.filter((x) => x !== cardId)
              : [...this.dualUseCardIds, cardId];
            this.updateSelectionUI();
            return;
          }
          if (this.tutorialActive) {
            const step = resolveTutorialStep(
              gs,
              this.selectedCardId,
              this.isRevealing,
              this.tutorialPassedSchieramento,
            );
            if (step.expectedCardId !== undefined && cardId !== step.expectedCardId) {
              soundSynth.playTap();
              this.showToast('Segui la carta evidenziata');
              return;
            }
            if (step.id === 'pass_to_bet') {
              soundSynth.playTap();
              this.showToast('Premi Passa per scommettere');
              return;
            }
          }
          const wasSelected = this.selectedCardId === cardId;
          this.selectedCardId = wasSelected ? null : cardId;
          const cardObj = view.viewerHand.find((h) => h.id === cardId);
          if (cardObj !== undefined && (cardObj.kind === 'jolly_eco' || cardObj.kind === 'jolly_ladro')) {
            this.faceDownMode = false;
          }
          this.updateSelectionUI();
        },
        onAttachGestures: (btn, card, allowDrag) => {
          attachCardGestures(btn, card, allowDrag, {
            getValidDropTarget: this.getValidDropTarget,
            onDropOnLane: (cId, laneIdx) => this.attemptDeploy(cId, laneIdx),
            onLongPressInspect: (c) => {
              this.inspectorCard = c;
              this.openOverlay('inspector_card');
            },
          });
        },
      },
    });
    dock.append(fan);

    const footer = document.createElement('div');
    footer.className = 'dock-footer';

    const wallet = document.createElement('div');
    wallet.className = 'dock-wallet tabular';
    wallet.setAttribute('data-testid', 'player-wallet');

    const vexBadge = document.createElement('span');
    vexBadge.className = 'wallet-badge';
    vexBadge.setAttribute('data-testid', 'player-vex');
    vexBadge.setAttribute('aria-label', `${viewer.vex} fiche Vex`);
    vexBadge.append(createPokerChipStack(viewer.vex, 28), document.createTextNode(String(viewer.vex)));

    const sigBadge = document.createElement('span');
    sigBadge.className = 'wallet-badge wallet-badge--score';
    sigBadge.setAttribute('data-testid', 'player-sigilli');
    sigBadge.setAttribute('aria-label', `${viewer.sigilli} Sigilli`);
    sigBadge.append(createUiIconSvg('sigillo', 20), document.createTextNode(String(viewer.sigilli)));
    wallet.append(vexBadge, sigBadge);

    const actions = document.createElement('div');
    actions.className = 'dock-actions';

    if (this.isRevealing) {
      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'btn btn--primary';
      skipBtn.setAttribute('data-testid', 'primary-cta-btn');
      skipBtn.textContent = 'Avanti';
      skipBtn.addEventListener('click', () => this.finishReveal());
      actions.append(skipBtn);
    } else if (view.phase === 'schieramento' && isViewerTurn) {
      const selCard = view.viewerHand.find((c) => c.id === this.selectedCardId);
      const needsDual = selCard !== undefined && getDeployCost(selCard) > viewer.vex;
      const showDual = needsDual || this.dualUseMode;

      const dualBtn = document.createElement('button');
      dualBtn.type = 'button';
      dualBtn.className = `btn${this.dualUseMode ? ' btn--primary' : ' btn--ghost'}`;
      dualBtn.setAttribute('data-testid', 'toggle-dual-use-btn');
      dualBtn.setAttribute('aria-pressed', this.dualUseMode ? 'true' : 'false');
      dualBtn.hidden = !showDual;
      dualBtn.textContent =
        this.dualUseCardIds.length > 0 ? `+${this.dualUseCardIds.length}V` : 'Scarta +1V';
      dualBtn.addEventListener('click', () => {
        soundSynth.playTap();
        this.dualUseMode = !this.dualUseMode;
        this.updateSelectionUI();
      });
      actions.append(dualBtn);

      const canFaceDown =
        !viewer.usedFaceDownThisOra &&
        (selCard === undefined || (selCard.kind !== 'jolly_eco' && selCard.kind !== 'jolly_ladro'));
      const fdBtn = document.createElement('button');
      fdBtn.type = 'button';
      fdBtn.className = `btn${this.faceDownMode ? ' btn--primary' : ' btn--ghost'}`;
      fdBtn.setAttribute('data-testid', 'toggle-facedown-btn');
      fdBtn.setAttribute('aria-pressed', this.faceDownMode ? 'true' : 'false');
      fdBtn.hidden = showDual;
      fdBtn.disabled = !canFaceDown;
      fdBtn.append(createUiIconSvg('eye', 18), document.createTextNode('Coperta'));
      fdBtn.addEventListener('click', () => {
        soundSynth.playTap();
        this.faceDownMode = !this.faceDownMode;
        this.updateSelectionUI();
      });
      actions.append(fdBtn);

      const passBtn = document.createElement('button');
      passBtn.type = 'button';
      passBtn.className = 'btn btn--ghost';
      passBtn.setAttribute('data-testid', 'secondary-cta-btn');
      passBtn.textContent = 'Passa';
      passBtn.addEventListener('click', () => {
        soundSynth.playTap();
        this.dispatchAction({ type: 'PASS_SCHIERAMENTO', playerId: viewer.id });
      });
      actions.append(passBtn);
    } else if (!isViewerTurn && view.phase !== 'game_over') {
      const waitEl = document.createElement('span');
      waitEl.className = 'pill';
      waitEl.textContent = `Turno di ${activePlayer?.name ?? 'IA'}…`;
      actions.append(waitEl);
    }

    footer.append(wallet, actions);
    dock.append(footer);
    shell.append(dock);

    const nextIds = new Set(view.viewerHand.map((c) => c.id));
    const newlyAddedHandEls = view.viewerHand
      .filter((c) => !this.knownHandIds.has(c.id))
      .map((c) => this.cardRegistry.get(c.id))
      .filter((el): el is HTMLButtonElement => el !== undefined);
    this.knownHandIds = nextIds;

    return { board: shell, newlyAddedHandEls };
  }

  public render(): void {
    const prevFan = this.root.querySelector<HTMLElement>('[data-testid="hand-fan"]');
    if (prevFan !== null) {
      this.lastHandScrollLeft = prevFan.scrollLeft;
    }
    const prevRects = captureRects(this.cardRegistry);
    this.root.replaceChildren();

    let newlyAddedHandEls: HTMLButtonElement[] = [];
    let currentView: PublicGameView | null = null;
    let boardObstructed = false;

    if (this.screen === 'home' && loadSessionMode() === null && !this.tutorialActive) {
      const wel = renderWelcomeScreen({
        onLogin: () => {
          this.authOverlayMode = 'login';
          this.openOverlay('auth');
        },
        onSignup: () => {
          this.authOverlayMode = 'signup';
          this.openOverlay('auth');
        },
        onGoogle: () => {
          void backendService.signInWithGoogle().catch((err) => {
            this.showToast(
              err instanceof BackendError ? err.message : 'Accesso Google non configurato.',
            );
          });
        },
        onGuest: () => {
          soundSynth.playSelect();
          saveSessionMode('guest');
          this.render();
          playScreenTransition(this.root.querySelector<HTMLElement>('[data-testid="home-screen"]'));
        },
        onOpenSettings: () => this.openOverlay('settings'),
      });
      this.root.append(wel);
    } else if (this.screen === 'home' || this.gameState === null) {
      const saved = loadSavedMatch();
      const pendingIn = this.friendSnapshot.requests.filter((r) => r.direction === 'incoming').length;
      this.root.append(
        renderHomeScreen({
          activeTab: this.homeTab,
          displayName: this.accountSession?.username ?? 'Ospite',
          avatar: this.accountSession?.avatar ?? DEFAULT_AVATAR,
          pendingRequestsCount: pendingIn,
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
              this.autoResolveDraftPhase();
              this.screen = 'game';
              this.overlay = 'none';
              this.router.push('game');
              this.syncSkyPhase(this.gameState);
              this.render();
              this.scheduleAiIfNeeded();
            }
          },
          onOpenNewGame: () => this.openOverlay('new_game'),
          onOpenTutorial: () => this.startPlayableTutorial(),
          onOpenSettings: () => this.openOverlay('settings'),
          onSelectTab: (tab) => {
            soundSynth.playTap();
            this.toastMessage = null;
            this.homeTab = tab;
            this.render();
            playScreenTransition(this.root.querySelector<HTMLElement>('.home-hero'));
            if (tab === 'friends' && this.accountSession !== null) {
              void this.refreshFriends(true);
            }
          },
          renderProfileBody: () =>
            renderProfileTabBody({
              account: this.accountSession,
              progression: this.progression,
              stats: this.stats,
              unlocks: loadSolitaireUnlocks(),
              editMode: this.profileEditMode,
              deleteStepConfirm: this.deleteConfirmMode,
              onOpenSignup: () => {
                this.authOverlayMode = 'signup';
                this.openOverlay('auth');
              },
              onOpenLogin: () => {
                this.authOverlayMode = 'login';
                this.openOverlay('auth');
              },
              onToggleEdit: () => {
                this.profileEditMode = !this.profileEditMode;
                this.render();
              },
              onSaveProfile: (patch) => {
                void backendService
                  .updateProfile(patch)
                  .then((updated) => {
                    this.accountSession = updated;
                    if (patch.username !== undefined) this.profileEditMode = false;
                    this.showToast('Profilo aggiornato');
                    this.render();
                  })
                  .catch((err) => {
                    this.showToast(err instanceof BackendError ? err.message : 'Errore profilo');
                  });
              },
              onCopyFriendCode: (code) => {
                if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined) {
                  void navigator.clipboard.writeText(code).catch(() => undefined);
                }
                this.showToast(`Codice copiato: ${code}`);
              },
              onLogout: () => {
                void backendService.signOut().then(() => {
                  this.accountSession = null;
                  this.friendSnapshot = { friends: [], requests: [] };
                  saveSessionMode(null);
                  this.homeTab = 'home';
                  this.render();
                  this.showToast('Disconnesso');
                });
              },
              onRequestDeleteAccount: () => {
                this.deleteConfirmMode = true;
                this.render();
              },
              onCancelDeleteAccount: () => {
                this.deleteConfirmMode = false;
                this.render();
              },
              onConfirmDeleteAccount: () => {
                void backendService
                  .deleteAccount()
                  .then(() => {
                    this.accountSession = null;
                    this.friendSnapshot = { friends: [], requests: [] };
                    this.progression = EMPTY_PROGRESSION;
                    this.stats = resetStats();
                    saveProgression(EMPTY_PROGRESSION);
                    clearActiveMatch();
                    saveSessionMode(null);
                    this.homeTab = 'home';
                    this.deleteConfirmMode = false;
                    this.render();
                    this.showToast('Account eliminato definitivamente');
                  })
                  .catch((err) => {
                    this.showToast(
                      err instanceof BackendError ? err.message : 'Impossibile eliminare account',
                    );
                  });
              },
            }),
          renderFriendsBody: () =>
            renderFriendsTabBody({
              account: this.accountSession,
              selfWins:
                this.stats.solitaire.won +
                this.stats['2p'].won +
                this.stats['3p'].won +
                this.stats['4p'].won,
              snapshot: this.friendSnapshot,
              loading: this.friendsLoading,
              errorMessage: this.friendsError,
              sortBy: this.leaderboardSort,
              onOpenAuth: (m) => {
                this.authOverlayMode = m;
                this.openOverlay('auth');
              },
              onRetry: () => {
                void this.refreshFriends(true);
              },
              onSendRequest: (q) => {
                void backendService
                  .sendFriendRequest(q)
                  .then(async () => {
                    this.showToast('Richiesta inviata!');
                    await this.refreshFriends(false);
                  })
                  .catch((err) => {
                    this.showToast(
                      err instanceof BackendError ? err.message : 'Richiesta non riuscita',
                    );
                  });
              },
              onRespondRequest: (id, dec) => {
                void backendService
                  .respondFriendRequest(id, dec)
                  .then(async () => {
                    this.showToast(
                      dec === 'accepted'
                        ? 'Amicizia stretta!'
                        : dec === 'declined'
                          ? 'Richiesta rifiutata'
                          : 'Richiesta annullata',
                    );
                    await this.refreshFriends(false);
                  })
                  .catch((err) => {
                    this.showToast(
                      err instanceof BackendError ? err.message : 'Operazione non riuscita',
                    );
                  });
              },
              onSelectFriend: (fr) => {
                this.selectedFriend = fr;
                this.openOverlay('friend_detail');
              },
              onChangeSort: (s) => {
                this.leaderboardSort = s;
                this.render();
              },
            }),
        }),
      );
    } else {
      const gs = this.gameState;
      const viewerId = this.getViewerId(gs);
      currentView = toPublicView(gs, viewerId);

      const res = this.renderMatchBoard(gs, currentView);
      newlyAddedHandEls = res.newlyAddedHandEls;

      if (this.isRevealing) {
        const vig = document.createElement('div');
        vig.className = 'reveal-vignette';
        this.root.append(vig);
      }
      this.root.append(res.board);

      if (this.shouldShowCurtain(gs)) {
        boardObstructed = true;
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
        boardObstructed = true;
        this.root.append(
          renderGameOverSheet(
            currentView,
            () => this.startNewMatch(this.lastSetup),
            () => {
              this.clearTimers();
              this.router.clearAllSilently();
              this.screen = 'home';
              this.overlay = 'none';
              this.syncSkyPhase(null);
              this.render();
            },
            this.lastGameOverRewards,
          ),
        );
      } else {
        const phaseSheet = this.renderPhaseSheet(gs, viewerId);
        if (phaseSheet !== null) {
          boardObstructed = true;
          this.root.append(phaseSheet);
        }
      }

      if (this.tutorialActive) {
        const tStep = resolveTutorialStep(
          gs,
          this.selectedCardId,
          this.isRevealing,
          this.tutorialPassedSchieramento,
        );
        this.root.append(renderSpotlightOverlay(tStep, () => this.exitTutorial()));
      }
    }

    const overlayEl = this.renderOverlay(currentView);
    if (overlayEl !== null) {
      boardObstructed = true;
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
      banner.style.bottom = 'var(--space-4)';
      banner.setAttribute('data-testid', 'update-banner');
      const txt = document.createElement('span');
      txt.textContent = 'Aggiornamento pronto ';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill pill--accent';
      btn.style.cursor = 'pointer';
      btn.textContent = 'Ricarica';
      btn.addEventListener('click', () => this.updateReadyHandler?.());
      banner.append(txt, btn);
      this.root.append(banner);
    }

    if (this.showSplash) {
      this.root.append(
        renderSplashOverlay(() => {
          this.showSplash = false;
          this.render();
          playScreenTransition(this.root.querySelector<HTMLElement>('.screen'));
        }),
      );
    }

    const mountedFan = this.root.querySelector<HTMLElement>('[data-testid="hand-fan"]');
    if (mountedFan !== null && this.lastHandScrollLeft > 0) {
      mountedFan.scrollLeft = this.lastHandScrollLeft;
    }

    animateFlip(this.cardRegistry, prevRects, 'soft');

    if (
      this.screen === 'game' &&
      !this.tutorialActive &&
      !this.isRevealing &&
      !boardObstructed &&
      currentView !== null
    ) {
      const dealEls: HTMLButtonElement[] = [];
      const seen = new Set<string>();
      for (const c of currentView.viewerHand) {
        if (this.pendingDealCardIds.has(c.id)) {
          const el = this.cardRegistry.get(c.id);
          if (el !== undefined) {
            dealEls.push(el);
            seen.add(c.id);
          }
        }
      }
      for (const el of newlyAddedHandEls) {
        const cid = el.dataset.cardId;
        if (cid !== undefined && !seen.has(cid)) {
          dealEls.push(el);
          seen.add(cid);
        }
      }
      if (dealEls.length > 0) {
        for (const cid of seen) this.pendingDealCardIds.delete(cid);
        this.playSpringDealSequence(dealEls);
      }
    }
  }
}
