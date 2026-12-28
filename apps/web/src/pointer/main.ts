import type { ExternalAgentProvider } from '@yokai/workbench-contract';
import claude from '../features/sessions/assets/claude.svg?no-inline';
import codex from '../features/sessions/assets/codex.svg?no-inline';
import cursor from '../features/sessions/assets/cursor-cube.svg?no-inline';
import grok from '../features/sessions/assets/grok.svg?no-inline';
import './pointer.css';

declare global {
  // Electron main calls these, so the page needs no bridge of its own.
  interface Window { showAgent(provider: ExternalAgentProvider): void; pressPointer(): void }
}

const logos: Record<ExternalAgentProvider, string> = { claude, codex, cursor, grok };
const svg = 'http://www.w3.org/2000/svg';

const shape = document.body.appendChild(document.createElement('span'));
shape.className = 'shape';
const arrow = shape.appendChild(document.createElementNS(svg, 'svg'));
arrow.setAttribute('viewBox', '0 0 24 24');
for (const layer of ['edge', 'fill']) {
  const path = arrow.appendChild(document.createElementNS(svg, 'path'));
  path.setAttribute('class', layer);
  path.setAttribute('d', 'M4 4 20 10 13 13 10 20Z');
}
const logo = shape.appendChild(new Image());

window.showAgent = (provider) => {
  logo.src = logos[provider];
  logo.dataset.agent = provider;
};
window.pressPointer = () => { shape.animate([{}, { transform: 'scale(0.85)' }, {}], { duration: 200, easing: 'ease-out' }); };
