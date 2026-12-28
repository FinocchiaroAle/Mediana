import type { Card, House, PublicGameView, PublicLaneView } from '../engine/types.ts';
import {
  playBetChipsArc,
  playCardSelect,
  playComboLink,
  playDealSequence,
  playDeployImpact,
  playEndGameRain,
  playFaceDownFlipDeploy,
  playLaneDefeat,
  playLaneVictory,
  playRevealLaneStep,
  playTurnSunArc,
} from '../motion/choreographies.ts';
import { attachCardGestures } from '../motion/gestureDrag.ts';
import { motionEngine } from '../motion/motionEngine.ts';
import { createCardElement } from '../ui/cardComponent.ts';
import { createPokerChipStack, createPokerChipSvg } from '../ui/chips.ts';
import { renderHandFan } from '../ui/handFan.ts';
import { HOUSE_LABELS, THEMES, type ThemeId } from '../ui/i18n.ts';
import { createHouseGlyphSvg, createUiIconSvg, type UiIconName } from '../ui/icons.ts';
import { renderHorizontalLaneRow } from '../ui/laneRow.ts';

type CardVariantMode = 'hand' | 'lane' | 'inspect' | 'back' | 'disabled' | 'selected';
type LaneMockState =
  | 'empty'
  | 'leading'
  | 'trailing'
  | 'tie'
  | 'pot'
  | 'drop'
  | 'victory'
  | 'defeat'
  | 'solitaire'
  | '4p';

const ALL_HOUSES: readonly House[] = ['alba', 'zenit', 'tramonto', 'notte'];

const ALL_UI_ICONS: readonly UiIconName[] = [
  'play',
  'pause',
  'settings',
  'book',
  'back',
  'close',
  'check',
  'sigillo',
  'cards',
  'bot',
  'user',
  'sound',
  'vibrate',
  'motion',
  'eye',
  'swap',
  'restart',
  'home',
  'sparkles',
  'expand',
  'sun',
  'bag',
  'info',
];

function makeMockCard(house: House, value: number): Card {
  return {
    id: `lab-${house}-${value}`,
    kind: value > 10 ? 'black_market' : 'standard',
    house,
    value,
    marketCost: value === 11 ? 6 : value === 12 ? 8 : 0,
  };
}

function makeSampleHand(count: number): Card[] {
  const sample: Card[] = [
    makeMockCard('alba', 2),
    makeMockCard('zenit', 5),
    makeMockCard('tramonto', 8),
    makeMockCard('notte', 10),
    makeMockCard('alba', 11),
    { id: 'lab-eco', kind: 'jolly_eco', house: null, value: 0, marketCost: 7 },
    makeMockCard('zenit', 12),
    { id: 'lab-ladro', kind: 'jolly_ladro', house: null, value: 0, marketCost: 8 },
  ];
  return sample.slice(0, Math.max(1, Math.min(8, count)));
}

