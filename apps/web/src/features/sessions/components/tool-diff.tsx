import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Actions, AgentToolCall } from '@yokai/workbench-contract';
import { activityDiffLineLimit } from '@yokai/workbench-contract';
import { Button, ChevronDownIcon, SegmentedControl, SegmentedControlItem } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { workbenchClient } from '../../../platform/client';

type FileDiff = NonNullable<AgentToolCall['diffs']>[number];
type OpenDiffLine = (diffLine: number, change?: number) => void;

const lineStyle = {
  ' ': '',
  '-': 'bg-danger/7 text-danger',
  '+': 'bg-positive/7 text-positive',
};

type DiffLine = {
  sign: keyof typeof lineStyle;
  text: string;
  key: string;
  old?: number;
  next?: number;
  target?: number;
  change?: number;
};

type DiffSection = { key: string; lines: DiffLine[]; fold?: boolean };
type DiffContext = { sections: DiffSection[]; expanded: ReadonlySet<string>; toggle(key: string): void };

function diffLines(before: string[], after: string[]) {
  const columns = after.length + 1;
  const common = new Uint16Array((before.length + 1) * columns);
  for (let oldLine = before.length - 1; oldLine >= 0; oldLine--) {
    for (let newLine = after.length - 1; newLine >= 0; newLine--) {
      const cell = oldLine * columns + newLine;
      common[cell] = before[oldLine] === after[newLine] ? 1 + common[cell + columns + 1]!
        : Math.max(common[cell + columns]!, common[cell + 1]!);
    }
  }

  const lines: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  let change = -1;
  while (oldLine < before.length || newLine < after.length) {
    if (oldLine < before.length && before[oldLine] === after[newLine]) {
      lines.push({ sign: ' ', text: before[oldLine]!, key: `before-${oldLine}`, old: oldLine + 1, next: newLine + 1 });
      oldLine++;
      newLine++;
    } else {
      if (lines.at(-1)?.change === undefined) change++;
      if (oldLine < before.length && (newLine === after.length ||
        common[(oldLine + 1) * columns + newLine]! >= common[oldLine * columns + newLine + 1]!)) {
        lines.push({ sign: '-', text: before[oldLine]!, key: `before-${oldLine}`, old: oldLine + 1,
          target: Math.min(newLine + 1, Math.max(1, after.length)), change });
        oldLine++;
      } else {
        lines.push({ sign: '+', text: after[newLine]!, key: `after-${newLine}`, next: newLine + 1, target: newLine + 1, change });
        newLine++;
      }
    }
  }
  return { lines, changeCount: change + 1 };
}

export function countChanges({ before, after }: Pick<FileDiff, 'before' | 'after'>) {
  const split = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g)?.slice(0, activityDiffLineLimit) ?? [];
  const { lines } = diffLines(split(before ?? ''), split(after));
  return { added: lines.filter(({ sign }) => sign === '+').length, removed: lines.filter(({ sign }) => sign === '-').length };
}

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

function contextSections(lines: DiffLine[], hasChanges: boolean): DiffSection[] {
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
          <td colSpan={columns} className="rule-b border-t border-line bg-panel/60 p-0">
            <Button aria-expanded={open} aria-controls={groupId} onClick={() => toggle(key)}
              className="group w-full justify-start px-2 font-sans text-xs! text-muted">
              <ChevronDownIcon size={13} className="shrink-0 group-aria-expanded:rotate-180" />
              {open ? 'Hide' : 'Show'} {lines.length} unchanged lines
            </Button>
          </td>
        </tr>
      </tbody>
      <tbody id={groupId} hidden={!open}>{open && renderRows(lines)}</tbody>
    </Fragment>;
  });
}

