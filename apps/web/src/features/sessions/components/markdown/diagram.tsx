import { use, useEffect, useState, useSyncExternalStore } from 'react';
import { CodeBlock } from './code-block';
import { StreamingContext } from './context';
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

  const picture = drawn?.source === source && drawn.dark === dark ? drawn : undefined;
  return <div className="flex min-w-0 flex-col gap-1">
    {shown === 'diagram' && picture?.url
      ? <div tabIndex={0} role="region" aria-label="Diagram" className="max-h-128 overflow-auto rounded-field border border-solid border-line p-3">
        <img src={picture.url} alt={source} className="mx-auto block max-w-full" />
      </div>
      : <CodeBlock language="mermaid">{children}</CodeBlock>}
    {picture?.error && <p role="status" className="text-xs text-muted">Couldn’t draw this diagram. {picture.error}</p>}
    {picture?.url && <button type="button" className="self-end rounded-control px-1.5 text-xs text-subtle hover:bg-raised hover:text-ink"
      onClick={() => setShown(shown === 'diagram' ? 'source' : 'diagram')}>{shown === 'diagram' ? 'Show source' : 'Show diagram'}</button>}
  </div>;
}
