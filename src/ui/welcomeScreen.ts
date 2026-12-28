import type { Card } from '../engine/types.ts';
import { createCardElement } from './cardComponent.ts';
import { createUiIconSvg } from './icons.ts';

const WELCOME_CARDS: readonly Card[] = [
  { id: 'wel-alba-7', kind: 'standard', house: 'alba', value: 7, marketCost: 0 },
  { id: 'wel-zenit-12', kind: 'black_market', house: 'zenit', value: 12, marketCost: 8 },
  { id: 'wel-tramonto-9', kind: 'standard', house: 'tramonto', value: 9, marketCost: 0 },
];

export interface WelcomeCallbacks {
  readonly onLogin: () => void;
  readonly onSignup: () => void;
  readonly onGoogle: () => void;
  readonly onGuest: () => void;
  readonly onOpenSettings: () => void;
}

/**
 * First-launch / post-logout Welcome screen with Account choices & instant offline Guest entry.
 */
export function renderWelcomeScreen(cb: WelcomeCallbacks): HTMLElement {
  const screen = document.createElement('div');
  screen.className = 'screen home-screen welcome-screen';
  screen.setAttribute('data-testid', 'welcome-screen');

  const header = document.createElement('header');
  header.className = 'home-header';

  const brand = document.createElement('div');
  brand.className = 'home-brand';
  brand.append(createUiIconSvg('sun', 28));
  const title = document.createElement('h1');
  title.className = 'brand-title';
  title.textContent = 'Meridiana';
  brand.append(title);

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'icon-btn';
  settingsBtn.setAttribute('data-testid', 'settings-btn');
  settingsBtn.setAttribute('aria-label', 'Apri impostazioni');
  settingsBtn.append(createUiIconSvg('settings', 20));
  settingsBtn.addEventListener('click', cb.onOpenSettings);

  header.append(brand, settingsBtn);

  const hero = document.createElement('main');
  hero.className = 'home-hero';

  const showcase = document.createElement('div');
  showcase.className = 'home-fan-showcase';
  showcase.setAttribute('aria-hidden', 'true');
  WELCOME_CARDS.forEach((card, idx) => {
    const cardEl = createCardElement({ card, size: 'hand', interactive: false });
    cardEl.tabIndex = -1;
    cardEl.classList.add('home-showcase-card', `home-showcase-card--${idx + 1}`);
    showcase.append(cardEl);
  });

  const tagline = document.createElement('p');
  tagline.className = 'home-tagline';
  tagline.textContent = 'Salva i progressi o gioca subito anche senza rete.';

  hero.append(showcase, tagline);

  const actions = document.createElement('footer');
  actions.className = 'home-actions';

  const loginBtn = document.createElement('button');
  loginBtn.type = 'button';
  loginBtn.className = 'btn btn--primary btn--full';
  loginBtn.setAttribute('data-testid', 'welcome-login-btn');
  loginBtn.append(createUiIconSvg('user', 18), document.createTextNode('Accedi'));
  loginBtn.addEventListener('click', cb.onLogin);

  const row = document.createElement('div');
  row.className = 'home-actions-row';

  const signupBtn = document.createElement('button');
  signupBtn.type = 'button';
  signupBtn.className = 'btn';
  signupBtn.setAttribute('data-testid', 'welcome-signup-btn');
  signupBtn.textContent = 'Registrati';
  signupBtn.addEventListener('click', cb.onSignup);

  const googleBtn = document.createElement('button');
  googleBtn.type = 'button';
  googleBtn.className = 'btn btn--ghost';
  googleBtn.setAttribute('data-testid', 'welcome-google-btn');
  googleBtn.textContent = 'Continua con Google';
  googleBtn.addEventListener('click', cb.onGoogle);

  row.append(signupBtn, googleBtn);

  const guestBtn = document.createElement('button');
  guestBtn.type = 'button';
  guestBtn.className = 'btn btn--ghost btn--full';
  guestBtn.setAttribute('data-testid', 'welcome-guest-btn');
  guestBtn.append(createUiIconSvg('play', 18), document.createTextNode('Gioca come ospite'));
  guestBtn.addEventListener('click', cb.onGuest);

  actions.append(loginBtn, row, guestBtn);
  screen.append(header, hero, actions);
  return screen;
}