function LineContent({ line, onOpen }: { line: DiffLine; onOpen: OpenDiffLine }) {
  const { sign, text, old, target } = line;
  const content = `${sign} ${text.replace(/\r?\n$/, '')}`;
  if (target === undefined) return <code className="block px-2">{content}</code>;
  return <Button className="min-h-0! w-full justify-start rounded-none px-2 py-0.5 text-start font-mono
    text-xs! leading-5! font-normal text-inherit! hover:bg-white/8!"
    onClick={() => onOpen(target, line.change)}>
    <span className="sr-only">{sign === '-' ? `Open line ${target} for removed line ${old}:` : `Open added line ${target}:`}</span>
    <code className="min-w-0">{content}</code>
  </Button>;
}

const numberCell = 'border-e border-edge px-2 align-top text-end text-muted tabular-nums';
const heading = 'rule-b px-2 py-1 font-medium';
const currentChangeStyle = 'data-current-change:[&>td]:bg-raised/60';

function SplitDiff({ activeChange, onOpen, ...context }: DiffContext & {
  activeChange: number; onOpen: OpenDiffLine;
}) {
  return <table className="w-full min-w-[28rem] table-fixed border-collapse font-mono text-xs leading-5">
    <colgroup><col className="w-10" /><col /><col className="w-10" /><col /></colgroup>
    <thead className="sticky top-0 z-10 bg-panel text-muted">
      <tr>
        <th scope="col" className={`${heading} text-end`}>Old</th>
        <th scope="col" className={`${heading} text-start`}>Before</th>
        <th scope="col" className={`${heading} border-s border-edge text-end`}>New</th>
        <th scope="col" className={`${heading} text-start`}>After</th>
      </tr>
    </thead>
    <DiffBody {...context} columns={4} renderRows={(lines) =>
      splitRows(lines).map(({ key, before, after }) => <tr key={key} className={currentChangeStyle}
        data-current-change={(before?.change ?? after?.change) === activeChange ? '' : undefined}>
        <td className={`${numberCell} ${before ? lineStyle[before.sign] : 'bg-inset/30'}`}>{before?.old}</td>
        <td className={`p-0 align-top whitespace-pre-wrap wrap-anywhere ${before ? lineStyle[before.sign] : 'bg-inset/30'}`}>
          {before && <LineContent line={before} onOpen={onOpen} />}
        </td>
        <td className={`${numberCell} border-s ${after ? lineStyle[after.sign] : 'bg-inset/30'}`}>{after?.next}</td>
        <td className={`p-0 align-top whitespace-pre-wrap wrap-anywhere ${after ? lineStyle[after.sign] : 'bg-inset/30'}`}>
          {after && <LineContent line={after} onOpen={onOpen} />}
        </td>
      </tr>)} />
  </table>;
}

type ContextAction = Actions['setActivityDiffContext']['args'];
type PositionAction = Actions['setActivityDiffPosition']['args'];

