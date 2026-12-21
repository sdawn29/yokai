import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Button, CircleXIcon, CopyButton, ExpandIcon, GlobeIcon, Modal, MoveIcon, RetryIcon, Toggle, Tooltip } from '@yokai/ui';
import { ViewToggle } from './file-render';
import { useViewerZoom, ViewerHeader, viewerAction } from './viewer-zoom';
import { useQuery } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';

/** A page taller than this is cut off with a button to see all of it, so a long page keeps its text size. */
const tallest = 480;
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

function VisualFrame({ id, title, html, style, trigger, open, setOpen, onError, onLink, onPrompt }: {
  id: string; title: string; html: string; style: string; trigger: string; open: boolean; setOpen(open: boolean): void;
  onError(message: string): void; onLink(href: string): void; onPrompt(text: string): void;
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
  // A page wider than its container is scaled down to fit. A taller one keeps its size and is cut off, with a button for the rest.
  const scale = wide > 0 && room > 0 ? Math.min(1, room / wide) : 1;
  // Measuring a scaled frame feeds back (a page sized to its viewport grows with it), so only an unscaled frame is measured.
  const scaled = useRef(false);
  scaled.current = scale < 1;
  useEffect(() => setWide(0), [room]);
  useEffect(() => {
    function receive({ source, data }: MessageEvent) {
      if (!frame.current || source !== frame.current.contentWindow) return;
      if (data?.action === 'close-expanded-page') return setOpen(false);
      if (typeof data?.error === 'string') return onError(data.error.slice(0, 300));
      if (typeof data?.link === 'string') return onLink(data.link);
      if (typeof data?.prompt === 'string') return onPrompt(data.prompt);
      if (open || scaled.current || typeof data?.height !== 'number' || !Number.isFinite(data.height)) return;
      const next = Math.max(data.height, 24);
      heights.set(id, next);
      setHeight(next);
      setWide(typeof data.width === 'number' && Number.isFinite(data.width) ? data.width : 0);
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [id, open, setOpen, onError, onLink, onPrompt]);
  // A new theme is sent to the page, which swaps it in place.
  const loaded = useRef(false);
  const latest = useRef(style);
  latest.current = style;
  useEffect(() => { if (loaded.current) frame.current?.contentWindow?.postMessage({ style }, '*'); }, [style]);
  const shown = height * scale;
  const cut = !open && shown > tallest;
  return <div ref={box} className="relative overflow-hidden" style={{ height: open ? height : Math.min(shown, tallest) }}>
    <iframe ref={frame} title={title} sandbox="allow-scripts" src={new URL('visual.html', document.baseURI).href}
      className="block size-full origin-top-left border-0"
      style={open ? undefined : scale < 1 ? { width: room / scale, height, transform: `scale(${scale})` } : { height }}
      // Its origin is its own, so it can only be addressed as any.
      onLoad={() => { loaded.current = true; frame.current?.contentWindow?.postMessage({ html, style: latest.current }, '*'); }} />
    {cut && <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-linear-to-b from-transparent to-canvas pb-2">
      <Button variant="secondary" className="pointer-events-auto" onClick={() => setOpen(true)}><ExpandIcon size={16} />Show full page</Button>
    </div>}
    {createPortal(<Modal title={title} layout="expanded" open={open} onOpenChange={setOpen}
      initialFocus="[data-expanded-page]" finalFocus={`#${CSS.escape(trigger)}`}>
      <ExpandedPage title={title} frame={frame} close={() => setOpen(false)} />
    </Modal>, document.body)}
  </div>;
}

const iconButton = 'size-control min-h-control! shrink-0 justify-center rounded-control p-0 text-subtle hover:bg-raised hover:text-ink';

/** The most a page can put in the message box at once. */
const askLimit = 2000;

export function TurnVisual({ sessionId, turnId, visual, onPrompt }: {
  sessionId: string; turnId: string; visual: { id: string; title: string }; onPrompt(text: string): void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useId();
  const [source, setSource] = useState(false);
  const [error, setError] = useState<string>();
  const [link, setLink] = useState<string>();
  const [linkFailed, setLinkFailed] = useState(false);
  const [reloads, setReloads] = useState(0);
  const style = useSyncExternalStore(themeChanges, themeStyle);
  const page = useQuery({
    queryKey: ['turn-visual', sessionId, turnId, visual.id],
    queryFn: ({ signal }) => workbenchClient.agents.readTurnVisual({ sessionId, turnId, visualId: visual.id }, { signal }),
    staleTime: Infinity,
    retry: false,
  });
  // Only the first error is kept: a page that fails in a loop would otherwise redraw this on every frame.
  const fail = useCallback((message: string) => setError((current) => current ?? message), []);
  const ask = useCallback((href: string) => {
    const url = URL.parse(href);
    if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return;
    setOpen(false);
    setLinkFailed(false);
    setLink(url.href);
  }, []);
  const fill = useCallback((text: string) => {
    if (!text.trim()) return;
    setOpen(false);
    onPrompt(text.slice(0, askLimit));
  }, [onPrompt]);
  return <figure aria-label={visual.title} className="m-0 flex min-w-0 flex-col gap-1">
    <figcaption className="flex min-w-0 items-center gap-1 text-xs text-muted">
      <span title={visual.title} className="min-w-0 flex-1 truncate">{visual.title}</span>
      {page.data && <>
        {error && <Tooltip text="Reload page"><Button type="button" aria-label="Reload page" className={iconButton}
          onClick={() => { setError(undefined); setReloads(reloads + 1); }}><RetryIcon size={16} /></Button></Tooltip>}
        <ViewToggle label="Page view" preview={!source} onChange={(preview) => setSource(!preview)} />
        <CopyButton label="Copy source" onCopy={() => navigator.clipboard.writeText(page.data.html)} />
        {!source && <Tooltip text="Expand page"><Button id={trigger} type="button" aria-label="Expand page" aria-haspopup="dialog"
          className={iconButton} onClick={() => setOpen(true)}><ExpandIcon size={16} /></Button></Tooltip>}
      </>}
    </figcaption>
    {!page.data ? (page.error ? <p role="status" className="m-0 text-xs text-muted">{`Couldn’t show this page. ${page.error.message}`}</p>
        : <div role="status" aria-label="Loading page" className="h-40 rounded-field bg-raised motion-safe:animate-pulse" />)
      : source ? <pre className="m-0 max-h-128 overflow-auto rounded-field border border-solid border-line p-3 text-xs">{page.data.html}</pre>
      // A reload is a new frame: the page is written into it once.
      : <VisualFrame key={reloads} open={open} setOpen={setOpen} trigger={trigger} id={visual.id} title={visual.title}
        html={page.data.html} style={style} onError={fail} onLink={ask} onPrompt={fill} />}
    {error && !source && <div role="alert" className="flex items-start gap-2 rounded-field bg-danger-soft p-3">
      <CircleXIcon aria-hidden="true" size={12} className="mt-0.75 shrink-0 text-danger" />
      <div className="min-w-0">
        <p className="text-ui font-semibold text-danger">This page stopped with an error</p>
        <p className="text-xs leading-5 wrap-anywhere">{error}</p>
      </div>
    </div>}
    {link && <div role="group" aria-label="Open link" className="flex items-center gap-2 rounded-field bg-raised py-1 pe-1 ps-3 text-xs">
      <GlobeIcon aria-hidden="true" size={16} className="shrink-0 text-subtle" />
      <span className="min-w-0 flex-1 text-muted break-all">{linkFailed ? 'Could not open link.' : link}</span>
      <Button type="button" onClick={() => setLink(undefined)}>Cancel</Button>
      <Button type="button" variant="primary" onClick={() => void workbenchClient.agents.openReplyLink(link).then(() => setLink(undefined), () => setLinkFailed(true))}>Open in browser</Button>
    </div>}
  </figure>;
}
