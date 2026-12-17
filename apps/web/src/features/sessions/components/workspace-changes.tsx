import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { changedFiles, workspaceTreeWidth } from '@yokai/workbench-contract';
import type { Actions, AgentTurn, ChangesState, WorkspaceChange, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, CheckIcon, ChevronLeftIcon, ChevronRightIcon, FileTextIcon, Resizable, ResizableHandle,
  ResizablePanel, RetryIcon, SegmentedControl, SegmentedControlItem, Tooltip, TreeViewIcon, FileTypeIcon } from '@yokai/ui';
import type { ReactNode } from 'react';
import { PatchView } from './changed-files';
import { turnPatches } from './turn-diff';
import type { TurnPatch } from './turn-diff';
import { useLayout } from '../../../app/layout-state';
import { workbenchClient } from '../../../platform/client';
import { useListMinShare } from './use-list-min-share';
import { nameIn, splitName } from './workspace-names';
import { contextSections, countChanges, diffLines, diffSyntax, DiffTable, DiffViewSwitch, textLines } from './tool-diff';

/** Longer files are cut here; their diff says so. */
const lineLimit = 2000;
/** Below this many pixels the file list goes under the diff, which then has the pane's full width. */
const stackBelow = 480;

type Source = NonNullable<ChangesState['source']>;
type FileDiff = { before?: string | null; after: string; truncated?: boolean; startLine?: number };
type ChangedFile = {
  path: string;
  status: WorkspaceChange['status'];
  diffs: FileDiff[];
  patch?: TurnPatch;
  added?: number;
  removed?: number;
  skipped?: WorkspaceChange['skipped'];
  /** Set for a file an agent edited: the call that did it, which can read the file. */
  toolCallId?: string;
};

const statusName = { A: 'added', M: 'modified', D: 'deleted' };
const statusStyle = { A: 'text-positive', M: 'text-subtle', D: 'text-danger' };
const skippedText = { binary: 'Binary file, not shown.', large: 'Too large to show.', unreadable: 'This file could not be read.' };

/** Stands for a file's diff, so a viewed mark lasts until the diff is a different one. */
function fingerprint({ status, diffs, patch, skipped }: ChangedFile) {
  const text = JSON.stringify([status, skipped, patch, diffs.map(({ before, after }) => [before, after])]);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return `${(hash >>> 0).toString(36)}-${text.length.toString(36)}`;
}

/** What the turn's completed edits touched, with each file's edits in the order they happened. */
function turnFiles(turn: AgentTurn | undefined): ChangedFile[] {
  const patches = turnPatches(turn?.turnDiff);
  const calls = turn?.toolCalls ?? [];
  if (patches) return patches.map((patch) => {
    const edit = calls.find((call) => call.kind === 'edit' && call.status === 'completed' &&
      call.diffs?.some(({ path }) => path === patch.path));
    return { path: patch.path, added: patch.added, removed: patch.removed, toolCallId: edit?.id,
      status: patch.status, patch, diffs: [] };
  });
  const edits = calls.filter((call) => call.kind === 'edit' && call.status === 'completed').flatMap((call) => call.diffs ?? []);
  return changedFiles(calls, countChanges).map((file) => {
    const diffs = edits.filter(({ path }) => path === file.path);
    return { ...file, status: diffs[0]?.before == null ? 'A' : 'M', diffs };
  });
}

function uncommittedFiles(result: Actions['readWorkspaceChanges']['result'] | undefined): ChangedFile[] {
  return (result?.files ?? []).map(({ path, status, before, after, skipped }) => {
    if (skipped) return { path, status, skipped, diffs: [] };
    const previous = textLines(before ?? '');
    const current = textLines(after ?? '');
    const truncated = previous.length > lineLimit || current.length > lineLimit;
    const { lines } = diffLines(previous.slice(0, lineLimit), current.slice(0, lineLimit));
    return {
      path, status, diffs: [{ before, after: after ?? '', truncated }],
      ...(!truncated && { added: lines.filter(({ sign }) => sign === '+').length, removed: lines.filter(({ sign }) => sign === '-').length }),
    };
  });
}

;

function Counts({ added, removed }: { added?: number; removed?: number }) {
  if (added === undefined || removed === undefined) return null;
  return <span className="shrink-0 tabular-nums">
    <span className="text-positive">+{added}</span> <span className="text-danger">−{removed}</span>
  </span>;
}

