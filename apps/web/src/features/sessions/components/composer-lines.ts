/** Puts the cursor after what is already written. */
export function fieldEnd(field: HTMLElement) {
  field.focus();
  const selection = window.getSelection();
  selection?.selectAllChildren(field);
  selection?.collapseToEnd();
}

/**
 * Whether the words need more than one line beside the buttons. It asks about that width in both layouts,
 * so the box never flickers between them, and measures the field itself, since a mention is wider than its text.
 */
export function wraps(text: string, field: HTMLElement, line: HTMLElement) {
  if (text.includes('\n')) return true;
  const style = getComputedStyle(field);
  // More than two full lines need no closer look, which would lose the place in a field that scrolls.
  if (field.scrollHeight > parseFloat(style.lineHeight) * 2.5) return true;
  const gap = parseFloat(getComputedStyle(line).columnGap);
  let taken = 0;
  for (const child of Array.from(line.children)) {
    if (child === field || child.matches('input, [data-space], [data-count], [data-expand]')) continue;
    // A wrapper that only styles its button has no width of its own.
    const part = getComputedStyle(child).display === 'contents' ? child.firstElementChild : child;
    if (part instanceof HTMLElement && part.offsetWidth) taken += part.offsetWidth + gap;
  }
  const { paddingInlineStart, paddingInlineEnd } = getComputedStyle(line);
  const room = line.clientWidth - parseFloat(paddingInlineStart) - parseFloat(paddingInlineEnd) - taken - (taken ? 8 : 16);
  const before = field.style.whiteSpace;
  field.style.whiteSpace = 'pre';
  const range = document.createRange();
  range.selectNodeContents(field);
  const { width } = range.getBoundingClientRect();
  field.style.whiteSpace = before;
  return width > room;
}
