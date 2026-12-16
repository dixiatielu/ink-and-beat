import './style.css';
import { InkAndBeatApp } from './app';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Mount element #app not found');
}

const app = new InkAndBeatApp(root);
app.mount();
