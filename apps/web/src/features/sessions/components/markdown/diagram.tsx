import { use, useEffect, useId, useState, useSyncExternalStore } from 'react';
import { Card, CopyButton, ExpandIcon, FileTypeIcon, IconButton, Notice } from '@yokai/ui';
import { workbenchClient } from '../../../../platform/client';
import { CodeBlock } from './code-block';
import { StreamingContext } from './context';
import { PictureFrame, PictureModal } from '../picture-viewer';
import { useViewerZoom, ZoomButtons } from '../viewer-zoom';
import { ViewToggle } from '../view-toggle';
import { drawDiagram } from './draw-diagram';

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

  const controls = useViewerZoom<HTMLImageElement>();
  const [open, setOpen] = useState(false);
  const trigger = useId();
  const picture = drawn?.source === source && drawn.dark === dark ? drawn : undefined;
  return <div className="flex min-w-0 flex-col gap-1">
    {picture?.url ? <Card icon={<FileTypeIcon path="diagram.mmd" />} title="Diagram" actions={<>
      {shown === 'diagram' && <ZoomButtons controls={controls} />}
      <ViewToggle label="Diagram view" preview={shown === 'diagram'} onChange={(preview) => setShown(preview ? 'diagram' : 'source')} />
      <CopyButton label="Copy source" onCopy={() => workbenchClient.agents.copyReplyCode(source)} />
      {shown === 'diagram' && <IconButton id={trigger} label="Expand diagram" aria-haspopup="dialog" onClick={() => setOpen(true)}><ExpandIcon size={16} /></IconButton>}
    </>}>
      {shown === 'diagram' ? <PictureFrame controls={controls} label="Diagram" url={picture.url} alt={source} />
        : <pre tabIndex={0} aria-label="Diagram source" className="rule-t max-w-full overflow-x-auto overscroll-x-contain px-3 py-2 font-mono text-xs leading-5 whitespace-pre">{children}</pre>}
      <PictureModal title="Mermaid diagram" label="Diagram" url={picture.url} alt={source} open={open} onOpenChange={setOpen}
        trigger={trigger} closeLabel="Close expanded diagram" />
    </Card> : <CodeBlock language="mermaid">{children}</CodeBlock>}
    {picture?.error && <Notice role="status" form="line">Couldn’t draw this diagram. {picture.error}</Notice>}
  </div>;
}