function IconButton({ label, children, disabled, pressed, onClick }: {
  label: string; children: ReactNode; disabled?: boolean; pressed?: boolean; onClick(): void;
}) {
  return <Tooltip text={label} side="bottom">
    <Button aria-label={label} aria-disabled={disabled} aria-pressed={pressed} onClick={() => { if (!disabled) onClick(); }}
      className="size-7 min-h-7! shrink-0 justify-center rounded-control! p-0 text-muted aria-disabled:opacity-40 aria-pressed:bg-selected aria-pressed:text-ink">
      {children}
    </Button>
  </Tooltip>;
}

/** One recorded or uncommitted edit, with its unchanged lines folded. */
function Diff({ path, before, after, truncated, startLine }: FileDiff & { path: string }) {
  const view = useLayout((state) => state.diffView);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const { lines, changeCount, limited } = useMemo(() => {
    const previous = textLines(before ?? '');
    const current = textLines(after);
    return { ...diffLines(previous.slice(0, lineLimit), current.slice(0, lineLimit)), limited: previous.length > lineLimit || current.length > lineLimit };
  }, [before, after]);
  const sections = useMemo(() => contextSections(lines, changeCount > 0), [lines, changeCount]);
  const syntax = useMemo(() => diffSyntax(path, textLines(before ?? '').slice(0, lineLimit), textLines(after).slice(0, lineLimit)),
    [path, before, after]);
  return <>
    {lines.length ? <DiffTable view={view} sections={sections} expanded={expanded} activeChange={-1} syntax={syntax} startLine={startLine} toggle={(key) => setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    })} /> : <p className="px-3 py-1 text-xs text-muted">This file is empty.</p>}
    {(truncated || limited) && <p className="rule-t px-3 py-1 text-xs text-muted">Diff preview truncated.</p>}
  </>;
}

