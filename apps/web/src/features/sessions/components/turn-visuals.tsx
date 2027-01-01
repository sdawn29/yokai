import { use, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Button, CopyButton, ExpandIcon, GlobeIcon, Modal, MoveIcon, RetryIcon, IconButton, Notice, Loading, Widget, ChevronDownIcon } from '@yokai/ui';
import { codeBox } from './markdown/code-block';
import { KeepTurnContext } from './turn-list';
import { rememberedSize, rememberSize } from './remembered-sizes';
import { ViewToggle } from './view-toggle';
import { answerApp, appPolicy } from './mcp-app-bridge';
import type { McpApp } from '@yokai/workbench-contract';
import { useViewerZoom, ViewerHeader } from './viewer-zoom';
import { useQuery } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';

/** A page taller than this is cut off with a button to see all of it, so a long page keeps its text size. */
const tallest = 480;
/** Pages shown whole, which stay so when their turn is mounted again. */
const whole = new Set<string>();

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
    + 'button,input:where([type=button],[type=submit],[type=reset]){font:inherit;color:var(--foreground);background:var(--muted);border:0;border-radius:10px;min-height:28px;padding:0 12px;cursor:pointer}'
    + 'button:hover:not(:disabled){background:var(--accent)}button:disabled{opacity:.5;cursor:not-allowed}'
    + 'button:focus-visible{outline:none;background:var(--accent)}'
    // Fields and tables, at no added weight, so any rule of the page's own wins.
    + ':where(input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=button],[type=submit],[type=reset],[type=image]),select,textarea)'
    + '{box-sizing:border-box;font:inherit;color:var(--foreground);background:var(--muted);border:0;border-radius:10px;min-height:32px;padding:4px 12px}'
    + ':where(input,select,textarea):where(:focus-visible){outline:none;background:var(--accent)}'
    + ':where(input:is([type=checkbox],[type=radio],[type=range])){accent-color:var(--primary)}'
    + ':where(input:is([type=checkbox],[type=radio],[type=range])):focus-visible{outline:2px solid var(--foreground);outline-offset:2px}'
    + ':where(table){border-collapse:collapse}:where(th,td){padding:4px 12px 4px 0;text-align:start;border-bottom:1px solid var(--border)}'
    + ':where(tr:last-child>td){border-bottom:0}';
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
      <IconButton label="Pan" hint="Pinch to zoom and drag to pan" side="bottom" aria-pressed={pan} onClick={() => setPan(!pan)}><MoveIcon size={16} /></IconButton>
    </ViewerHeader>
    <div data-expanded-page ref={setFrame} tabIndex={0} role="region" aria-label="Page" onKeyDown={onKeyDown}
      className={`relative flex min-h-0 flex-1 overflow-auto bg-canvas p-4 [container-type:size] ${pan ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}>
      <div ref={content} inert={pan} className="m-auto size-full shrink-0 overflow-clip [&>iframe]:h-[100cqh]! [&>iframe]:w-[100cqw]
        [&>iframe]:origin-top-left [&>iframe]:scale-(--page-scale) [--page-scale:1]" />
    </div>
  </>;
}

function VisualFrame({ id, title, html, app, style, trigger, open, setOpen, onError, onLink, onPrompt, onUse }: {
  id: string; title: string; html: string; app?: McpApp; style: string; trigger: string; open: boolean; setOpen(open: boolean): void;
  onError(message: string): void; onLink(href: string): void; onPrompt(text: string): void; onUse(): void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Until the page reports, its box is as tall as it came out before.
  const [before] = useState(() => rememberedSize(`page:${id}`)?.[0]);
  const [height, setHeight] = useState(before ?? 160);
  const [measured, setMeasured] = useState(false);
  const [full, setFull] = useState(() => whole.has(id));
  const [wide, setWide] = useState(0);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setRoom(entry?.contentRect.width ?? 0));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  // A page wider than its container is scaled down to fit. A taller one keeps its size and is cut off, with a button for the rest.
  const scale = wide > 0 && room > 0 ? Math.min(1, room / wide) : 1;
  // A scaled frame is as wide as its page asked, so taking its width again would feed back. Only its height is followed.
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
      if (data?.used === true) return onUse();
      if (app) return answerApp(data, app, {
        // The app's origin is its own, so it can only be addressed as any.
        send: (message) => frame.current?.contentWindow?.postMessage(message, '*'),
        width: () => box.current?.clientWidth ?? 0, maxHeight: tallest, openLink: onLink, message: onPrompt,
        resize: (next) => { if (!open) { setHeight(Math.max(next, 24)); setMeasured(true); } },
      });
      if (open || typeof data?.height !== 'number' || !Number.isFinite(data.height)) return;
      const next = Math.max(data.height, 24);
      setHeight(next);
      setMeasured(true);
      if (!scaled.current) setWide(typeof data.width === 'number' && Number.isFinite(data.width) ? data.width : 0);
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [id, open, setOpen, app, onError, onLink, onPrompt, onUse]);
  // A new theme is sent to the page, which swaps it in place.
  const loaded = useRef(false);
  const latest = useRef(style);
  latest.current = style;
  useEffect(() => {
    if (!loaded.current) return;
    frame.current?.contentWindow?.postMessage(app ? { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed',
      params: { theme: getComputedStyle(document.documentElement).colorScheme.includes('dark') ? 'dark' : 'light' } } : { style }, '*');
  }, [app, style]);
  const shown = measured ? height * scale : before ?? height;
  useEffect(() => { if (measured && !open) rememberSize(`page:${id}`, [Math.round(height * scale)]); }, [id, measured, open, height, scale]);
  const long = !open && shown > tallest;
  function toggle() {
    if (full) whole.delete(id);
    else whole.add(id);
    setFull(!full);
    // Closing from far down would otherwise leave the view past the page.
    if (full) requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' }));
  }
  return <>
    <div ref={box} className="relative overflow-hidden" style={{ height: open ? height : full ? shown : Math.min(shown, tallest) }}>
    <iframe ref={frame} title={title} {...(app && location.protocol === 'yokai:'
        // An origin of its server's own, apart from the workbench, so it still reaches nothing here.
        ? { sandbox: 'allow-scripts allow-same-origin', src: `yokai://${app.server}.app/app.html` }
        : { sandbox: 'allow-scripts', src: new URL(app ? 'app.html' : 'visual.html', document.baseURI).href })}
      className="block size-full origin-top-left border-0"
      style={open ? undefined : scale < 1 ? { width: room / scale, height, transform: `scale(${scale})` } : { height }}
      // Its origin is its own, so it can only be addressed as any.
      onLoad={() => {
        loaded.current = true;
        frame.current?.contentWindow?.postMessage(app ? { html, csp: appPolicy(app.csp) } : { html, style: latest.current }, '*');
      }} />
    {createPortal(<Modal title={title} layout="expanded" open={open} onOpenChange={setOpen}
      initialFocus="[data-expanded-page]" finalFocus={`#${CSS.escape(trigger)}`}>
      <ExpandedPage title={title} frame={frame} close={() => setOpen(false)} />
    </Modal>, document.body)}
    </div>
    {/* One button for both, so it keeps keyboard focus. */}
    {long && <div className={full ? 'flex justify-center pt-2' : 'pointer-events-none relative -mt-16 flex h-16 items-end justify-center bg-linear-to-b from-transparent to-canvas pb-2'}>
      <Button variant="secondary" className="pointer-events-auto" aria-expanded={full} onClick={toggle}>
        <ChevronDownIcon size={16} className={full ? 'rotate-180' : ''} />{full ? 'Show less' : 'Show full page'}
      </Button>
    </div>}
  </>;
}

