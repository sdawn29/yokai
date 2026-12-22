import { useQuery } from '@tanstack/react-query';
import { ActionMenu, BranchIcon, EllipsisIcon, EmptyState, StatusLabel, Notice, Loading, UndoIcon, CopyIcon } from '@yokai/ui';
import type { GitAction, WorkspaceScope } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../../platform/client';
import { age } from './use-git';

export function History({ scope, folder, busy, onAction }: {
  scope: WorkspaceScope;
  folder: string;
  /** Undoing and reverting wait while an agent works here or another action runs. */
  busy: boolean;
  onAction(action: GitAction): void;
}) {
  const history = useQuery({
    queryKey: ['git', 'history', scope, folder],
    queryFn: ({ signal }) => workbenchClient.agents.readHistory({ scope, folder }, { signal }),
    retry: false, gcTime: 0,
  });
  if (history.error) return <Notice className="m-3" title="The commits could not be loaded">{history.error.message}</Notice>;
  if (!history.data) return <Loading className="p-3">Loading commits</Loading>;
  if (!history.data.length) return <div className="p-3"><EmptyState icon={<BranchIcon size={16} />} title="No commits yet" description="Your first commit appears here." /></div>;
  return <ul aria-label="Commits" className="m-0 min-h-0 flex-1 list-none overflow-auto p-0">{history.data.map((commit) => <li key={commit.hash} className="rule-b flex min-h-13 items-center gap-3 px-3 py-2">
    <div className="min-w-0 flex-1">
      <p className="m-0 truncate text-ui">{commit.title}</p>
      <p className="m-0 truncate text-caption text-subtle">{age(commit.time)}</p>
    </div>
    {!commit.pushed && <StatusLabel indicator="running" tint>Not pushed</StatusLabel>}
    <span className="shrink-0 font-mono text-caption text-muted">{commit.hash.slice(0, 7)}</span>
    <ActionMenu label={`Actions for ${commit.hash.slice(0, 7)}`} trigger={<EllipsisIcon size={16} />}
      onAction={(value) => {
        if (value === 'copy') void workbenchClient.agents.copyReplyCode(commit.hash);
        else onAction({ type: value === 'undo' ? 'undo' : 'revert', hash: commit.hash });
      }}
      items={[commit.undoable ? { value: 'undo', label: 'Undo commit', icon: <UndoIcon size={16} />, disabled: busy } : { value: 'revert', label: 'Revert commit', icon: <UndoIcon size={16} />, disabled: busy },
        { value: 'copy', label: 'Copy hash', icon: <CopyIcon size={16} /> }]} />
  </li>)}</ul>;
}
