import { useState } from 'react';
import type { ReactNode } from 'react';
import type { GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { BranchPicker } from '@yokai/ui';
import { useBranchSwitch } from './use-branch-switch';
import { branchLabel } from './use-git';
import type { useGitActions } from './use-git';

/** The branch picker for one workspace, as a row of a panel. */
export function BranchControl({ scope, repositories, actions, side, counts, compact }: {
  scope: WorkspaceScope;
  /** One repository, or several to choose among first. */
  repositories: readonly GitRepository[];
  actions: ReturnType<typeof useGitActions>;
  side: 'top' | 'bottom';
  /** Commits to push and pull, after the branch's name. */
  counts?: ReactNode;
  /** The container width under which only the glyph shows. */
  compact?: 'lg' | 'xs';
}) {
  const several = repositories.length > 1;
  const [inside, setInside] = useState<string>();
  const [open, setOpen] = useState(false);
  const repository = several ? repositories.find(({ folder }) => folder === inside) : repositories[0];
  const branches = useBranchSwitch(scope, repository, actions, open);
  if (!repository && !several) return null;
  const unavailable = repositories.some(({ busy }) => busy) ? 'Stop the agent to switch branch' : actions.running ? 'Git is busy' : undefined;

  return <>
    <BranchPicker side={side} compact={compact} counts={counts} branches={branches.choices}
      label={several ? `${repositories.filter((entry) => entry.repository).length} repositories` : branchLabel(repository!)}
      detached={!several && !repository!.branch && repository!.hasCommits}
      // Several folders still open, to be read, while nothing can be switched.
      disabled={several ? undefined : unavailable} locked={several ? unavailable : undefined}
      folders={several ? repositories.map((entry) => ({ value: entry.folder, name: entry.name, branch: entry.repository ? branchLabel(entry) : undefined })) : undefined}
      inside={inside} onInside={setInside} onOpenChange={setOpen} onInit={branches.init}
      onPick={(branch) => branches.pick(repository!, branch)} onCreate={(name) => branches.create(repository!, name)} />
    {branches.dialog}
  </>;
}