/** The most a page can put in the message box at once. */
const askLimit = 2000;

export function TurnVisual({ sessionId, turnId, visual, onPrompt }: {
  sessionId: string; turnId: string; visual: { id: string; title: string }; onPrompt(text: string): void;
}) {
  const [open, setOpen] = useState(false);
  const keep = use(KeepTurnContext);
  const used = useCallback(() => keep(turnId), [keep, turnId]);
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
  return <figure aria-label={visual.title} className="m-0 flex min-w-0 flex-col gap-2">
    <Widget title={visual.title} actions={page.data && <>
      {error && <IconButton label="Reload page" onClick={() => { setError(undefined); setReloads(reloads + 1); }}><RetryIcon size={16} /></IconButton>}
      {/* A server's app is its built bundle, which there is nothing to read in. */}
      {!page.data.app && <>
        <ViewToggle label="Page view" preview={!source} onChange={(preview) => setSource(!preview)} />
        <CopyButton label="Copy source" onCopy={() => workbenchClient.agents.copyReplyCode(page.data.html)} />
      </>}
      {!source && <IconButton id={trigger} label="Expand page" aria-haspopup="dialog" onClick={() => setOpen(true)}><ExpandIcon size={16} /></IconButton>}
    </>}>
      {!page.data ? (page.error ? <Notice role="status" form="line">Couldn’t show this page. {page.error.message}</Notice>
        : <div className="grid" style={{ minHeight: Math.min(rememberedSize(`page:${visual.id}`)?.[0] ?? 160, tallest) }}><Loading>Loading page</Loading></div>)
        : <>
          {source && <pre tabIndex={0} aria-label="Page source" className={`${codeBox} mt-1 max-h-128 overflow-y-auto`}>{page.data.html}</pre>}
          {/* Hidden rather than removed, at its own width, so the page keeps its state behind the code. */}
          <div className={source ? 'invisible h-0 overflow-hidden' : 'pt-1'}>
            {/* A reload is a new frame: the page is written into it once. */}
            <VisualFrame key={reloads} open={open} setOpen={setOpen} trigger={trigger} id={visual.id} title={visual.title}
              html={page.data.html} app={page.data.app} style={style} onError={fail} onLink={ask} onPrompt={fill} onUse={used} />
          </div>
        </>}
    </Widget>
    {error && !source && <Notice form="text" title="This page stopped with an error">{error}</Notice>}
    {link && <div role="group" aria-label="Open link" className="flex items-center gap-2 rounded-field bg-raised py-1 pe-1 ps-3 text-xs">
      <GlobeIcon aria-hidden="true" size={16} className="shrink-0 text-subtle" />
      <span className="min-w-0 flex-1 text-muted break-all">{linkFailed ? 'Could not open link.' : link}</span>
      <Button type="button" variant="secondary" onClick={() => setLink(undefined)}>Cancel</Button>
      <Button type="button" variant="primary" onClick={() => void workbenchClient.agents.openReplyLink(link).then(() => setLink(undefined), () => setLinkFailed(true))}>Open in browser</Button>
    </div>}
  </figure>;
}
