/** Draws Mermaid for the workbench window that holds this page, and answers nothing else. */
import mermaid from 'mermaid';
import type { Theme } from '@yokai/workbench-contract';

/** A diagram takes the surfaces and text of the theme around it. */
const variables = ({ mode, colors }: Theme) => ({
  darkMode: mode === 'dark', background: colors.canvas, primaryColor: colors.inset, primaryTextColor: colors.ink, primaryBorderColor: colors.edge,
  secondaryColor: colors.raised, tertiaryColor: colors.sidebar, lineColor: colors.subtle, textColor: colors.ink,
});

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
  const { id, code, theme } = data as { id: number; code: string; theme: Theme };
  if (typeof code !== 'string' || code.length > 50_000) return;
  // Mermaid keeps one configuration, so diagrams are drawn one at a time.
  last = last.then(async () => {
    try {
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', look: 'classic',
        themeVariables: variables(theme), suppressErrorRendering: true });
      const { svg } = await mermaid.render(`diagram-${++count}`, code);
      window.parent.postMessage({ id, svg: ownSize(svg) }, origin);
    } catch (error) {
      window.parent.postMessage({ id, error: error instanceof Error ? error.message.split('\n')[0] : 'Could not draw this.' }, origin);
    }
  });
});
window.parent.postMessage({ ready: true }, window.location.origin);
