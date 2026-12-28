import './styles/tokens.css';
import './styles/base.css';
import './styles/cards.css';
import './styles/game.css';
import './styles/sheets.css';
import { MeridianaApp } from './ui/gameController.ts';

const appRoot = document.getElementById('app');

if (appRoot !== null) {
  const isLabRoute =
    typeof window !== 'undefined' &&
    (window.location.pathname.endsWith('/lab') ||
      window.location.pathname.endsWith('/lab/') ||
      window.location.search.includes('lab=1') ||
      window.location.hash.startsWith('#/lab'));

  if (isLabRoute) {
    void import('./lab/labPage.ts').then(({ mountLabPage }) => mountLabPage(appRoot));
  } else {
    new MeridianaApp(appRoot);
  }
}
