import { useState } from 'react';
import type { GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, Modal } from '@yokai/ui';
import type { BranchChoice } from '@yokai/ui';
import { usePreferences } from '../../../../app/preferences';
import { age, branchLabel, useBranches } from './use-git';
import type { useGitActions } from './use-git';

/** One repository's branches and how to change them, asking what to do with uncommitted files before a switch. */
export function useBranchSwitch(scope: WorkspaceScope, repository: GitRepository | undefined, actions: ReturnType<typeof useGitActions>, open: boolean) {
  const [asked, setAsked] = useState<{ repository: GitRepository; branch: BranchChoice }>();
  const { branchSwitch } = usePreferences();
  const branches = useBranches(scope, repository?.repository ? repository.folder : undefined, open);
  const switchTo = (target: GitRepository, branch: BranchChoice, stash?: boolean) =>
    actions.run(target.folder, { type: 'switch', branch: branch.name, remote: branch.remote, stash });
  const files = asked?.repository.changes;
  return {
    choices: (branches.data ?? []).map((branch): BranchChoice => ({
      name: branch.name, remote: branch.remote, current: branch.current,
      detail: branch.updated ? age(branch.updated) : undefined,
      unavailable: branch.elsewhere ? 'In another worktree' : undefined,
    })),
    pick(target: GitRepository, branch: BranchChoice) {
      if (target.changes && branchSwitch === 'ask') setAsked({ repository: target, branch });
      else void switchTo(target, branch, target.changes > 0 && branchSwitch === 'stash' || undefined);
    },
    create: (target: GitRepository, name: string) => void actions.run(target.folder, { type: 'createBranch', branch: name }),
    init: (folder: string) => void actions.run(folder, { type: 'init' }),
    dialog: <Modal title={`Switch to ${asked?.branch.name ?? ''}?`} open={Boolean(asked)} onOpenChange={(next) => { if (!next) setAsked(undefined); }}>
      <p className="mt-2 text-ui text-muted">{files === 1 ? '1 file is' : `${files} files are`} uncommitted on <span className="font-mono">{asked && branchLabel(asked.repository)}</span>. Bring them along, or stash them and find them here later.</p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => setAsked(undefined)}>Cancel</Button>
        <Button variant="secondary" onClick={() => { void switchTo(asked!.repository, asked!.branch, true); setAsked(undefined); }}>Stash and switch</Button>
        <Button variant="primary" onClick={() => { void switchTo(asked!.repository, asked!.branch); setAsked(undefined); }}>Bring changes</Button>
      </div>
    </Modal>,
  };
}
