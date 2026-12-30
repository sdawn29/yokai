/**
 * What Yokai runs in a web page to read it and to find what an agent wants to click. It runs in a world of its own,
 * so the page can neither see nor change it. The page's text is still the page's: treat it as untrusted.
 */

/** Characters of one page the agent is given at a time. */
export const pageTextLimit = 16_000;

export const quotedText = (text: string, length: number) => text.length > length ? `${text.slice(0, length - 1)}…` : text;

const helpers = String.raw`
const state = globalThis.yokaiPage ??= { refs: new Map(), names: new WeakMap(), last: 0 };
const squeeze = (value) => (value ?? '').replace(/\s+/g, ' ').trim();
const cut = (value, length) => value.length > length ? value.slice(0, length - 1) + '\u2026' : value;
const interactive = 'a[href],button,input,select,textarea,summary,[contenteditable=""],[contenteditable="true"],[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=combobox],[role=textbox],[role=searchbox],[role=slider],[role=treeitem],[onclick]';
const byIds = (element, ids) => squeeze((ids ?? '').split(/\s+/).map((id) => element.getRootNode().getElementById?.(id)?.textContent ?? '').join(' '));
function nameOf(element) {
  const label = squeeze(element.getAttribute('aria-label')) || byIds(element, element.getAttribute('aria-labelledby'));
  if (label) return cut(label, 120);
  if (element.labels?.length) {
    const text = squeeze([...element.labels].map((item) => {
      const copy = item.cloneNode(true);
      copy.querySelectorAll('input,select,textarea,button').forEach((field) => field.remove());
      return copy.textContent;
    }).join(' '));
    if (text) return cut(text, 120);
  }
  const field = element.matches('input,select,textarea');
  const own = field ? (['submit', 'button', 'reset'].includes(element.type) ? squeeze(element.value) || element.type : '') : squeeze(element.innerText);
  return cut(own || squeeze(element.getAttribute('placeholder')) || squeeze(element.getAttribute('title')) || squeeze(element.getAttribute('alt'))
    || squeeze(element.querySelector?.('img[alt],svg title')?.getAttribute?.('alt') ?? element.querySelector?.('svg title')?.textContent) || squeeze(element.getAttribute('name')), 120);
}
`;

/** Lists what can be seen and used, from the top of the document. */
export const readScript = String.raw`(() => {${helpers}
  const lines = [];
  let text = '';
  const flush = () => { const line = squeeze(text); if (line) lines.push(line); text = ''; };
  const refFor = (element) => {
    let ref = state.names.get(element);
    if (!ref) { ref = 'e' + ++state.last; state.names.set(element, ref); state.refs.set(ref, new WeakRef(element)); }
    return ref;
  };
  function describe(element) {
    const role = element.getAttribute('role');
    const type = element.localName === 'input' ? element.type : '';
    const kind = role || (element.localName === 'a' ? 'link' : element.localName === 'select' ? 'choice' : element.localName === 'textarea' ? 'text field'
      : element.localName === 'button' || element.localName === 'summary' || ['submit', 'button', 'reset', 'image'].includes(type) ? 'button'
      : type === 'checkbox' || type === 'radio' ? type : element.localName === 'input' ? (type === 'text' ? 'text field' : type + ' field')
      : element.isContentEditable ? 'text field' : 'item');
    const parts = ['[' + refFor(element) + '] ' + kind + ' "' + nameOf(element) + '"'];
    if (type === 'password') { if (element.value) parts.push('(filled in, not shown)'); }
    else if (type === 'checkbox' || type === 'radio') parts.push(element.checked ? '(checked)' : '(not checked)');
    else if (type === 'file') parts.push('(files cannot be chosen)');
    else if (element.localName === 'select') parts.push('= "' + cut(squeeze(element.selectedOptions[0]?.textContent), 120) + '" of ' + cut([...element.options].map((option) => '"' + squeeze(option.textContent) + '"').join(', '), 600));
    else if (element.matches('input,textarea') && kind !== 'button') { if (element.value) parts.push('= "' + cut(squeeze(element.value), 200) + '"'); }
    else if (kind === 'link') { if (/^https?:/.test(element.href)) parts.push('to ' + cut(element.href, 200)); }
    for (const name of ['checked', 'expanded', 'selected', 'pressed']) if (element.hasAttribute('aria-' + name)) parts.push('(' + name + ': ' + cut(element.getAttribute('aria-' + name), 8) + ')');
    if (element.disabled || element.getAttribute('aria-disabled') === 'true') parts.push('(disabled)');
    return parts.join(' ');
  }
  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) { text += node.data; return; }
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (['script', 'style', 'noscript', 'template', 'head'].includes(node.localName) || node.getAttribute('aria-hidden') === 'true' && !node.matches(interactive)) return;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' && !node.children.length) return;
      if (node.matches(interactive)) {
        const box = node.getBoundingClientRect();
        // Styled checkboxes are often a pixel wide, with their label drawn instead.
        if (box.width || box.height || style.display === 'contents') { flush(); lines.push(describe(node)); }
        if (node.localName !== 'a' && node.localName !== 'summary' || !node.querySelector(interactive)) return;
        return node.querySelectorAll(interactive).forEach((inner) => lines.push(describe(inner)));
      }
      if (node.localName === 'img') { const alt = squeeze(node.alt); if (alt) { flush(); lines.push('picture "' + cut(alt, 200) + '"'); } return; }
      if (node.localName === 'iframe') { flush(); lines.push('embedded page "' + cut(squeeze(node.title) || 'untitled', 120) + '" (its content cannot be read or used)'); return; }
      const heading = /^h([1-6])$/.exec(node.localName);
      if (heading) { flush(); const title = squeeze(node.innerText); if (title && !node.querySelector(interactive)) { lines.push('#'.repeat(+heading[1]) + ' ' + title); return; } }
      const block = style.display !== 'inline' && style.display !== 'contents' && !style.display.startsWith('inline');
      if (block) flush();
      for (const child of (node.shadowRoot ?? node).childNodes) walk(child);
      if (node.localName === 'slot') for (const child of node.assignedNodes()) walk(child);
      if (block) flush(); else if (['td', 'th'].includes(node.localName)) text += ' | ';
      return;
    }
    node.childNodes.forEach(walk);
  }
  if (document.body) walk(document.body);
  flush();
  for (const [ref, held] of state.refs) if (!held.deref()?.isConnected) state.refs.delete(ref);
  const { scrollTop, scrollHeight, clientHeight } = document.scrollingElement ?? document.documentElement;
  return { text: lines.join('\n').slice(0, 2_000_000), scroll: scrollHeight > clientHeight + 1 ? Math.round(100 * scrollTop / (scrollHeight - clientHeight)) : null };
})()`;

