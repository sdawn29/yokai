import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { KeyboardEvent, ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { changedFiles } from '@yokai/workbench-contract';
import type { Actions, AgentTurnView, ChangesState, GitAction, GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { ActionMenu, ArrowDownIcon, ArrowRightIcon, ArrowUpIcon, BranchIcon, Button, CheckIcon, Checkbox, CheckboxIndicator, Chevron, CircleCheckIcon, ClockIcon,
  CopyIcon, DiffIcon, EllipsisIcon, EmptyState, EyeIcon, FilesPanelIcon, FileTextIcon, FoldAllIcon, FolderTypeIcon, ForkIcon, GlobeIcon, IconButton, LayersIcon,
  Loading, MessageIcon, Modal, Notice, PullIcon, PushIcon, RetryIcon, Segments, StatusLabel, TrashIcon, UnfoldAllIcon, UnstashIcon, WrapIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { onPhone, workbenchClient } from '../../../platform/client';
import { turnStamp, useTurnDetails } from '../data/turn-details';
import { nameIn, splitName } from './workspace-names';
import { BranchControl } from './git/branch-control';
import { fingerprint, gitFiles, turnFiles } from './git/changed-file';
import { CommitBox, NewBranchDialog, useCommit } from './git/commit-box';
import type { CommitOptions } from './git/commit-box';
import { Totals } from './git/counts';
import { LayoutSwitch } from './git/diff-options';
import { FileTree } from './git/file-tree';
import { CommitFold, FileFold } from './git/folds';
import { GitNotice } from './git/git-notice';
import { filesLabel } from './git/types';
import type { ChangedFile } from './git/types';
import { age, branchLabel, useGitActions, useHistory, useRepositories } from './git/use-git';
import type { GitProblem } from './git/use-git';

/** From this many pixels the file tree stands beside the files. Narrower, it lies over them until a file is chosen. */
const columnsFrom = 576;

type Source = NonNullable<ChangesState['source']>;
const sources: Record<Source, { label: string; icon: ReactNode }> = {
  uncommitted: { label: 'Uncommitted', icon: <DiffIcon size={16} /> },
  turn: { label: 'Last turn', icon: <MessageIcon size={16} /> },
  history: { label: 'Commits', icon: <ClockIcon size={16} /> },
};

const inside = (folder: string, path: string) => path.startsWith(folder.endsWith('/') ? folder : `${folder}/`);
const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
/** In the order folders and names are read, which the tree shares. */
function byName(a: ChangedFile, b: ChangedFile) {
  const [one, two] = [splitName(a.name), splitName(b.name)];
  return one.folder.localeCompare(two.folder) || one.base.localeCompare(two.base);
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

/** Whether the tree has room beside the files. */
function useRoomy() {
  const [roomy, setRoomy] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const update = () => { if (element.clientWidth) setRoomy(element.clientWidth >= columnsFrom); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [measure, roomy] as const;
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
  const [chosenSource, setChosenSource] = useState(saved?.source);
  // Another surface, such as the Summary card, can ask for a source while this one is open.
  const askedSource = saved?.source;
  useEffect(() => { if (askedSource) setChosenSource(askedSource); }, [askedSource]);
  const [measure, roomy] = useRoomy();
  const [readMarks, setReadMarks] = useState(() => new Map(saved?.viewed?.map(({ path, mark }) => [path, mark])));
  const [selected, setSelected] = useState<string>();
  /** Where a file was opened or closed by hand. Unset, the first one is open. */
  const [folds, setFolds] = useState<ReadonlyMap<string, boolean>>(new Map());
  /** The commit opened; null once it is closed, unset until then. */
  const [chosenCommit, setChosenCommit] = useState<string | null>();
  const [treeChoice, setTree] = useState<boolean>();
  const tree = treeChoice ?? roomy;
  const [committing, setCommitting] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [chosenFolder, setChosenFolder] = useState<string>();
  /** Set by Commit these files: what is included until the person says otherwise. */
  const [onlyThese, setOnlyThese] = useState<ReadonlySet<string>>();
  /** Where the person's choice differs from the file's default. */
  const [includedChoice, setIncludedChoice] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [namingBranch, setNamingBranch] = useState(false);
  const [discarding, setDiscarding] = useState<ChangedFile>();
  const section = useRef<HTMLElement | null>(null);
  const treeFilter = useRef<HTMLInputElement>(null);
  const view = useLayout((state) => state.diffView);
  const wrap = useLayout((state) => state.diffWrap);
  const setWrap = useLayout((state) => state.setDiffWrap);
  // Two columns of code have no room on a phone, and there is no switch for them there.
  const look = phone ? { view: 'unified' as const, wrap: true } : { view, wrap };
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
  // Without Git there is still what the agent says it edited.
  const source: Source = chosenSource ?? (noneHaveGit && scope.kind === 'thread' ? 'turn' : 'uncommitted');
  const roots = useQuery({
    queryKey: ['workspace-roots', scope],
    queryFn: ({ signal }) => workbenchClient.agents.listWorkspaceDirectory({ scope }, { signal }),
  }).data?.entries;
  const nameOf = useCallback((path: string) => nameIn(roots ?? [], path), [roots]);
  const uncommitted = useQuery({
    // A turn starting or ending is when the folder is most likely to have changed.
    queryKey: ['workspace-changes', scope, turn?.id, turn?.status],
    queryFn: ({ signal }) => workbenchClient.agents.readWorkspaceChanges({ scope }, { signal }),
    enabled: source === 'uncommitted', gcTime: 0, placeholderData: keepPreviousData, retry: false,
  });
  const edited = Boolean(turn?.patches || turn?.toolCalls?.some((call) => call.kind === 'edit' && call.diffs?.length));
  const details = useTurnDetails({ sessionId: scope.kind === 'thread' ? scope.sessionId : '', turnId: turn?.id ?? '' },
    turnStamp(turn), source === 'turn' && scope.kind === 'thread' && edited);

  const files = useMemo(() => {
    const list = source === 'turn' ? turnFiles(turn, details.data)
      : source === 'uncommitted' && repo?.repository !== false
        ? gitFiles(uncommitted.data?.files.filter(({ path }) => !several || repo?.folders.some((root) => inside(root, path)))) : [];
    return list.map((file): ChangedFile => ({ ...file, name: nameOf(file.path), mark: fingerprint(file) })).sort(byName);
  }, [source, turn, details.data, uncommitted.data, several, repo?.folder, repo?.repository, nameOf]);

  const failure = source === 'turn' ? edited && !details.data ? details.error : undefined : source === 'uncommitted' ? uncommitted.error : undefined;
  const loading = !failure && (source === 'turn' ? edited && !details.data
    : !repositories && !found.error || source === 'uncommitted' && Boolean(repo?.repository) && !uncommitted.data);
  const noGit = source !== 'turn' && repo && !repo.repository;
  // With no files to show, the commits take their place.
  const past = Boolean(repo?.repository) && !failure && (source === 'history' || !loading && !files.length);
  const history = useHistory(scope, repo?.folder, Boolean(repo?.repository));
  // Not pushed first, as they are listed.
  const commits = useMemo(() => [...(history.data ?? [])].sort((a, b) => Number(a.pushed) - Number(b.pushed)), [history.data]);
  const openedHash = past ? chosenCommit === undefined ? commits[0]?.hash : chosenCommit ?? undefined : undefined;
  const commitChanges = useQuery({
    queryKey: ['git', 'commit', scope, repo?.folder, openedHash],
    queryFn: ({ signal }) => workbenchClient.agents.readCommit({ scope, folder: repo!.folder, hash: openedHash! }, { signal }),
    enabled: Boolean(repo && openedHash), retry: false, staleTime: Infinity,
  });
  const committed = useMemo(() => gitFiles(commitChanges.data?.files).map((file): ChangedFile => ({ ...file, name: nameOf(file.path), mark: '' })).sort(byName),
    [commitChanges.data, nameOf]);

  /** The files on the page: the source's, or the open commit's. */
  const list = past ? committed : files;
  const listKey = past ? openedHash ?? '' : source;
  const current = list.find(({ path }) => path === selected) ?? list[0];
  const isOpen = (path: string) => folds.get(`${listKey}:${path}`) ?? path === list[0]?.path;
  const allOpen = list.length > 0 && list.every(({ path }) => isOpen(path));

  const busy = Boolean(git.running) || Boolean(repo?.busy);
  const writing = source === 'uncommitted' && Boolean(repo?.repository) && !repo?.operation && !repo?.conflicts && files.length > 0;
  const included = (entry: ChangedFile) => includedChoice.get(entry.path) ?? onlyThese?.has(entry.path) ?? !(entry.untracked && repo?.hasCommits);
  const chosen = writing ? files.filter(included) : [];
  const commit = useCommit(scope, repo?.folder, git.run);
  const isRead = (entry: ChangedFile) => readMarks.get(entry.path) === entry.mark;
  const writingMessage = committing && writing;
  // What Git refused is said under the heading, which the phone's commit sheet would cover.
  useEffect(() => { if (phone && git.problem) setCommitting(false); }, [phone, git.problem]);
  useEffect(() => { if (writingMessage) section.current?.querySelector<HTMLTextAreaElement>('[aria-label="Commit message"]')?.focus(); }, [writingMessage]);

  async function remember(changes: NonNullable<Actions['setWorkspaceFilesState']['args']['changes']>) {
    if (scope.kind !== 'thread') return;
    setSaveError(undefined);
    try {
      await workbenchClient.agents.setWorkspaceFilesState({ sessionId: scope.sessionId, changes });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the Changes tab.');
    }
  }
  function mark(entries: readonly ChangedFile[], read = true) {
    if (past) return;
    const changed = [...new Set(entries)].filter((entry) => isRead(entry) !== read).map((entry) => ({ path: entry.path, mark: read ? entry.mark : null }));
    if (!changed.length) return;
    setReadMarks((marks) => {
      const next = new Map(marks);
      for (const entry of changed) if (entry.mark === null) next.delete(entry.path); else next.set(entry.path, entry.mark);
      return next;
    });
    void remember({ viewed: changed });
  }
  const setOpen = (entries: readonly ChangedFile[], open: boolean) => setFolds((now) => {
    const next = new Map(now);
    for (const { path } of entries) next.set(`${listKey}:${path}`, open);
    return next;
  });
  /** The first file is on screen before anyone chooses it, so the next thing done is what reads it. */
  const seenFirst = () => list[0] && folds.get(`${listKey}:${list[0].path}`) === undefined ? [list[0]] : [];
  function toggle(entry: ChangedFile) {
    const open = !isOpen(entry.path);
    setSelected(entry.path);
    mark([...seenFirst(), ...(open ? [entry] : [])]);
    setOpen([entry], open);
  }
  /** From the tree or the keys: opens the file and brings it to the top. */
  function reveal(path: string) {
    const entry = list.find((file) => file.path === path);
    if (!entry) return;
    setSelected(path);
    mark([...seenFirst(), entry]);
    setOpen([entry], true);
    // Over the files, the tree has done its job once a file is chosen.
    if (!roomy) setTree(undefined);
    requestAnimationFrame(() => {
      const row = section.current?.querySelector<HTMLElement>(`[data-file="${CSS.escape(path)}"]`);
      row?.scrollIntoView({ block: 'nearest' });
      row?.querySelector<HTMLElement>('[aria-expanded]')?.focus({ preventScroll: true });
    });
  }
  function choose(next: Source) {
    setChosenSource(next);
    setSelected(undefined);
    setChosenCommit(undefined);
    setCommitting(false);
    void remember({ source: next });
  }
  function show(next: Source) {
    if (next === 'turn') onLatestTurn();
    choose(next);
  }
  const include = (entries: readonly ChangedFile[], value: boolean) => setIncludedChoice((choice) => {
    const next = new Map(choice);
    for (const { path } of entries) next.set(path, value);
    return next;
  });
  const chosenPaths = () => chosen.map(({ path }) => path);
  const canCommit = chosen.length > 0 && !commit.pending && !git.running && (commit.canWrite || Boolean(commit.message.trim()));
  async function submit(options?: CommitOptions) {
    if (!canCommit || !await commit.commit(chosenPaths(), options)) return;
    setOnlyThese(undefined);
    setIncludedChoice(new Map());
    setSelected(undefined);
    setCommitting(false);
    section.current?.focus({ preventScroll: true });
  }
  function closeForm() {
    setCommitting(false);
    section.current?.focus({ preventScroll: true });
  }
  function startFilter() {
    setTree(true);
    requestAnimationFrame(() => treeFilter.current?.focus());
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (event.metaKey || event.ctrlKey || event.altKey || target.closest('textarea, input, [role="menu"], [role="dialog"]')) return;
    const at = current ? list.indexOf(current) : -1;
    const next = event.key === 'j' ? list[at + 1] : event.key === 'k' ? list[at - 1] : undefined;
    if (next) reveal(next.path);
    else if (event.key === '/' && list.length) startFilter();
    else if (event.key === 't' && list.length) setTree(!tree);
    else if (event.key === 'x' && writing && current) include([current], !included(current));
    else if (event.key === 'c' && writing) setCommitting(true);
    else if (event.key === 'Escape' && writingMessage) closeForm();
    else if (event.key === 'Escape' && tree && !roomy) setTree(undefined);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  const run = (action: GitAction) => { if (repo) void git.run(repo.folder, action); };
  const refresh = () => { void found.refetch(); if (source === 'uncommitted') void uncommitted.refetch(); if (repo?.repository) void history.refetch(); };
  const refreshing = uncommitted.isFetching || found.isFetching || history.isFetching;

  /* The next thing to do with this repository. Everything else has its own button beside it. */
  const waiting = source === 'uncommitted' && uncommitted.data ? files.length : repo?.changes ?? 0;
  const unpublished = Boolean(repo?.hasRemote && repo.hasCommits && repo.branch && !repo.upstream);
  const pullRequest = !elsewhere && Boolean(repo?.hasRemote && repo.branch && !repo.defaultBranch);
  const next: { id?: 'pull' | 'push' | 'openPullRequest'; label: string; icon: ReactNode; run(): void; disabled?: boolean; expanded?: boolean } | undefined =
    !repo?.repository || repo.conflicts ? undefined
    : repo.operation ? { label: 'Continue', icon: <ArrowRightIcon size={16} />, disabled: busy, run: () => run({ type: 'continue' }) }
    : writing ? { label: chosen.length ? `Commit ${filesLabel(chosen.length)}` : 'Commit', icon: <CheckIcon size={16} />, disabled: !chosen.length || Boolean(git.running), expanded: committing, run: () => setCommitting(!committing) }
    : waiting && source === 'turn' && files.length ? { label: 'Commit these files', icon: <CheckIcon size={16} />, run: () => {
        setOnlyThese(new Set(files.map(({ path }) => path)));
        setIncludedChoice(new Map());
        choose('uncommitted');
        setCommitting(true);
      } }
    : waiting && source !== 'uncommitted' ? { label: `Review ${filesLabel(waiting)}`, icon: <DiffIcon size={16} />, run: () => choose('uncommitted') }
    : repo.ahead && repo.behind ? undefined
    : repo.behind ? { id: 'pull', label: `Pull ${counted(repo.behind, 'commit')}`, icon: <ArrowDownIcon size={16} />, disabled: busy, run: () => run({ type: 'pull', mode: 'ff' }) }
    : repo.ahead || unpublished ? { id: 'push', label: repo.ahead ? `Push ${counted(repo.ahead, 'commit')}` : 'Publish branch', icon: <ArrowUpIcon size={16} />, disabled: Boolean(git.running), run: () => run({ type: 'push' }) }
    : pullRequest ? { id: 'openPullRequest', label: 'Open pull request', icon: <GlobeIcon size={16} />, disabled: Boolean(git.running), run: () => run({ type: 'openPullRequest' }) }
    : undefined;

  const action = (label: string, icon: ReactNode, onClick: () => void, disabled: boolean) =>
    <IconButton label={label} side="bottom" disabled={disabled} onClick={onClick}>{icon}</IconButton>;
  const gitStep = repo?.repository && <span className="flex max-w-full flex-wrap items-center justify-end gap-1">
    {repo.hasRemote && action('Fetch', <ArrowDownIcon size={16} />, () => run({ type: 'fetch' }), Boolean(git.running))}
    {next?.id !== 'pull' && Boolean(repo.upstream) && repo.behind > 0 && action('Pull', <PullIcon size={16} />, () => run({ type: 'pull', mode: 'ff' }), busy)}
    {next?.id !== 'push' && repo.hasRemote && repo.hasCommits && (repo.ahead > 0 || unpublished) && action('Push', <PushIcon size={16} />, () => run({ type: 'push' }), Boolean(git.running))}
    {next?.id !== 'openPullRequest' && pullRequest && action('Open pull request', <GlobeIcon size={16} />, () => run({ type: 'openPullRequest' }), Boolean(git.running))}
    {repo.hasCommits && !repo.changes && action('Apply latest stash', <UnstashIcon size={16} />, () => run({ type: 'unstash' }), busy)}
    {repo.hasCommits && repo.changes > 0 && action('Stash changes', <LayersIcon size={16} />, () => run({ type: 'stash' }), busy)}
    {writing && <>
      {action('Commit to a new branch', <ForkIcon size={16} />, () => setNamingBranch(true), !canCommit)}
      {action('Commit and push', <ArrowUpIcon size={16} />, () => void submit({ push: true }), !canCommit || !repo.hasRemote)}
    </>}
    {next && <Button variant="primary" className={phone ? 'flex-1' : '@max-sm:flex-1'} aria-expanded={next.expanded} disabled={next.disabled} onClick={next.run}>{next.icon}{next.label}</Button>}
  </span>;

  const about = (entry: GitRepository) => !entry.repository ? 'No Git'
    : `${branchLabel(entry)}, ${!entry.changes ? 'no changes' : counted(entry.changes, 'change')}`;
  const picker = several && repo && <span className="flex min-w-0 items-center"><ActionMenu label="Folder" align="start"
    onAction={(value) => { setChosenFolder(value); setSelected(undefined); setChosenCommit(undefined); git.setProblem(undefined); }}
    trigger={<span className="flex min-w-0 items-center gap-2 px-1 text-xs text-ink"><FolderTypeIcon path={repo.name} open={false} /><span className="truncate">{repo.name}</span><Chevron /></span>}
    items={repositories!.map((entry) => ({ value: entry.folder, label: entry.name, detail: about(entry), checked: entry.folder === repo.folder }))} /></span>;

  const problem = git.problem && repo && git.problem.folder === repo.folder ? git.problem : undefined;
  const command = problem?.action === 'pull' ? 'git pull' : problem?.action === 'fetch' ? 'git fetch' : 'git push';
  const notices = <>
    {problem && problem.outcome !== 'conflict' && <GitNotice tone={problem.outcome === 'dirty' || problem.outcome === 'rejected' ? 'caution' : 'danger'} title={problemTitle(problem)}
      detail={problem.detail} command={problem.outcome === 'sign-in' ? command : undefined}>
      {problem.outcome === 'rejected' && <><Button variant="secondary" disabled={busy} onClick={() => run({ type: 'pull', mode: 'rebase' })}>Pull with rebase</Button>
        <Button disabled={busy} onClick={() => run({ type: 'pull', mode: 'merge' })}>Merge</Button></>}
      {problem.outcome === 'dirty' && <Button variant="secondary" disabled={busy} onClick={() => run({ type: 'stash' })}>Stash changes</Button>}
      <Button onClick={() => git.setProblem(undefined)}>Dismiss</Button>
    </GitNotice>}
    {repo?.repository && !repo.operation && repo.ahead > 0 && repo.behind > 0 && !problem && <GitNotice tone="caution"
      title={`${branchLabel(repo)} and ${repo.upstream} have both moved`} body={`${repo.ahead} to push and ${repo.behind} to pull.`}>
      <Button variant="secondary" disabled={busy} onClick={() => run({ type: 'pull', mode: 'rebase' })}>Rebase my commits</Button>
      <Button disabled={busy} onClick={() => run({ type: 'pull', mode: 'merge' })}>Merge</Button>
    </GitNotice>}
    {repo && (repo.operation || repo.conflicts > 0) && <GitNotice tone="caution"
      title={repo.conflicts ? repo.conflicts === 1 ? '1 file has conflicts' : `${repo.conflicts} files have conflicts` : 'Conflicts are resolved'}
      body={repo.conflicts ? 'Fix the conflict markers, then mark the files resolved.' : `Continue to finish the ${repo.operation}.`}>
      {repo.conflicts > 0 && (source === 'uncommitted'
        ? <Button variant="secondary" disabled={Boolean(git.running) || !files.some(({ status }) => status === 'U')}
          onClick={() => run({ type: 'resolve', paths: files.filter(({ status }) => status === 'U').map(({ path }) => path) })}>Mark resolved</Button>
        : <Button variant="secondary" onClick={() => choose('uncommitted')}>Review conflicts</Button>)}
      {repo.operation && <Button disabled={busy} onClick={() => run({ type: 'abort' })}>Abort {repo.operation}</Button>}
    </GitNotice>}
  </>;

  const turnCount = turn?.patches?.length ?? changedFiles(turn?.toolCalls ?? []).length;
  const sourceDetail: Record<Source, string | undefined> = {
    uncommitted: repo?.repository ? repo.changes ? filesLabel(repo.changes) : 'Nothing to commit' : undefined,
    turn: turnCount ? filesLabel(turnCount) : 'No files edited',
    history: repo?.ahead ? `${repo.ahead} to push` : repo?.upstream ? 'All pushed' : undefined,
  };
  const sourceLabel = source === 'turn' && earlierTurn ? 'Earlier turn' : sources[source].label;
  const sourceMenu = <ActionMenu label={`Changes shown: ${sourceLabel}`} hint="Changes shown" align="start" onAction={(value) => show(value as Source)}
    trigger={<span className="flex items-center gap-2 px-1 text-ui font-semibold text-ink">{sourceLabel}<Chevron /></span>}
    items={(Object.keys(sources) as Source[]).map((value) => ({ value, icon: sources[value].icon, label: sources[value].label, checked: value === source, detail: sourceDetail[value] }))} />;

  // What changed, in words and counts. A fact that does not fit drops out whole, the least telling first.
  const unread = files.filter((file) => !isRead(file)).length;
  const conflicts = files.filter(({ status }) => status === 'U').length;
  const kinds = ([['M', 'edited'], ['A', 'new'], ['D', 'deleted']] as const)
    .map(([status, word]) => [files.filter((file) => file.status === status).length, word] as const).filter(([count]) => count);
  const notPushed = commits.filter(({ pushed }) => !pushed).length;
  const facts = <span className="flex h-4 min-w-0 flex-1 basis-0 flex-wrap gap-x-3 overflow-hidden text-xs leading-4 whitespace-nowrap text-subtle">
    {past ? history.data && <>
      <span>{counted(commits.length, 'commit')}</span>
      {notPushed > 0 && <span className="text-caution">{notPushed} not pushed</span>}
    </> : !loading && files.length > 0 && <>
      <Totals files={files} />
      {conflicts > 0 && <span className="text-caution">{counted(conflicts, 'conflict')}</span>}
      {unread > 0 && <span className="text-info">{unread} unread</span>}
      <span>{filesLabel(files.length)}</span>
      <span>{kinds.map(([count, word]) => `${count} ${word}`).join(', ')}</span>
      {source === 'turn' && turn?.startedAt !== undefined && <span>{age(turn.startedAt / 1000)}</span>}
    </>}
  </span>;
  const newest = history.data?.[0];
  const where = <span className="flex h-control min-w-0 flex-1 flex-wrap items-center gap-x-3 overflow-hidden text-xs whitespace-nowrap text-subtle">
    {picker}
    {repo?.repository && <>
      <span className="flex h-control max-w-full min-w-0 items-center [&>button]:min-w-0 [&>button]:shrink">
        <BranchControl key={repo.folder} scope={scope} repositories={[repo]} actions={git} variant="bar" side="bottom" />
      </span>
      {repo.operation ? <StatusLabel indicator="attention">{repo.operation === 'merge' ? 'Merging' : 'Rebasing'}</StatusLabel>
        : repo.ahead || repo.behind ? <>
          {repo.ahead > 0 && <span className="flex items-center gap-1 text-caution"><ArrowUpIcon size={12} />{repo.ahead} to push</span>}
          {repo.behind > 0 && <span className="flex items-center gap-1 text-caution"><ArrowDownIcon size={12} />{repo.behind} to pull</span>}
        </> : repo.upstream ? <span>Up to date</span> : unpublished && <span>Not published</span>}
      {repo.busy && <StatusLabel indicator="running">Agent working</StatusLabel>}
      {newest && <span>Last commit {age(newest.time)}</span>}
      {repo.upstream && <span className="font-mono">{repo.upstream}</span>}
    </>}
  </span>;

  const onOption = (value: string) => { if (value === 'refresh') refresh(); else if (value === 'read') mark(files); else run({ type: 'unstash' }); };
  const menuItems = [
    { value: 'read', label: 'Mark all read', icon: <CircleCheckIcon size={16} />, disabled: past || files.every(isRead) },
    { value: 'refresh', label: 'Refresh changes', icon: <RetryIcon size={16} />, disabled: refreshing },
    // On a clean tree it has its own button.
    ...(repo?.repository && repo.hasCommits && repo.changes ? [{ value: 'unstash', label: 'Apply latest stash', icon: <UnstashIcon size={16} />, disabled: busy }] : []),
  ];
  const viewControls = <span className="flex shrink-0 items-center gap-1">
    <LayoutSwitch />
    <IconButton label="Wrap long lines" side="bottom" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapIcon size={16} /></IconButton>
    <ActionMenu label="More options" trigger={<EllipsisIcon size={16} />} onAction={onOption} items={menuItems} />
    <IconButton label={tree ? 'Hide file tree' : 'Show file tree'} shortcut="T" side="bottom" aria-pressed={tree} disabled={!list.length} onClick={() => setTree(!tree)}><FilesPanelIcon size={16} /></IconButton>
  </span>;
  const picked = chosen.length;
  const heading = <header className="rule-b shrink-0">
    {/* What changed above, where it goes below. Narrow, the view controls move beside the branch. */}
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 py-1">
      <span className="flex min-w-0 items-center gap-1">
        <span className="flex">
          {writing && <span className="grid size-control shrink-0 place-items-center">
            <Checkbox aria-label="Include all files in the commit" checked={picked === files.length ? true : picked ? 'indeterminate' : false}
              onCheckedChange={() => include(files, picked < files.length)}><CheckboxIndicator /></Checkbox>
          </span>}
          {list.length > 0 && <IconButton label={allOpen ? 'Collapse all' : 'Expand all'} side="bottom" onClick={() => setOpen(list, !allOpen)}>
            {allOpen ? <FoldAllIcon size={16} /> : <UnfoldAllIcon size={16} />}
          </IconButton>}
        </span>
        {sourceMenu}
      </span>
      {facts}
      <span className="ms-auto flex items-center gap-1 @max-md:order-1">{viewControls}{!next && gitStep}</span>
      {(repo?.repository || several) && <>
        <span className="-mt-1 h-0 basis-full" />
        <span className="flex min-w-20 flex-1 ps-1">{where}</span>
      </>}
      {next && <span className="flex min-w-0 items-center justify-end @max-md:order-2 @max-sm:w-full @max-sm:[&>span]:flex-1">{gitStep}</span>}
    </div>
    {writingMessage && <form aria-label="Commit" className="grid gap-2 bg-sidebar p-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); closeForm(); } }}>
      <CommitBox commit={commit} disabled={!chosen.length} onWrite={() => void commit.write(chosenPaths())} onCommit={() => void submit()} />
      <div className="flex justify-end gap-2">
        <Button type="button" onClick={closeForm}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!canCommit}>Commit</Button>
      </div>
    </form>}
    <div className="grid gap-2 px-2 pb-2 empty:hidden">{notices}</div>
  </header>;

  const fileMenu = (file: ChangedFile) => [
    { value: 'open', label: 'Open in Files', icon: <FileTextIcon size={16} />, disabled: file.status === 'D' || Boolean(file.patch && !file.toolCallId) },
    { value: 'copy', label: 'Copy path', icon: <CopyIcon size={16} /> },
    ...(past ? [] : [{ value: 'unread', label: 'Mark unread', icon: <EyeIcon size={16} />, disabled: !isRead(file) }]),
    ...(source === 'uncommitted' && !past ? [{ value: 'discard', label: 'Discard changes', icon: <TrashIcon size={16} />, danger: true, separated: true, disabled: busy }] : []),
  ];
  function onFileMenu(file: ChangedFile, value: string) {
    if (value === 'discard') setDiscarding(file);
    else if (value === 'copy') void workbenchClient.agents.copyReplyCode(file.path);
    else if (value === 'unread') { setOpen([file], isOpen(file.path)); mark([file], false); }
    else if (file.toolCallId && turn) onOpenActivity(turn.id, file.toolCallId, file.path);
    else onOpenFile(file.path);
  }
  const fold = (file: ChangedFile) => <FileFold key={`${listKey}:${file.path}`} stacked={phone} file={file} open={isOpen(file.path)} read={past ? undefined : isRead(file)}
    current={tree && file === current} look={look} included={writing ? included(file) : undefined} menu={fileMenu(file)}
    onToggle={() => toggle(file)} onInclude={() => include([file], !included(file))} onMenu={(value) => onFileMenu(file, value)} />;

  const nothing = source === 'uncommitted' ? 'Everything is committed' : source === 'turn' ? turn ? 'The last turn edited no files' : 'No turn yet' : 'No commits yet';
  const content = noGit ? noneHaveGit && several ? <section aria-label="Set up Git" className="py-3">
      <EmptyState icon={<BranchIcon size={16} />} title="No Git repositories" description="Set up Git in the folders whose changes you want to track." />
      <ul className="m-0 mt-3 list-none p-0">{repositories!.map((entry) => <li key={entry.folder} className="rule-t flex min-h-11 items-center gap-2">
        <FolderTypeIcon path={entry.name} open={false} /><span className="min-w-0 flex-1 truncate text-xs">{entry.name}</span>
        <Button variant="secondary" aria-label={`Initialize Git in ${entry.name}`} disabled={Boolean(git.running)}
          onClick={() => { setChosenFolder(entry.folder); void git.run(entry.folder, { type: 'init' }); }}>Initialize Git</Button>
      </li>)}</ul>
    </section> : <section aria-label="Set up Git" className="py-3"><EmptyState icon={<BranchIcon size={16} />} title="Not a Git repository"
      description="Set up Git in this folder to track and commit changes."
      action={<Button variant="primary" disabled={Boolean(git.running)} onClick={() => run({ type: 'init' })}>Initialize Git</Button>} /></section>
    : failure ?? found.error ? <Notice className="my-3" title="The changes could not be loaded">{(failure ?? found.error)!.message}</Notice>
    : loading ? <Loading className="p-3">Loading changes</Loading>
    : !past && files.length ? <section aria-label="Files changed">{files.map(fold)}{source === 'uncommitted' && uncommitted.data?.limited && <p className="p-3 text-xs text-muted">Only some changes are shown.</p>}</section>
    : history.error && past ? <Notice className="my-3" title="The commits could not be loaded">{history.error.message}</Notice>
    : past && !history.data ? <Loading className="p-3">Loading commits</Loading>
    : past && commits.length ? <nav aria-label="Commits">
      {source !== 'history' && <p role="status" className="flex min-h-9 items-center gap-2 px-3 text-xs text-muted"><CheckIcon size={16} className="shrink-0 text-positive" />{nothing}</p>}
      {([['Not pushed', commits.filter(({ pushed }) => !pushed)], ['Pushed', commits.filter(({ pushed }) => pushed)]] as const).map(([label, entries]) => entries.length > 0
        && <section key={label} aria-label={label}>
          <h3 className="px-3 pt-3 pb-1 text-caption text-subtle">{label}</h3>
          {entries.map((entry) => <CommitFold key={entry.hash} stacked={phone} commit={entry} open={entry.hash === openedHash} busy={busy}
            onToggle={() => { setSelected(undefined); setChosenCommit(entry.hash === openedHash ? null : entry.hash); }}
            onCopy={() => void workbenchClient.agents.copyReplyCode(entry.hash)}
            onAction={(type) => { setChosenCommit(undefined); run({ type, hash: entry.hash }); }}>
            {commitChanges.error ? <Notice className="m-3" title="The commit could not be loaded">{commitChanges.error.message}</Notice>
              : !commitChanges.data ? <Loading className="p-3">Loading changes</Loading>
              : !committed.length ? <p className="px-3 py-2 text-xs text-muted">This commit changed no files in this workspace.</p>
              : committed.map(fold)}
            {commitChanges.data?.limited && <p className="p-3 text-xs text-muted">Only some changes are shown.</p>}
          </CommitFold>)}
        </section>)}
    </nav>
    : <EmptyState icon={<DiffIcon size={16} />} title={nothing} description={source === 'history' ? 'Your first commit appears here.' : undefined} />;

  const fileTree = <FileTree key={listKey} files={list} current={current?.path} read={(file) => past || isRead(file)} inputRef={treeFilter} onOpen={reveal} onDismiss={() => { if (!roomy) setTree(undefined); section.current?.focus(); }} />;
  const discard = <>
    <NewBranchDialog open={namingBranch} onClose={() => setNamingBranch(false)} onCommit={(name) => { setNamingBranch(false); void submit({ newBranch: name }); }} />
    <Modal title="Discard changes?" open={Boolean(discarding)} onOpenChange={(open) => { if (!open) setDiscarding(undefined); }}>
      <p className="mt-2 text-ui text-muted wrap-anywhere">Your uncommitted changes to {discarding?.name} are removed.
        {discarding?.status === 'A' ? ' The file goes to the Trash.' : ' This cannot be undone.'}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setDiscarding(undefined)}>Cancel</Button>
        <Button variant="danger" onClick={() => { run({ type: 'discard', paths: [discarding!.path] }); setDiscarding(undefined); }}>Discard</Button>
      </div>
    </Modal>
  </>;

  if (phone) {
    const state = !repo?.repository ? [] : [
      repo.operation ? repo.operation === 'merge' ? 'Merging' : 'Rebasing'
        : repo.ahead || repo.behind ? [repo.ahead && `${repo.ahead} to push`, repo.behind && `${repo.behind} to pull`].filter(Boolean).join(', ')
          : repo.upstream ? 'Up to date' : unpublished ? 'Not published' : '',
      repo.busy ? 'Agent working' : '',
      newest ? `last commit ${age(newest.time)}` : '',
    ].filter(Boolean);
    const options = [
      ...(list.length ? [{ value: 'fold', label: allOpen ? 'Collapse all' : 'Expand all', icon: allOpen ? <FoldAllIcon size={16} /> : <UnfoldAllIcon size={16} /> }] : []),
      ...menuItems,
    ];
    return <section ref={attach} aria-label="Changes" tabIndex={-1} className="@container flex h-full min-w-0 flex-col outline-none">
      {optionsSlot && createPortal(<span className="glass"><ActionMenu label="More options" trigger={<EllipsisIcon size={16} />}
        onAction={(value) => { if (value === 'fold') setOpen(list, !allOpen); else onOption(value); }} items={options} /></span>, optionsSlot)}
      {saveError && <Notice form="strip">{saveError}</Notice>}
      <header className="rule-b shrink-0">
        <div className="phone-segments"><Segments label="Changes shown" value={source} onChange={show}
          options={(Object.keys(sources) as Source[]).map((value) => ({ value, label: value === source ? sourceLabel : sources[value].label }))} /></div>
        {(files.length > 0 || past || state.length > 0) && <div className="flex min-h-12 items-center gap-1 px-2 pb-1">
          {writing && <span className="grid size-11 shrink-0 place-items-center">
            <Checkbox aria-label="Include all files in the commit" checked={chosen.length === files.length ? true : chosen.length ? 'indeterminate' : false}
              onCheckedChange={() => include(files, chosen.length < files.length)}><CheckboxIndicator /></Checkbox>
          </span>}
          <div className="grid min-w-0 flex-1 px-1 text-xs">
            <p className="flex min-w-0 flex-wrap gap-x-2">
              {past ? history.data && <>
                <span className="font-semibold">{counted(commits.length, 'commit')}</span>
                {notPushed > 0 && <span className="text-caution">{notPushed} not pushed</span>}
              </> : files.length > 0 && <>
                <span className="font-semibold">{filesLabel(files.length)}</span><Totals files={files} />
                {conflicts > 0 && <span className="text-caution">{counted(conflicts, 'conflict')}</span>}
                {unread > 0 && <span className="text-info">{unread} unread</span>}
              </>}
            </p>
            <p className="truncate text-subtle first-letter:uppercase">{state.join(', ')}</p>
          </div>
          {list.length > 0 && <IconButton label="Show file tree" aria-haspopup="dialog" onClick={() => setTree(true)}><FilesPanelIcon size={16} /></IconButton>}
        </div>}
        {picker && <div className="flex px-3 pb-2">{picker}</div>}
        <div className="grid gap-2 px-3 pb-2 empty:hidden">{notices}</div>
      </header>
      <div className={`min-h-0 flex-1 overflow-auto overscroll-contain ${next ? 'phone-bar-space' : 'dock-space'}`}>{content}</div>
      {gitStep && <div className={next ? 'glass phone-bar' : 'glass phone-bar justify-end'}>{gitStep}</div>}
      <Modal title="Changed files" open={tree && list.length > 0} onOpenChange={(open) => { if (!open) setTree(undefined); }}>
        <div className="phone-tree mt-2 flex h-[60dvh] min-h-0 flex-col">{fileTree}</div>
      </Modal>
      <Modal title={`Commit ${filesLabel(chosen.length)}`} open={writingMessage} onOpenChange={(open) => { if (!open) setCommitting(false); }}>
        <form aria-label="Commit" className="mt-3 grid gap-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <CommitBox tall commit={commit} disabled={!chosen.length} onWrite={() => void commit.write(chosenPaths())} onCommit={() => void submit()} />
          <Button type="submit" variant="primary" className="min-h-11!" disabled={!canCommit}><CheckIcon size={16} />Commit</Button>
          <Button type="button" variant="secondary" className="min-h-11!" disabled={!canCommit || !repo?.hasRemote} onClick={() => void submit({ push: true })}><ArrowUpIcon size={16} />Commit and push</Button>
        </form>
      </Modal>
      {discard}
    </section>;
  }

  return <section ref={attach} aria-label="Changes" tabIndex={-1} onKeyDown={onKeyDown} className="@container flex h-full min-h-72 min-w-0 flex-col outline-none">
    {saveError && <Notice form="strip">{saveError}</Notice>}
    {heading}
    <div className="relative flex min-h-0 flex-1">
      <div className="@container min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain pb-3">{content}</div>
      {/* The same column on the right; with no room beside the files it lies over them. */}
      {tree && list.length > 0 && <div className="absolute inset-y-0 end-0 z-20 flex w-[min(18rem,85%)] flex-col border-s border-line bg-canvas shadow-overlay @xl:static @xl:w-72 @xl:shrink-0 @xl:shadow-none">
        {fileTree}
      </div>}
    </div>
    {discard}
  </section>;
}