function buildMockLaneAndView(mode: LaneMockState): {
  view: PublicGameView;
  lane: PublicLaneView;
  forced?: 'win' | 'loss' | 'tie';
  canDrop?: boolean;
} {
  const cSelf1 = makeMockCard('alba', 7);
  const cSelf2 = makeMockCard('alba', 7);
  const cOpp1 = makeMockCard('notte', 9);
  const cOpp2 = makeMockCard('zenit', 4);

  const isSolitaire = mode === 'solitaire';
  const is4p = mode === '4p';

  const pubCard = (card: Card, ownerId: number) => ({
    card,
    ownerId,
    faceDown: false as const,
    peekedByViewer: false as const,
  });

  const lane: PublicLaneView = {
    index: 0,
    currentLaw: mode === 'drop' ? 'umili' : 'quiete',
    nextLaw: 'risonanza',
    slotsByPlayer:
      mode === 'empty' || mode === 'drop'
        ? { 0: [], 1: [] }
        : mode === 'leading' || mode === 'victory'
          ? {
              0: [pubCard(cSelf1, 0), pubCard(cSelf2, 0)],
              1: [pubCard(cOpp2, 1)],
            }
          : mode === 'trailing' || mode === 'defeat'
            ? {
                0: [pubCard(cOpp2, 0)],
                1: [pubCard(cOpp1, 1), pubCard(makeMockCard('notte', 8), 1)],
              }
            : mode === 'solitaire'
              ? {
                  0: [pubCard(cSelf1, 0)],
                }
              : is4p
                ? {
                    0: [pubCard(cSelf1, 0)],
                    1: [pubCard(cOpp2, 1)],
                    2: [pubCard(cOpp1, 2)],
                    3: [],
                  }
                : {
                    0: [pubCard(makeMockCard('tramonto', 5), 0)],
                    1: [pubCard(makeMockCard('zenit', 5), 1)],
                  },
    betsByPlayer: mode === 'pot' || mode === 'victory' ? { 0: 5, 1: 5 } : {},
    foldedPlayers: [],
    allInPlayers: [],
    raiseCount: 0,
    bettingClosed: false,
    raddoppio: null,
    custodeTarget: isSolitaire ? 9 : undefined,
  };

  const basePlayers = isSolitaire
    ? [{ id: 0, name: 'Tu', seatType: 'human' as const, vex: 10, sigilli: 2, handCount: 4, relics: [], usedFaceDownThisOra: false, usedScambioThisOra: false, usedLanternaThisOra: false, passedSchieramento: false }]
    : is4p
      ? [
          { id: 0, name: 'Tu', seatType: 'human' as const, vex: 10, sigilli: 2, handCount: 4, relics: [], usedFaceDownThisOra: false, usedScambioThisOra: false, usedLanternaThisOra: false, passedSchieramento: false },
          { id: 1, name: 'IA 1', seatType: 'ai' as const, aiTier: 'novizio' as const, vex: 8, sigilli: 1, handCount: 3, relics: [], usedFaceDownThisOra: false, usedScambioThisOra: false, usedLanternaThisOra: false, passedSchieramento: false },
          { id: 2, name: 'IA 2', seatType: 'ai' as const, aiTier: 'stratega' as const, vex: 12, sigilli: 3, handCount: 4, relics: [], usedFaceDownThisOra: false, usedScambioThisOra: false, usedLanternaThisOra: false, passedSchieramento: false },
          { id: 3, name: 'IA 3', seatType: 'ai' as const, aiTier: 'novizio' as const, vex: 7, sigilli: 0, handCount: 2, relics: [], usedFaceDownThisOra: false, usedScambioThisOra: false, usedLanternaThisOra: false, passedSchieramento: false },
        ]
      : [
          { id: 0, name: 'Tu', seatType: 'human' as const, vex: 10, sigilli: 2, handCount: 4, relics: [], usedFaceDownThisOra: false, usedScambioThisOra: false, usedLanternaThisOra: false, passedSchieramento: false },
          { id: 1, name: 'IA 1', seatType: 'ai' as const, aiTier: 'novizio' as const, vex: 9, sigilli: 1, handCount: 3, relics: [], usedFaceDownThisOra: false, usedScambioThisOra: false, usedLanternaThisOra: false, passedSchieramento: false },
        ];

  const view: PublicGameView = {
    mode: isSolitaire ? 'solitaire' : is4p ? '4p' : '2p',
    duration: 'short',
    ora: 2,
    totalOre: 4,
    phase: 'schieramento',
    firstPlayerId: 0,
    activePlayerId: 0,
    viewerId: 0,
    laneCount: is4p ? 4 : 3,
    solitaireGoal: 8,
    currentEvent: 'calma',
    nextEvent: 'calma',
    zenitOroLane: null,
    nextZenitOroLane: null,
    deckCount: 24,
    discardPile: [],
    blackMarketDeckCount: 9,
    blackMarketDiscard: [],
    custodeBagCount: 6,
    players: basePlayers,
    viewerHand: [],
    lanes: [lane],
    draftMarket: [],
    blackMarketOffers: [],
    relicOffers: [],
    contestedLaneIndex: null,
    bettingSubPhase: 'outer',
    pendingRaddoppio: null,
    winnerIds: null,
    isDraw: false,
    legalActions: [],
    rules: { enableEvents: false, enableLaws: mode === 'drop', enableRaddoppio: false },
  };

  return {
    view,
    lane,
    forced: mode === 'victory' ? 'win' : mode === 'defeat' ? 'loss' : undefined,
    canDrop: mode === 'drop',
  };
}

