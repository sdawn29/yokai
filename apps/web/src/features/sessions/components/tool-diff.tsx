import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Actions, AgentToolCallView, DiffLine } from '@yokai/workbench-contract';
import { activityDiffLineLimit, diffLines, textLines } from '@yokai/workbench-contract';
import { ArrowDownIcon, ArrowRightIcon, ArrowUpIcon, Button, Chevron, SegmentedControl, SegmentedControlItem, FileTypeIcon, IconButton, Notice } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { workbenchClient } from '../../../platform/client';
import { lineSyntax } from './file-syntax';
import type { Segment } from './file-syntax';

type FileDiff = NonNullable<AgentToolCallView['diffs']>[number] & { before: string | null; after: string };
type OpenDiffLine = (diffLine: number, change?: number) => void;
type DiffView = ReturnType<typeof useLayout.getState>['diffView'];

export const diffLineStyle = { ' ': '', '-': 'bg-danger-soft', '+': 'bg-positive-soft' };
const signStyle = { ' ': 'text-subtle', '-': 'text-danger', '+': 'text-positive' };

/** Each side of a diff, coloured by line. */
export type DiffSyntax = { before: Segment[][]; after: Segment[][] };

export const diffSyntax = (path: string, before: string[], after: string[]): DiffSyntax =>
  ({ before: lineSyntax(path, before.join('')), after: lineSyntax(path, after.join('')) });

type DiffSection = { key: string; lines: DiffLine[]; fold?: boolean };
type DiffContext = { sections: DiffSection[]; expanded: ReadonlySet<string>; toggle(key: string): void };

function splitRows(lines: DiffLine[]) {
  const rows: { key: string; before?: DiffLine; after?: DiffLine }[] = [];
  let removed: DiffLine[] = [];
  let added: DiffLine[] = [];

  function appendChanges() {
    for (let index = 0; index < Math.max(removed.length, added.length); index++) {
      const before = removed[index];
      const after = added[index];
      rows.push({ key: before?.key ?? after!.key, before, after });
    }
    removed = [];
    added = [];
  }

  for (const line of lines) {
    if (line.sign === '-') removed.push(line);
    else if (line.sign === '+') added.push(line);
    else {
      appendChanges();
      rows.push({ key: line.key, before: line, after: line });
    }
  }
  appendChanges();
  return rows;
}

export function contextSections(lines: DiffLine[], hasChanges: boolean): DiffSection[] {
  if (!hasChanges) return [{ key: 'all', lines }];
  const context = 3;
  const sections: DiffSection[] = [];
  let visibleStart = 0;

  for (let start = 0; start < lines.length;) {
    if (lines[start]?.change !== undefined) {
      start++;
      continue;
    }
    let end = start + 1;
    while (end < lines.length && lines[end]?.change === undefined) end++;
    const from = start + (start > 0 ? context : 0);
    const to = end - (end < lines.length ? context : 0);
    if (to - from >= 2) {
      if (from > visibleStart) sections.push({ key: `visible-${visibleStart}`, lines: lines.slice(visibleStart, from) });
      sections.push({ key: `context-${lines[from]!.key}`, lines: lines.slice(from, to), fold: true });
      visibleStart = to;
    }
    start = end;
  }
  if (visibleStart < lines.length) sections.push({ key: `visible-${visibleStart}`, lines: lines.slice(visibleStart) });
  return sections;
}

function DiffBody({ sections, expanded, toggle, columns, renderRows }: DiffContext & {
  columns: number;
  renderRows(lines: DiffLine[]): ReactNode;
}) {
  const id = useId();
  return sections.map(({ key, lines, fold }) => {
    if (!fold) return <tbody key={key}>{renderRows(lines)}</tbody>;
    const open = expanded.has(key);
    const groupId = `${id}-${key}`;
    return <Fragment key={key}>
      <tbody>
        <tr>
          <td colSpan={columns} className="p-0">
            <Button aria-expanded={open} aria-controls={groupId} onClick={() => toggle(key)}
              className="min-h-6! w-full justify-start gap-2 rounded-none px-3 py-0 font-sans text-caption!
                text-subtle hover:bg-raised hover:text-ink">
              <Chevron open={open} />
              <span>{open ? 'Hide' : <span className="sr-only">Show</span>} {lines.length} unchanged lines</span>
            </Button>
          </td>
        </tr>
      </tbody>
      <tbody id={groupId} hidden={!open}>{open && renderRows(lines)}</tbody>
    </Fragment>;
  });
}

