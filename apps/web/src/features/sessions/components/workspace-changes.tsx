import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { KeyboardEvent, ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { changedFiles } from '@yokai/workbench-contract';
import type { Actions, AgentTurnView, ChangesState, GitAction, GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { ChevronDownIcon, ActionMenu, ArrowDownIcon, ArrowRightIcon, ArrowUpIcon, BranchIcon, Button, CheckIcon, Checkbox, CheckboxIndicator, Chevron, CircleCheckIcon, ClockIcon,
  CopyIcon, DiffIcon, EllipsisIcon, EmptyState, EyeIcon, FilesPanelIcon, FileTextIcon, FoldAllIcon, FolderTypeIcon, ForkIcon, GlobeIcon, IconButton, LayersIcon,
  Loading, MergeIcon, MessageIcon, Modal, Notice, PullIcon, PushIcon, Resizable, ResizableHandle, ResizablePanel, RetryIcon, Segments, StatusLabel, TrashIcon, UnfoldAllIcon, UnstashIcon, WrapIcon, ConfirmDialog,
  SplitViewIcon,
} from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { usePreferences } from '../../../app/preferences';
import { paths } from '../../../config/constants';
import { onPhone, workbenchClient } from '../../../platform/client';
import { useSessionPreview } from '../preview-state';
import { turnStamp, useTurnDetails } from '../data/turn-details';
import { nameIn, splitName } from './workspace-names';
import { BranchControl } from './git/branch-control';
import { fingerprint, gitFiles, turnFiles } from './git/changed-file';
import { CommitBox, NewBranchDialog, useCommit } from './git/commit-box';
import type { CommitOptions } from './git/commit-box';
import { Totals } from './git/counts';
import { FileTree } from './git/file-tree';
import { CommitFold, FileFold } from './git/folds';
import { FolderSection } from './git/folder-section';
import { BaseState, FinishProgress, MergeBox, mergeTitle, unfinished, useMerge, useRemoveAfterMerge } from './git/merge-box';
import { RepoNotices } from './git/repo-notices';
import { filesLabel } from './git/types';
import type { ChangedFile } from './git/types';
import { age, branchLabel, mustChoosePull, pullOf, useGitActions, useHistory, useRepositories } from './git/use-git';

/** From this many pixels the file tree stands beside the files. Narrower, it lies over them until a file is chosen. */
const columnsFrom = 576;
/** The tree beside the files, in pixels. It takes at most half the pane. */
const treeSize = { initial: 288, min: 200, step: 16 };

type Source = NonNullable<ChangesState['source']>;
const sources: Record<Source, { label: string; icon: ReactNode }> = {
  uncommitted: { label: 'Uncommitted', icon: <DiffIcon size={16} /> },
  turn: { label: 'Last turn', icon: <MessageIcon size={16} /> },
  base: { label: 'Compared with base', icon: <MergeIcon size={16} /> },
  history: { label: 'Commits', icon: <ClockIcon size={16} /> },
};

const inside = (folder: string, path: string) => path.startsWith(folder.endsWith('/') ? folder : `${folder}/`);
const lastPart = (folder: string) => folder.split(/[/\\]/).filter(Boolean).pop() ?? folder;
const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
/** In the order folders and names are read, which the tree shares. */
function byName(a: ChangedFile, b: ChangedFile) {
  const [one, two] = [splitName(a.name), splitName(b.name)];
  return one.folder.localeCompare(two.folder) || one.base.localeCompare(two.base);
}

/** The pane's width, which says whether the tree has room beside the files. */
function usePaneWidth() {
  const [width, setWidth] = useState(0);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const update = () => { if (element.clientWidth) setWidth(element.clientWidth); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [measure, width] as const;
}

export function WorkspaceChanges({ scope, projectId, elsewhere, optionsSlot, saved, turn, earlierTurn, onLatestTurn, onOpenFile, onOpenActivity }: {
  scope: WorkspaceScope;
  /** The thread's project, whose own folder a merge writes to. */
  projectId?: string;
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
  const [measure, width] = usePaneWidth();
  const roomy = width >= columnsFrom;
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
  const setDiffView = useLayout((state) => state.setDiffView);
  const treeWidth = useLayout((state) => state.diffTreeWidth) ?? treeSize.initial;
  const setTreeWidth = useLayout((state) => state.setDiffTreeWidth);
  // Two columns of code have no room on a phone, and there is no switch for them there.
  const look = phone ? { view: 'unified' as const, wrap: true } : { view, wrap };
  const attach = useCallback((element: HTMLElement | null) => {
    section.current = element;
    return measure(element);
  }, [measure]);
  const git = useGitActions(scope);
  const preferences = usePreferences();
  /** Folder sections shut by hand, and the one whose commit is being written. */
  const [shutFolders, setShutFolders] = useState<ReadonlySet<string>>(new Set());
  const [writingFolder, setWritingFolder] = useState<string>();
  /** The sections' order, held so that nothing moves after a commit. */
  const [order, setOrder] = useState<readonly string[]>();

  const found = useRepositories(scope, `${turn?.id ?? ''}:${turn?.status ?? ''}`);
  const repositories = found.data;
  const several = (repositories?.length ?? 0) > 1;
  const repo: GitRepository | undefined = repositories?.find(({ folder }) => folder === chosenFolder)
    ?? repositories?.find((entry) => entry.repository) ?? repositories?.[0];
  const noneHaveGit = repositories?.every((entry) => !entry.repository) ?? false;
  // Without Git there is still what the agent says it edited.
  const bases = [...new Set(repositories?.flatMap(({ base }) => base ? [base.branch] : []))];
  // Once a worktree's work is all committed, what is left is to take it back.
  const finished = bases.length > 0 && !repositories!.some(({ changes, operation }) => changes || operation) && repositories!.some(({ base }) => base?.ahead || base?.merged);
  const wanted: Source = chosenSource ?? (noneHaveGit && scope.kind === 'thread' ? 'turn' : finished ? 'base'
    : preferences.changesOpen === 'turn' && scope.kind === 'thread' && turn ? 'turn' : 'uncommitted');
  const source: Source = wanted === 'base' && repositories && !bases.length ? 'uncommitted' : wanted;
  const comparedWith = `Compared with ${bases.length === 1 ? bases[0] : 'base'}`;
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
  const compared = useQuery({
    queryKey: ['workspace-changes', scope, turn?.id, turn?.status, 'base'],
    queryFn: ({ signal }) => workbenchClient.agents.readWorkspaceChanges({ scope, base: true }, { signal }),
    enabled: source === 'base', gcTime: 0, placeholderData: keepPreviousData, retry: false,
  });
  const reading = source === 'base' ? compared : uncommitted;
  const edited = Boolean(turn?.patches || turn?.toolCalls?.some((call) => call.kind === 'edit' && call.diffs?.length));
  const details = useTurnDetails({ sessionId: scope.kind === 'thread' ? scope.sessionId : '', turnId: turn?.id ?? '' },
    turnStamp(turn), source === 'turn' && scope.kind === 'thread' && edited);

  // Several folders are each a section of the uncommitted changes. A phone keeps one folder at a time.
  const sectioned = !phone && several && !noneHaveGit && (source === 'uncommitted' || source === 'base');
  const repositoryOf = useCallback((path: string) => repositories?.filter((entry) => entry.folders.some((root) => inside(root, path)))
    .sort((a, b) => b.folder.length - a.folder.length)[0], [repositories]);
  if (sectioned && !order && repositories && reading.data) {
    const rank = (entry: GitRepository) => reading.data.files.some(({ path }) => entry.folders.some((root) => inside(root, path))) ? 0
      : entry.ahead ? 1 : entry.repository ? 2 : 3;
    setOrder([...repositories].sort((a, b) => rank(a) - rank(b)).map(({ folder }) => folder));
  }

  const files = useMemo(() => {
    const list = source === 'turn' ? turnFiles(turn, details.data)
      : (source === 'uncommitted' || source === 'base') && repo?.repository !== false
        ? gitFiles(reading.data?.files.filter(({ path }) => source === 'base' && !repositoryOf(path)?.copied ? false : !several || (sectioned ? repositoryOf(path)?.repository : repo?.folders.some((root) => inside(root, path))))) : [];
    const at = (path: string) => sectioned ? order?.indexOf(repositoryOf(path)?.folder ?? '') ?? 0 : 0;
    return list.map((file): ChangedFile => ({ ...file, name: nameOf(file.path), mark: fingerprint(file) })).sort((a, b) => at(a.path) - at(b.path) || byName(a, b));
  }, [source, turn, details.data, reading.data, several, sectioned, order, repositoryOf, repo?.folder, repo?.repository, nameOf]);

  const failure = source === 'turn' ? edited && !details.data ? details.error : undefined : source === 'uncommitted' || source === 'base' ? reading.error : undefined;
  const loading = !failure && (source === 'turn' ? edited && !details.data
    : !repositories && !found.error || (source === 'uncommitted' || source === 'base') && Boolean(repo?.repository) && !reading.data);
  const noGit = source !== 'turn' && repo && !repo.repository;
  const past = source === 'history' && Boolean(repo?.repository);
  const history = useHistory(scope, repo?.folder, Boolean(repo?.repository));
  const commits = useMemo(() => history.data ?? [], [history.data]);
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

  const after = useRemoveAfterMerge(scope);
  const last = (repositories?.filter(unfinished).length ?? 0) <= 1;
  const merge = useMerge(scope, repo, git, after, last);
  const merging = merge.open && !sectioned;
  const busy = Boolean(git.running) || Boolean(repo?.busy) || after.removing;
  const writing = !sectioned && source === 'uncommitted' && Boolean(repo?.repository) && !repo?.operation && !repo?.conflicts && files.length > 0;
  const includedIn = (entry: ChangedFile, hasCommits?: boolean) => includedChoice.get(entry.path) ?? onlyThese?.has(entry.path) ?? (preferences.includeNewFiles || !(entry.untracked && hasCommits));
  const included = (entry: ChangedFile) => includedIn(entry, repo?.hasCommits);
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
    const folder = repositoryOf(path)?.folder;
    if (folder) setShutFolders((now) => new Set([...now].filter((item) => item !== folder)));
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
    setWritingFolder(undefined);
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
  const pushes = preferences.pushAfterCommit && Boolean(repo?.hasRemote);
  const canCommit = chosen.length > 0 && !commit.pending && !git.running && (commit.canWrite || Boolean(commit.message.trim()));
  async function submit(options?: CommitOptions) {
    if (!canCommit || !await commit.commit(chosenPaths(), { ...options, push: options?.push ?? pushes })) return;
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
  const navigate = useNavigate();
  const layout = useLayout.getState;
  /** A new thread's pane is the project's own folder, where a merge found edits in its way. */
  const openProject = projectId && !elsewhere && !phone ? () => {
    const { utilityTabs, setUtilityTabs, setUtilityTab, setHomeRightOpen } = layout();
    if (!utilityTabs.includes('changes')) setUtilityTabs([...utilityTabs, 'changes']);
    setUtilityTab('changes');
    setHomeRightOpen(true);
    void navigate({ to: paths.home, search: { session: 'new', project: projectId } });
  } : undefined;
  const askRemove = () => { if (scope.kind === 'thread') useSessionPreview.getState().setRemoveRequest(scope.sessionId); };
  function startFilter() {
    setTree(true);
    requestAnimationFrame(() => treeFilter.current?.focus());
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (event.metaKey || event.ctrlKey || event.altKey || target.closest('textarea, input, [role="menu"], [role="dialog"], [role="alertdialog"]')) return;
    const at = current ? list.indexOf(current) : -1;
    const next = event.key === 'j' ? list[at + 1] : event.key === 'k' ? list[at - 1] : undefined;
    if (next) reveal(next.path);
    else if (event.key === '/' && list.length) startFilter();
    else if (event.key === 't' && list.length) setTree(!tree);
    else if (event.key === 'x' && (writing || sectioned) && current) include([current], !includedIn(current, (sectioned ? repositoryOf(current.path) : repo)?.hasCommits));
    else if (event.key === 'c' && writing) setCommitting(true);
    else if (event.key === 'c' && sectioned && current) setWritingFolder(repositoryOf(current.path)?.folder);
    else if (event.key === 'Escape' && writingMessage) closeForm();
    else if (event.key === 'Escape' && tree && !roomy) setTree(undefined);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  const run = (action: GitAction) => { if (repo) void git.run(repo.folder, action); };
  const refresh = () => { void found.refetch(); if (source === 'uncommitted' || source === 'base') void reading.refetch(); if (repo?.repository) void history.refetch(); };
  const refreshing = reading.isFetching || found.isFetching || history.isFetching;

  /* The next thing to do with this repository. Everything else has its own button beside it. */
  const waiting = source === 'uncommitted' && uncommitted.data ? files.length : repo?.changes ?? 0;
  const unpublished = Boolean(repo?.hasRemote && repo.hasCommits && repo.branch && !repo.upstream);
  const pullRequest = !elsewhere && Boolean(repo?.hasRemote && repo.branch && !repo.defaultBranch);
  const next: { id?: 'pull' | 'push' | 'openPullRequest' | 'merge'; label: string; /** Dropped where there is little room. */ detail?: string; icon: ReactNode; run(): void; disabled?: boolean; expanded?: boolean } | undefined =
    !repo?.repository || repo.conflicts ? undefined
    : repo.operation ? { label: 'Continue', icon: <ArrowRightIcon size={16} />, disabled: busy, run: () => run({ type: 'continue' }) }
    : writing ? { label: 'Commit', detail: chosen.length ? filesLabel(chosen.length) : undefined, icon: <CheckIcon size={16} />, disabled: !chosen.length || Boolean(git.running), expanded: committing, run: () => setCommitting(!committing) }
    : waiting && source === 'turn' && files.length ? { label: 'Commit these files', icon: <CheckIcon size={16} />, run: () => {
        setOnlyThese(new Set(files.map(({ path }) => path)));
        setIncludedChoice(new Map());
        choose('uncommitted');
        setCommitting(true);
        setWritingFolder(repositoryOf(files[0]!.path)?.folder);
      } }
    : waiting && source !== 'uncommitted' ? { label: 'Review', detail: filesLabel(waiting), icon: <DiffIcon size={16} />, run: () => choose('uncommitted') }
    : repo.base?.merged ? { label: 'Remove worktree', icon: <TrashIcon size={16} />, disabled: busy, run: askRemove }
    : mustChoosePull(repo, preferences.divergedPull) ? undefined
    : repo.behind ? { id: 'pull', label: 'Pull', detail: counted(repo.behind, 'commit'), icon: <ArrowDownIcon size={16} />, disabled: busy, run: () => run(pullOf(repo, preferences.divergedPull)) }
    : repo.base?.ahead ? { id: 'merge', label: 'Merge', detail: `into ${repo.base.branch}`, icon: <MergeIcon size={16} />, disabled: busy, expanded: merge.open, run: () => merge.setOpen(!merge.open) }
    : repo.ahead || unpublished ? { id: 'push', ...(repo.ahead ? { label: 'Push', detail: counted(repo.ahead, 'commit') } : { label: 'Publish branch' }), icon: <ArrowUpIcon size={16} />, disabled: Boolean(git.running), run: () => run({ type: 'push' }) }
    : pullRequest ? { id: 'openPullRequest', label: 'Open pull request', icon: <GlobeIcon size={16} />, disabled: Boolean(git.running), run: () => run({ type: 'openPullRequest' }) }
    : undefined;

  const step = (label: string, icon: ReactNode, run: () => void, disabled: boolean) => ({ value: label, label, icon, run, disabled });
  // Every Git action beside the next step.
  const steps = !repo?.repository ? [] : [
    ...(repo.hasRemote ? [step('Fetch', <ArrowDownIcon size={16} />, () => run({ type: 'fetch' }), Boolean(git.running))] : []),
    ...(next?.id !== 'pull' && Boolean(repo.upstream) && repo.behind > 0 ? [step('Pull', <PullIcon size={16} />, () => run(pullOf(repo, preferences.divergedPull)), busy)] : []),
    ...(next?.id !== 'push' && repo.hasRemote && repo.hasCommits && (repo.ahead > 0 || unpublished) ? [step('Push', <PushIcon size={16} />, () => run({ type: 'push' }), Boolean(git.running))] : []),
    ...(next?.id !== 'openPullRequest' && pullRequest ? [step('Open pull request', <GlobeIcon size={16} />, () => run({ type: 'openPullRequest' }), Boolean(git.running))] : []),
    ...(repo.hasCommits && !repo.changes ? [step('Apply latest stash', <UnstashIcon size={16} />, () => run({ type: 'unstash' }), busy)] : []),
    ...(repo.hasCommits && repo.changes > 0 ? [step('Stash changes', <LayersIcon size={16} />, () => run({ type: 'stash' }), busy)] : []),
    ...(writing ? [
      step('Commit to a new branch', <ForkIcon size={16} />, () => setNamingBranch(true), !canCommit),
      pushes ? step('Commit without pushing', <CheckIcon size={16} />, () => void submit({ push: false }), !canCommit)
        : step('Commit and push', <ArrowUpIcon size={16} />, () => void submit({ push: true }), !canCommit || !repo.hasRemote),
    ] : []),
  ];
  const primary = next && <Button variant="primary" className={phone ? 'flex-1' : ''} aria-expanded={next.expanded} disabled={next.disabled} onClick={next.run}>{next.icon}<span className="whitespace-nowrap">{next.label}{next.detail && <span className="@max-xs:sr-only"> {next.detail}</span>}</span></Button>;
  // A phone's bar keeps them all in thumb's reach. The pane keeps them in a menu that names each.
  const gitStep = repo?.repository && <span className={`flex items-center justify-end gap-1 ${phone ? 'max-w-full flex-wrap' : ''}`}>
    {phone && steps.map((entry) => <IconButton key={entry.value} label={entry.label} side="bottom" disabled={entry.disabled} onClick={entry.run}>{entry.icon}</IconButton>)}
    {primary}
    {!phone && steps.length > 0 && <ActionMenu label="Git actions" trigger={<ChevronDownIcon size={16} />} items={steps}
      onAction={(value) => steps.find((entry) => entry.value === value)?.run()} />}
  </span>;

  const about = (entry: GitRepository) => !entry.repository ? 'No Git'
    : `${branchLabel(entry)}, ${!entry.changes ? 'no changes' : counted(entry.changes, 'change')}`;
  const picker = several && repo && <span className="flex min-w-0 items-center"><ActionMenu label="Folder" align="start"
    onAction={(value) => { setChosenFolder(value); setSelected(undefined); setChosenCommit(undefined); git.setProblem(undefined); }}
    trigger={<span className="flex min-w-0 items-center gap-2 px-1 text-xs text-ink"><FolderTypeIcon path={repo.name} open={false} /><span className="truncate">{repo.name}</span><Chevron /></span>}
    items={repositories!.map((entry) => ({ value: entry.folder, label: entry.name, detail: about(entry), checked: entry.folder === repo.folder }))} /></span>;

  const notices = repo && <RepoNotices repo={repo} git={git} busy={busy} conflicted={files.filter(({ status }) => status === 'U').map(({ path }) => path)}
    onOpenProject={openProject} onReview={source === 'uncommitted' ? undefined : () => choose('uncommitted')} />;
  const progress = <FinishProgress merging={git.running === 'merge' ? repo?.base?.branch : undefined} after={after} />;

  const turnCount = turn?.patches?.length ?? changedFiles(turn?.toolCalls ?? []).length;
  const sourceDetail: Record<Source, string | undefined> = {
    uncommitted: repo?.repository ? repo.changes ? filesLabel(repo.changes) : 'Nothing to commit' : undefined,
    turn: turnCount ? filesLabel(turnCount) : 'No files edited',
    base: repo?.base ? repo.base.merged ? 'Merged' : repo.base.ahead ? `${counted(repo.base.ahead, 'commit')} ahead` : 'No commits yet' : undefined,
    history: undefined,
  };
  const labelOf = (value: Source) => value === 'base' ? comparedWith : sources[value].label;
  const offered = (Object.keys(sources) as Source[]).filter((value) => value !== 'base' || bases.length > 0 || value === source);
  const sourceLabel = source === 'turn' && earlierTurn ? 'Earlier turn' : labelOf(source);
  const sourceMenu = <ActionMenu label={`Changes shown: ${sourceLabel}`} hint="Changes shown" align="start" onAction={(value) => show(value as Source)}
    trigger={<span className="flex items-center gap-2 text-ui font-semibold text-ink">{sourceLabel}<Chevron /></span>}
    items={offered.map((value) => ({ value, icon: sources[value].icon, label: labelOf(value), checked: value === source, detail: sourceDetail[value] }))} />;

  // What changed, in words and counts. A fact that does not fit drops out whole, the least telling first.
  const unread = files.filter((file) => !isRead(file)).length;
  const conflicts = files.filter(({ status }) => status === 'U').length;
  const kinds = ([['M', 'edited'], ['A', 'new'], ['D', 'deleted']] as const)
    .map(([status, word]) => [files.filter((file) => file.status === status).length, word] as const).filter(([count]) => count);
  const facts = <span className="flex h-4 min-w-0 flex-1 basis-0 flex-wrap gap-x-3 overflow-hidden text-xs leading-4 whitespace-nowrap text-subtle">
    {/* Takes no room, so that the first fact drops out whole too. */}
    <span className="-me-3 w-0" />
    {past ? history.data && <span>{counted(commits.length, 'commit')}</span> : !loading && files.length > 0 && <>
      <Totals files={files} />
      {conflicts > 0 && <span className="text-caution">{counted(conflicts, 'conflict')}</span>}
      {unread > 0 && <span className="text-info">{unread} unread</span>}
      <span>{filesLabel(files.length)}{sectioned && ` in ${counted(new Set(files.map(({ path }) => repositoryOf(path)?.folder)).size, 'folder')}`}</span>
      <span>{kinds.map(([count, word]) => `${count} ${word}`).join(', ')}</span>
      {source === 'turn' && turn?.startedAt !== undefined && <span>{age(turn.startedAt / 1000)}</span>}
    </>}
  </span>;
  const newest = history.data?.[0];
  // What waits to be pushed is said with the files to commit, not beside a turn's edits or the commits.
  const toPush = source === 'uncommitted' && !past ? repo?.ahead ?? 0 : 0;
  const where = <span className="flex h-control min-w-0 flex-1 flex-wrap items-center gap-x-3 overflow-hidden text-xs whitespace-nowrap text-subtle">
    {picker}
    {repo?.repository && <>
      <span className="flex h-control max-w-full min-w-0 items-center [&>button]:min-w-0 [&>button]:shrink">
        <BranchControl key={repo.folder} scope={scope} repositories={[repo]} actions={git} side="bottom" compact={next && !next.detail && next.label !== 'Commit' ? 'xs' : undefined} />
      </span>
      {repo.operation ? <StatusLabel indicator="attention">{repo.operation === 'merge' ? 'Merging' : 'Rebasing'}</StatusLabel>
        : repo.base && (repo.base.merged || repo.base.ahead) ? <BaseState base={repo.base} />
        : toPush || repo.behind ? <>
          {toPush > 0 && <span className="flex items-center gap-1 text-caution"><ArrowUpIcon size={12} />{toPush} to push</span>}
          {repo.behind > 0 && <span className="flex items-center gap-1 text-caution"><ArrowDownIcon size={12} />{repo.behind} to pull</span>}
        </> : repo.upstream ? !repo.ahead && <span>Up to date</span> : unpublished && <span>Not published</span>}
      {repo.busy && <StatusLabel indicator="running">Agent working</StatusLabel>}
      {newest && <span>Last commit {age(newest.time)}</span>}
      {repo.upstream && <span className="font-mono">{repo.upstream}</span>}
    </>}
  </span>;

  const onOption = (value: string) => { if (value === 'refresh') refresh(); else if (value === 'remove') askRemove(); else if (value === 'read') mark(files); else run({ type: 'unstash' }); };
  const menuItems = [
    { value: 'read', label: 'Mark all read', icon: <CircleCheckIcon size={16} />, disabled: past || files.every(isRead) },
    { value: 'refresh', label: 'Refresh changes', icon: <RetryIcon size={16} />, disabled: refreshing },
    // On a clean tree it has its own button.
    ...(!sectioned && repo?.repository && repo.hasCommits && repo.changes ? [{ value: 'unstash', label: 'Apply latest stash', icon: <UnstashIcon size={16} />, disabled: busy }] : []),
    ...(repositories?.some(({ copied }) => copied) ? [{ value: 'remove', label: 'Remove worktree', icon: <TrashIcon size={16} />, danger: true, separated: true,
      disabled: busy, ...(repo?.busy && { detail: 'Stop the agent first' }) }] : []),
  ];
  const viewItems = [
    { value: 'split', label: 'Side by side', icon: <SplitViewIcon size={16} />, checked: view === 'split' },
    { value: 'wrap', label: 'Wrap long lines', icon: <WrapIcon size={16} />, checked: wrap },
    ...(list.length ? [{ value: 'fold', label: allOpen ? 'Collapse all' : 'Expand all', icon: allOpen ? <FoldAllIcon size={16} /> : <UnfoldAllIcon size={16} /> }] : []),
    ...menuItems.map((item, at) => at ? item : { ...item, separated: true }),
  ];
  const onViewOption = (value: string) => {
    if (value === 'split') setDiffView(view === 'split' ? 'unified' : 'split');
    else if (value === 'wrap') setWrap(!wrap);
    else if (value === 'fold') setOpen(list, !allOpen);
    else onOption(value);
  };
  const viewControls = <span className="flex shrink-0 items-center gap-1">
    <ActionMenu label="More options" trigger={<EllipsisIcon size={16} />} onAction={onViewOption} items={viewItems} />
    <IconButton label={tree ? 'Hide file tree' : 'Show file tree'} shortcut="T" side="bottom" aria-pressed={tree} disabled={!list.length} onClick={() => setTree(!tree)}><FilesPanelIcon size={16} /></IconButton>
  </span>;
  const picked = chosen.length;
  const treeShown = tree && list.length > 0;
  const treeShare = width ? Math.min(50, Math.max(treeSize.min, treeWidth) / width * 100) : 0;
  const heading = <header className="rule-b shrink-0">
    {/* What changed above, where it goes below. Neither line wraps: facts drop out and the branch is cut. */}
    <div className="flex items-center gap-2 px-2 py-1">
      <span className="flex shrink-0 items-center">
        {writing && <span className="grid size-control shrink-0 place-items-center">
          <Checkbox aria-label="Include all files in the commit" checked={picked === files.length ? true : picked ? 'indeterminate' : false}
            onCheckedChange={() => include(files, picked < files.length)}><CheckboxIndicator /></Checkbox>
        </span>}
        {sourceMenu}
      </span>
      {facts}
      {viewControls}
    </div>
    {!sectioned && (repo?.repository || several) && <div className="flex items-center gap-2 px-2 pb-1">
      {where}
      {(next || steps.length > 0) && <span className="flex shrink-0 items-center">{gitStep}</span>}
    </div>}
    {writingMessage && <form aria-label="Commit" className="grid gap-2 bg-sidebar p-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); closeForm(); } }}>
      <CommitBox commit={commit} disabled={!chosen.length} onWrite={() => void commit.write(chosenPaths())} onCommit={() => void submit()} />
      <div className="flex justify-end gap-2">
        <Button type="button" onClick={closeForm}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!canCommit}><CheckIcon size={16} />{pushes ? 'Commit and push' : 'Commit'}</Button>
      </div>
    </form>}
    {merging && <MergeBox merge={merge} onCancel={() => { merge.setOpen(false); section.current?.focus({ preventScroll: true }); }} />}
    <div className="grid gap-2 px-2 pb-2 empty:hidden">{progress}{!sectioned && notices}</div>
  </header>;

  const fileMenu = (file: ChangedFile, waiting = busy) => [
    { value: 'open', label: 'Open in Files', icon: <FileTextIcon size={16} />, disabled: file.status === 'D' || Boolean(file.patch && !file.toolCallId) },
    { value: 'copy', label: 'Copy path', icon: <CopyIcon size={16} /> },
    ...(past ? [] : [{ value: 'unread', label: 'Mark unread', icon: <EyeIcon size={16} />, disabled: !isRead(file) }]),
    ...(source === 'uncommitted' && !past ? [{ value: 'discard', label: 'Discard changes', icon: <TrashIcon size={16} />, danger: true, separated: true, disabled: waiting }] : []),
  ];
  function onFileMenu(file: ChangedFile, value: string) {
    if (value === 'discard') setDiscarding(file);
    else if (value === 'copy') void workbenchClient.agents.copyReplyCode(file.path);
    else if (value === 'unread') { setOpen([file], isOpen(file.path)); mark([file], false); }
    else if (file.toolCallId && turn) onOpenActivity(turn.id, file.toolCallId, file.path);
    else onOpenFile(file.path);
  }
  const fold = (file: ChangedFile, section?: { included?: boolean; busy: boolean; onDiscard(): void }) => <FileFold key={`${listKey}:${file.path}`} stacked={phone} file={file}
    open={isOpen(file.path)} read={past ? undefined : isRead(file)} current={tree && file === current} look={look}
    included={section ? section.included : writing ? included(file) : undefined} menu={fileMenu(file, section?.busy)} onToggle={() => toggle(file)}
    onInclude={() => include([file], !(section ? section.included : included(file)))}
    onMenu={(value) => { if (value === 'discard' && section) section.onDiscard(); else onFileMenu(file, value); }} />;
  /** Another folder with the same name, so each says where it is. */
  const parentOf = (entry: GitRepository) => repositories?.some((other) => other !== entry && other.name === entry.name)
    ? lastPart(entry.folder.slice(0, entry.folder.length - lastPart(entry.folder).length)) : undefined;
  const sections = () => <div data-folders="" className="changes-folders">
    {(order ?? []).map((folder) => repositories!.find((entry) => entry.folder === folder)).map((entry) => entry && <FolderSection key={entry.folder}
      scope={scope} repo={entry} title={entry.name} parent={parentOf(entry)} primary={entry.folder === repositories![0]!.folder} elsewhere={elsewhere}
      compared={source === 'base'} after={after} last={last} onReview={() => choose('uncommitted')} onOpenProject={openProject}
      files={files.filter(({ path }) => repositoryOf(path) === entry)} open={!shutFolders.has(entry.folder)}
      onToggle={() => setShutFolders((now) => new Set(now.has(entry.folder) ? [...now].filter((item) => item !== entry.folder) : [...now, entry.folder]))}
      writing={writingFolder === entry.folder} onWriting={(open) => { setWritingFolder(open ? entry.folder : undefined); if (!open) section.current?.focus({ preventScroll: true }); }}
      included={(file) => includedIn(file, entry.hasCommits)} onInclude={include} renderFile={fold}
      onCommitted={() => { setOnlyThese(undefined); setSelected(undefined); setIncludedChoice(new Map()); }} />)}
    {reading.data?.limited && <p className="p-3 text-xs text-muted">Only some changes are shown.</p>}
  </div>;

  const nothing = source === 'uncommitted' ? 'Everything is committed' : source === 'base' ? repo?.base?.merged ? 'Nothing left to merge' : 'No work yet' : source === 'turn' ? turn ? 'The last turn edited no files' : 'No turn yet' : 'No commits yet';
  const content = noGit ? noneHaveGit && several ? <section aria-label="Set up Git" className="py-3">
      <EmptyState icon={<BranchIcon size={16} />} title="No Git repositories" description="Set up Git in the folders whose changes you want to track." />
      <ul className="m-0 mt-3 list-none p-0">{repositories!.map((entry) => <li key={entry.folder} className="rule-t flex min-h-11 items-center gap-2">
        <FolderTypeIcon path={entry.name} open={false} /><span className="min-w-0 flex-1 truncate text-xs">{entry.name}</span>
        <Button variant="secondary" aria-label={`Initialize Git in ${entry.name}`} disabled={Boolean(git.running)}
          onClick={() => { setChosenFolder(entry.folder); void git.run(entry.folder, { type: 'init' }); }}><BranchIcon size={16} />Initialize Git</Button>
      </li>)}</ul>
    </section> : <section aria-label="Set up Git" className="py-3"><EmptyState icon={<BranchIcon size={16} />} title="Not a Git repository"
      description="Set up Git in this folder to track and commit changes."
      action={<Button variant="primary" disabled={Boolean(git.running)} onClick={() => run({ type: 'init' })}><BranchIcon size={16} />Initialize Git</Button>} /></section>
    : failure ?? found.error ? <Notice className="my-3" title="The changes could not be loaded">{(failure ?? found.error)!.message}</Notice>
    : loading ? <Loading className="p-3">Loading changes</Loading>
    : sectioned ? sections()
    : !past && files.length ? <section aria-label="Files changed">{files.map((file) => fold(file))}{source !== 'turn' && reading.data?.limited && <p className="p-3 text-xs text-muted">Only some changes are shown.</p>}</section>
    : history.error && past ? <Notice className="my-3" title="The commits could not be loaded">{history.error.message}</Notice>
    : past && !history.data ? <Loading className="p-3">Loading commits</Loading>
    : past && commits.length ? <nav aria-label="Commits">
      {commits.map((entry) => <CommitFold key={entry.hash} stacked={phone} commit={entry} open={entry.hash === openedHash} busy={busy}
        onToggle={() => { setSelected(undefined); setChosenCommit(entry.hash === openedHash ? null : entry.hash); }}
        onCopy={() => void workbenchClient.agents.copyReplyCode(entry.hash)}
        onAction={(type) => { setChosenCommit(undefined); run({ type, hash: entry.hash }); }}>
        {commitChanges.error ? <Notice className="m-3" title="The commit could not be loaded">{commitChanges.error.message}</Notice>
          : !commitChanges.data ? <Loading className="p-3">Loading changes</Loading>
          : !committed.length ? <p className="px-3 py-2 text-xs text-muted">This commit changed no files in this workspace.</p>
          : committed.map((file) => fold(file))}
        {commitChanges.data?.limited && <p className="p-3 text-xs text-muted">Only some changes are shown.</p>}
      </CommitFold>)}
    </nav>
    : <EmptyState icon={<DiffIcon size={16} />} title={nothing} description={source === 'history' ? 'Your first commit appears here.' : undefined} />;

  const fileTree = <FileTree key={listKey} files={list} current={current?.path} read={(file) => past || isRead(file)} inputRef={treeFilter} onOpen={reveal} onDismiss={() => { if (!roomy) setTree(undefined); section.current?.focus(); }} />;
  const discard = <>
    <NewBranchDialog open={namingBranch} onClose={() => setNamingBranch(false)} onCommit={(name) => { setNamingBranch(false); void submit({ newBranch: name }); }} />
    <ConfirmDialog title="Discard changes?" open={Boolean(discarding)} confirm="Discard" onCancel={() => setDiscarding(undefined)}
      onConfirm={() => { run({ type: 'discard', paths: [discarding!.path] }); setDiscarding(undefined); }}
      description={<>Your uncommitted changes to {discarding?.name} are removed.
        {discarding?.status === 'A' ? ' The file goes to the Trash.' : ' This cannot be undone.'}</>} />
  </>;

  if (phone) {
    const state = !repo?.repository ? [] : [
      repo.operation ? repo.operation === 'merge' ? 'Merging' : 'Rebasing'
        : repo.base?.merged ? `Merged into ${repo.base.branch}` : repo.base?.ahead ? `${repo.base.ahead} ahead of ${repo.base.branch}`
        : toPush || repo.behind ? [toPush && `${toPush} to push`, repo.behind && `${repo.behind} to pull`].filter(Boolean).join(', ')
          : repo.upstream ? repo.ahead ? '' : 'Up to date' : unpublished ? 'Not published' : '',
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
          options={offered.map((value) => ({ value, label: value === source ? sourceLabel : labelOf(value) }))} /></div>
        {(files.length > 0 || past || state.length > 0) && <div className="flex min-h-12 items-center gap-1 px-2 pb-1">
          {writing && <span className="grid size-11 shrink-0 place-items-center">
            <Checkbox aria-label="Include all files in the commit" checked={chosen.length === files.length ? true : chosen.length ? 'indeterminate' : false}
              onCheckedChange={() => include(files, chosen.length < files.length)}><CheckboxIndicator /></Checkbox>
          </span>}
          <div className={`grid min-w-0 flex-1 text-xs ${writing ? 'px-1' : 'px-2'}`}>
            <p className="flex min-w-0 flex-wrap gap-x-2">
              {past ? history.data && <span className="font-semibold">{counted(commits.length, 'commit')}</span> : files.length > 0 && <>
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
        <div className="grid gap-2 px-3 pb-2 empty:hidden">{progress}{notices}</div>
      </header>
      <div className={`min-h-0 flex-1 overflow-auto overscroll-contain ${next ? 'phone-bar-space' : 'dock-space'}`}>{content}</div>
      {gitStep && <div className={next ? 'glass phone-bar' : 'glass phone-bar justify-end'}>{gitStep}</div>}
      <Modal title="Changed files" open={tree && list.length > 0} onOpenChange={(open) => { if (!open) setTree(undefined); }}>
        <div className="phone-tree mt-2 flex h-[60dvh] min-h-0 flex-col">{fileTree}</div>
      </Modal>
      <Modal title={`Commit ${filesLabel(chosen.length)}`} open={writingMessage} onOpenChange={(open) => { if (!open) setCommitting(false); }}>
        <form aria-label="Commit" className="mt-3 grid gap-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <CommitBox tall commit={commit} disabled={!chosen.length} onWrite={() => void commit.write(chosenPaths())} onCommit={() => void submit()} />
          <Button type="submit" variant="primary" className="min-h-11!" disabled={!canCommit}><CheckIcon size={16} />{pushes ? 'Commit and push' : 'Commit'}</Button>
          <Button type="button" variant="secondary" className="min-h-11!" disabled={!canCommit || !repo?.hasRemote} onClick={() => void submit({ push: !pushes })}>
            {pushes ? <><CheckIcon size={16} />Commit without pushing</> : <><ArrowUpIcon size={16} />Commit and push</>}</Button>
        </form>
      </Modal>
      <Modal title={repo?.base ? mergeTitle(repo.base) : 'Merge'} open={merge.open} onOpenChange={(open) => { if (!open) merge.setOpen(false); }}>
        <MergeBox sheet merge={merge} onCancel={() => merge.setOpen(false)} />
      </Modal>
      {discard}
    </section>;
  }

  return <section ref={attach} aria-label="Changes" tabIndex={-1} onKeyDown={onKeyDown} className="@container flex h-full min-h-72 min-w-0 flex-col outline-none">
    {saveError && <Notice form="strip">{saveError}</Notice>}
    {heading}
    <div className="relative flex min-h-0 flex-1">
      {/* The files stay in the first panel at every width, so their scroll survives a resize. */}
      <Resizable orientation="horizontal" className="min-h-0 min-w-0 flex-1 rounded-none! border-0"
        layout={roomy && treeShown ? [100 - treeShare, treeShare] : [100, 0]} step={width ? treeSize.step / width * 100 : undefined}
        onLayoutChange={([, share], details) => {
          if (details.reason === 'resize' || share === undefined || !roomy) return;
          // Dragged past its narrowest, the tree is hidden and keeps its width for next time.
          setTree(share > 0);
          if (share) setTreeWidth(Math.round(share * width / 100));
        }}>
        <ResizablePanel className="flex min-h-0 min-w-0 flex-col overflow-hidden p-0!">
          <div className="@container min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain pb-3">{content}</div>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize file tree" className={`relative z-10 w-px shrink-0 cursor-col-resize bg-line hover:bg-edge data-dragging:bg-edge before:absolute before:inset-y-0 before:-inset-x-1 ${roomy && treeShown ? '' : 'hidden'}`} />
        <ResizablePanel collapsible minSize={`${treeSize.min}px`} maxSize="50%" className="flex min-h-0 min-w-0 flex-col overflow-hidden p-0!">
          {roomy && treeShown && fileTree}
        </ResizablePanel>
      </Resizable>
      {/* With no room beside the files the tree lies over them. */}
      {!roomy && treeShown && <div className="absolute inset-y-0 end-0 z-20 flex w-[min(18rem,85%)] flex-col border-s border-line bg-canvas shadow-overlay">
        {fileTree}
      </div>}
    </div>
    {discard}
  </section>;
}
