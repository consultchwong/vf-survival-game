import './index.css';
import { PatrolGame } from './patrol/PatrolApp';

const rootEl = document.getElementById('root');
if (rootEl) {
  new PatrolGame(rootEl);
}
