import type { WorkspaceScope } from '@yokai/workbench-contract';
import { ArrowDownIcon, ArrowUpIcon } from '@yokai/ui';
import { BranchControl } from './branch-control';
import { GitProblemDialog } from './git-problem-dialog';
import { useGitActions, useRepositories } from './use-git';

/** The branch chip beside the composer's project, or the middle of a phone's Workspace header. Folders without Git get none, and several folders have the composer's folder row. */
export function ComposerBranch({ scope, stamp, header = false }: { scope: WorkspaceScope; stamp?: string; header?: boolean }) {
  const repositories = useRepositories(scope, stamp).data;
  const actions = useGitActions(scope);
  if (!repositories?.some(({ repository }) => repository) || !header && repositories.length > 1) return null;
  const { problem } = actions;
  const [only] = repositories;
  const moved = header && repositories.length === 1 && only && (only.ahead > 0 || only.behind > 0);
  const control = <BranchControl scope={scope} repositories={repositories} actions={actions} variant={header ? 'bar' : 'chip'} side={header ? 'bottom' : 'top'}
    counts={moved ? <span role="img" aria-label={`${only.ahead} to push, ${only.behind} to pull`} className="flex shrink-0 items-center font-normal text-subtle">
      {only.ahead > 0 && <><ArrowUpIcon size={12} />{only.ahead}</>}{only.behind > 0 && <><ArrowDownIcon size={12} />{only.behind}</>}</span> : undefined} />;
  return <>
    {header ? <span className="glass phone-branch">{control}</span> : control}
    <GitProblemDialog title="Branch not changed" problem={problem} onClose={() => actions.setProblem(undefined)} />
  </>;
}
