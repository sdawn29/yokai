import { emphasize } from '../../../app/workbench-motion';
import { reducedMotion } from '../../../app/motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { KeyboardEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { changedFiles, diffLines, textLines, turnPatches, workspaceTreeWidth } from '@yokai/workbench-contract';
import type { Actions, AgentTurnView, ChangesState, GitAction, GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { ActionMenu, ArrowDownIcon, ArrowUpIcon, BranchIcon, Button, CheckIcon, Checkbox, CheckboxIndicator, Chevron, CircleCheckIcon, CollapseIcon,
  EllipsisIcon, EmptyState, ExpandIcon, FilesPanelIcon, FileTypeIcon, FlatTabs, FolderTypeIcon, ListIcon, Modal, Resizable, ResizableHandle,
  ResizablePanel, RetryIcon, SlidersIcon, StatusLabel, TreeIcon, IconButton, Notice, Loading, Segments, DiffIcon, FileTextIcon, CopyIcon, TrashIcon } from '@yokai/ui';
import { turnStamp, useTurnDetails } from '../data/turn-details';
import { useLayout } from '../../../app/layout-state';
import { onPhone, workbenchClient } from '../../../platform/client';
import { useListMinShare } from './use-list-min-share';
import { nameIn, splitName } from './workspace-names';
import { BranchControl } from './git/branch-control';
import { CommitDialog } from './git/commit-dialog';
import type { CommitRequest } from './git/commit-dialog';
import { Counts, Totals } from './git/counts';
import { FileDiff, lineLimit } from './git/file-diff';
import { FileList } from './git/file-list';
import { GitNotice } from './git/git-notice';
import { History } from './git/history';
import { statusName } from './git/types';
import type { ChangedFile } from './git/types';
import { branchLabel, useGitActions, useRepositories } from './git/use-git';
import type { GitProblem } from './git/use-git';

/** Below this many pixels the file list takes the diffs' place, and they are drawn unified. */
const stackBelow = 480;
/** More files than this start collapsed, so a large change stays quick to open. */
const openAtFirst = 20;

type Source = NonNullable<ChangesState['source']>;
type Found = Omit<ChangedFile, 'name' | 'mark'>;
const sourceNames: Record<Source, string> = { turn: 'Last turn', uncommitted: 'Uncommitted', history: 'Commits' };

/** Stands for a file's diff, so a viewed mark lasts until the diff is a different one. */
function fingerprint({ status, diffs, patch, skipped }: Found) {
  const text = JSON.stringify([status, skipped, patch, diffs.map(({ before, after }) => [before, after])]);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return `${(hash >>> 0).toString(36)}-${text.length.toString(36)}`;
}

/** What the turn's completed edits touched, with each file's edits in the order they happened. */
function turnFiles(turn: AgentTurnView | undefined, details: Actions['readTurnDetails']['result'] | undefined): Found[] {
  // Without the bodies a file's diff, and so whether it was viewed, cannot be told.
  if (!details) return [];
  const patches = turnPatches(details.turnDiff);
  const calls = turn?.toolCalls ?? [];
  if (patches) return patches.map((patch) => {
    const edit = calls.find((call) => call.kind === 'edit' && call.status === 'completed' &&
      call.diffs?.some(({ path }) => path === patch.path));
    return { path: patch.path, added: patch.added, removed: patch.removed, toolCallId: edit?.id,
      status: patch.status, patch, diffs: [] };
  });
  const edits = calls.filter((call) => call.kind === 'edit' && call.status === 'completed').flatMap((call) => call.diffs ?? []);
  const texts = details.calls.filter(({ id }) => calls.some((call) => call.id === id && call.kind === 'edit' && call.status === 'completed'))
    .flatMap((call) => call.diffs ?? []);
  return changedFiles(calls).map((file) => {
    const reported = edits.filter(({ path }) => path === file.path);
    const diffs = texts.filter(({ path }) => path === file.path).map((text, index) => ({ ...reported[index], ...text }));
    return { ...file, status: reported[0]?.created ? 'A' : 'M', diffs };
  });
}

function uncommittedFiles(result: Actions['readWorkspaceChanges']['result'] | undefined): Found[] {
  return (result?.files ?? []).map(({ path, status, untracked, partlyStaged, before, after, skipped }) => {
    const flags = { path, status, untracked, partlyStaged };
    if (skipped) return { ...flags, skipped, diffs: [] };
    const previous = textLines(before ?? '');
    const current = textLines(after ?? '');
    const truncated = previous.length > lineLimit || current.length > lineLimit;
    const { lines } = diffLines(previous.slice(0, lineLimit), current.slice(0, lineLimit));
    return {
      ...flags, diffs: [{ before, after: after ?? '', truncated }],
      ...(!truncated && { added: lines.filter(({ sign }) => sign === '+').length, removed: lines.filter(({ sign }) => sign === '-').length }),
    };
  });
}

const inside = (folder: string, path: string) => path.startsWith(folder.endsWith('/') ? folder : `${folder}/`);

/** Each layout drawn as it looks: removed lines in danger, added lines in positive. */
function ViewIcon({ view }: { view: 'unified' | 'split' }) {
  return <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">
    {view === 'unified' ? <><rect x="1" y="1" width="12" height="5.5" rx="1.5" className="fill-danger" /><rect x="1" y="7.5" width="12" height="5.5" rx="1.5" className="fill-positive" /></>
      : <><rect x="1" y="1" width="5.5" height="12" rx="1.5" className="fill-danger" /><rect x="7.5" y="1" width="5.5" height="12" rx="1.5" className="fill-positive" /></>}
  </svg>;
}

function problemTitle({ action, outcome }: GitProblem) {
  if (outcome === 'rejected') return 'Push rejected: the remote has new commits';
  if (outcome === 'sign-in') return 'Sign-in needed';
  if (outcome === 'dirty') return 'Uncommitted changes are in the way';
  if (outcome === 'conflict') return 'Git stopped on a conflict';
  const names: Partial<Record<GitAction['type'], string>> = { init: 'Initialize Git', commit: 'Commit', push: 'Push', pull: 'Pull', fetch: 'Fetch',
    switch: 'Switch', createBranch: 'New branch', discard: 'Discard', stash: 'Stash', unstash: 'Apply stash', undo: 'Undo', revert: 'Revert', openPullRequest: 'Open pull request' };
  return `${names[action] ?? 'The action'} did not finish`;
}

function NoRepository({ busy, onInit }: { busy: boolean; onInit(): void }) {
  return <section aria-label="Set up Git" className="p-3"><EmptyState icon={<BranchIcon size={16} />} title="Not a Git repository"
    description="Set up Git in this folder to track and commit changes."
    action={<Button variant="primary" disabled={busy} onClick={onInit}>Initialize Git</Button>} /></section>;
}

export function WorkspaceChanges({ scope, elsewhere, optionsSlot, saved, turn, earlierTurn, onLatestTurn, onOpenFile, onOpenActivity }: {
  scope: WorkspaceScope;
  /** The repository is on a paired Mac, where a pull request would open unseen. */
  elsewhere?: boolean;
  /** Where a phone shows the view options: its header. */
  optionsSlot?: HTMLElement | null;
  saved?: ChangesState;
  turn?: AgentTurnView;
  /** `turn` is an older one, asked for from its reply. */
  earlierTurn: boolean;
  onLatestTurn(): void;
  onOpenFile(path: string): void;
  onOpenActivity(turnId: string, toolCallId: string, path: string): void;
}) {
  const phone = onPhone();
  const [source, setSource] = useState<Source>(saved?.source ?? 'turn');
  // Another surface, such as the Summary card, can ask for a source while this one is open.
  const askedSource = saved?.source;
  useEffect(() => { if (askedSource) setSource(askedSource); }, [askedSource]);
  // Until the person says, a wide pane has the list beside the diffs and a narrow one does not.
  const [listOpen, setListOpen] = useState(phone || saved?.listHidden === undefined ? undefined : !saved.listHidden);
  const [flat, setFlat] = useState(saved?.flat ?? false);
  const [measure, minShare, narrow] = useListMinShare(stackBelow);
  const stacked = phone || narrow;
  const [listShare, setListShare] = useState(saved?.listWidthPercent ?? workspaceTreeWidth.initial);
  const shownShare = Math.max(listShare, minShare);
  const [viewed, setViewed] = useState(() => new Map(saved?.viewed?.map(({ path, mark }) => [path, mark])));
  const [selected, setSelected] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [chosenFolder, setChosenFolder] = useState<string>();
  /** Where the person's choice differs from the file's default. */
  const [includedChoice, setIncludedChoice] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [openChoice, setOpenChoice] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [committing, setCommitting] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<string>();
  const [commitError, setCommitError] = useState<string>();
  const [discarding, setDiscarding] = useState<ChangedFile>();
  const section = useRef<HTMLElement | null>(null);
  const layout = useLayout((state) => state.diffView);
  const setLayout = useLayout((state) => state.setDiffView);
  const view = stacked ? 'unified' : layout;
  const attach = useCallback((element: HTMLElement | null) => {
    section.current = element;
    return measure(element);
  }, [measure]);
  const git = useGitActions(scope);

  const found = useRepositories(scope, `${turn?.id ?? ''}:${turn?.status ?? ''}`);
  const repositories = found.data;
  const several = (repositories?.length ?? 0) > 1;
  const repo: GitRepository | undefined = repositories?.find(({ folder }) => folder === chosenFolder)
    ?? repositories?.find((entry) => entry.repository) ?? repositories?.[0];
  const noneHaveGit = repositories?.every((entry) => !entry.repository) ?? false;
  const roots = useQuery({
    queryKey: ['workspace-roots', scope],
    queryFn: ({ signal }) => workbenchClient.agents.listWorkspaceDirectory({ scope }, { signal }),
  }).data?.entries;
  const uncommitted = useQuery({
    // A turn starting or ending is when the folder is most likely to have changed.
    queryKey: ['workspace-changes', scope, turn?.id, turn?.status],
    queryFn: ({ signal }) => workbenchClient.agents.readWorkspaceChanges({ scope }, { signal }),
    enabled: source === 'uncommitted' || committing, gcTime: 0, placeholderData: keepPreviousData, retry: false,
  });
  const edited = Boolean(turn?.patches || turn?.toolCalls?.some((call) => call.kind === 'edit' && call.diffs?.length));
  const details = useTurnDetails({ sessionId: scope.kind === 'thread' ? scope.sessionId : '', turnId: turn?.id ?? '' },
    turnStamp(turn), source === 'turn' && scope.kind === 'thread' && edited);
  const recorded = useMemo(() => turnFiles(turn, details.data), [turn, details.data]);
  const read = useMemo(() => uncommittedFiles(uncommitted.data), [uncommitted.data]);
  const named = (list: Found[]): ChangedFile[] => list.map((file) => ({ ...file, name: nameIn(roots ?? [], file.path), mark: fingerprint(file) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const working = useMemo(() => named(read.filter((file) => !several || Boolean(repo?.folders.some((root) => inside(root, file.path))))),
    [read, roots, several, repo?.folder]);
  const turned = useMemo(() => named(recorded), [recorded, roots]);
  const files = source === 'turn' ? turned : source === 'uncommitted' && repo?.repository !== false ? working : [];
  const file = files.find(({ path }) => path === selected) ?? files[0];
  const seen = files.filter(({ path, mark }) => viewed.get(path) === mark).length;

  const busy = Boolean(git.running) || Boolean(repo?.busy);
  const writing = source === 'uncommitted' && Boolean(repo?.repository) && !repo?.operation;
  const included = (entry: ChangedFile) => includedChoice.get(entry.path) ?? !(entry.untracked && repo?.hasCommits);
  const chosen = working.filter(included);
  const listed = source !== 'history' && files.length > 0;
  const showList = listOpen ?? !stacked;
  const isOpen = (entry: ChangedFile) => openChoice.get(entry.path) ?? files.indexOf(entry) < (phone ? 1 : openAtFirst);
  const allClosed = files.every((entry) => !isOpen(entry));
  // A struck name is a deleted file. A file left out of the commit is only dimmed: its checkbox already says so.
  const quiet = (entry: ChangedFile) => entry.status === 'D' ? 'text-danger line-through' : writing && !included(entry) ? 'text-subtle'
    : viewed.get(entry.path) === entry.mark ? 'text-subtle' : '';

  async function remember(changes: NonNullable<Actions['setWorkspaceFilesState']['args']['changes']>) {
    if (scope.kind !== 'thread') return;
    setSaveError(undefined);
    try {
      await workbenchClient.agents.setWorkspaceFilesState({ sessionId: scope.sessionId, changes });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the Changes tab.');
    }
  }
  function choose(next: Source) {
    setSource(next);
    setSelected(undefined);
    void remember({ source: next });
  }
  function toggleViewed(entry: ChangedFile) {
    const mark = viewed.get(entry.path) === entry.mark ? null : entry.mark;
    setViewed((current) => {
      const next = new Map(current);
      if (mark === null) next.delete(entry.path);
      else next.set(entry.path, mark);
      return next;
    });
    // A file marked as viewed is done with, so it folds away.
    setOpenChoice((current) => new Map(current).set(entry.path, mark === null));
    void remember({ viewed: { path: entry.path, mark } });
  }
  const toggleIncluded = (entry: ChangedFile) => setIncludedChoice((current) => new Map(current).set(entry.path, !included(entry)));
  function setList(shown: boolean) {
    setListOpen(shown);
    if (!phone) void remember({ listHidden: !shown });
  }
  function reveal(path: string) {
    setSelected(path);
    setOpenChoice((current) => new Map(current).set(path, true));
    // In a narrow pane the list is in the diffs' place, so choosing a file puts them back.
    if (stacked && showList) setListOpen(false);
    requestAnimationFrame(() => {
      const target = section.current?.querySelector<HTMLElement>(`[data-file="${CSS.escape(path)}"]`);
      target?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'instant' : 'smooth' });
      if (target?.firstElementChild instanceof HTMLElement) emphasize(target.firstElementChild);
    });
  }
  function step(by: number) {
    const at = files.findIndex(({ path }) => path === file?.path);
    const next = files[Math.max(0, Math.min(files.length - 1, at + by))];
    if (next) reveal(next.path);
  }

  function startCommit() {
    if (source !== 'uncommitted') choose('uncommitted');
    setCommitError(undefined);
    setCommitting(true);
  }
  async function writeMessage(paths: string[]) {
    if (!repo || scope.kind !== 'thread') return undefined;
    setCommitError(undefined);
    setPending('The agent is writing the message');
    try {
      const written = await workbenchClient.agents.writeCommitMessage({ sessionId: scope.sessionId, folder: repo.folder, paths });
      setMessage(written);
      return written;
    } catch (error) {
      setCommitError(error instanceof Error ? error.message : 'The message could not be written.');
      return undefined;
    } finally {
      setPending(undefined);
    }
  }
  async function commit({ message: typed, push, newBranch }: CommitRequest) {
    if (!repo) return;
    const paths = chosen.map(({ path }) => path);
    setCommitError(undefined);
    let text = typed.trim();
    if (!text) {
      const written = await writeMessage(paths);
      if (!written) return;
      text = written;
    }
    setPending('Committing');
    const done = await git.run(repo.folder, { type: 'commit', paths, message: text, push, newBranch });
    setPending(undefined);
    setCommitting(false);
    if (done) {
      setMessage('');
      setIncludedChoice(new Map());
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (event.metaKey || event.ctrlKey || event.altKey || target.closest('textarea, input, [role="menu"], [role="dialog"]')) return;
    if (event.key === 'j') step(1);
    else if (event.key === 'k') step(-1);
    else if (event.key === '/' && listed) {
      setList(true);
      requestAnimationFrame(() => section.current?.querySelector<HTMLInputElement>('[aria-label="Filter files"]')?.focus());
    } else if (event.key === 'x' && writing && file) toggleIncluded(file);
    else if (event.key === 'c' && writing && chosen.length && !busy) startCommit();
    else return;
    event.preventDefault();
  }

  /* One button whose label follows the repository, with the rest in its menu. */
  const unpublished = Boolean(repo?.hasRemote && repo.hasCommits && repo.branch && !repo.upstream);
  const run = (action: GitAction) => { if (repo) void git.run(repo.folder, action); };
  const primary = !repo?.repository ? undefined
    : repo.conflicts ? { label: 'Resolve', disabled: false, run: () => { const first = working.find(({ status }) => status === 'U'); choose('uncommitted'); if (first) onOpenFile(first.path); } }
    : repo.operation ? { label: 'Continue', disabled: busy, run: () => run({ type: 'continue' }) }
    : repo.changes ? { label: 'Commit', disabled: Boolean(git.running) || Boolean(source === 'uncommitted' && uncommitted.data && !chosen.length), run: startCommit }
    : repo.ahead && repo.behind ? { label: 'Sync', disabled: busy, run: () => run({ type: 'pull', mode: 'rebase' }) }
    : repo.behind ? { label: 'Sync', disabled: busy, run: () => run({ type: 'pull', mode: 'ff' }) }
    : repo.ahead || unpublished ? { label: repo.ahead ? `Push ${repo.ahead}` : 'Publish', disabled: Boolean(git.running), run: () => run({ type: 'push' }) }
    : !elsewhere && repo.hasRemote && !repo.defaultBranch && repo.branch ? { label: 'Open PR', disabled: Boolean(git.running), run: () => run({ type: 'openPullRequest' }) }
    : { label: 'Commit', disabled: true, run: () => {} };
  const menu = repo?.repository ? [
    { value: 'commit', label: 'Commit', disabled: !repo.changes || Boolean(repo.operation) || Boolean(git.running) },
    { value: 'push', label: 'Push', disabled: !repo.hasRemote || !repo.hasCommits || Boolean(git.running) },
    { value: 'pull', label: 'Pull', disabled: !repo.upstream || busy },
    { value: 'fetch', label: 'Fetch', disabled: !repo.hasRemote || Boolean(git.running) },
    ...(elsewhere ? [] : [{ value: 'openPullRequest', label: 'Open pull request', separated: true, disabled: !repo.hasRemote || !repo.branch || repo.defaultBranch }]),
    { value: 'stash', label: 'Stash changes', separated: elsewhere, disabled: !repo.changes || !repo.hasCommits || busy },
    { value: 'unstash', label: 'Apply latest stash', disabled: !repo.hasCommits || busy },
  ] : [];
  function onMenu(value: string) {
    if (value === 'commit') startCommit();
    else if (value === 'pull') run({ type: 'pull', mode: 'ff' });
    else run({ type: value as 'push' | 'fetch' | 'openPullRequest' | 'stash' | 'unstash' });
  }

  const about = (entry: GitRepository) => !entry.repository ? 'No Git'
    : `${branchLabel(entry)}, ${!entry.changes ? 'no changes' : entry.changes === 1 ? '1 change' : `${entry.changes} changes`}`;
  const picker = several && repo && <ActionMenu label="Folder" align="start" onAction={(value) => { setChosenFolder(value); setSelected(undefined); git.setProblem(undefined); }}
    trigger={<span className="flex min-w-0 items-center gap-2 text-xs text-ink"><FolderTypeIcon path={repo.name} open={false} /><span className="truncate font-mono">{repo.name}</span><Chevron /></span>}
    items={repositories!.map((entry) => ({ value: entry.folder, label: entry.name, detail: about(entry), checked: entry.folder === repo.folder }))} />;

  const problem = git.problem && repo && git.problem.folder === repo.folder ? git.problem : undefined;
  const dismiss = <Button onClick={() => git.setProblem(undefined)}>Dismiss</Button>;
  const command = problem?.action === 'pull' ? 'git pull' : problem?.action === 'fetch' ? 'git fetch' : 'git push';

  const empty = source === 'turn'
    ? !turn ? 'No turn yet' : files.length ? undefined : !edited || details.data ? 'The last turn edited no files'
      : details.error ? undefined : 'loading'
    : uncommitted.error ? undefined : !uncommitted.data || !repositories ? 'loading' : undefined;
  const failure = source === 'turn' ? turn && !files.length && edited && !details.data ? details.error : undefined : uncommitted.error;

  const diffs = <div className="h-full min-h-0 overflow-auto overscroll-contain">{files.map((entry) => {
    const open = isOpen(entry);
    const toolCall = entry.toolCallId;
    return <section key={`${source}:${entry.path}`} data-file={entry.path} className={phone ? 'rule-b scroll-mt-(--phone-head)' : undefined}>
      <div className={phone ? `flex min-h-14 items-center gap-1 pe-1 text-xs ${writing ? 'ps-1' : 'ps-4'}`
        : `sticky top-0 z-10 flex min-h-9 items-center gap-1 ps-1 pe-1 text-xs ${entry.path === file?.path ? 'bg-selected' : 'bg-sidebar'}`}>
        {writing && <span className="grid size-control shrink-0 place-items-center">
          <Checkbox aria-label={`Include ${entry.name} in the commit`} checked={included(entry)} onCheckedChange={() => toggleIncluded(entry)}><CheckboxIndicator /></Checkbox>
        </span>}
        <Button aria-expanded={open} aria-label={`${entry.name}, ${statusName[entry.status]}`}
          onClick={() => { setSelected(entry.path); setOpenChoice((current) => new Map(current).set(entry.path, !open)); }}
          className={phone ? 'min-h-14! min-w-0 flex-1 justify-start! gap-3 px-0! text-start font-normal enabled:hover:bg-transparent!'
            : 'min-w-0 flex-1 justify-start! gap-2 px-2! text-xs! font-normal enabled:hover:bg-transparent!'}>
          {phone ? <>
            <FileTypeIcon path={entry.name} size={20} />
            <span className="grid min-w-0 flex-1"><span className={`truncate text-ui ${quiet(entry)}`}>{splitName(entry.name).base}</span>
              {splitName(entry.name).folder && <span className="truncate text-caption text-subtle">{splitName(entry.name).folder}</span>}</span>
          </> : <>
            <span className="shrink-0 text-muted"><Chevron open={open} /></span>
            <FileTypeIcon path={entry.name} />
            <span className={`min-w-0 truncate font-mono ${quiet(entry)}`}>{splitName(entry.name).base}</span>
            {!stacked && <span className="min-w-0 shrink-[9999] truncate font-mono text-subtle">{splitName(entry.name).folder}</span>}
          </>}
        </Button>
        <Counts added={entry.added} removed={entry.removed} />
        {!phone && <IconButton label="Viewed" side="bottom" aria-pressed={viewed.get(entry.path) === entry.mark}
          onClick={() => toggleViewed(entry)}><CircleCheckIcon size={16} /></IconButton>}
        <ActionMenu label={`Actions for ${entry.name}`} trigger={<EllipsisIcon size={16} />}
          onAction={(value) => {
            if (value === 'discard') setDiscarding(entry);
            else if (value === 'viewed') toggleViewed(entry);
            else if (value === 'copy') void workbenchClient.agents.copyReplyCode(entry.path);
            else if (toolCall && turn) onOpenActivity(turn.id, toolCall, entry.path);
            else onOpenFile(entry.path);
          }}
          items={[
            ...(phone ? [{ value: 'viewed', label: 'Viewed', icon: <CircleCheckIcon size={16} />, checked: viewed.get(entry.path) === entry.mark }] : []),
            { value: 'open', label: 'Open in Files', icon: <FileTextIcon size={16} />, disabled: entry.status === 'D' || Boolean(entry.patch && !toolCall) },
            { value: 'copy', label: 'Copy path', icon: <CopyIcon size={16} /> },
            ...(source === 'uncommitted' ? [{ value: 'discard', label: 'Discard changes', icon: <TrashIcon size={16} />, danger: true, separated: true, disabled: busy }] : []),
          ]} />
      </div>
      {open && <FileDiff file={entry} view={view} />}
    </section>;
  })}</div>;

  const list = <FileList files={files} selected={file?.path} flat={flat} quiet={quiet} seen={seen} onSelect={reveal}
    limited={source === 'uncommitted' && Boolean(uncommitted.data?.limited)} />;

  const body = source !== 'turn' && repo && !repo.repository
    ? <div className="min-h-0 flex-1 overflow-auto">{noneHaveGit && several
      ? <section aria-label="Set up Git" className="p-3">
        <EmptyState icon={<BranchIcon size={16} />} title="No Git repositories" description="Set up Git in the folders whose changes you want to track." />
        <ul className="m-0 mt-3 list-none p-0">{repositories!.map((entry) => <li key={entry.folder} className="rule-t flex min-h-11 items-center gap-2">
          <FolderTypeIcon path={entry.name} open={false} /><span className="min-w-0 flex-1 truncate font-mono text-xs">{entry.name}</span>
          <Button variant="secondary" aria-label={`Initialize Git in ${entry.name}`} disabled={Boolean(git.running)}
            onClick={() => { setChosenFolder(entry.folder); void git.run(entry.folder, { type: 'init' }); }}>Initialize Git</Button>
        </li>)}</ul>
      </section> : <NoRepository busy={Boolean(git.running)} onInit={() => run({ type: 'init' })} />}</div>
    : source === 'history' ? repo ? <History key={repo.folder} scope={scope} folder={repo.folder} busy={busy} onAction={run} />
      : <Loading className="flex-1 p-3">Loading commits</Loading>
    : failure ? <div className="flex-1 p-3"><Notice title="The changes could not be loaded">{failure.message}</Notice></div>
    : empty === 'loading' ? <Loading className="flex-1 p-3">Loading changes</Loading>
    : empty ? <EmptyState icon={<DiffIcon size={16} />} title={empty} />
    : !files.length ? <div className="p-3"><EmptyState icon={<CheckIcon size={16} />} title="Everything is committed"
      description={repo?.upstream && !repo.ahead && !repo.behind ? `${branchLabel(repo)} matches ${repo.upstream}.` : 'Nothing is uncommitted.'} /></div>
    : !showList ? <div className="min-h-0 flex-1">{diffs}</div>
    : stacked ? <div className="flex min-h-0 flex-1 flex-col">{list}</div>
    : <Resizable orientation="horizontal" className="min-h-0 min-w-0 flex-1 rounded-none! border-0" layout={[100 - shownShare, shownShare]}
      onLayoutChange={([, share], details) => { if (details.reason !== 'resize' && share) setListShare(share); }}
      onLayoutCommit={([, share]) => {
        if (share) void remember({ listWidthPercent: Math.max(workspaceTreeWidth.min, Math.min(workspaceTreeWidth.max, Math.round(share * 100) / 100)) });
      }}>
      <ResizablePanel minSize={100 - workspaceTreeWidth.max} className="min-h-0 min-w-0 overflow-hidden p-0!">{diffs}</ResizablePanel>
      <ResizableHandle aria-label="Resize diff and file list" className="relative z-10 w-px shrink-0 cursor-col-resize bg-line before:absolute before:inset-y-0 before:-inset-x-1 hover:bg-edge data-dragging:bg-edge" />
      <ResizablePanel minSize={minShare} maxSize={workspaceTreeWidth.max} className="flex min-h-0 min-w-0 flex-col overflow-hidden p-0!">{list}</ResizablePanel>
    </Resizable>;

  const off = primary?.disabled;
  const ahead = repo?.repository ? repo.ahead : 0;
  const show = (value: Source) => { if (value === 'turn') onLatestTurn(); choose(value); };
  const tabs = [
    { value: 'turn' as const, label: source === 'turn' && earlierTurn ? 'Earlier turn' : sourceNames.turn, count: turned.length, suffix: turned.length ? String(turned.length) : undefined },
    { value: 'uncommitted' as const, label: sourceNames.uncommitted, count: repo?.repository ? repo.changes : 0, suffix: repo?.repository && repo.changes ? String(repo.changes) : undefined },
    { value: 'history' as const, label: sourceNames.history, count: ahead, suffix: ahead ? <span role="img" aria-label={`${ahead} to push`} className="flex items-center gap-0.5 text-caution"><ArrowUpIcon size={12} />{ahead}</span> : undefined },
  ];
  const gitButton = primary && <div className="flex shrink-0 items-center gap-1">
    <Button variant="primary" disabled={off} className="disabled:bg-raised disabled:text-subtle disabled:opacity-100" onClick={primary.run}>
      {primary.label.startsWith('Push') || primary.label === 'Publish' ? <ArrowUpIcon size={16} /> : <CheckIcon size={16} />}{primary.label}</Button>
    <ActionMenu label="Git actions" trigger={<Chevron />} onAction={onMenu} items={menu} />
  </div>;
  const refresh = () => { void found.refetch(); void uncommitted.refetch(); };
  const options = source !== 'history' && <ActionMenu label="View options" trigger={<SlidersIcon size={16} />}
    onAction={(value) => {
      if (value === 'refresh') refresh();
      else if (value === 'files') setList(!showList);
      else if (value === 'unified' || value === 'split') setLayout(value);
      else if (value === 'tree' || value === 'list') { setFlat(value === 'list'); void remember({ flat: value === 'list' }); }
      else setOpenChoice(new Map(files.map((entry) => [entry.path, allClosed])));
    }}
    items={[
      ...(source === 'uncommitted' && stacked ? [{ value: 'refresh', label: 'Refresh changes', icon: <RetryIcon size={16} />, disabled: uncommitted.isFetching }] : []),
      ...(phone ? [{ value: 'files', label: 'File list', icon: <FilesPanelIcon size={16} />, checked: showList, disabled: !listed, separated: source === 'uncommitted' }] : [
        { value: 'unified', label: 'Unified', icon: <ViewIcon view="unified" />, checked: view === 'unified', disabled: stacked || !listed, separated: source === 'uncommitted' && stacked },
        { value: 'split', label: 'Split', icon: <ViewIcon view="split" />, checked: view === 'split', disabled: stacked || !listed },
      ]),
      { value: 'tree', label: 'Tree', icon: <TreeIcon size={16} />, checked: !flat, disabled: !listed || !showList, separated: !phone },
      { value: 'list', label: 'List', icon: <ListIcon size={16} />, checked: flat, disabled: !listed || !showList },
      { value: 'all', label: allClosed ? 'Expand all files' : 'Collapse all files', icon: allClosed ? <ExpandIcon size={16} /> : <CollapseIcon size={16} />, separated: true, disabled: !listed },
    ]} />;
  const allChosen = working.length > 0 && chosen.length === working.length;
  return <section ref={attach} aria-label="Changes" tabIndex={-1}
    onKeyDown={onKeyDown} className="flex h-full min-h-72 min-w-0 flex-col outline-none">
    {phone && options && optionsSlot && createPortal(<span className="glass">{options}</span>, optionsSlot)}
    <div className={phone ? 'phone-scroll' : 'contents'}>
    {saveError && <Notice form="strip">{saveError}</Notice>}
    {phone ? <div className="phone-segments"><Segments label="Changes shown" value={source} onChange={show}
      options={tabs.map(({ value, label, count }) => ({ value, label: count ? `${label} ${count}` : label }))} /></div>
    : <div className="rule-b flex h-toolbar min-w-0 shrink-0 items-center gap-1 ps-2 pe-2">
      <FlatTabs label="Changes shown" tabs={tabs} value={source} compact={stacked} onChange={show} />
      <span className="flex-1" />
      {source === 'uncommitted' && !stacked && <IconButton label="Refresh changes" side="bottom" disabled={uncommitted.isFetching} onClick={refresh}><RetryIcon size={16} /></IconButton>}
      {options}
      {listed && <IconButton label={showList ? 'Hide file list' : 'Show file list'} shortcut="/" side="bottom" aria-pressed={showList} onClick={() => setList(!showList)}><FilesPanelIcon size={16} /></IconButton>}
    </div>}
    {repo && (!phone || several || repo.operation) && <div className={`flex h-8 min-w-0 shrink-0 items-center gap-3 ps-3 pe-2 text-xs text-subtle ${several ? '[&>button]:min-w-0 [&>button]:shrink' : ''}`}>
      {picker}
      {phone ? repo.operation && <StatusLabel indicator="attention">{repo.operation === 'merge' ? 'Merging' : 'Rebasing'}</StatusLabel> : repo.repository && <>
        <BranchControl key={repo.folder} scope={scope} repositories={[repo]} actions={git} variant="bar" side="bottom" />
        {(repo.ahead > 0 || repo.behind > 0) && <span aria-label={`${repo.ahead} to push, ${repo.behind} to pull`} className="flex shrink-0 items-center gap-1 text-caution">
          <ArrowUpIcon size={16} />{repo.ahead} <ArrowDownIcon size={16} />{repo.behind}</span>}
        {repo.operation && <StatusLabel indicator="attention">{repo.operation === 'merge' ? 'Merging' : 'Rebasing'}</StatusLabel>}
        {listed && <span className="flex min-w-0 items-center gap-3 whitespace-nowrap">
          <span>{files.length === 1 ? '1 file' : `${files.length} files`}</span><Totals files={files} /></span>}
        <span className="flex-1" />
        {source === 'history' && ahead > 0 && <Button variant="secondary" disabled={Boolean(git.running)} onClick={() => run({ type: 'push' })}><ArrowUpIcon size={16} />Push {ahead}</Button>}
        {source === 'turn' && primary && !off && primary.label !== 'Commit' && gitButton}
      </>}
    </div>}
    {problem && problem.outcome !== 'conflict' && <GitNotice tone={problem.outcome === 'dirty' || problem.outcome === 'rejected' ? 'caution' : 'danger'} title={problemTitle(problem)}
      detail={problem.detail} command={problem.outcome === 'sign-in' ? command : undefined}>
      {problem.outcome === 'rejected' && <><Button variant="secondary" disabled={busy} onClick={() => run({ type: 'pull', mode: 'rebase' })}>Pull with rebase</Button>
        <Button disabled={busy} onClick={() => run({ type: 'pull', mode: 'merge' })}>Merge</Button></>}
      {problem.outcome === 'dirty' && <Button variant="secondary" disabled={busy} onClick={() => run({ type: 'stash' })}>Stash changes</Button>}
      {dismiss}
    </GitNotice>}
    {repo?.repository && !repo.operation && repo.ahead > 0 && repo.behind > 0 && !problem && <GitNotice tone="caution"
      title={`${branchLabel(repo)} and ${repo.upstream} have both moved`} body={`${repo.ahead} to push and ${repo.behind} to pull.`}>
      <Button variant="secondary" disabled={busy} onClick={() => run({ type: 'pull', mode: 'rebase' })}>Rebase my commits</Button>
      <Button disabled={busy} onClick={() => run({ type: 'pull', mode: 'merge' })}>Merge</Button>
    </GitNotice>}
    {repo && (repo.operation || repo.conflicts > 0) && <GitNotice tone="caution"
      title={repo.conflicts ? repo.conflicts === 1 ? '1 file has conflicts' : `${repo.conflicts} files have conflicts` : 'Conflicts are resolved'}
      body={repo.conflicts ? 'Fix the conflict markers, then mark the files resolved.' : `Continue to finish the ${repo.operation}.`}>
      {repo.conflicts > 0 && <Button variant="secondary" disabled={Boolean(git.running)} onClick={() => {
        if (source !== 'uncommitted') return choose('uncommitted');
        run({ type: 'resolve', paths: working.filter(({ status }) => status === 'U').map(({ path }) => path) });
      }}>Mark resolved</Button>}
      {repo.operation && <Button disabled={busy} onClick={() => run({ type: 'abort' })}>Abort {repo.operation}</Button>}
    </GitNotice>}
    {body}
    </div>
    {repo?.repository && primary && (source === 'uncommitted' ? writing && files.length > 0 || !off : phone && !off && primary.label !== 'Commit')
      && <div className={phone ? 'glass phone-bar' : 'rule-t flex h-12 shrink-0 items-center gap-2 ps-1 pe-2'}>
      {writing && files.length > 0 && <>
        <span className="grid size-control shrink-0 place-items-center">
          <Checkbox aria-label="Include all files in the commit" checked={allChosen ? true : chosen.length ? 'indeterminate' : false}
            onCheckedChange={() => setIncludedChoice(new Map(working.map((entry) => [entry.path, !allChosen])))}><CheckboxIndicator /></Checkbox>
        </span>
        <span className="text-xs text-muted">{chosen.length} of {files.length} selected</span>
      </>}
      <span className="flex-1" />
      {gitButton}
    </div>}
    {repo?.repository && <CommitDialog open={committing} onClose={() => setCommitting(false)} agentWorking={repo.busy} branch={branchLabel(repo)} defaultBranch={repo.defaultBranch}
      canPush={repo.hasRemote} canWrite={scope.kind === 'thread'} pending={pending} error={commitError} files={working} included={included}
      onToggle={toggleIncluded} message={message} onMessage={setMessage} onWrite={() => void writeMessage(chosen.map(({ path }) => path))} onCommit={(request) => void commit(request)} />}
    <Modal title="Discard changes?" open={Boolean(discarding)} onOpenChange={(open) => { if (!open) setDiscarding(undefined); }}>
      <p className="mt-2 text-ui text-muted wrap-anywhere">Your uncommitted changes to <span className="font-mono">{discarding?.name}</span> are removed.
        {discarding?.status === 'A' ? ' The file goes to the Trash.' : ' This cannot be undone.'}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setDiscarding(undefined)}>Cancel</Button>
        <Button variant="danger" onClick={() => { run({ type: 'discard', paths: [discarding!.path] }); setDiscarding(undefined); }}>Discard</Button>
      </div>
    </Modal>
  </section>;
}
