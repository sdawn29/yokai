/** Marks a field or a `ui-focus-area` that Tab reached, so only then it shows a line. */
export function trackInputTabFocus(document: Document) {
  const controller = new AbortController();
  const { signal } = controller;
  let tabPending = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  function clearTab() {
    tabPending = false;
    clearTimeout(timeout);
  }

  document.addEventListener('keydown', (event) => {
    clearTab();
    if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
    tabPending = true;
    timeout = setTimeout(clearTab, 0);
  }, { capture: true, signal });

  document.addEventListener('focusin', ({ target }) => {
    if (tabPending && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && (target.isContentEditable || target.classList.contains('ui-focus-area'))))) {
      target.setAttribute('data-tab-focus', '');
    }
    clearTab();
  }, { capture: true, signal });

  function clearInputOutline({ target }: Event) {
    if (target instanceof Element) target.removeAttribute('data-tab-focus');
  }

  document.addEventListener('focusout', clearInputOutline, { capture: true, signal });
  document.addEventListener('input', ({ target }) => {
    if (target instanceof Element && target.getAttribute('data-tab-focus') === '') {
      target.setAttribute('data-tab-focus', 'editing');
    }
  }, { capture: true, signal });

  document.addEventListener('pointerdown', () => {
    clearTab();
    document.activeElement?.removeAttribute('data-tab-focus');
  }, { capture: true, signal });

  return () => {
    controller.abort();
    clearTab();
    document.activeElement?.removeAttribute('data-tab-focus');
  };
}