/** Brings an element into view and says where its middle is, or why it cannot be clicked. */
export const locateScript = (ref: string) => String.raw`(async () => {${helpers}
  const element = state.refs.get(${JSON.stringify(ref)})?.deref();
  if (!element?.isConnected) return { problem: 'gone' };
  const name = nameOf(element);
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  await new Promise((resolve) => { requestAnimationFrame(resolve); setTimeout(resolve, 100); });
  if (element.disabled) return { name, problem: 'disabled' };
  if (element.localName === 'input' && element.type === 'file') return { name, problem: 'file' };
  let target = element;
  let box = element.getBoundingClientRect();
  if ((box.width < 2 || box.height < 2) && element.labels?.[0]) { target = element.labels[0]; box = target.getBoundingClientRect(); }
  const left = Math.max(0, box.left), right = Math.min(innerWidth, box.right), top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
  if (right <= left || bottom <= top) return { name, problem: 'hidden' };
  const x = (left + right) / 2, y = (top + bottom) / 2;
  let hit = document.elementFromPoint(x, y);
  while (hit?.shadowRoot) { const inner = hit.shadowRoot.elementFromPoint(x, y); if (!inner || inner === hit) break; hit = inner; }
  const within = (outer, inner) => { for (let at = inner; at; at = at.parentNode ?? at.host) if (at === outer) return true; return false; };
  const related = hit && (within(target, hit) || within(hit, target) && !hit.matches('dialog,[role=dialog]') || within(element, hit) || [...element.labels ?? []].some((label) => within(label, hit)));
  if (!related) return { name, problem: 'covered', by: hit ? nameOf(hit) || hit.localName : '' };
  // From the edge of what is in view, which a phone may draw smaller than it is laid out.
  const { scale: zoom, offsetLeft, offsetTop } = visualViewport;
  return { name, x: x - offsetLeft, y: y - offsetTop, zoom };
})()`;

/** Gets a field ready to type into, with what it holds selected. A choice is made here, as there is nothing to type. */
export const fieldScript = (ref: string, text: string) => String.raw`(() => {${helpers}
  const element = state.refs.get(${JSON.stringify(ref)})?.deref();
  if (!element?.isConnected) return { problem: 'gone' };
  const wanted = ${JSON.stringify(text)};
  if (element.localName === 'select') {
    const options = [...element.options];
    const option = options.find((item) => squeeze(item.textContent) === squeeze(wanted)) ?? options.find((item) => item.value === wanted)
      ?? options.find((item) => squeeze(item.textContent).toLowerCase() === squeeze(wanted).toLowerCase());
    if (!option) return { problem: 'choice' };
    if (option.disabled) return { problem: 'disabled' };
    element.value = option.value;
    option.selected = true;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return { chosen: true };
  }
  const typed = element.localName === 'textarea' || element.isContentEditable
    || element.localName === 'input' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'file', 'range', 'color'].includes(element.type);
  if (!typed) return { problem: 'field' };
  if (element.disabled || element.readOnly) return { problem: 'disabled' };
  element.focus();
  if (element.localName === 'input' && ['date', 'time', 'month', 'week', 'datetime-local'].includes(element.type)) {
    // These take their parts one at a time from the keyboard, so the value is set whole.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, wanted);
    if (wanted && !element.value) return { problem: 'date' };
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return { chosen: true };
  }
  if (element.select) element.select();
  else getSelection().selectAllChildren(element);
  return { secret: element.type === 'password' };
})()`;

export const scrollScript = (to: 'up' | 'down' | 'top' | 'bottom') => String.raw`(() => {
  const middle = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  let area = document.scrollingElement ?? document.documentElement;
  // A page laid out as an app scrolls a panel inside it instead.
  if (area.scrollHeight <= area.clientHeight + 1) for (let at = middle; at && at !== document.body; at = at.parentElement ?? at.getRootNode().host) {
    if (at.scrollHeight > at.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(at).overflowY)) { area = at; break; }
  }
  const before = area.scrollTop;
  const top = { up: before - area.clientHeight * 0.8, down: before + area.clientHeight * 0.8, top: 0, bottom: area.scrollHeight }[${JSON.stringify(to)}];
  area.scrollTo({ top, behavior: 'instant' });
  const most = area.scrollHeight - area.clientHeight;
  return { moved: Math.abs(area.scrollTop - before) > 1, percent: most > 1 ? Math.round(100 * area.scrollTop / most) : 100 };
})()`;
