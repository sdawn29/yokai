import type { WorkspaceScope } from '@yokai/workbench-contract';
import { ArrowDownIcon, ArrowUpIcon } from '@yokai/ui';
import { BranchControl } from './branch-control';
import { GitProblemDialog } from './git-problem-dialog';
import { useGitActions, useRepositories } from './use-git';

/** The branch in the middle of a phone's Workspace header. Folders without Git get none. */
export function PhoneBranch({ scope, stamp }: { scope: WorkspaceScope; stamp?: string }) {
  const repositories = useRepositories(scope, stamp).data;
  const actions = useGitActions(scope);
  if (!repositories?.some(({ repository }) => repository)) return null;
  const [only] = repositories;
  const moved = repositories.length === 1 && only && (only.ahead > 0 || only.behind > 0);
  return <>
    <span className="glass phone-branch"><BranchControl scope={scope} repositories={repositories} actions={actions} side="bottom"
      counts={moved ? <span role="img" aria-label={`${only.ahead} to push, ${only.behind} to pull`} className="flex shrink-0 items-center font-normal text-subtle">
        {only.ahead > 0 && <><ArrowUpIcon size={12} />{only.ahead}</>}{only.behind > 0 && <><ArrowDownIcon size={12} />{only.behind}</>}</span> : undefined} /></span>
    <GitProblemDialog title="Branch not changed" problem={actions.problem} onClose={() => actions.setProblem(undefined)} />
  </>;
}
