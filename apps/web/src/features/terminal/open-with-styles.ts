import type { Terminal } from '@xterm/xterm';

/**
 * xterm.js writes its own `<style>` elements, which the window's content security policy blocks.
 * While it opens, those become inert elements whose text is applied through constructed stylesheets,
 * so the policy stays as strict as before. Returns a function that removes the stylesheets.
 */
export function openWithStyles(terminal: Terminal, host: HTMLElement): () => void {
  const added: { sheet: CSSStyleSheet; observer: MutationObserver }[] = [];
  const create = document.createElement.bind(document);
  const createWithoutStyles = (tag: string, options?: ElementCreationOptions) => {
    if (tag !== 'style') return create(tag, options);
    const element = create('yk-style');
    element.hidden = true;
    const sheet = new CSSStyleSheet();
    const observer = new MutationObserver(() => sheet.replaceSync(element.textContent ?? ''));
    observer.observe(element, { childList: true, characterData: true, subtree: true });
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    added.push({ sheet, observer });
    return element;
  };
  document.createElement = createWithoutStyles as typeof document.createElement;
  try {
    terminal.open(host);
  } finally {
    delete (document as { createElement?: unknown }).createElement;
  }
  return () => {
    for (const { observer } of added) observer.disconnect();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => !added.some((item) => item.sheet === sheet));
  };
}
