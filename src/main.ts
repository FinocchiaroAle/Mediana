import './styles/tokens.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/motion.css';
import { MeridianaApp } from './ui/gameController.ts';

const appRoot = document.getElementById('app');

if (appRoot !== null) {
  new MeridianaApp(appRoot);
}
