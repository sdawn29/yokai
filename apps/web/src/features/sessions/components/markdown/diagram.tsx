import { use, useEffect, useId, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ExpandIcon, Modal } from '@yokai/ui';
import { CodeBlock } from './code-block';
import { StreamingContext } from './context';
import { useViewerZoom, ViewerHeader, ZoomButtons } from '../viewer-zoom';
import { drawDiagram } from './draw-diagram';

const action = 'h-6 shrink-0 whitespace-nowrap rounded-control text-subtle enabled:hover:bg-raised enabled:hover:text-ink disabled:opacity-50';

function darkness(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
}

/** A Mermaid block as its picture, once it has all arrived. */
export function Diagram({ source, children }: { source: string; children: React.ReactNode }) {
  const streaming = use(StreamingContext);
  const dark = useSyncExternalStore(darkness, () => getComputedStyle(document.documentElement).colorScheme.includes('dark'));
  const [shown, setShown] = useState<'diagram' | 'source'>('diagram');
  const [drawn, setDrawn] = useState<{ source: string; dark: boolean; url?: string; error?: string }>();
  useEffect(() => {
    if (streaming) return;
    let current = true;
    void drawDiagram(source, dark).then(
      (svg) => { if (current) setDrawn({ source, dark, url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` }); },
      (error: unknown) => { if (current) setDrawn({ source, dark, error: error instanceof Error ? error.message : 'Could not draw this.' }); },
    );
    return () => { current = false; };
  }, [source, dark, streaming]);

  const controls = useViewerZoom();
  const [open, setOpen] = useState(false);
  const trigger = useId();
  const picture = drawn?.source === source && drawn.dark === dark ? drawn : undefined;
  return <div className="flex min-w-0 flex-col gap-1">
    {picture?.url && <div className="flex flex-wrap items-center gap-1">
      {shown === 'diagram' && <ZoomButtons controls={controls} />}
      <button type="button" className={`${action} ms-auto px-1.5 text-xs`}
        onClick={() => setShown(shown === 'diagram' ? 'source' : 'diagram')}>{shown === 'diagram' ? 'Show source' : 'Show diagram'}</button>
      {shown === 'diagram' && <button id={trigger} type="button" aria-label="Expand diagram" title="Expand diagram"
        aria-haspopup="dialog" className={`${action} grid w-6 place-items-center`} onClick={() => setOpen(true)}>
        <ExpandIcon size={15} />
      </button>}
    </div>}
    {shown === 'diagram' && picture?.url ? <>
      <DiagramFrame controls={controls} url={picture.url} source={source} />
      {createPortal(<Modal title="Mermaid diagram" layout="expanded" open={open} onOpenChange={setOpen}
        initialFocus="[data-expanded-diagram]" finalFocus={`#${CSS.escape(trigger)}`}>
        <ExpandedDiagram url={picture.url} source={source} close={() => setOpen(false)} />
      </Modal>, document.body)}
    </> : <CodeBlock language="mermaid">{children}</CodeBlock>}
    {picture?.error && <p role="status" className="text-xs text-muted">Couldn’t draw this diagram. {picture.error}</p>}
  </div>;
}

type Controls = ReturnType<typeof useViewerZoom<HTMLImageElement>>;

function ExpandedDiagram({ url, source, close }: { url: string; source: string; close(): void }) {
  const controls = useViewerZoom(true);
  return <>
    <ViewerHeader title="Mermaid diagram" controls={controls} close={close} closeLabel="Close expanded diagram" />
    <DiagramFrame controls={controls} url={url} source={source} expanded />
  </>;
}

function DiagramFrame({ controls: { setFrame, onKeyDown, content, onLoad }, url, source, expanded }: {
  controls: Controls; url: string; source: string; expanded?: boolean;
}) {
  const frame = <div ref={setFrame} tabIndex={0} role="region" aria-label="Diagram" aria-keyshortcuts="+ - 0"
    data-expanded-diagram={expanded || undefined}
    className={`cursor-grab touch-none overflow-auto select-none active:cursor-grabbing ${expanded
      ? 'relative flex min-h-0 flex-1 bg-canvas p-6 [container-type:size]' : 'absolute inset-0 rounded-field border border-solid border-line p-3'}`}
    onKeyDown={onKeyDown}>
    <img ref={content} src={url} alt={source} draggable={false} className="m-auto block h-auto max-w-none shrink-0" onLoad={onLoad} />
  </div>;
  if (expanded) return frame;
  // The frame is exactly as tall as the diagram at 100%, however much it is zoomed or panned inside. An unseen copy gives it that height.
  return <div className="relative">
    <div aria-hidden="true" className="invisible border border-solid border-transparent p-3">
      <img src={url} alt="" className="mx-auto block h-auto max-w-full" />
    </div>
    {frame}
  </div>;
}
