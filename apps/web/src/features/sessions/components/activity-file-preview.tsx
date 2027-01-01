import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Actions, WorkspaceScroll } from '@yokai/workbench-contract';
import { Tooltip, FileTypeIcon, Notice, Loading } from '@yokai/ui';
import { fileSyntax } from './file-syntax';
import { usePreferences } from '../../../app/preferences';

export type ActivityFileRequest = Omit<Actions['readActivityFile']['args'], 'requestId'>;
type FilePreview = Actions['readWorkspaceFile']['result'] & { line?: number };

/** Names the file the Files tab is showing, across its tree and preview. */
export function FileHeader({ path, display, actions, leading }: {
  /** Sits before the name: a phone's way back to the tree. */
  leading?: ReactNode;
  path: string;
  /** The path relative to its workspace folder. */
  display: string;
  /** Sits at the right end of the header. */
  actions: ReactNode;
}) {
  const split = Math.max(display.lastIndexOf('/'), display.lastIndexOf('\\'));

  return <div className={leading ? 'flex shrink-0 items-center gap-1 px-1 pb-2' : 'rule-b flex min-h-9 shrink-0 flex-wrap items-center gap-1 ps-3 pe-2 py-1'}>
    {leading}
    <Tooltip text={path} side="bottom">
      {/* The tooltip trigger brings a button's border and fill; a heading has neither. */}
      <h2 className={`min-w-0 flex-1 border-0! bg-transparent! p-0! shadow-none! ${leading ? 'grid justify-start! justify-items-start text-start text-ui [&>span]:max-w-full [&>span:last-child]:text-caption' : 'flex basis-32 items-center justify-start! gap-2 overflow-hidden text-xs'}`}>
        {!leading && <FileTypeIcon path={display} />}
        <span className="min-w-0 shrink truncate font-semibold">{display.slice(split + 1)}</span>
        <span className="min-w-0 flex-1 truncate text-subtle">{display.slice(0, Math.max(0, split))}</span>
      </h2>
    </Tooltip>
    <span className={leading ? 'flex shrink-0 items-center gap-1' : 'ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1'}>{actions}</span>
  </div>;
}

export function ActivityFilePreview({ path, file, error, focusPreview, scroll, onScroll }: {
  path: string;
  file?: FilePreview;
  error?: string;
  focusPreview: boolean;
  scroll?: WorkspaceScroll;
  onScroll(element: HTMLPreElement): void;
}) {
  const preview = useRef<HTMLPreElement>(null);
  const target = useRef<HTMLElement>(null);
  const text = file?.text ?? '';
  const filename = file?.path ?? path;
  const tokens = useMemo(() => fileSyntax(filename, text), [filename, text]);
  const lines = useMemo(() => text.split('\n'), [text]);
  const { wrapLines, lineNumbers } = usePreferences();
  // Wrapped, a line is as tall as it needs, so its number has to share a row with it. Tokens are cut at line ends once.
  const rows = useMemo(() => {
    if (!wrapLines) return [];
    const result: ReactNode[][] = [[]];
    for (const { start, end, className } of tokens) {
      text.slice(start, end).split('\n').forEach((part, index) => {
        if (index) result.push([]);
        if (part) result.at(-1)!.push(<span key={`${start}:${index}`} className={className}>{part}</span>);
      });
    }
    // The newline that ends the last line does not start another one.
    if (text.endsWith('\n') && result.length > 1) result.pop();
    return result;
  }, [wrapLines, tokens, text]);
  const numbers = useMemo(() => lines.slice(0, text.endsWith('\n') && lines.length > 1 ? -1 : undefined).map((_, index) => index + 1), [lines, text]);
  const line = file?.line;
  const selected = line && line <= lines.length ? line : undefined;
  const start = selected && selected > 1 ? lines.slice(0, selected - 1).join('\n').length + 1 : 0;
  const end = selected ? start + lines[selected - 1]!.length : 0;

  useLayoutEffect(() => {
    const element = preview.current;
    if (!element || !file) return;
    if (focusPreview) element.focus({ preventScroll: true });
    element.scrollTop = scroll?.top ?? (target.current ? Math.max(0, target.current.offsetTop - element.clientHeight / 2) : 0);
    element.scrollLeft = scroll?.left ?? 0;
  }, [file, focusPreview, scroll, wrapLines]);

  function source(from: number, to: number) {
    return tokens.flatMap(({ start, end, className }) => {
      const left = Math.max(from, start);
      const right = Math.min(to, end);
      return left < right ? [<span key={left} className={className}>{text.slice(left, right)}</span>] : [];
    });
  }

  return <section aria-label="Activity file" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
    {selected && <p className="rule-b shrink-0 bg-raised px-3 py-1 text-xs font-medium text-muted">Line {selected}</p>}
    {error ? <Notice className="m-3" title="The file could not be opened">{error}</Notice>
      : file && wrapLines ? <pre ref={preview} aria-label="Selected file preview" tabIndex={0}
        onScroll={(event) => onScroll(event.currentTarget)}
        className="file-source dock-space relative min-h-0 flex-1 overflow-auto overscroll-contain [overflow-anchor:none] font-mono text-xs leading-5">
        <code key={file.path} className="motion-change hljs block min-h-full py-2">
          {rows.map((row, index) => <span key={index} ref={index + 1 === selected ? target : undefined}
            className={`grid ${lineNumbers ? 'grid-cols-[3rem_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]'} ${index + 1 === selected ? 'bg-selected' : ''}`}>
            {lineNumbers && <span aria-hidden="true" data-line-numbers className="border-e border-line px-2 text-end text-subtle tabular-nums select-none">{index + 1}</span>}
            <span className="ps-3 pe-3 whitespace-pre-wrap wrap-anywhere">{row.length ? row : ' '}</span>
          </span>)}
        </code>
      </pre>
      : file ? <pre ref={preview} aria-label="Selected file preview" tabIndex={0}
        onScroll={(event) => onScroll(event.currentTarget)}
        className="file-source dock-space relative min-h-0 flex-1 overflow-auto overscroll-contain [overflow-anchor:none]
          font-mono text-xs leading-5 whitespace-pre">
        <span key={file.path} className="motion-change grid w-max min-w-full grid-cols-[auto_1fr]">
          {lineNumbers && <span aria-hidden="true" data-line-numbers
            className="sticky start-0 z-10 min-w-9 border-e border-line bg-canvas px-2 py-2 text-end text-subtle tabular-nums select-none">
            {selected ? <>
              {selected > 1 && numbers.slice(0, selected - 1).join('\n') + '\n'}
              <span className="inline-block w-full bg-selected font-semibold text-ink">{selected}</span>
              {selected < numbers.length && '\n' + numbers.slice(selected).join('\n')}
            </> : numbers.join('\n')}
          </span>}
          <code className={`hljs min-w-full py-2 ps-3 pe-3 ${lineNumbers ? '' : 'col-span-2'}`}>
            {selected ? <>
              {source(0, start)}
              <mark ref={target} className="inline-block min-w-full bg-selected text-ink">
                {end > start ? source(start, end) : ' '}
              </mark>
              {source(end, text.length)}
            </> : source(0, text.length)}
          </code>
        </span>
      </pre>
        : <Loading className="p-3">Opening file</Loading>}
  </section>;
}