function LineNumber({ line, value, offset }: { line?: DiffLine; value?: number; offset: number }) {
  return <td className={`ps-2 pe-1 text-end align-top whitespace-nowrap tabular-nums select-none
    ${line ? `${diffLineStyle[line.sign]} ${signStyle[line.sign]}` : 'bg-ink/3'}`}>
    {value === undefined ? value : value + offset}{line && line.sign !== ' ' && <span className="ms-2 inline-block w-2 text-start">{line.sign === '-' ? '−' : '+'}</span>}
    {line?.sign === ' ' && <span aria-hidden="true" className="ms-2 inline-block w-2" />}
  </td>;
}

function LineContent({ line, syntax, onOpen, offset }: { line: DiffLine; syntax?: DiffSyntax; onOpen?: OpenDiffLine; offset: number }) {
  const { text, sign, old, next, target } = line;
  const segments = next === undefined ? syntax?.before[old! - 1] : syntax?.after[next - 1];
  const content = segments?.length ? segments.map((segment, index) => <span key={index} className={segment.className}>{segment.text}</span>)
    : text.replace(/\r?\n$/, '') || ' ';
  if (target === undefined || !onOpen) return <code className="block bg-transparent px-2 py-0">{content}</code>;
  return <Button className="min-h-0! w-full justify-start rounded-none px-2 py-0! text-start font-mono
    [font-size:inherit]! [line-height:inherit]! font-normal text-inherit! h-auto! [white-space:inherit]! hover:bg-ink/8!"
    onClick={() => onOpen(target, line.change)}>
    <span className="sr-only">{sign === '-' ? `Open line ${target + offset} for removed line ${old! + offset}:` : `Open added line ${target + offset}:`}</span>
    <code className="min-w-0 bg-transparent p-0">{content}</code>
  </Button>;
}

const currentChangeStyle = 'data-current-change:[&>td]:bg-raised';

function SplitDiff({ activeChange, syntax, onOpen, offset, wrap, ...context }: DiffContext & {
  wrap: boolean; activeChange: number; syntax?: DiffSyntax; onOpen?: OpenDiffLine; offset: number;
}) {
  const cell = `p-0 align-top ${wrap ? 'whitespace-pre-wrap wrap-anywhere' : 'min-w-56 whitespace-pre'}`;
  return <table className={`diff-source ${wrap ? 'w-full min-w-[28rem] table-fixed' : 'w-max min-w-full'} border-collapse font-mono text-xs leading-5 text-ink`}>
    <colgroup><col className="w-12" /><col /><col className="w-12" /><col /></colgroup>
    <thead className="sr-only">
      <tr><th scope="col">Old</th><th scope="col">Before</th><th scope="col">New</th><th scope="col">After</th></tr>
    </thead>
    <DiffBody {...context} columns={4} renderRows={(lines) =>
      splitRows(lines).map(({ key, before, after }) => <tr key={key} className={currentChangeStyle}
        data-current-change={(before?.change ?? after?.change) === activeChange ? '' : undefined}>
        <LineNumber line={before} value={before?.old} offset={offset} />
        <td className={`${cell} ${before ? diffLineStyle[before.sign] : 'bg-ink/3'}`}>
          {before && <LineContent line={before} syntax={syntax} onOpen={onOpen} offset={offset} />}
        </td>
        <LineNumber line={after} value={after?.next} offset={offset} />
        <td className={`${cell} ${after ? diffLineStyle[after.sign] : 'bg-ink/3'}`}>
          {after && <LineContent line={after} syntax={syntax} onOpen={onOpen} offset={offset} />}
        </td>
      </tr>)} />
  </table>;
}

