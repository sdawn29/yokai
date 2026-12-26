import type { GitAction, GitRepository } from '@yokai/workbench-contract';
import { Button } from '@yokai/ui';
import { GitNotice } from './git-notice';
import { branchLabel } from './use-git';
import type { GitProblem, useGitActions } from './use-git';

function problemTitle({ action, outcome }: GitProblem) {
  if (outcome === 'rejected') return 'Push rejected: the remote has new commits';
  if (outcome === 'sign-in') return 'Sign-in needed';
  if (outcome === 'dirty') return 'Uncommitted changes are in the way';
  if (outcome === 'conflict') return 'Git stopped on a conflict';
  const names: Partial<Record<GitAction['type'], string>> = { init: 'Initialize Git', commit: 'Commit', push: 'Push', pull: 'Pull', fetch: 'Fetch',
    switch: 'Switch', createBranch: 'New branch', discard: 'Discard', stash: 'Stash', unstash: 'Apply stash', undo: 'Undo', revert: 'Revert', openPullRequest: 'Open pull request' };
  return `${names[action] ?? 'The action'} did not finish`;
}

/** What one repository needs from the person: a refused action, two branches that moved, or conflicts. */
export function RepoNotices({ repo, git, busy, conflicted, onReview }: {
  repo: GitRepository;
  git: ReturnType<typeof useGitActions>;
  busy: boolean;
  /** The conflicted files that are listed, to mark resolved. */
  conflicted: readonly string[];
  /** Set where the conflicted files are not the ones listed. */
  onReview?(): void;
}) {
  const run = (action: GitAction) => void git.run(repo.folder, action);
  const problem = git.problem?.folder === repo.folder ? git.problem : undefined;
  const command = problem?.action === 'pull' ? 'git pull' : problem?.action === 'fetch' ? 'git fetch' : 'git push';
  return <>
    {problem && problem.outcome !== 'conflict' && <GitNotice tone={problem.outcome === 'dirty' || problem.outcome === 'rejected' ? 'caution' : 'danger'} title={problemTitle(problem)}
      detail={problem.detail} command={problem.outcome === 'sign-in' ? command : undefined}>
      {problem.outcome === 'rejected' && <><Button variant="secondary" disabled={busy} onClick={() => run({ type: 'pull', mode: 'rebase' })}>Pull with rebase</Button>
        <Button disabled={busy} onClick={() => run({ type: 'pull', mode: 'merge' })}>Merge</Button></>}
      {problem.outcome === 'dirty' && <Button variant="secondary" disabled={busy} onClick={() => run({ type: 'stash' })}>Stash changes</Button>}
      <Button onClick={() => git.setProblem(undefined)}>Dismiss</Button>
    </GitNotice>}
    {repo.repository && !repo.operation && repo.ahead > 0 && repo.behind > 0 && !problem && <GitNotice tone="caution"
      title={`${branchLabel(repo)} and ${repo.upstream} have both moved`} body={`${repo.ahead} to push and ${repo.behind} to pull.`}>
      <Button variant="secondary" disabled={busy} onClick={() => run({ type: 'pull', mode: 'rebase' })}>Rebase my commits</Button>
      <Button disabled={busy} onClick={() => run({ type: 'pull', mode: 'merge' })}>Merge</Button>
    </GitNotice>}
    {(repo.operation || repo.conflicts > 0) && <GitNotice tone="caution"
      title={repo.conflicts ? repo.conflicts === 1 ? '1 file has conflicts' : `${repo.conflicts} files have conflicts` : 'Conflicts are resolved'}
      body={repo.conflicts ? 'Fix the conflict markers, then mark the files resolved.' : `Continue to finish the ${repo.operation}.`}>
      {repo.conflicts > 0 && (onReview ? <Button variant="secondary" onClick={onReview}>Review conflicts</Button>
        : <Button variant="secondary" disabled={Boolean(git.running) || !conflicted.length} onClick={() => run({ type: 'resolve', paths: [...conflicted] })}>Mark resolved</Button>)}
      {repo.operation && <Button disabled={busy} onClick={() => run({ type: 'abort' })}>Abort {repo.operation}</Button>}
    </GitNotice>}
  </>;
}
