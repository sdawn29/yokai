import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AgentTurnView } from '@yokai/workbench-contract';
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
  return `:root{color-scheme:${scheme};${variables}}body{margin:0;color:var(--foreground);font:14px/1.5 system-ui,sans-serif}a{color:var(--foreground)}`;
}

function VisualFrame({ id, title, html, style }: { id: string; title: string; html: string; style: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(() => heights.get(id) ?? 160);
  useEffect(() => {
    function receive({ source, data }: MessageEvent) {
      if (source !== frame.current?.contentWindow || typeof data?.height !== 'number' || !Number.isFinite(data.height)) return;
      const next = Math.min(Math.max(data.height, 24), tallest);
      heights.set(id, next);
      setHeight(next);
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [id]);
  return <iframe ref={frame} title={title} sandbox="allow-scripts" src={new URL('visual.html', document.baseURI).href}
    className="block w-full border-0" style={{ height }}
    // Its origin is its own, so it can only be addressed as any.
    onLoad={() => frame.current?.contentWindow?.postMessage({ html, style }, '*')} />;
}

function TurnVisual({ sessionId, turnId, visual }: { sessionId: string; turnId: string; visual: { id: string; title: string } }) {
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
    </figcaption>
    {!page.data ? <p role="status" className="m-0 text-xs text-muted">{page.error ? `Couldn’t show this page. ${page.error.message}` : 'Loading page'}</p>
      : source ? <pre className="m-0 max-h-128 overflow-auto rounded-field border border-solid border-line p-3 text-xs">{page.data.html}</pre>
      // A new theme is a new frame: the page is written into it once.
      : <VisualFrame key={style} id={visual.id} title={visual.title} html={page.data.html} style={style} />}
  </figure>;
}

export function TurnVisuals({ sessionId, turn }: { sessionId: string; turn: AgentTurnView }) {
  return turn.visuals?.map((visual) => <TurnVisual key={visual.id} sessionId={sessionId} turnId={turn.id} visual={visual} />);
}
