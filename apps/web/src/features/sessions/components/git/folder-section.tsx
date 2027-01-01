import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { GitAction, GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { ActionMenu, ArrowDownIcon, ArrowRightIcon, ArrowUpIcon, BaseButton, Button, CheckIcon, Checkbox, CheckboxIndicator, Chevron, EllipsisIcon,
  DiffIcon, FolderIcon, FolderOpenIcon, ForkIcon, GlobeIcon, LayersIcon, MergeIcon, PullIcon, StatusLabel, UnstashIcon, ConfirmDialog,
  BranchIcon,
} from '@yokai/ui';
import type { ActionMenuItem } from '@yokai/ui';
import { BranchControl } from './branch-control';
import { CommitBox, NewBranchDialog, useCommit } from './commit-box';
import type { CommitOptions } from './commit-box';
import { Totals } from './counts';
import { BaseState, FinishProgress, MergeBox, useMerge } from './merge-box';
import type { useRemoveAfterMerge } from './merge-box';
import { RepoNotices } from './repo-notices';
import { filesLabel } from './types';
import type { ChangedFile } from './types';
import { usePreferences } from '../../../../app/preferences';
import { mustChoosePull, pullOf, useGitActions } from './use-git';

const commits = (count: number) => `${count} ${count === 1 ? 'commit' : 'commits'}`;

/** One folder of several: its files, uncommitted or compared with its base, and everything Git can do with them. */
export function FolderSection({ scope, repo, title, parent, primary, files, open, onToggle, writing, onWriting, included, onInclude, onCommitted, onShowing, elsewhere, compared, after, last, onReview, onOpenProject, renderFile }: {
  scope: WorkspaceScope;
  repo: GitRepository;
  title: string;
  /** Said when another folder has the same name. */
  parent?: string;
  primary: boolean;
  files: readonly ChangedFile[];
  open: boolean;
  onToggle(): void;
  /** Whether the message for this folder's commit is open. */
  writing: boolean;
  onWriting(open: boolean): void;
  included(file: ChangedFile): boolean;
  onInclude(files: readonly ChangedFile[], value: boolean): void;
  onCommitted(): void;
  /** A phone shows no pull request for a paired Mac. */
  elsewhere?: boolean;
  onShowing?(): void;
  /** The files are all of the thread's work, not what is uncommitted. */
  compared: boolean;
  after: ReturnType<typeof useRemoveAfterMerge>;
  /** No other folder's copy still waits to be merged. */
  last: boolean;
  /** Shows what is uncommitted. */
  onReview(): void;
  onOpenProject?(): void;
  renderFile(file: ChangedFile, options: { included?: boolean; busy: boolean; onDiscard(): void }): ReactNode;
}) {
  const git = useGitActions(scope);
  const commit = useCommit(scope, repo.folder, git.run);
  const merge = useMerge(scope, repo, git, after, last);
  const [namingBranch, setNamingBranch] = useState(false);
  const [discarding, setDiscarding] = useState<ChangedFile>();
  const busy = Boolean(git.running) || repo.busy || after.removing;
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (writing) form.current?.querySelector('textarea')?.focus(); }, [writing]);
  const named = parent ? `${title} in ${parent}` : title;
  const committable = !compared && repo.repository && !repo.operation && !repo.conflicts && files.length > 0;
  const chosen = committable ? files.filter(included) : [];
  const paths = () => chosen.map(({ path }) => path);
  const { divergedPull, pushAfterCommit } = usePreferences();
  const pushes = pushAfterCommit && repo.hasRemote;
  const canCommit = chosen.length > 0 && !commit.pending && !git.running && (commit.canWrite || Boolean(commit.message.trim()));
  const run = (action: GitAction) => void git.run(repo.folder, action);
  async function submit(options?: CommitOptions) {
    if (!canCommit || !await commit.commit(paths(), { ...options, push: options?.push ?? pushes })) return;
    onWriting(false);
    onCommitted();
  }

  const unpublished = repo.hasRemote && repo.hasCommits && Boolean(repo.branch) && !repo.upstream;
  const pullRequest = !elsewhere && repo.hasRemote && Boolean(repo.branch) && !repo.defaultBranch;
  const next = !repo.repository || repo.conflicts ? undefined
    : repo.operation ? { id: 'continue', label: 'Continue', icon: <ArrowRightIcon size={16} />, disabled: busy, run: () => run({ type: 'continue' }) }
    : committable ? { id: 'commit', // The count gives way to the branch's name where there is little room.
      label: chosen.length ? <>Commit<span className="@max-xs:sr-only"> {filesLabel(chosen.length)}</span></> : 'Commit', icon: <CheckIcon size={16} />,
      disabled: !chosen.length || Boolean(git.running), run: () => onWriting(!writing) }
    : compared && !repo.copied ? undefined
    : compared && repo.changes ? { id: 'review', label: `Review ${filesLabel(repo.changes)}`, icon: <DiffIcon size={16} />, disabled: false, run: onReview }
    : repo.base?.merged ? undefined
    : mustChoosePull(repo, divergedPull) ? undefined
    : repo.behind ? { id: 'pull', label: `Pull ${commits(repo.behind)}`, icon: <PullIcon size={16} />, disabled: busy, run: () => run(pullOf(repo, divergedPull)) }
    : repo.base?.ahead ? { id: 'merge', label: <>Merge<span className="@max-xs:sr-only"> into {repo.base.branch}</span></>, icon: <MergeIcon size={16} />, disabled: busy, run: () => merge.setOpen(!merge.open) }
    : repo.ahead || unpublished ? { id: 'push', label: repo.ahead ? `Push ${commits(repo.ahead)}` : 'Publish branch', icon: <ArrowUpIcon size={16} />,
      disabled: Boolean(git.running), run: () => run({ type: 'push' }) }
    : pullRequest ? { id: 'request', label: 'Open pull request', icon: <GlobeIcon size={16} />, disabled: Boolean(git.running), run: () => run({ type: 'openPullRequest' }) }
    : undefined;

  /** Every other action that applies, under one menu. */
  const actions: (ActionMenuItem & { run(): void })[] = !repo.repository ? [] : [
    ...(repo.hasRemote ? [{ value: 'fetch', label: 'Fetch', icon: <ArrowDownIcon size={16} />, disabled: Boolean(git.running), run: () => run({ type: 'fetch' }) }] : []),
    ...(next?.id !== 'pull' && repo.upstream && repo.behind > 0 ? [{ value: 'pull', label: 'Pull', icon: <PullIcon size={16} />, disabled: busy, run: () => run(pullOf(repo, divergedPull)) }] : []),
    ...(next?.id !== 'push' && repo.hasRemote && repo.hasCommits && (repo.ahead > 0 || unpublished)
      ? [{ value: 'push', label: 'Push', icon: <ArrowUpIcon size={16} />, disabled: Boolean(git.running), run: () => run({ type: 'push' }) }] : []),
    ...(committable ? [
      pushes ? { value: 'commit-only', label: 'Commit without pushing', icon: <CheckIcon size={16} />, disabled: !canCommit, run: () => void submit({ push: false }) }
        : { value: 'commit-push', label: 'Commit and push', icon: <ArrowUpIcon size={16} />, disabled: !canCommit || !repo.hasRemote, run: () => void submit({ push: true }) },
      { value: 'branch', label: 'Commit to a new branch', icon: <ForkIcon size={16} />, disabled: !canCommit, run: () => setNamingBranch(true) },
    ] : []),
    ...(next?.id !== 'request' && pullRequest ? [{ value: 'request', label: 'Open pull request', icon: <GlobeIcon size={16} />, disabled: Boolean(git.running), run: () => run({ type: 'openPullRequest' }) }] : []),
    ...(repo.hasCommits && repo.changes > 0 ? [{ value: 'stash', label: 'Stash changes', icon: <LayersIcon size={16} />, disabled: busy, run: () => run({ type: 'stash' }) }] : []),
    ...(repo.hasCommits ? [{ value: 'unstash', label: 'Apply latest stash', icon: <UnstashIcon size={16} />, disabled: busy, run: () => run({ type: 'unstash' }) }] : []),
  ];
  const shown = files.length > 0 && open;
  const mark = primary ? <FolderOpenIcon size={16} className="shrink-0 text-muted" /> : <FolderIcon size={16} className="shrink-0 text-muted" />;

  return <section aria-label={named} className="@container">
    <div className="folder-head">
      <span className="flex min-w-0 flex-1 items-center gap-1">
        <span className="grid size-control shrink-0 place-items-center">{committable && <Checkbox aria-label={`Include all of ${named} in its commit`}
          checked={chosen.length === files.length ? true : chosen.length ? 'indeterminate' : false}
          onCheckedChange={() => onInclude(files, chosen.length < files.length)}><CheckboxIndicator /></Checkbox>}</span>
        <BaseButton type="button" aria-expanded={files.length ? shown : undefined} disabled={!files.length} onClick={onToggle} title={repo.folder}
          className="flex h-control min-w-0 items-center justify-start gap-2 rounded-control border-0 bg-transparent px-2 text-ui text-ink opacity-100!">
          <span className={`shrink-0 text-subtle ${files.length ? '' : 'invisible'}`}><Chevron open={shown} /></span>{mark}
          <span className="min-w-0 truncate"><span className="font-semibold">{title}</span>{parent && <span className="text-xs text-subtle"> in {parent}</span>}</span>
          {primary && <span className="sr-only">Primary</span>}
        </BaseButton>
        <Totals files={files} />
        {repo.busy && <StatusLabel indicator="running">Agent working</StatusLabel>}
      </span>
      <span className="flex shrink-0 items-center gap-1 [&_button]:shrink-0 @max-lg:w-full @max-lg:ps-1">
        {repo.repository && <span className="flex min-w-0 items-center [&>button]:min-w-0 [&>button]:shrink">
          <BranchControl scope={scope} repositories={[repo]} actions={git} side="bottom" />
        </span>}
        <span className="flex-1" />
        {repo.base && !repo.base.merged && next?.id === 'merge' && <span className="px-1 text-xs whitespace-nowrap text-subtle @max-sm:hidden"><BaseState base={repo.base} /></span>}
        {!repo.repository ? compared ? <span className="px-2 text-xs text-subtle">Edited in place</span> : <Button variant="secondary" aria-label={`Initialize Git in ${named}`} disabled={Boolean(git.running)} onClick={() => { onShowing?.(); run({ type: 'init' }); }}><BranchIcon size={16} />Initialize Git</Button>
          : next ? <Button variant="secondary" aria-expanded={next.id === 'commit' ? writing : next.id === 'merge' ? merge.open : undefined} disabled={next.disabled} onClick={next.run}>{next.icon}{next.label}<span className="sr-only"> in {named}</span></Button>
          : repo.base?.merged ? <BaseState base={repo.base} /> : compared && !repo.copied ? <span className="px-2 text-xs text-subtle">Edited in place</span>
          : !repo.conflicts && !repo.behind && <span className="px-2 text-xs text-subtle">{repo.upstream ? 'Up to date' : 'Nothing to commit'}</span>}
        {actions.length > 0 ? <ActionMenu label={`Git actions for ${named}`} hint="Git actions" trigger={<EllipsisIcon size={16} />} items={actions}
          onAction={(value) => actions.find((item) => item.value === value)?.run()} /> : <span className="size-control shrink-0" />}
      </span>
    </div>
    {writing && committable && <form ref={form} aria-label={`Commit ${named}`} className="rule-b grid gap-2 bg-sidebar p-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onWriting(false); } }}>
      <CommitBox commit={commit} disabled={!chosen.length} onWrite={() => void commit.write(paths())} onCommit={() => void submit()} />
      <div className="flex justify-end gap-2">
        <Button type="button" onClick={() => onWriting(false)}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!canCommit}><CheckIcon size={16} />{pushes ? 'Commit and push' : 'Commit'}</Button>
      </div>
    </form>}
    {merge.open && <MergeBox merge={merge} folder={named} onCancel={() => merge.setOpen(false)} />}
    <div className="grid gap-2 p-2 empty:hidden">
      {git.running === 'merge' && <FinishProgress merging={repo.base?.branch} after={after} />}
      <RepoNotices repo={repo} git={git} busy={busy} onOpenProject={onOpenProject} onReview={compared ? onReview : undefined} conflicted={files.filter(({ status }) => status === 'U').map(({ path }) => path)} />
    </div>
    {shown && files.map((file) => renderFile(file, { included: committable ? included(file) : undefined, busy, onDiscard: () => setDiscarding(file) }))}
    <NewBranchDialog open={namingBranch} onClose={() => setNamingBranch(false)} onCommit={(name) => { setNamingBranch(false); void submit({ newBranch: name }); }} />
    <ConfirmDialog title="Discard changes?" open={Boolean(discarding)} confirm="Discard" onCancel={() => setDiscarding(undefined)}
      onConfirm={() => { run({ type: 'discard', paths: [discarding!.path] }); setDiscarding(undefined); }}
      description={<>Your uncommitted changes to {discarding?.name} are removed.
        {discarding?.status === 'A' ? ' The file goes to the Trash.' : ' This cannot be undone.'}</>} />
  </section>;
}
