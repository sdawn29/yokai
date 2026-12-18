import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ExpandIcon, Modal, MoveIcon, Toggle } from '@yokai/ui';
import { useViewerZoom, ViewerHeader, viewerAction } from './viewer-zoom';
import { useQuery } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';

const tallest = 720;
/** A long thread unmounts turns, so a page comes back at the height it had. */
const heights = new Map<string, number>();

function themeChanges(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
}

/** The workbench's colours under the names the tool's description gives an agent. */
function themeStyle() {
  const root = getComputedStyle(document.documentElement);
  const names = {
    foreground: 'ink', 'muted-foreground': 'muted', muted: 'raised', card: 'panel', border: 'line',
    primary: 'primary', 'primary-foreground': 'on-primary', accent: 'selected', positive: 'positive', destructive: 'danger',
  };
  const variables = Object.entries(names).map(([name, own]) => `--${name}:${root.getPropertyValue(`--color-${own}`)}`).join(';');
  const scheme = root.colorScheme.includes('dark') ? 'dark' : 'light';
  // Plain elements come out the Yokai way; a page that styles its own overrides these, as its rules come later.
  const base = '*,::before,::after{corner-shape:squircle}'
    + 'button{font:inherit;color:var(--foreground);background:var(--muted);border:0;border-radius:10px;min-height:28px;padding:0 12px;cursor:pointer}'
    + 'button:hover:not(:disabled){background:var(--accent)}button:disabled{opacity:.5;cursor:not-allowed}'
    + 'button:focus-visible{outline:none;background:var(--accent)}';
  return `:root{color-scheme:${scheme};${variables}}body{margin:0;color:var(--foreground);font:14px/1.5 system-ui,sans-serif}a{color:var(--foreground)}${base}`;
}

// Electron 45 supports state-preserving moves. TypeScript 5.9 lacks the DOM declaration.
function moveFrame(target: HTMLElement, frame: HTMLIFrameElement) {
  const parent = target as HTMLElement & { moveBefore(node: Node, before: Node | null): void };
  if (typeof parent.moveBefore === 'function') parent.moveBefore(frame, null);
  else parent.append(frame);
}

