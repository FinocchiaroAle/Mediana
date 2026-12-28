import type { Card } from '../engine/types.ts';
import { createCardElement } from './cardElement.ts';
import { createUiIconSvg } from './svg.ts';

export interface HomeScreenCallbacks {
  readonly hasSavedMatch: boolean;
  readonly savedSubtitle: string | null;
  readonly onContinue: () => void;
  readonly onOpenNewGame: () => void;
  readonly onOpenTutorial: () => void;
  readonly onOpenSettings: () => void;
}

const SHOWCASE_CARDS: readonly Card[] = [
  { id: 'hero-alba', kind: 'standard', house: 'alba', value: 7, marketCost: 0 },
  { id: 'hero-zenit', kind: 'black_market', house: 'zenit', value: 12, marketCost: 8 },
  { id: 'hero-tramonto', kind: 'standard', house: 'tramonto', value: 9, marketCost: 0 },
];

export function renderHomeScreen(cb: HomeScreenCallbacks): HTMLElement {
  const screen = document.createElement('div');
  screen.className = 'screen home-screen';
  screen.setAttribute('data-testid', 'home-screen');

  // Header
  const header = document.createElement('header');
  header.className = 'home-header';

  const brand = document.createElement('div');
  brand.className = 'home-brand';

  const logo = createUiIconSvg('sigillo', 26);
  logo.style.color = 'var(--accent)';

  const title = document.createElement('h1');
  title.className = 'brand-title';
  title.textContent = 'Meridiana';
  brand.append(logo, title);

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'icon-btn';
  settingsBtn.setAttribute('data-testid', 'settings-btn');
  settingsBtn.setAttribute('aria-label', 'Apri impostazioni e temi');
  settingsBtn.append(createUiIconSvg('settings', 20));
  settingsBtn.addEventListener('click', cb.onOpenSettings);

  header.append(brand, settingsBtn);

  // Hero with 3 floating cards & pointer parallax
  const hero = document.createElement('main');
  hero.className = 'home-hero';

  const showcase = document.createElement('div');
  showcase.className = 'home-fan-showcase';
  showcase.setAttribute('aria-hidden', 'true');

  SHOWCASE_CARDS.forEach((card, idx) => {
    const cardEl = createCardElement({
      card,
      interactive: false,
    });
    cardEl.tabIndex = -1;
    cardEl.classList.add('home-showcase-card', `home-showcase-card--${idx + 1}`);
    showcase.append(cardEl);
  });

  hero.addEventListener('pointermove', (e) => {
    const rect = hero.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 14;
    const dy = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 10;
    showcase.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  });
  hero.addEventListener('pointerleave', () => {
    showcase.style.transform = '';
  });

  const tagline = document.createElement('p');
  tagline.className = 'home-tagline';
  tagline.textContent = 'Carte tattiche, fasce da conquistare e puntate rapide in 4 turni.';

  hero.append(showcase, tagline);

  // Primary Bottom Actions (always thumb-reachable)
  const actions = document.createElement('footer');
  actions.className = 'home-actions';

  if (cb.hasSavedMatch) {
    const contBtn = document.createElement('button');
    contBtn.type = 'button';
    contBtn.className = 'btn btn--primary btn--full';
    contBtn.setAttribute('data-testid', 'continue-game-btn');
    contBtn.setAttribute('aria-label', 'Continua la partita salvata');
    contBtn.append(
      createUiIconSvg('play', 18),
      document.createTextNode(
        cb.savedSubtitle !== null ? `Continua · ${cb.savedSubtitle}` : 'Continua Partita',
      ),
    );
    contBtn.addEventListener('click', cb.onContinue);
    actions.append(contBtn);
  }

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = cb.hasSavedMatch ? 'btn btn--full' : 'btn btn--primary btn--full';
  playBtn.setAttribute('data-testid', 'play-btn');
  playBtn.setAttribute('aria-label', 'Nuova partita');
  playBtn.append(createUiIconSvg('cards', 18), document.createTextNode('Gioca'));
  playBtn.addEventListener('click', cb.onOpenNewGame);
  actions.append(playBtn);

  const row = document.createElement('div');
  row.className = 'home-actions-row';

  const learnBtn = document.createElement('button');
  learnBtn.type = 'button';
  learnBtn.className = 'btn btn--ghost';
  learnBtn.setAttribute('data-testid', 'learn-btn');
  learnBtn.setAttribute('aria-label', 'Impara giocando con il tutorial interattivo');
  learnBtn.append(createUiIconSvg('sparkles', 17), document.createTextNode('Impara giocando'));
  learnBtn.addEventListener('click', cb.onOpenTutorial);

  const settActionBtn = document.createElement('button');
  settActionBtn.type = 'button';
  settActionBtn.className = 'btn btn--ghost';
  settActionBtn.setAttribute('data-testid', 'home-settings-btn');
  settActionBtn.setAttribute('aria-label', 'Apri impostazioni');
  settActionBtn.append(createUiIconSvg('settings', 17), document.createTextNode('Impostazioni'));
  settActionBtn.addEventListener('click', cb.onOpenSettings);

  row.append(learnBtn, settActionBtn);
  actions.append(row);

  screen.append(header, hero, actions);
  return screen;
}
