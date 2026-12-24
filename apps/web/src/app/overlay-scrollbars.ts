const visibleFor = 900;
const inset = 4;
const minThumb = 24;
const corner = 12;

type Axis = 'y' | 'x';

/**
 * Scroll bars that float over the content and take no room. The native bars are switched off in style.css;
 * this draws a pill for whichever area is scrolling, for a moment after each scroll, and lets it be dragged.
 * Scroll events do not bubble, hence the capture. A tab strip that scrolls without a bar opts out with data-no-scrollbar.
 */
export function overlayScrollbars(root: Document) {
  const layer = root.createElement('div');
  layer.className = 'scroll-layer';
  layer.setAttribute('popover', 'manual');
  const thumbs: Record<Axis, HTMLDivElement> = { y: root.createElement('div'), x: root.createElement('div') };
  for (const axis of ['y', 'x'] as const) {
    thumbs[axis].className = `scroll-thumb scroll-thumb-${axis}`;
    thumbs[axis].hidden = true;
    layer.append(thumbs[axis]);
  }
  root.body.append(layer);

  let target: Element | undefined;
  let timer = 0;
  let hovered = false;
  let dragging = false;
  let frame = 0;

  const scroller = (event: Event) => event.target instanceof Element ? event.target : root.documentElement;
  const measure = (element: Element) => {
    const page = element === root.documentElement;
    const box = page ? { left: 0, top: 0, width: root.documentElement.clientWidth, height: root.documentElement.clientHeight }
      : (() => { const rect = element.getBoundingClientRect(); return { left: rect.left + element.clientLeft, top: rect.top + element.clientTop, width: element.clientWidth, height: element.clientHeight }; })();
    return { box, scrollWidth: element.scrollWidth, scrollHeight: element.scrollHeight, scrollLeft: element.scrollLeft, scrollTop: element.scrollTop };
  };
  const place = () => {
    if (!target?.isConnected) return hide();
    const style = getComputedStyle(target);
    // Screens swiped one at a time, such as a phone's rooms and sheets, have no place along them to show.
    if (style.scrollSnapType.includes('mandatory')) return hide();
    const wanted = { y: /auto|scroll|overlay/.test(style.overflowY), x: /auto|scroll|overlay/.test(style.overflowX) };
    const { box, scrollWidth, scrollHeight, scrollLeft, scrollTop } = measure(target);
    const needs = { y: wanted.y && scrollHeight > box.height + 1, x: wanted.x && scrollWidth > box.width + 1 };
    for (const axis of ['y', 'x'] as const) {
      const thumb = thumbs[axis];
      const vertical = axis === 'y';
      const view = vertical ? box.height : box.width;
      const content = vertical ? scrollHeight : scrollWidth;
      const track = view - (needs.y && needs.x ? corner : 0) - inset;
      thumb.hidden = !needs[axis] || track <= minThumb;
      if (thumb.hidden) continue;
      const length = Math.max(minThumb, Math.round(track * view / content));
      const offset = Math.round((track - length) * ((vertical ? scrollTop : scrollLeft) / (content - view)));
      thumb.style.setProperty('--length', `${length}px`);
      if (vertical) { thumb.style.left = `${box.left + box.width - 12}px`; thumb.style.top = `${box.top + offset}px`; }
      else { thumb.style.top = `${box.top + box.height - 12}px`; thumb.style.left = `${box.left + offset}px`; }
    }
    layer.dataset.shown = '';
  };
  const hide = () => { delete layer.dataset.shown; target = undefined; };
  // Resizing a pane moves or resizes the scroller without any scroll event, so follow it every frame while the bar shows.
  const follow = () => { frame = 0; if (!target) return; place(); if (target) frame = requestAnimationFrame(follow); };
  const rest = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => { if (!hovered && !dragging) hide(); else rest(); }, visibleFor);
  };

  const onScroll = (event: Event) => {
    const element = scroller(event);
    if (element.closest('[data-no-scrollbar]') || layer.contains(element)) return;
    if (!layer.matches(':popover-open')) layer.showPopover();
    else if (target !== element && !dragging) { layer.hidePopover(); layer.showPopover(); }
    target = element;
    place();
    if (!frame) frame = requestAnimationFrame(follow);
    rest();
  };

  const drag = (axis: Axis) => (event: PointerEvent) => {
    if (!target) return;
    const element = target;
    const vertical = axis === 'y';
    const { box, scrollWidth, scrollHeight } = measure(element);
    const view = vertical ? box.height : box.width;
    const content = vertical ? scrollHeight : scrollWidth;
    const thumb = thumbs[axis];
    const length = Number.parseFloat(thumb.style.getPropertyValue('--length'));
    const range = view - (thumbs.x.hidden || thumbs.y.hidden ? 0 : corner) - inset - length;
    const start = vertical ? event.clientY : event.clientX;
    const from = vertical ? element.scrollTop : element.scrollLeft;
    dragging = true;
    layer.dataset.dragging = '';
    thumb.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => {
      const delta = ((vertical ? next.clientY : next.clientX) - start) * ((content - view) / (range || 1));
      if (vertical) element.scrollTop = from + delta; else element.scrollLeft = from + delta;
    };
    const end = () => {
      dragging = false;
      delete layer.dataset.dragging;
      thumb.removeEventListener('pointermove', move);
      thumb.removeEventListener('pointerup', end);
      thumb.removeEventListener('pointercancel', end);
      rest();
    };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('pointerup', end);
    thumb.addEventListener('pointercancel', end);
    event.preventDefault();
  };
  const onDownY = drag('y');
  const onDownX = drag('x');
  thumbs.y.addEventListener('pointerdown', onDownY);
  thumbs.x.addEventListener('pointerdown', onDownX);
  const enter = () => { hovered = true; };
  const leave = () => { hovered = false; };
  layer.addEventListener('pointerover', enter);
  layer.addEventListener('pointerout', leave);

  root.addEventListener('scroll', onScroll, { capture: true, passive: true });
  return () => {
    root.removeEventListener('scroll', onScroll, { capture: true });
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    layer.remove();
  };
}
