import { useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import type { GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { BranchPicker, Button, Modal } from '@yokai/ui';
import type { BranchChoice } from '@yokai/ui';
import { age, branchLabel, useBranches } from './use-git';
import type { useGitActions } from './use-git';

/** The branch picker for one workspace, asking what to do with uncommitted files before a switch. */
export function BranchControl({ scope, repositories, actions, variant, side, counts, folder }: {
  scope: WorkspaceScope;
  /** One repository, or several to choose among first. */
  repositories: readonly GitRepository[];
  actions: ReturnType<typeof useGitActions>;
  variant: 'chip' | 'bar';
  side: 'top' | 'bottom';
  /** Commits to push and pull, after the branch's name. */
  counts?: ReactNode;
  /** Set on a chip of the composer's folder row. */
  folder?: ComponentProps<typeof BranchPicker>['folder'];
}) {
  const several = repositories.length > 1;
  const [inside, setInside] = useState<string>();
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<{ repository: GitRepository; branch: BranchChoice }>();
  const repository = several ? repositories.find(({ folder }) => folder === inside) : repositories[0];
  const branches = useBranches(scope, repository?.repository ? repository.folder : undefined, open);
  const busy = repositories.some((entry) => entry.busy);
  if (!repository && !several) return null;

  const choices: BranchChoice[] = (branches.data ?? []).map((branch) => ({
    name: branch.name, remote: branch.remote, current: branch.current,
    detail: branch.updated ? age(branch.updated) : undefined,
    unavailable: branch.elsewhere ? 'In another worktree' : undefined,
  }));
  const switchTo = (target: GitRepository, branch: BranchChoice, stash?: boolean) =>
    actions.run(target.folder, { type: 'switch', branch: branch.name, remote: branch.remote, stash });
  const stashing = asked && asked.repository.changes;

  return <>
    <BranchPicker variant={variant} side={side} counts={counts} folder={folder} branches={choices}
      label={several ? `${repositories.filter((entry) => entry.repository).length} repositories` : branchLabel(repository!)}
      detached={!several && !repository!.branch && repository!.hasCommits}
      disabled={busy ? 'Stop the agent to switch branch' : actions.running ? 'Git is busy' : undefined}
      folders={several ? repositories.map((entry) => ({ value: entry.folder, name: entry.name, branch: entry.repository ? branchLabel(entry) : undefined })) : undefined}
      inside={inside} onInside={setInside} onOpenChange={setOpen}
      onInit={(folder) => void actions.run(folder, { type: 'init' })}
      onPick={(branch) => repository!.changes ? setAsked({ repository: repository!, branch }) : void switchTo(repository!, branch)}
      onCreate={(name) => void actions.run(repository!.folder, { type: 'createBranch', branch: name })} />
    <Modal title={`Switch to ${asked?.branch.name ?? ''}?`} open={Boolean(asked)} onOpenChange={(next) => { if (!next) setAsked(undefined); }}>
      <p className="mt-2 text-ui text-muted">{stashing === 1 ? '1 file is' : `${stashing} files are`} uncommitted on <span className="font-mono">{asked && branchLabel(asked.repository)}</span>. Bring them along, or stash them and find them here later.</p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => setAsked(undefined)}>Cancel</Button>
        <Button variant="secondary" onClick={() => { void switchTo(asked!.repository, asked!.branch, true); setAsked(undefined); }}>Stash and switch</Button>
        <Button variant="primary" onClick={() => { void switchTo(asked!.repository, asked!.branch); setAsked(undefined); }}>Bring changes</Button>
      </div>
    </Modal>
  </>;
}
