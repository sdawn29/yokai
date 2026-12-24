import type { WorkspaceScope } from '@yokai/workbench-contract';
import { ArrowDownIcon, ArrowUpIcon, Button, Modal } from '@yokai/ui';
import { BranchControl } from './branch-control';
import { useGitActions, useRepositories } from './use-git';

/** The branch chip beside the composer's project, or the middle of a phone's Workspace header. Folders without Git get none. */
export function ComposerBranch({ scope, stamp, header = false }: { scope: WorkspaceScope; stamp?: string; header?: boolean }) {
  const repositories = useRepositories(scope, stamp).data;
  const actions = useGitActions(scope);
  if (!repositories?.some(({ repository }) => repository)) return null;
  const { problem } = actions;
  const [only] = repositories;
  const moved = header && repositories.length === 1 && only && (only.ahead > 0 || only.behind > 0);
  const control = <BranchControl scope={scope} repositories={repositories} actions={actions} variant={header ? 'bar' : 'chip'} side={header ? 'bottom' : 'top'}
    counts={moved ? <span role="img" aria-label={`${only.ahead} to push, ${only.behind} to pull`} className="flex shrink-0 items-center font-normal text-subtle">
      {only.ahead > 0 && <><ArrowUpIcon size={12} />{only.ahead}</>}{only.behind > 0 && <><ArrowDownIcon size={12} />{only.behind}</>}</span> : undefined} />;
  return <>
    {header ? <span className="glass phone-branch">{control}</span> : control}
    <Modal title="Branch not changed" open={Boolean(problem)} onOpenChange={(open) => { if (!open) actions.setProblem(undefined); }}>
      <pre className="m-0 mt-2 max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere font-mono text-xs text-muted">{problem?.detail}</pre>
      <div className="mt-4 flex justify-end"><Button variant="primary" onClick={() => actions.setProblem(undefined)}>Close</Button></div>
    </Modal>
  </>;
}
