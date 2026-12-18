import { useEffect, useRef, useState } from 'react';
import { XIcon, ZoomInIcon, ZoomOutIcon } from '@yokai/ui';

const levels = [25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 600, 800];
const minimum = levels[0]!;
const maximum = levels[levels.length - 1]!;
type Point = { x: number; y: number };

function gesture(pointers: Map<number, Point>) {
  const [a, b] = pointers.values();
  if (!a) return;
  if (!b) return { x: a.x, y: a.y, distance: 0 };
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
}

export function useViewerZoom<T extends HTMLElement = HTMLImageElement>(expanded = false) {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const content = useRef<T>(null);
  const scale = useRef(100);
  const [percent, setPercent] = useState(100);

  function resize(element: HTMLElement, next: number) {
    scale.current = Math.max(minimum, Math.min(maximum, next));
    if (!(element instanceof HTMLImageElement)) {
      element.style.width = `${scale.current}%`;
      element.style.height = `${scale.current}%`;
      element.style.setProperty('--page-scale', String(scale.current / 100));
    } else element.style.width = expanded
      ? `min(${scale.current}cqw, ${scale.current * element.naturalWidth / element.naturalHeight}cqh)`
      : `min(${element.naturalWidth * scale.current / 100}px, ${scale.current}%)`;
    setPercent(Math.round(scale.current));
  }

  function zoom(step: -1 | 0 | 1) {
    const element = content.current;
    if (!frame || !element?.offsetWidth) return;
    const x = (frame.scrollLeft + frame.clientWidth / 2 - element.offsetLeft) / element.offsetWidth;
    const y = (frame.scrollTop + frame.clientHeight / 2 - element.offsetTop) / element.offsetHeight;
    const next = step > 0 ? levels.find((n) => n > percent) : [...levels].reverse().find((n) => n < percent);
    resize(element, step ? next ?? percent : 100);
    if (!step) frame.scrollTo(0, 0);
    else frame.scrollTo(element.offsetLeft + x * element.offsetWidth - frame.clientWidth / 2,
      element.offsetTop + y * element.offsetHeight - frame.clientHeight / 2);
  }

  useEffect(() => {
    const box = frame;
    const element = content.current;
    if (!box || !element) return;
    const pointers = new Map<number, Point>();

    // Client coordinates include the conversation's text-size zoom. Scroll offsets do not.
    const move = (from: Point, to: Point, factor: number) => {
      const before = element.getBoundingClientRect();
      if (!before.width || !before.height) return;
      const x = (from.x - before.left) / before.width;
      const y = (from.y - before.top) / before.height;
      if (factor !== 1) resize(element, scale.current * factor);
      const after = element.getBoundingClientRect();
      const ratio = box.offsetWidth / box.getBoundingClientRect().width;
      box.scrollBy((after.left + x * after.width - to.x) * ratio, (after.top + y * after.height - to.y) * ratio);
    };
    function wheel(event: WheelEvent) {
      // Chromium sends trackpad pinch as a Ctrl-modified wheel event.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
      move(event, event, Math.exp(-delta / 100));
    }
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || pointers.size >= 2) return;
      pointers.set(event.pointerId, event);
      box.setPointerCapture(event.pointerId);
    };
    function drag(event: PointerEvent) {
      if (!pointers.has(event.pointerId)) return;
      const from = gesture(pointers)!;
      pointers.set(event.pointerId, event);
      const to = gesture(pointers)!;
      move(from, to, from.distance && to.distance ? to.distance / from.distance : 1);
    }
    function end(event: PointerEvent) {
      if (event.type === 'pointerup') drag(event);
      pointers.delete(event.pointerId);
    }
    box.addEventListener('wheel', wheel, { passive: false });
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', drag);
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    box.addEventListener('lostpointercapture', end);
    return () => {
      box.removeEventListener('wheel', wheel);
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', drag);
      box.removeEventListener('pointerup', end);
      box.removeEventListener('pointercancel', end);
      box.removeEventListener('lostpointercapture', end);
    };
  }, [frame]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === '+' || event.key === '=') zoom(1);
    else if (event.key === '-') zoom(-1);
    else if (event.key === '0') zoom(0);
    else return;
    event.preventDefault();
  }

  return { onKeyDown, setFrame, content, percent, zoom, atMin: percent === minimum, atMax: percent === maximum,
    onLoad: () => { if (content.current) resize(content.current, scale.current); } };
}

export const viewerAction = 'h-control shrink-0 whitespace-nowrap rounded-control text-subtle enabled:hover:bg-raised enabled:hover:text-ink disabled:opacity-50';

type Controls = ReturnType<typeof useViewerZoom>;

export function ZoomButtons({ controls: { percent, zoom, atMin, atMax } }: { controls: Controls }) {
  return <>
    <button type="button" className={`${viewerAction} grid w-control place-items-center`} aria-label="Zoom out" title="Zoom out (-)"
      disabled={atMin} onClick={() => zoom(-1)}><ZoomOutIcon size={16} /></button>
    <button type="button" className={`${viewerAction} w-13 text-xs tabular-nums`} title="Reset zoom (0)"
      aria-label={`Reset zoom, currently ${percent}%`} onClick={() => zoom(0)}><span aria-live="polite">{percent}%</span></button>
    <button type="button" className={`${viewerAction} grid w-control place-items-center`} aria-label="Zoom in" title="Zoom in (+)"
      disabled={atMax} onClick={() => zoom(1)}><ZoomInIcon size={16} /></button>
  </>;
}

export function ViewerHeader({ title, controls, close, closeLabel, children }: {
  title: string; controls: Controls; close(): void; closeLabel: string; children?: React.ReactNode;
}) {
  return <header className="ui-translucent-surface rule-b grid min-h-toolbar grid-cols-[1fr_auto_1fr] items-center px-3">
    <span className="min-w-0 truncate pe-2 text-ui font-medium" title={title}>{title}</span>
    <div className="flex items-center gap-1">
      <ZoomButtons controls={controls} />
      {children}
    </div>
    <button type="button" className={`${viewerAction} grid w-control place-items-center justify-self-end`}
      onClick={close} aria-label={closeLabel} title="Close (Esc)"><XIcon size={16} /></button>
  </header>;
}