/** The lines of one diff, side by side or in one column. Without `onOpen` they are only read. */
export function DiffTable({ view, sections, expanded, toggle, activeChange, syntax, onOpen, startLine = 1, wrap = view === 'split' }: DiffContext & {
  /** Folds long lines instead of letting them run past the edge. */
  wrap?: boolean;
  view: DiffView; activeChange: number; syntax?: DiffSyntax; onOpen?: OpenDiffLine; startLine?: number;
}) {
  const offset = startLine - 1;
  if (view === 'split') return <SplitDiff sections={sections} expanded={expanded} toggle={toggle} activeChange={activeChange} syntax={syntax} onOpen={onOpen} offset={offset} wrap={wrap} />;
  return <table className={`diff-source min-w-full border-collapse font-mono text-xs leading-5 text-ink ${wrap ? 'w-full whitespace-pre-wrap wrap-anywhere' : 'w-max whitespace-pre'}`}>
    <thead className="sr-only">
      <tr><th scope="col">Line</th><th scope="col">Change</th></tr>
    </thead>
    <DiffBody sections={sections} expanded={expanded} toggle={toggle} columns={2} renderRows={(lines) =>
      lines.map((row) => <tr key={row.key} className={`${diffLineStyle[row.sign]} ${currentChangeStyle}`}
        data-current-change={row.change === activeChange ? '' : undefined}>
        <LineNumber line={row} value={row.next ?? row.old} offset={offset} />
        <td className="w-full p-0">
          <LineContent line={row} syntax={syntax} onOpen={onOpen} offset={offset} />
        </td>
      </tr>)} />
  </table>;
}

