/** Taking a thread's work back to the branch its worktree was made from. */
import path from 'node:path';
import { gitLimits, YokaiError } from '@yokai/workbench-contract';
import type { GitRepository, GitResult } from '@yokai/workbench-contract';
import { branchOf, statuses } from './workspace-changes';
import { exclusive, failure, maybe, operationOf, read, write } from './workspace-git';
import { baseBranch } from './worktree';
import type { Worktree } from './worktree';

/** The base as the checkout sees it now. Nothing when there is no such branch, or it is the one checked out. */
async function baseOf(worktree: Worktree, signal: AbortSignal) {
  const branch = await baseBranch(worktree);
  return branch && branch !== await branchOf(worktree.checkout, signal) ? { branch, ref: `refs/heads/${branch}` } : undefined;
}

export async function readBase(worktree: Worktree, signal: AbortSignal): Promise<GitRepository['base']> {
  const base = await baseOf(worktree, signal);
  const counts = base && await maybe(worktree.checkout, ['rev-list', '--left-right', '--count', `${base.ref}...HEAD`], signal);
  if (!base || !counts) return undefined;
  const [behind = 0, ahead = 0] = counts.split(/\s+/).map(Number);
  const merged = !ahead && worktree.base && await maybe(worktree.checkout, ['rev-parse', 'HEAD'], signal) !== worktree.base.commit;
  return { branch: base.branch, ahead, behind, ...(merged && { merged: true as const }) };
}

/** The commit a thread's work is compared with: where it and its base last met. */
export async function forkPoint(worktree: Worktree, signal: AbortSignal) {
  const base = await baseOf(worktree, signal);
  return base && await maybe(worktree.checkout, ['merge-base', base.ref, 'HEAD'], signal) || undefined;
}

/** The folder a branch is checked out in. */
async function folderOf(source: string, ref: string, signal: AbortSignal) {
  const entries = (await read(source, ['worktree', 'list', '--porcelain'], signal)).split('\n\n').map((entry) => entry.split('\n'));
  return entries.find((entry) => entry.includes(`branch ${ref}`))?.find((line) => line.startsWith('worktree '))?.slice('worktree '.length);
}

/**
 * Merges the base into the worktree first, so a conflict is resolved there and the base is untouched. The base
 * then only ever moves forward to what the worktree has. `busy` says whether an agent works in a folder.
 */
export function mergeWorktree(worktree: Worktree, squash: string | undefined, busy: (folder: string) => Promise<boolean>, signal: AbortSignal): Promise<GitResult> {
  const { source, checkout } = worktree;
  return exclusive([checkout, source], async () => {
    try {
      const base = await baseOf(worktree, signal);
      if (!base) throw new YokaiError('NOT_FOUND', 'The branch this worktree was made from is no longer there.');
      const branch = await branchOf(checkout, signal);
      if (!branch) throw new YokaiError('INVALID_INPUT', 'Switch to a branch before merging.');
      const operation = await operationOf(checkout, signal);
      if (operation) throw new YokaiError('BUSY', `Finish or abort the ${operation} first.`);
      if ((await statuses(checkout, signal))?.size) throw new YokaiError('INVALID_INPUT', 'Commit or discard the uncommitted files first.');

      const folder = await folderOf(source, base.ref, signal);
      if (folder && folder !== source) throw new YokaiError('BUSY', `${base.branch} is checked out in another worktree, ${path.basename(folder)}.`);
      if (folder) {
        const under = await operationOf(source, signal);
        if (under) throw new YokaiError('BUSY', `Finish or abort the ${under} in the project folder first.`);
        if (await busy(source)) throw new YokaiError('BUSY', 'Stop the agent working in the project folder first.');
      }

      const tip = await read(source, ['rev-parse', base.ref], signal);
      if (await maybe(checkout, ['merge-base', '--is-ancestor', tip, 'HEAD'], signal) === undefined) {
        // The name given is what conflict markers say. A tag of that name would be taken for it.
        const tagged = await maybe(checkout, ['rev-parse', '--verify', '--quiet', `refs/tags/${base.branch}`], signal);
        await write(checkout, ['merge', '--no-autostash', '-m', `Merge branch '${base.branch}' into ${branch}`, tagged ? base.ref : base.branch], signal);
      }
      const head = await read(checkout, ['rev-parse', 'HEAD'], signal);
      if (head === tip) return { outcome: 'done' };
      let target = head;
      if (squash) {
        // commit-tree signs only when told to.
        const sign = await maybe(checkout, ['config', '--type=bool', 'commit.gpgsign'], signal) === 'true' ? ['-S'] : [];
        target = await write(checkout, ['commit-tree', ...sign, '-p', tip, '-m', squash, `${head}^{tree}`], signal);
      }
      try {
        if (folder) await write(source, ['merge', '--ff-only', '--no-autostash', target], signal);
        else await write(source, ['update-ref', '-m', `yokai: merge ${branch}`, base.ref, target, tip], signal);
      } catch (error) {
        const text = (error as { stderr?: string }).stderr ?? '';
        const blocked = text.split('\n').filter((line) => line.startsWith('\t')).map((line) => line.trim()).filter(Boolean);
        const result = failure(error, signal);
        return result.outcome === 'dirty' ? { ...result, ...(blocked.length && { blocked: blocked.slice(0, gitLimits.blocked) }) } : { ...result, outcome: 'failed' };
      }
      // The same files, now as the one commit, so that work can go on from it.
      if (squash) await write(checkout, ['update-ref', '-m', 'yokai: squash', `refs/heads/${branch}`, target, head], signal);
      return { outcome: 'done' };
    } catch (error) {
      return failure(error, signal);
    }
  });
}
