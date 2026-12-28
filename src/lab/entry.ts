import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/cards.css';
import '../styles/game.css';
import '../styles/sheets.css';
import '../styles/lab.css';
import { mountLabPage } from './labPage.ts';

const root = document.getElementById('app');
if (root !== null) {
  mountLabPage(root);
}
