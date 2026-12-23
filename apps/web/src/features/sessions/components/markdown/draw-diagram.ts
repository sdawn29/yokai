import type { Theme } from '@yokai/workbench-contract';

/**
 * Mermaid styles what it draws with inline CSS, which the workbench's content security policy refuses. It runs in a
 * page of its own that allows that and nothing else, and hands back an SVG shown as a picture, which runs no script.
 */
const waitMs = 15_000;
let frame: Promise<Window> | undefined;
let next = 0;
const waiting = new Map<number, { resolve(svg: string): void; reject(error: Error): void }>();
const drawn = new Map<string, Promise<string>>();

function load() {
  return frame ??= new Promise<Window>((resolve, reject) => {
    const element = document.createElement('iframe');
    element.src = new URL('diagram.html', document.baseURI).href;
    element.title = 'Diagram drawing';
    element.tabIndex = -1;
    element.setAttribute('aria-hidden', 'true');
    // Off screen rather than hidden, so the text it measures has a size.
    element.className = 'diagram-frame';
    const timeout = setTimeout(() => { element.remove(); frame = undefined; reject(new Error('The diagram page did not start.')); }, waitMs);
    window.addEventListener('message', ({ source, origin, data }) => {
      if (source !== element.contentWindow || origin !== window.location.origin) return;
      if (data?.ready) { clearTimeout(timeout); resolve(element.contentWindow!); return; }
      const request = waiting.get(data?.id);
      waiting.delete(data?.id);
      if (typeof data?.svg === 'string') request?.resolve(data.svg);
      else request?.reject(new Error(typeof data?.error === 'string' ? data.error : 'Could not draw this.'));
    });
    document.body.append(element);
  });
}

async function draw(code: string, theme: Theme) {
  const target = await load();
  return new Promise<string>((resolve, reject) => {
    const id = ++next;
    const timeout = setTimeout(() => { waiting.delete(id); reject(new Error('Drawing took too long.')); }, waitMs);
    waiting.set(id, {
      resolve: (svg) => { clearTimeout(timeout); resolve(svg); },
      reject: (error) => { clearTimeout(timeout); reject(error); },
    });
    target.postMessage({ id, code, theme }, window.location.origin);
  });
}

export function drawDiagram(code: string, theme: Theme) {
  const key = `${theme.mode}${Object.values(theme.colors).join()}\n${code}`;
  let result = drawn.get(key);
  if (!result) {
    drawn.set(key, result = draw(code, theme));
    result.catch(() => drawn.delete(key));
    if (drawn.size > 32) drawn.delete(drawn.keys().next().value!);
  }
  return result;
}
