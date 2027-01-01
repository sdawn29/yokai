import type { GitAction, GitRepository } from '@yokai/workbench-contract';
import { Button, DiffIcon, PullIcon, LayersIcon, CheckIcon } from '@yokai/ui';
import { GitNotice } from './git-notice';
import { usePreferences } from '../../../../app/preferences';
import { branchLabel, mustChoosePull } from './use-git';
import type { GitProblem, useGitActions } from './use-git';

function problemTitle({ action, outcome }: GitProblem) {
  if (outcome === 'rejected') return 'Push rejected: the remote has new commits';
  if (outcome === 'sign-in') return 'Sign-in needed';
  if (outcome === 'dirty') return 'Uncommitted changes are in the way';
  if (outcome === 'conflict') return 'Git stopped on a conflict';
  const names: Partial<Record<GitAction['type'], string>> = { init: 'Initialize Git', commit: 'Commit', push: 'Push', pull: 'Pull', fetch: 'Fetch',
    switch: 'Switch', createBranch: 'New branch', discard: 'Discard', stash: 'Stash', unstash: 'Apply stash', undo: 'Undo', revert: 'Revert', openPullRequest: 'Open pull request', merge: 'Merge' };
  return `${names[action] ?? 'The action'} did not finish`;
}

/** What one repository needs from the person: a refused action, two branches that moved, or conflicts. */
export function RepoNotices({ repo, git, busy, conflicted, onReview, onOpenProject }: {
  repo: GitRepository;
  git: ReturnType<typeof useGitActions>;
  busy: boolean;
  /** The conflicted files that are listed, to mark resolved. */
  conflicted: readonly string[];
  /** Set where the conflicted files are not the ones listed. */
  onReview?(): void;
  /** Shows the project folder's own changes, where they can be reached. */
  onOpenProject?(): void;
}) {
  const { divergedPull } = usePreferences();
  const run = (action: GitAction) => void git.run(repo.folder, action);
  const problem = git.problem?.folder === repo.folder ? git.problem : undefined;
  const command = problem?.action === 'pull' ? 'git pull' : problem?.action === 'fetch' ? 'git fetch' : 'git push';
  const blocked = problem?.blocked;
  const base = repo.base?.branch;
  // Until main is in the worktree, a merge here is the one that brings it in.
  const bringing = repo.operation === 'merge' && base && repo.base!.behind > 0 ? base : undefined;
  return <>
    {blocked && <GitNotice tone="caution" title={`${base ?? 'The project'} has uncommitted changes in the way`}
      body={<>{blocked.map((file, index) => <span key={file}>{index > 0 && ', '}<span className="font-mono text-xs">{file}</span></span>)} {blocked.length === 1 ? 'is' : 'are'} edited in the project folder. Commit or stash {blocked.length === 1 ? 'it' : 'them'} there, then merge again.</>}>
      {onOpenProject && <Button variant="secondary" onClick={onOpenProject}><DiffIcon size={16} />Open project changes</Button>}
      <Button onClick={() => git.setProblem(undefined)}>Dismiss</Button>
    </GitNotice>}
    {problem && !blocked && problem.outcome !== 'conflict' && <GitNotice tone={problem.outcome === 'dirty' || problem.outcome === 'rejected' ? 'caution' : 'danger'} title={problemTitle(problem)}
      detail={problem.detail} command={problem.outcome === 'sign-in' ? command : undefined}>
      {problem.outcome === 'rejected' && <><Button variant="secondary" disabled={busy} onClick={() => run({ type: 'pull', mode: 'rebase' })}><PullIcon size={16} />Pull with rebase</Button>
        <Button disabled={busy} onClick={() => run({ type: 'pull', mode: 'merge' })}>Merge</Button></>}
      {problem.outcome === 'dirty' && <Button variant="secondary" disabled={busy} onClick={() => run({ type: 'stash' })}><LayersIcon size={16} />Stash changes</Button>}
      <Button onClick={() => git.setProblem(undefined)}>Dismiss</Button>
    </GitNotice>}
    {repo.repository && !repo.operation && !repo.base?.merged && mustChoosePull(repo, divergedPull) && !problem && <GitNotice tone="caution"
      title={`${branchLabel(repo)} and ${repo.upstream} have both moved`} body={`${repo.ahead} to push and ${repo.behind} to pull.`}>
      <Button variant="secondary" disabled={busy} onClick={() => run({ type: 'pull', mode: 'rebase' })}><PullIcon size={16} />Rebase my commits</Button>
      <Button disabled={busy} onClick={() => run({ type: 'pull', mode: 'merge' })}>Merge</Button>
    </GitNotice>}
    {(repo.operation || repo.conflicts > 0) && <GitNotice tone="caution"
      title={repo.conflicts ? repo.conflicts === 1 ? '1 file has conflicts' : `${repo.conflicts} files have conflicts` : 'Conflicts are resolved'}
      body={repo.conflicts ? bringing ? `${bringing} changed the same lines. Fix the markers here or ask the agent to, then mark ${repo.conflicts === 1 ? 'the file' : 'the files'} resolved. ${bringing} is unchanged.`
        : 'Fix the conflict markers, then mark the files resolved.' : bringing ? `Continue to finish the merge, then merge into ${bringing}.` : `Continue to finish the ${repo.operation}.`}>
      {repo.conflicts > 0 && (onReview ? <Button variant="secondary" onClick={onReview}><DiffIcon size={16} />Review conflicts</Button>
        : <Button variant="secondary" disabled={Boolean(git.running) || !conflicted.length} onClick={() => run({ type: 'resolve', paths: [...conflicted] })}><CheckIcon size={16} />Mark resolved</Button>)}
      {repo.operation && <Button disabled={busy} onClick={() => run({ type: 'abort' })}>Abort {repo.operation}</Button>}
    </GitNotice>}
  </>;
}