export function ToolDiff({ scope, path, before, after, truncated, expandedContext, position, line, onOpen }: FileDiff & {
  scope: Omit<ContextAction, 'path' | 'change'>; line?: number; onOpen(diffLine?: number): void;
}) {
  const view = useLayout((state) => state.diffView);
  const setView = useLayout((state) => state.setDiffView);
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
  const foldKeys = sections.filter(({ fold }) => fold).map(({ key }) => key);
  const canExpandAll = foldKeys.some((key) => !expanded.has(key));
  const canCollapseAll = foldKeys.some((key) => expanded.has(key));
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
    pendingPosition.current = { ...scope, path, view, scroll, change: selected };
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

  return <div className="ui-overlay-surface min-w-0 overflow-hidden rounded-field">
    <div className="rule-b flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 bg-white/4 px-1 py-0.5">
      <Button className="max-w-full text-start font-mono underline decoration-ink/35 underline-offset-2" onClick={() => onOpen()}>
        <span className="min-w-0 wrap-anywhere">{path}{line ? `:${line}` : ''}</span>
      </Button>
      {changeCount > 0 && <div className="ms-auto flex shrink-0 items-center gap-0.5" role="group" aria-label="Change navigation">
        <span role="status" className="px-1 text-xs text-muted tabular-nums">
          {activeChange < 0 ? `${changeCount} ${changeCount === 1 ? 'change' : 'changes'}` : `Change ${activeChange + 1} of ${changeCount}`}
        </span>
        <Button aria-label="Previous change" title="Previous change" aria-disabled={!hasPrevious}
          className="px-1 text-muted aria-disabled:opacity-40"
          onClick={() => { if (hasPrevious) setChange(activeChange - 1); }}>
          <ChevronDownIcon size={14} className="rotate-180" />
        </Button>
        <Button aria-label="Next change" title="Next change" aria-disabled={!hasNext}
          className="px-1 text-muted aria-disabled:opacity-40"
          onClick={() => { if (hasNext) setChange(activeChange + 1); }}>
          <ChevronDownIcon size={14} />
        </Button>
      </div>}
      {foldKeys.length > 0 && <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Unchanged lines">
        <Button aria-disabled={!canExpandAll} className="px-2 text-xs! text-muted aria-disabled:opacity-40"
          onClick={() => { if (canExpandAll) void updateContext({ type: 'all', expanded: foldKeys }); }}>Expand All</Button>
        <Button aria-disabled={!canCollapseAll} className="px-2 text-xs! text-muted aria-disabled:opacity-40"
          onClick={() => { if (canCollapseAll) void updateContext({ type: 'all', expanded: [] }); }}>Collapse All</Button>
      </div>}
      {rows.length > 0 && <SegmentedControl aria-label="Diff view" value={view}
        onValueChange={(value) => { if (value === 'unified' || value === 'split') setView(value); }}
        className="ui-inset inline-flex shrink-0 gap-0.5 p-0.5">
        <SegmentedControlItem value="unified" className="ui-control min-h-control rounded-control px-2 text-xs
          text-muted hover:text-ink aria-checked:bg-selected aria-checked:text-ink">Unified</SegmentedControlItem>
        <SegmentedControlItem value="split" className="ui-control min-h-control rounded-control px-2 text-xs
          text-muted hover:text-ink aria-checked:bg-selected aria-checked:text-ink">Split</SegmentedControlItem>
      </SegmentedControl>}
    </div>
    {contextError && <p role="alert" className="rule-b px-2 py-1 text-muted">{contextError}</p>}
    {rows.length > 0 && <div ref={viewport} role="region" tabIndex={0} aria-label={`Changes to ${path}`}
      onScroll={(event) => recordPosition(event.currentTarget)}
      className="max-h-52 overflow-auto overscroll-x-contain [overflow-anchor:none]">
      {view === 'split' ? <SplitDiff sections={sections} expanded={expanded} toggle={toggle} activeChange={activeChange} onOpen={openLine} />
        : <table className="w-max min-w-full border-collapse font-mono text-xs leading-5 whitespace-pre">
        <thead className="sticky top-0 z-10 bg-panel text-muted">
          <tr>
            <th scope="col" className="rule-b px-2 py-1 text-end font-medium">Old</th>
            <th scope="col" className="rule-b px-2 py-1 text-end font-medium">New</th>
            <th scope="col" className="rule-b w-full px-2 py-1 text-start font-medium">Change</th>
          </tr>
        </thead>
        <DiffBody sections={sections} expanded={expanded} toggle={toggle} columns={3} renderRows={(lines) =>
          lines.map((row) => <tr key={row.key} className={`${lineStyle[row.sign]} ${currentChangeStyle}`}
              data-current-change={row.change === activeChange ? '' : undefined}>
              <td className={numberCell}>{row.old}</td>
              <td className={numberCell}>{row.next}</td>
              <td className="p-0">
                <LineContent line={row} onOpen={openLine} />
              </td>
            </tr>)} />
      </table>}
    </div>}
    {(truncated || limited) &&
      <p className="rule-t px-2.5 py-1 text-muted">Diff preview truncated.</p>}
  </div>;
}
