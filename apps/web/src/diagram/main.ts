/** Draws Mermaid for the workbench window that holds this page, and answers nothing else. */
import mermaid from 'mermaid';

/** The workbench is grayscale, so its diagrams are too. */
const colors = {
  dark: { darkMode: true, background: '#0f0f0f', primaryColor: '#1b1b1b', primaryTextColor: '#ededed', primaryBorderColor: '#4a4a4a',
    secondaryColor: '#252525', tertiaryColor: '#161616', lineColor: '#8a8a8a', textColor: '#ededed' },
  light: { darkMode: false, background: '#fbfbfb', primaryColor: '#f0f0f0', primaryTextColor: '#1a1a1a', primaryBorderColor: '#c4c4c4',
    secondaryColor: '#e8e8e8', tertiaryColor: '#f6f6f6', lineColor: '#6e6e6e', textColor: '#1a1a1a' },
};

/** Mermaid asks for all the width there is. Its own size keeps a small diagram small. */
function ownSize(svg: string) {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const [, , width, height] = root.getAttribute('viewBox')?.split(/\s+/) ?? [];
  if (!width || !height) return svg;
  root.setAttribute('width', width);
  root.setAttribute('height', height);
  // Its colors and fonts are set on this attribute too, so only the width goes.
  root.setAttribute('style', (root.getAttribute('style') ?? '').replace(/max-width:[^;]*;?/, ''));
  return new XMLSerializer().serializeToString(root);
}

let count = 0;
let last: Promise<unknown> = Promise.resolve();

window.addEventListener('message', ({ source, origin, data }) => {
  if (source !== window.parent || origin !== window.location.origin) return;
  const { id, code, dark } = data as { id: number; code: string; dark: boolean };
  if (typeof code !== 'string' || code.length > 50_000) return;
  // Mermaid keeps one configuration, so diagrams are drawn one at a time.
  last = last.then(async () => {
    try {
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', look: 'classic',
        themeVariables: colors[dark ? 'dark' : 'light'], suppressErrorRendering: true });
      const { svg } = await mermaid.render(`diagram-${++count}`, code);
      window.parent.postMessage({ id, svg: ownSize(svg) }, origin);
    } catch (error) {
      window.parent.postMessage({ id, error: error instanceof Error ? error.message.split('\n')[0] : 'Could not draw this.' }, origin);
    }
  });
});
window.parent.postMessage({ ready: true }, window.location.origin);
