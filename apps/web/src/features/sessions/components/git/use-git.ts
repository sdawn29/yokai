import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { GitAction, GitRepository, GitResult, WorkspaceScope } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../../platform/client';

/** What the last action left to tell the person. */
export interface GitProblem {
  folder: string;
  action: GitAction['type'];
  outcome: Exclude<GitResult['outcome'], 'done'>;
  detail: string;
  /** The project's files a merge would overwrite. */
  blocked?: string[];
}

export function useRepositories(scope: WorkspaceScope, stamp?: string, enabled = true) {
  return useQuery({
    queryKey: ['git', 'repositories', scope, stamp],
    queryFn: ({ signal }) => workbenchClient.agents.readRepositories({ scope }, { signal }),
    enabled, retry: false, refetchOnWindowFocus: true,
    // A newer reading of the same workspace replaces the last one in place. Another workspace starts empty.
    placeholderData: (previous, query) => JSON.stringify(query?.queryKey[2]) === JSON.stringify(scope) ? previous : undefined,
  });
}

export function useBranches(scope: WorkspaceScope, folder: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['git', 'branches', scope, folder],
    queryFn: ({ signal }) => workbenchClient.agents.readBranches({ scope, folder: folder! }, { signal }),
    enabled: enabled && Boolean(folder), retry: false, gcTime: 0,
  });
}

export function useHistory(scope: WorkspaceScope, folder: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['git', 'history', scope, folder],
    queryFn: ({ signal }) => workbenchClient.agents.readHistory({ scope, folder: folder! }, { signal }),
    enabled: enabled && Boolean(folder), retry: false, gcTime: 0,
  });
}

/** Runs one action at a time and refreshes everything that reads the repository. */
export function useGitActions(scope: WorkspaceScope) {
  const client = useQueryClient();
  const [running, setRunning] = useState<GitAction['type']>();
  const [problem, setProblem] = useState<GitProblem>();

  async function run(folder: string, action: GitAction): Promise<boolean> {
    setRunning(action.type);
    setProblem(undefined);
    try {
      // The bridge refuses a field that is present but undefined.
      const sent = Object.fromEntries(Object.entries(action).filter(([, value]) => value !== undefined)) as GitAction;
      const result = await workbenchClient.agents.runGit({ scope, folder, action: sent });
      if (result.outcome !== 'done') setProblem({ folder, action: action.type, outcome: result.outcome, detail: result.detail ?? '', blocked: result.blocked });
      return result.outcome === 'done';
    } catch (error) {
      setProblem({ folder, action: action.type, outcome: 'failed', detail: error instanceof Error ? error.message : 'The action did not finish.' });
      return false;
    } finally {
      setRunning(undefined);
      await Promise.all([client.invalidateQueries({ queryKey: ['git'] }), client.invalidateQueries({ queryKey: ['workspace-changes'] })]);
    }
  }

  return { run, running, problem, setProblem };
}

/** Whether a new worktree gets its own checkout of it. */
export const copies = (entry: GitRepository) => entry.repository && entry.hasCommits;

export const branchLabel = ({ branch, head }: GitRepository) => branch ?? head ?? 'No branch';

/** How long ago `time` was, in seconds since the epoch. */
export function age(time: number, now = Date.now()) {
  const seconds = Math.max(0, now / 1000 - time);
  if (seconds < 60) return 'now';
  const [amount, unit] = seconds < 3600 ? [seconds / 60, 'min'] : seconds < 86400 ? [seconds / 3600, 'h']
    : seconds < 604800 ? [seconds / 86400, 'd'] : [seconds / 604800, 'w'];
  return `${Math.floor(amount)} ${unit} ago`;
}