export function WorkspaceChanges({ scope, saved, turn, onOpenFile, onOpenActivity }: {
  scope: WorkspaceScope;
  saved?: ChangesState;
  turn?: AgentTurn;
  onOpenFile(path: string): void;
  onOpenActivity(turnId: string, toolCallId: string, path: string): void;
}) {
  const [source, setSource] = useState<Source>(saved?.source ?? 'turn');
  // Another surface, such as the Summary card, can ask for a source while this one is open.
  const askedSource = saved?.source;
  useEffect(() => { if (askedSource) setSource(askedSource); }, [askedSource]);
  const [listHidden, setListHidden] = useState(saved?.listHidden ?? false);
  const [measure, minShare, stacked] = useListMinShare(stackBelow);
  const [listShare, setListShare] = useState(saved?.listWidthPercent ?? workspaceTreeWidth.initial);
  const shownShare = Math.max(listShare, minShare);
  const [viewed, setViewed] = useState(() => new Map(saved?.viewed?.map(({ path, mark }) => [path, mark])));
  const [selected, setSelected] = useState<string>();
  const [saveError, setSaveError] = useState<string>();

  const roots = useQuery({
    queryKey: ['workspace-roots', scope],
    queryFn: ({ signal }) => workbenchClient.agents.listWorkspaceDirectory({ scope }, { signal }),
  }).data?.entries;
  const uncommitted = useQuery({
    // A turn starting or ending is when the folder is most likely to have changed.
    queryKey: ['workspace-changes', scope, turn?.id, turn?.status],
    queryFn: ({ signal }) => workbenchClient.agents.readWorkspaceChanges({ scope }, { signal }),
    enabled: source === 'uncommitted', gcTime: 0, placeholderData: keepPreviousData, retry: false,
  });
  const recorded = useMemo(() => turnFiles(turn), [turn]);
  const read = useMemo(() => uncommittedFiles(uncommitted.data), [uncommitted.data]);
  const files = useMemo(() => (source === 'turn' ? recorded : read)
    .map((file) => ({ ...file, name: nameIn(roots ?? [], file.path), mark: fingerprint(file) }))
    .sort((a, b) => a.name.localeCompare(b.name)), [source, recorded, read, roots]);
  const at = Math.max(0, files.findIndex(({ path }) => path === selected));
  const file = files[at];
  const seen = files.filter(({ path, mark }) => viewed.get(path) === mark).length;
  const counted = files.filter(({ added }) => added !== undefined);

  async function remember(changes: NonNullable<Actions['setWorkspaceFilesState']['args']['changes']>) {
    if (scope.kind !== 'thread') return;
    setSaveError(undefined);
    try {
      await workbenchClient.agents.setWorkspaceFilesState({ sessionId: scope.sessionId, changes });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the Changes tab.');
    }
  }
  function toggleViewed() {
    if (!file) return;
    const mark = viewed.get(file.path) === file.mark ? null : file.mark;
    setViewed((current) => {
      const next = new Map(current);
      if (mark === null) next.delete(file.path);
      else next.set(file.path, mark);
      return next;
    });
    void remember({ viewed: { path: file.path, mark } });
  }
  function showList(shown: boolean) {
    setListHidden(!shown);
    void remember({ listHidden: !shown });
  }

  const listToggle = <IconButton label={listHidden ? 'Show file list' : 'Hide file list'} pressed={!listHidden} onClick={() => showList(listHidden)}>
    <TreeViewIcon size={14} />
  </IconButton>;
  const state = source === 'turn'
    ? !turn ? 'No turn yet.' : !files.length ? 'The last turn edited no files.' : undefined
    : uncommitted.error ? uncommitted.error.message
      : !uncommitted.data ? 'Reading changes…'
        : !uncommitted.data.repository ? 'This folder is not a Git repository.'
          : !files.length ? 'Nothing is uncommitted.' : undefined;
  const folders = [...new Set(files.map(({ name }) => splitName(name).folder))];

  return <section ref={measure} aria-label="Changes" className="flex h-full min-h-72 min-w-0 flex-col">
    {saveError && <p role="alert" className="rule-b shrink-0 px-3 py-1.5 text-xs wrap-anywhere">{saveError}</p>}
    <div className="rule-b flex h-10 shrink-0 items-center gap-1 px-2">
      <SegmentedControl aria-label="Changes from" value={source} onValueChange={(value) => {
        if (value !== 'turn' && value !== 'uncommitted') return;
        setSource(value);
        setSelected(undefined);
        void remember({ source: value });
      }} className="inline-flex min-w-0 gap-0.5">
        {(['turn', 'uncommitted'] as const).map((value) => <SegmentedControlItem key={value} value={value}
          className="ui-control h-6 min-h-6 rounded-control px-2 text-caption text-subtle hover:text-ink aria-checked:bg-selected aria-checked:text-ink">
          {value === 'turn' ? 'Last turn' : 'Uncommitted'}</SegmentedControlItem>)}
      </SegmentedControl>
      <span className="flex-1" />
      {source === 'uncommitted' && <IconButton label="Refresh changes" disabled={uncommitted.isFetching} onClick={() => void uncommitted.refetch()}>
        <RetryIcon size={14} />
      </IconButton>}
      {listToggle}
    </div>
    <Resizable orientation={stacked ? 'vertical' : 'horizontal'} className="min-h-0 min-w-0 flex-1 rounded-none! border-0"
      layout={listHidden ? [100, 0] : [100 - shownShare, shownShare]}
      onLayoutChange={([, share], details) => {
        if (details.reason === 'resize' || share === undefined) return;
        setListHidden(share === 0);
        if (share) setListShare(share);
      }}
      onLayoutCommit={([, share]) => {
        if (share === undefined) return;
        const listWidthPercent = Math.max(workspaceTreeWidth.min, Math.min(workspaceTreeWidth.max, Math.round(share * 100) / 100));
        void remember(share ? { listHidden: false, listWidthPercent } : { listHidden: true });
      }}>
      <ResizablePanel minSize={100 - workspaceTreeWidth.max} className="@container flex min-h-0 min-w-0 flex-col overflow-hidden p-0!">
        <div className="rule-b flex h-10 shrink-0 items-center gap-1.5 ps-3 pe-2 text-xs">
          {file ? <h2 className="flex min-w-0 flex-1 items-baseline gap-1.5">
            <FileTypeIcon path={file.name} className="hidden self-center @min-[15rem]:block" />
            <span className="truncate font-mono font-semibold">{splitName(file.name).base}</span>
            <span className="hidden truncate text-subtle @min-[15rem]:inline">{splitName(file.name).folder}</span>
            <span className="hidden @min-[15rem]:inline"><Counts added={file.added} removed={file.removed} /></span>
          </h2> : <span className="flex-1" />}
          {file && (!file.patch || file.toolCallId) && <IconButton label="Open in Files" disabled={file.status === 'D'} onClick={() => {
            if (file.toolCallId && turn) onOpenActivity(turn.id, file.toolCallId, file.path);
            else onOpenFile(file.path);
          }}><FileTextIcon size={14} /></IconButton>}
        </div>
        {file && <div className="rule-b flex shrink-0 flex-wrap items-center gap-x-1 gap-y-1 py-1 ps-2 pe-1 text-xs">
          <DiffViewSwitch />
          <span className="flex items-center">
            <IconButton label="Previous file" disabled={at === 0} onClick={() => setSelected(files[at - 1]!.path)}><ChevronLeftIcon size={14} /></IconButton>
            <span className="text-caption text-subtle tabular-nums">{at + 1}/{files.length}</span>
            <IconButton label="Next file" disabled={at === files.length - 1} onClick={() => setSelected(files[at + 1]!.path)}><ChevronRightIcon size={14} /></IconButton>
          </span>
          <Button aria-pressed={viewed.get(file.path) === file.mark} onClick={toggleViewed}
            className="ms-auto h-7 min-h-7! gap-1 rounded-control! px-1.5! text-xs text-muted aria-pressed:bg-selected aria-pressed:text-ink">
            <CheckIcon size={13} />Viewed
          </Button>
        </div>}
        {file ? <div key={`${source}:${file.path}`} role="region" tabIndex={0} aria-label={`Changes to ${file.name}`}
          className="min-h-0 flex-1 overflow-auto overscroll-contain py-1">
          {file.patch ? <PatchView patch={file.patch} /> : file.skipped ? <p className="px-3 py-1 text-xs text-muted">{skippedText[file.skipped]}</p>
            : file.diffs.map((diff, index) => <div key={index} className={index ? 'rule-t' : undefined}>
              {file.diffs.length > 1 && <p className="px-3 py-1 text-caption text-subtle">Edit {index + 1} of {file.diffs.length}</p>}
              <Diff {...diff} path={file.path} />
            </div>)}
        </div> : <p role="status" className="m-auto p-3 text-center text-xs text-muted">{state}</p>}
      </ResizablePanel>
      <ResizableHandle aria-label="Resize diff and file list" className={['relative z-10 shrink-0 bg-line before:absolute hover:bg-edge data-dragging:bg-edge',
        stacked ? 'h-px cursor-row-resize before:inset-x-0 before:-inset-y-1' : 'w-px cursor-col-resize before:inset-y-0 before:-inset-x-1'].join(' ')} />
      <ResizablePanel minSize={minShare} maxSize={workspaceTreeWidth.max} collapsible
        className="@container flex min-h-0 min-w-0 flex-col overflow-hidden p-0!">
        {files.length > 0 && <p className="flex shrink-0 flex-wrap items-center gap-x-2 px-3 pt-2 text-caption text-subtle">
          <span>{files.length === 1 ? '1 file' : `${files.length} files`}</span>
          {counted.length > 0 && <Counts added={counted.reduce((total, entry) => total + entry.added!, 0)}
            removed={counted.reduce((total, entry) => total + entry.removed!, 0)} />}
          <span className="ms-auto tabular-nums">{seen}/{files.length} viewed</span>
        </p>}
        <nav aria-label="Files changed" className="min-h-0 flex-1 overflow-auto overscroll-contain p-2">
          {folders.map((folder) => <div key={folder}>
            {folder && <p className="truncate px-1.5 pt-1.5 pb-0.5 text-caption text-subtle">{folder}</p>}
            <ul>{files.filter(({ name }) => splitName(name).folder === folder).map((entry) => <li key={entry.path}>
              <Button aria-label={`${entry.name}, ${statusName[entry.status]}`} aria-current={entry.path === file?.path ? 'true' : undefined}
                onClick={() => setSelected(entry.path)}
                className="w-full min-w-0 justify-start gap-2 rounded-control px-1.5 text-start text-xs font-normal aria-current:bg-selected">
                <span aria-hidden="true" className={`w-3 shrink-0 text-center font-mono ${statusStyle[entry.status]}`}>{entry.status}</span>
                <FileTypeIcon path={entry.name} />
                <span className={`min-w-0 truncate ${viewed.get(entry.path) === entry.mark ? 'text-subtle' : ''}`}>{splitName(entry.name).base}</span>
                <span className="ms-auto hidden @min-[12rem]:inline"><Counts added={entry.added} removed={entry.removed} /></span>
              </Button>
            </li>)}</ul>
          </div>)}
        </nav>
        {source === 'uncommitted' && uncommitted.data?.limited && <p className="px-3 pb-1.5 text-xs text-muted">Only some changes are shown.</p>}
      </ResizablePanel>
    </Resizable>
  </section>;
}
