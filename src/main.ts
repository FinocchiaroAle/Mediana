import './styles/base.css';
import { MeridianaApp } from './ui/gameController.ts';

const appRoot = document.getElementById('app');

if (appRoot !== null) {
  new MeridianaApp(appRoot);
}
