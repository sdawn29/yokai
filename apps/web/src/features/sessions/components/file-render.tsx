import { useRef } from 'react';
import { CodeIcon, EyeIcon, SegmentedControl, SegmentedControlItem, Tooltip } from '@yokai/ui';
import { MarkdownReply } from './markdown/markdown-reply';

/** The kind of rendering a file can have besides its source. */
export function renderKind(path: string): 'markdown' | 'html' | undefined {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return /^(md|markdown|mdx)$/u.test(extension) ? 'markdown' : /^html?$/u.test(extension) ? 'html' : undefined;
}

export function ViewToggle({ preview, onChange, label = 'File view' }: { preview: boolean; onChange(preview: boolean): void; label?: string }) {
  return <SegmentedControl aria-label={label} value={preview ? 'preview' : 'code'} onValueChange={(next) => onChange(next === 'preview')}
    className="flex shrink-0 gap-0.5 rounded-control bg-inset p-0.5">
    {([['code', 'Code', CodeIcon], ['preview', 'Preview', EyeIcon]] as const).map(([value, name, Icon]) =>
      <Tooltip key={value} text={name} side="bottom">
        <SegmentedControlItem value={value} aria-label={name}
          className="ui-control grid size-6 place-items-center rounded-control border-0 bg-transparent p-0 text-muted hover:text-ink aria-checked:bg-selected aria-checked:text-ink">
          <Icon size={14} />
        </SegmentedControlItem>
      </Tooltip>)}
  </SegmentedControl>;
}

/** A file drawn as the page it describes. HTML runs in the same sandboxed, network-less frame an agent's pages use. */
export function RenderedFile({ kind, text }: { kind: 'markdown' | 'html'; text: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  if (kind === 'markdown') return <div aria-label="Rendered file" tabIndex={0} className="min-h-0 flex-1 overflow-auto overscroll-contain p-4 text-sm">
    <MarkdownReply text={text} />
  </div>;
  // The frame takes one page, so new text is a new frame.
  return <iframe key={text} ref={frame} title="Rendered file" sandbox="allow-scripts" src={new URL('visual.html', document.baseURI).href}
    className="min-h-0 w-full flex-1 border-0 bg-white"
    // Its origin is its own, so it can only be addressed as any.
    onLoad={() => frame.current?.contentWindow?.postMessage({ html: text, style: ':root{color-scheme:light}body{margin:0;font:14px/1.5 system-ui,sans-serif}' }, '*')} />;
}