export function mountLabPage(root: HTMLElement): void {
  document.documentElement.classList.add('is-lab-mode');
  document.body.classList.add('is-lab-mode');

  const grain = document.createElement('div');
  grain.className = 'table-grain';
  const skyWash = document.createElement('div');
  skyWash.className = 'sky-wash';
  const fxOverlay = document.createElement('div');
  fxOverlay.id = 'fx-overlay';
  document.body.append(grain, skyWash, fxOverlay);

  let activeTheme: ThemeId = 'biscotto';
  let cardVariant: CardVariantMode = 'hand';
  let handCount = 5;
  let selectedHandCardId: string | null = null;
  let laneState: LaneMockState = 'leading';
  let reducedMotion = false;
  let turnDemo = 1;
  const cardNodes = new Map<string, HTMLButtonElement>();
  const getNode = (c: Card) => {
    let n = cardNodes.get(c.id);
    if (!n) {
      n = document.createElement('button');
      n.type = 'button';
      cardNodes.set(c.id, n);
    }
    return n;
  };

  const applyTheme = (id: ThemeId) => {
    activeTheme = id;
    document.documentElement.setAttribute('data-theme', id);
    const meta = THEMES.find((t) => t.id === id) ?? THEMES[0]!;
    const el = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (el) el.content = meta.themeColor;
  };
  applyTheme('biscotto');

  const render = () => {
    root.replaceChildren();

    const shell = document.createElement('div');
    shell.className = 'lab-shell';
    shell.setAttribute('data-testid', 'lab-page');

    // Sticky Header
    const hdr = document.createElement('header');
    hdr.className = 'lab-header';
    const hdrTop = document.createElement('div');
    hdrTop.className = 'lab-header__top';

    const title = document.createElement('h1');
    title.className = 'lab-title';
    title.textContent = 'Laboratorio';

    const backHomeBtn = document.createElement('button');
    backHomeBtn.type = 'button';
    backHomeBtn.className = 'btn btn--primary';
    backHomeBtn.setAttribute('data-testid', 'lab-open-match-btn');
    backHomeBtn.append(createUiIconSvg('home', 18), document.createTextNode('Apri Partita'));
    backHomeBtn.addEventListener('click', () => {
      window.location.href = '../';
    });
    hdrTop.append(title, backHomeBtn);

    const themeRow = document.createElement('div');
    themeRow.className = 'lab-theme-row';
    for (const t of THEMES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn${activeTheme === t.id ? ' btn--primary' : ' btn--ghost'}`;
      b.setAttribute('data-testid', `lab-theme-${t.id}`);
      b.textContent = t.name;
      b.addEventListener('click', () => {
        applyTheme(t.id);
        render();
      });
      themeRow.append(b);
    }
    hdr.append(hdrTop, themeRow);
    shell.append(hdr);

    // Section 1: Cards Gallery + All 6 Variants
    const sCards = document.createElement('section');
    sCards.className = 'lab-section';
    const sCardsTitle = document.createElement('h2');
    sCardsTitle.className = 'lab-section__title';
    sCardsTitle.textContent = '1. Carte collezionabili & 6 varianti';

    const varRow = document.createElement('div');
    varRow.className = 'lab-row-wrap';
    const variants: readonly { readonly id: CardVariantMode; readonly label: string }[] = [
      { id: 'hand', label: 'In mano' },
      { id: 'lane', label: 'In fascia' },
      { id: 'inspect', label: 'Ingrandita' },
      { id: 'back', label: 'Coperta' },
      { id: 'disabled', label: 'Disabilitata' },
      { id: 'selected', label: 'Selezionata' },
    ];
    for (const v of variants) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn${cardVariant === v.id ? ' btn--primary' : ' btn--ghost'}`;
      b.setAttribute('data-testid', `lab-variant-${v.id}`);
      b.textContent = v.label;
      b.addEventListener('click', () => {
        cardVariant = v.id;
        render();
      });
      varRow.append(b);
    }
    sCards.append(sCardsTitle, varRow);

    const cardSize =
      cardVariant === 'lane' ? 'lane' : cardVariant === 'inspect' ? 'inspect' : 'hand';

    // House 1..10 rows + Black Market 11/12 & Jolly Eco/Ladro & Sundial back
    for (const h of ALL_HOUSES) {
      const block = document.createElement('div');
      block.className = 'lab-house-block';
      const lbl = document.createElement('p');
      lbl.className = 'section-label';
      lbl.textContent = `${HOUSE_LABELS[h]} (1–12)`;
      const grid = document.createElement('div');
      grid.className = 'lab-card-grid';
      for (let val = 1; val <= 12; val++) {
        grid.append(
          createCardElement({
            card: cardVariant === 'back' ? null : makeMockCard(h, val),
            size: cardSize,
            interactive: cardVariant !== 'disabled',
            dimmed: cardVariant === 'disabled',
            selected: cardVariant === 'selected',
          }),
        );
      }
      block.append(lbl, grid);
      sCards.append(block);
    }

    const specBlock = document.createElement('div');
    specBlock.className = 'lab-house-block';
    const specLbl = document.createElement('p');
    specLbl.className = 'section-label';
    specLbl.textContent = 'Jolly olografici (muovi sopra) & Dorso Meridiana';
    const specGrid = document.createElement('div');
    specGrid.className = 'lab-card-grid';
    const eco = createCardElement({
      card: { id: 'spec-eco', kind: 'jolly_eco', house: null, value: 0, marketCost: 7 },
      size: cardSize,
      interactive: true,
    });
    const ladro = createCardElement({
      card: { id: 'spec-ladro', kind: 'jolly_ladro', house: null, value: 0, marketCost: 8 },
      size: cardSize,
      interactive: true,
    });
    [eco, ladro].forEach((el) => {
      el.addEventListener('pointermove', (ev) => {
        const r = el.getBoundingClientRect();
        const px = ((ev.clientX - r.left) / Math.max(1, r.width)) * 100;
        const py = ((ev.clientY - r.top) / Math.max(1, r.height)) * 100;
        el.style.setProperty('--holo-x', `${px.toFixed(0)}%`);
        el.style.setProperty('--holo-y', `${py.toFixed(0)}%`);
      });
    });
    const backDemo = createCardElement({ card: null, size: cardSize, interactive: false });
    specGrid.append(eco, ladro, backDemo);
    specBlock.append(specLbl, specGrid);
    sCards.append(specBlock);
    shell.append(sCards);

    // Section 2: Poker Chips (>= 28px)
    const sChips = document.createElement('section');
    sChips.className = 'lab-section';
    const sChipsTitle = document.createElement('h2');
    sChipsTitle.className = 'lab-section__title';
    sChipsTitle.textContent = '2. Fiche Vex SVG (min 28 px)';
    const chipRow = document.createElement('div');
    chipRow.className = 'lab-row-wrap';
    ([1, 5, 10] as const).forEach((den) => {
      const box = document.createElement('div');
      box.className = 'lab-chip-item';
      box.append(createPokerChipSvg(den, 32), document.createTextNode(`Vex ${den}`));
      chipRow.append(box);
    });
    ([3, 8, 17, 26] as const).forEach((amt) => {
      const box = document.createElement('div');
      box.className = 'lab-chip-item tabular';
      box.append(createPokerChipStack(amt, 28), document.createTextNode(`Pila ${amt}V`));
      chipRow.append(box);
    });
    sChips.append(sChipsTitle, chipRow);
    shell.append(sChips);

    // Section 3: Buttons & Uniform Stroke Icons
    const sCtrls = document.createElement('section');
    sCtrls.className = 'lab-section';
    const sCtrlsTitle = document.createElement('h2');
    sCtrlsTitle.className = 'lab-section__title';
    sCtrlsTitle.textContent = '3. Tasti a pillola (>= 48 px) & Famiglia icone';
    const btnRow = document.createElement('div');
    btnRow.className = 'lab-row-wrap';
    const bPrim = document.createElement('button');
    bPrim.type = 'button';
    bPrim.className = 'btn btn--primary';
    bPrim.textContent = 'Primario';
    const bSec = document.createElement('button');
    bSec.type = 'button';
    bSec.className = 'btn';
    bSec.textContent = 'Secondario';
    const bGhost = document.createElement('button');
    bGhost.type = 'button';
    bGhost.className = 'btn btn--ghost';
    bGhost.textContent = 'Fantasma';
    const bDang = document.createElement('button');
    bDang.type = 'button';
    bDang.className = 'btn btn--danger';
    bDang.textContent = 'Lascia';
    const bDis = document.createElement('button');
    bDis.type = 'button';
    bDis.className = 'btn btn--primary';
    bDis.disabled = true;
    bDis.textContent = 'Disabilitato';
    btnRow.append(bPrim, bSec, bGhost, bDang, bDis);

    const iconGrid = document.createElement('div');
    iconGrid.className = 'lab-icon-grid';
    for (const ic of ALL_UI_ICONS) {
      const tile = document.createElement('div');
      tile.className = 'lab-icon-tile';
      tile.append(createUiIconSvg(ic, 20), document.createTextNode(ic));
      iconGrid.append(tile);
    }
    (['alba', 'zenit', 'tramonto', 'notte', 'jolly_eco', 'jolly_ladro'] as const).forEach((g) => {
      const tile = document.createElement('div');
      tile.className = 'lab-icon-tile';
      tile.append(createHouseGlyphSvg(g, 20), document.createTextNode(g));
      iconGrid.append(tile);
    });
    sCtrls.append(sCtrlsTitle, btnRow, iconGrid);
    shell.append(sCtrls);

    // Section 4: Interactive Mathematical Hand Fan (1 -> 8 cards)
    const sHand = document.createElement('section');
    sHand.className = 'lab-section';
    const sHandTitle = document.createElement('h2');
    sHandTitle.className = 'lab-section__title';
    sHandTitle.textContent = `4. Mano matematica (${handCount} carte)`;
    const countRow = document.createElement('div');
    countRow.className = 'lab-row-wrap';
    for (let n = 1; n <= 8; n++) {
      const nb = document.createElement('button');
      nb.type = 'button';
      nb.className = `btn lab-num-btn${handCount === n ? ' btn--primary' : ' btn--ghost'}`;
      nb.setAttribute('data-testid', `lab-hand-count-${n}`);
      nb.textContent = String(n);
      nb.addEventListener('click', () => {
        handCount = n;
        selectedHandCardId = null;
        render();
      });
      countRow.append(nb);
    }
    const vw = typeof window !== 'undefined' ? window.innerWidth || 360 : 360;
    const vh = typeof window !== 'undefined' ? window.innerHeight || 640 : 640;
    const fanDock = document.createElement('div');
    fanDock.className = 'hand-dock';
    const cards = makeSampleHand(handCount);
    const fanEl = renderHandFan({
      cards,
      selectedCardId: selectedHandCardId,
      dualUseSelectedIds: [],
      dualUseMode: false,
      interactive: true,
      containerWidth: Math.min(480, vw) - 74,
      cardW: vh >= 880 ? 76 : vh >= 760 ? 72 : 64,
      cardH: vh >= 880 ? 108 : vh >= 760 ? 102 : 92,
      testIdPrefix: 'lab-fan-card-',
      callbacks: {
        getCardNode: getNode,
        onSelectCard: (cid) => {
          selectedHandCardId = selectedHandCardId === cid ? null : cid;
          render();
          if (selectedHandCardId !== null) playCardSelect(getNode(cards.find((c) => c.id === cid)!));
        },
        onAttachGestures: (btn, c, allow) => {
          attachCardGestures(btn, c, allow, {
            getValidDropTarget: () => null,
            onDropOnLane: () => false,
            onLongPressInspect: () => {
              selectedHandCardId = c.id;
              render();
            },
          });
        },
      },
    });
    fanDock.append(fanEl);
    sHand.append(sHandTitle, countRow, fanDock);
    shell.append(sHand);

    // Section 5: Horizontal Lane States
    const sLane = document.createElement('section');
    sLane.className = 'lab-section';
    const sLaneTitle = document.createElement('h2');
    sLaneTitle.className = 'lab-section__title';
    sLaneTitle.textContent = '5. Fascia orizzontale in tutti gli stati';
    const lBtns = document.createElement('div');
    lBtns.className = 'lab-row-wrap';
    const states: readonly { readonly id: LaneMockState; readonly label: string }[] = [
      { id: 'empty', label: 'Vuota' },
      { id: 'leading', label: 'Vantaggio' },
      { id: 'trailing', label: 'Svantaggio' },
      { id: 'tie', label: 'Pareggio' },
      { id: 'pot', label: 'Piatto' },
      { id: 'drop', label: 'Drop + Legge' },
      { id: 'victory', label: 'Vittoria' },
      { id: 'defeat', label: 'Sconfitta' },
      { id: 'solitaire', label: 'Custode' },
      { id: '4p', label: '4G' },
    ];
    for (const st of states) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn${laneState === st.id ? ' btn--primary' : ' btn--ghost'}`;
      b.setAttribute('data-testid', `lab-lane-state-${st.id}`);
      b.textContent = st.label;
      b.addEventListener('click', () => {
        laneState = st.id;
        render();
      });
      lBtns.append(b);
    }
    const mock = buildMockLaneAndView(laneState);
    const laneWidget = renderHorizontalLaneRow(
      {
        view: mock.view,
        lane: mock.lane,
        viewerId: 0,
        canDropOnLane: Boolean(mock.canDrop),
        ...(mock.forced !== undefined ? { isForcedRevealWin: mock.forced } : {}),
        scambioMode: false,
        scambioOwn: null,
        lanternaMode: false,
      },
      {
        getCardNode: getNode,
        onTapLane: () => {},
        onExpand4pLane: () => {},
        onTapOwnCardInLane: () => {},
        onTapOpponentCardInLane: () => {},
        onLongPressExplainLane: () => {},
      },
    );
    sLane.append(sLaneTitle, lBtns, laneWidget);
    shell.append(sLane);

    // Section 6: Choreographies Trigger Stage
    const sAnim = document.createElement('section');
    sAnim.className = 'lab-section';
    const sAnimTitle = document.createElement('h2');
    sAnimTitle.className = 'lab-section__title';
    sAnimTitle.textContent = '6. Coreografie animazioni (1 tocco)';

    const stage = document.createElement('div');
    stage.className = 'lab-stage';
    const stageMock = buildMockLaneAndView('leading');
    const stageLane = renderHorizontalLaneRow(
      {
        view: stageMock.view,
        lane: stageMock.lane,
        viewerId: 0,
        canDropOnLane: true,
        scambioMode: false,
        scambioOwn: null,
        lanternaMode: false,
      },
      {
        getCardNode: getNode,
        onTapLane: () => {},
        onExpand4pLane: () => {},
        onTapOwnCardInLane: () => {},
        onTapOpponentCardInLane: () => {},
        onLongPressExplainLane: () => {},
      },
    );
    stageLane.setAttribute('data-testid', 'lab-stage-lane');

    const walletSource = document.createElement('div');
    walletSource.style.display = 'flex';
    walletSource.style.alignItems = 'center';
    walletSource.style.justifyContent = 'space-between';
    const demoChips = document.createElement('span');
    demoChips.className = 'wallet-badge';
    demoChips.append(createPokerChipStack(12, 28), document.createTextNode('12 Vex'));
    const demoSig = document.createElement('span');
    demoSig.className = 'wallet-badge wallet-badge--score tabular';
    demoSig.append(createUiIconSvg('sigillo', 20), document.createTextNode('3'));
    walletSource.append(demoChips, demoSig);
    stage.append(stageLane, walletSource);

    const animBtns = document.createElement('div');
    animBtns.className = 'lab-btn-grid';
    const triggers: readonly { readonly id: string; readonly label: string; readonly run: () => void }[] = [
      {
        id: 'deal',
        label: 'Distribuzione',
        run: () => playDealSequence(Array.from(fanEl.querySelectorAll('.m-card')), hdr),
      },
      {
        id: 'select',
        label: 'Selezione',
        run: () => playCardSelect(fanEl.querySelector<HTMLElement>('.m-card')),
      },
      {
        id: 'deploy',
        label: 'Posa + Onda',
        run: () =>
          playDeployImpact(
            fxOverlay,
            stageLane,
            stageLane.querySelector<HTMLElement>('.lane-slots--self .m-card'),
            'alba',
          ),
      },
      {
        id: 'facedown',
        label: 'Coperta flip',
        run: () => playFaceDownFlipDeploy(stageLane.querySelector<HTMLElement>('.lane-slots--self .m-card')),
      },
      {
        id: 'bet',
        label: 'Puntata fiche',
        run: () => playBetChipsArc(fxOverlay, demoChips, stageLane, 5),
      },
      {
        id: 'reveal',
        label: 'Rivelazione',
        run: () => playRevealLaneStep(stageLane),
      },
      {
        id: 'combo',
        label: 'Combo + Luce',
        run: () =>
          playComboLink(
            fxOverlay,
            stageLane,
            stageLane.querySelector<HTMLElement>('.lane-duel__self'),
            'Coppia +4',
            18,
            0,
          ),
      },
      {
        id: 'victory',
        label: 'Vittoria fascia',
        run: () => playLaneVictory(fxOverlay, stageLane, demoSig),
      },
      {
        id: 'defeat',
        label: 'Sconfitta',
        run: () => playLaneDefeat(stageLane),
      },
      {
        id: 'turn',
        label: 'Cambio Turno',
        run: () => {
          turnDemo = (turnDemo % 4) + 1;
          playTurnSunArc(fxOverlay, turnDemo, 4);
        },
      },
      {
        id: 'rain',
        label: 'Pioggia fine',
        run: () => playEndGameRain(fxOverlay),
      },
      {
        id: 'skip',
        label: 'Salta tutto',
        run: () => motionEngine.skipAll(),
      },
    ];
    for (const tr of triggers) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.setAttribute('data-testid', `lab-anim-${tr.id}`);
      b.textContent = tr.label;
      b.addEventListener('click', tr.run);
      animBtns.append(b);
    }

    const redBtn = document.createElement('button');
    redBtn.type = 'button';
    redBtn.className = `btn btn--full${reducedMotion ? ' btn--primary' : ' btn--ghost'}`;
    redBtn.setAttribute('data-testid', 'lab-reduced-motion');
    redBtn.textContent = reducedMotion ? 'Riduci animazioni: ATTIVO' : 'Riduci animazioni: SPENTO';
    redBtn.addEventListener('click', () => {
      reducedMotion = !reducedMotion;
      document.documentElement.setAttribute('data-reduced-motion', reducedMotion ? 'true' : 'false');
      render();
    });

    sAnim.append(sAnimTitle, stage, animBtns, redBtn);
    shell.append(sAnim);

    root.append(shell);
  };

  render();
}