function ExpandedPage({ title, frame, close }: { title: string; frame: React.RefObject<HTMLIFrameElement | null>; close(): void }) {
  const controls = useViewerZoom<HTMLDivElement>(true);
  const { content, setFrame, onKeyDown } = controls;
  const [pan, setPan] = useState(false);
  useLayoutEffect(() => {
    const page = frame.current;
    const inline = page?.parentElement;
    if (!page || !inline || !content.current) return;
    moveFrame(content.current, page);
    return () => { if (inline.isConnected) moveFrame(inline, page); };
  }, [frame, content]);

  return <>
    <ViewerHeader title={title} controls={controls} close={close} closeLabel="Close expanded page">
      <Toggle pressed={pan} onPressedChange={setPan} title="Pinch to zoom and drag to pan" aria-label="Pan"
        className={`${viewerAction} grid w-control place-items-center hover:bg-raised data-pressed:bg-selected data-pressed:text-ink`}><MoveIcon size={16} /></Toggle>
    </ViewerHeader>
    <div data-expanded-page ref={setFrame} tabIndex={0} role="region" aria-label="Page" onKeyDown={onKeyDown}
      className={`relative flex min-h-0 flex-1 overflow-auto bg-canvas p-4 [container-type:size] ${pan ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}>
      <div ref={content} inert={pan} className="m-auto size-full shrink-0 overflow-clip [&>iframe]:h-[100cqh]! [&>iframe]:w-[100cqw]
        [&>iframe]:origin-top-left [&>iframe]:scale-(--page-scale) [--page-scale:1]" />
    </div>
  </>;
}

function VisualFrame({ id, title, html, style, trigger, open, setOpen }: {
  id: string; title: string; html: string; style: string; trigger: string; open: boolean; setOpen(open: boolean): void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(() => heights.get(id) ?? 160);
  const [wide, setWide] = useState(0);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setRoom(entry?.contentRect.width ?? 0));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  // A page wider or taller than its container is scaled down to fit, never scrolled or cut off.
  const scale = wide > 0 && room > 0 ? Math.min(1, room / wide, tallest / height) : 1;
  // Measuring a scaled frame feeds back (a page sized to its viewport grows with it), so only an unscaled frame is measured.
  const scaled = useRef(false);
  scaled.current = scale < 1;
  useEffect(() => setWide(0), [room]);
  useEffect(() => {
    function receive({ source, data }: MessageEvent) {
      if (!frame.current || source !== frame.current.contentWindow) return;
      if (data?.action === 'close-expanded-page') return setOpen(false);
      if (open || scaled.current || typeof data?.height !== 'number' || !Number.isFinite(data.height)) return;
      const next = Math.max(data.height, 24);
      heights.set(id, next);
      setHeight(next);
      setWide(typeof data.width === 'number' && Number.isFinite(data.width) ? data.width : 0);
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [id, open, setOpen]);
  const fit = !open && scale < 1;
  return <div ref={box} className="relative overflow-hidden" style={open ? { height } : { height: height * scale }}>
    <iframe ref={frame} title={title} sandbox="allow-scripts" src={new URL('visual.html', document.baseURI).href}
      className="block size-full origin-top-left border-0"
      style={fit ? { width: room / scale, height, transform: `scale(${scale})` } : undefined}
      // Its origin is its own, so it can only be addressed as any.
      onLoad={() => frame.current?.contentWindow?.postMessage({ html, style }, '*')} />
    {createPortal(<Modal title={title} layout="expanded" open={open} onOpenChange={setOpen}
      initialFocus="[data-expanded-page]" finalFocus={`#${CSS.escape(trigger)}`}>
      <ExpandedPage title={title} frame={frame} close={() => setOpen(false)} />
    </Modal>, document.body)}
  </div>;
}

export function TurnVisual({ sessionId, turnId, visual }: { sessionId: string; turnId: string; visual: { id: string; title: string } }) {
  const [open, setOpen] = useState(false);
  const trigger = useId();
  const [source, setSource] = useState(false);
  const style = useSyncExternalStore(themeChanges, themeStyle);
  const page = useQuery({
    queryKey: ['turn-visual', sessionId, turnId, visual.id],
    queryFn: ({ signal }) => workbenchClient.agents.readTurnVisual({ sessionId, turnId, visualId: visual.id }, { signal }),
    staleTime: Infinity,
    retry: false,
  });
  return <figure aria-label={visual.title} className="m-0 flex min-w-0 flex-col gap-1">
    <figcaption className="flex min-w-0 items-center gap-2 text-xs text-muted">
      <span title={visual.title} className="min-w-0 flex-1 truncate">{visual.title}</span>
      {page.data && <button type="button" className="rounded-control px-1.5 text-subtle hover:bg-raised hover:text-ink"
        onClick={() => setSource(!source)}>{source ? 'Show page' : 'Show source'}</button>}
      {page.data && !source && <button id={trigger} type="button" aria-label="Expand page" title="Expand page"
        aria-haspopup="dialog" className="grid size-6 shrink-0 place-items-center rounded-control text-subtle hover:bg-raised hover:text-ink"
        onClick={() => setOpen(true)}><ExpandIcon size={15} /></button>}
    </figcaption>
    {!page.data ? <p role="status" className="m-0 text-xs text-muted">{page.error ? `Couldn’t show this page. ${page.error.message}` : 'Loading page'}</p>
      : source ? <pre className="m-0 max-h-128 overflow-auto rounded-field border border-solid border-line p-3 text-xs">{page.data.html}</pre>
      // A new theme is a new frame: the page is written into it once.
      : <VisualFrame key={style} open={open} setOpen={setOpen} trigger={trigger} id={visual.id} title={visual.title} html={page.data.html} style={style} />}
  </figure>;
}