function DiffViewSwitch() {
  const view = useLayout((state) => state.diffView);
  const setView = useLayout((state) => state.setDiffView);
  return <SegmentedControl aria-label="Diff view" value={view}
    onValueChange={(value) => { if (value === 'unified' || value === 'split') setView(value); }}
    className="inline-flex shrink-0 gap-0.5">
    {(['unified', 'split'] as const).map((value) => <SegmentedControlItem key={value} value={value}
      className="ui-control h-6 min-h-6 rounded-control px-2 text-caption text-subtle capitalize hover:text-ink
        aria-checked:bg-selected aria-checked:text-ink">{value === 'unified' ? 'Unified' : 'Split'}</SegmentedControlItem>)}
  </SegmentedControl>;
}

type ContextAction = Actions['setActivityDiffContext']['args'];
type PositionAction = Actions['setActivityDiffPosition']['args'];

export function ToolDiff({ scope, path, before, after, truncated, startLine, expandedContext, position, line, named, onOpen }: FileDiff & {
  /** Says which file it is, where the row above has not. */
  named: boolean;
  scope: Omit<ContextAction, 'path' | 'change'>; line?: number; onOpen(diffLine?: number): void;
}) {
  const view = useLayout((state) => state.diffView);
  const [change, setChange] = useState(position?.change ?? -1);
  const [contextError, setContextError] = useState<string>();
  const expanded = new Set(expandedContext);
  const viewport = useRef<HTMLDivElement>(null);
  const savedPosition = useRef(position);
  const pendingPosition = useRef<PositionAction>(undefined);
  const saveTimer = useRef<number>(undefined);
  const rendered = useRef<{ view: typeof view; change: number }>(undefined);
  const preserveScroll = useRef(false);
  const { lines: rows, changeCount, limited } = useMemo(() => {
    const previous = before?.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    const current = after.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    return {
      ...diffLines(previous.slice(0, activityDiffLineLimit), current.slice(0, activityDiffLineLimit)),
      limited: previous.length > activityDiffLineLimit || current.length > activityDiffLineLimit,
    };
  }, [before, after]);
  const sections = useMemo(() => contextSections(rows, changeCount > 0), [rows, changeCount]);
  const syntax = useMemo(() => diffSyntax(path, textLines(before ?? '').slice(0, activityDiffLineLimit),
    textLines(after).slice(0, activityDiffLineLimit)), [path, before, after]);
  const activeChange = Math.min(change, changeCount - 1);
  const hasPrevious = activeChange > 0;
  const hasNext = activeChange < changeCount - 1;
  async function updateContext(change: ContextAction['change']) {
    setContextError(undefined);
    try {
      await workbenchClient.agents.setActivityDiffContext({ ...scope, path, change });
    } catch (error) {
      setContextError(error instanceof Error ? error.message : 'Could not save the diff context.');
    }
  }
  function toggle(key: string) {
    void updateContext({ type: 'section', key, expanded: !expanded.has(key) });
  }

  const flushPosition = useCallback(() => {
    if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    const request = pendingPosition.current;
    pendingPosition.current = undefined;
    if (request) void workbenchClient.agents.setActivityDiffPosition(request).catch(() => {
      setContextError('Could not save the diff position.');
    });
  }, []);

  function recordPosition(element: HTMLDivElement, immediate = false) {
    const scroll = { top: Math.max(0, Math.round(element.scrollTop)), left: Math.max(0, Math.round(element.scrollLeft)) };
    const selected = activeChange < 0 ? undefined : activeChange;
    const previous = savedPosition.current?.[view];
    if (previous?.top === scroll.top && previous.left === scroll.left && savedPosition.current?.change === selected) return;
    savedPosition.current = { ...savedPosition.current, [view]: scroll, change: selected };
    // IPC validation refuses undefined values, so leave the change out until one is selected.
    pendingPosition.current = { ...scope, path, view, scroll, ...(selected !== undefined && { change: selected }) };
    if (immediate) flushPosition();
    else if (saveTimer.current === undefined) {
      flushPosition();
      saveTimer.current = window.setTimeout(flushPosition, 120);
    }
  }

  useEffect(() => {
    window.addEventListener('blur', flushPosition);
    window.addEventListener('pagehide', flushPosition);
    return () => {
      window.removeEventListener('blur', flushPosition);
      window.removeEventListener('pagehide', flushPosition);
      flushPosition();
    };
  }, [flushPosition]);

  function openLine(diffLine: number, selected?: number) {
    if (selected !== undefined && selected !== activeChange) {
      preserveScroll.current = true;
      setChange(selected);
    }
    onOpen(diffLine);
  }

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const previous = rendered.current;
    if (!previous || previous.view !== view) {
      flushPosition();
      const scroll = savedPosition.current?.[view];
      element.scrollTop = scroll?.top ?? 0;
      element.scrollLeft = scroll?.left ?? 0;
    }
    if (previous && (previous.view !== view || previous.change !== activeChange) && !preserveScroll.current) {
      const target = element.querySelector('[data-current-change]');
      if (target) {
        const headerHeight = element.querySelector('thead')?.getBoundingClientRect().height ?? 0;
        element.scrollTop += target.getBoundingClientRect().top - element.getBoundingClientRect().top - headerHeight;
      }
    }
    preserveScroll.current = false;
    rendered.current = { view, change: activeChange };
    if (previous) recordPosition(element, true);
  }, [activeChange, rows, view]);

  const nameStart = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
  const reported = `${path}${line ? `:${line}` : ''}`;
  return <div className="min-w-0">
    <div className="rule-b flex min-h-9 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-1 text-xs">
      {named && <>
        <FileTypeIcon path={path} />
        <Button aria-label={reported} title={reported} onClick={() => onOpen()}
          className="min-w-0 px-0 text-start font-mono text-xs! text-ink hover:underline">
          <span className="min-w-0 wrap-anywhere">{path.slice(nameStart)}{line ? `:${line}` : ''}</span>
        </Button>
      </>}
      <span aria-hidden="true" className="min-w-0 flex-1 truncate text-subtle">{path.slice(0, Math.max(0, nameStart - 1))}</span>
      {changeCount > 0 && <div className="ms-auto flex shrink-0 items-center gap-0.5" role="group" aria-label="Change navigation">
        <span role="status" className="px-1 text-caption text-subtle tabular-nums">
          {activeChange < 0 ? `${changeCount} ${changeCount === 1 ? 'change' : 'changes'}` : `Change ${activeChange + 1} of ${changeCount}`}
        </span>
        <IconButton label="Previous change" aria-disabled={!hasPrevious} onClick={() => { if (hasPrevious) setChange(activeChange - 1); }}><ArrowUpIcon size={16} /></IconButton>
        <IconButton label="Next change" aria-disabled={!hasNext} onClick={() => { if (hasNext) setChange(activeChange + 1); }}><ArrowDownIcon size={16} /></IconButton>
      </div>}
      {rows.length > 0 && <DiffViewSwitch />}
      {!named && <IconButton label={reported} hint="Open file" onClick={() => onOpen()}><ArrowRightIcon size={16} /></IconButton>}
    </div>
    {contextError && <Notice form="line" className="rule-b px-3 py-2">{contextError}</Notice>}
    {rows.length > 0 && <div ref={viewport} role="region" tabIndex={0} aria-label={`Changes to ${path}`}
      onScroll={(event) => recordPosition(event.currentTarget)}
      className="max-h-52 overflow-auto overscroll-x-contain py-1 [&_.diff-source]:leading-5.5 [overflow-anchor:none]">
      <DiffTable view={view} sections={sections} expanded={expanded} toggle={toggle} activeChange={activeChange} syntax={syntax} onOpen={openLine} startLine={startLine} />
    </div>}
    {(truncated || limited) &&
      <p className="rule-t px-3 py-1 text-muted">Diff preview truncated.</p>}
  </div>;
}
