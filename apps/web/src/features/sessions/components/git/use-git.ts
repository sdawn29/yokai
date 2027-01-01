import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { GitAction, GitRepository, GitResult, Preferences, WorkspaceScope } from '@yokai/workbench-contract';
import { usePreferences } from '../../../../app/preferences';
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

/** How to pull: a branch that only fell behind moves forward, and one that has moved too goes the way chosen in Settings. */
export const pullOf = ({ ahead, behind }: GitRepository, diverged: Preferences['divergedPull']): GitAction =>
  ({ type: 'pull', mode: ahead && behind && diverged !== 'ask' ? diverged : 'ff' });
/** Two branches that both moved, with no way chosen for them. */
export const mustChoosePull = ({ ahead, behind }: GitRepository, diverged: Preferences['divergedPull']) => Boolean(ahead && behind && diverged === 'ask');

/** Fetches for the open thread as often as Settings says. The service leaves out folders that are not trusted or not due. */
export function useBackgroundFetch(sessionId: string | undefined) {
  const client = useQueryClient();
  const { fetchMinutes } = usePreferences();
  useEffect(() => {
    if (!sessionId || !fetchMinutes || workbenchClient.mode !== 'desktop') return;
    const fetch = () => {
      if (document.hidden) return;
      void workbenchClient.agents.fetchInBackground(sessionId)
        .then((fetched) => { if (fetched) void client.invalidateQueries({ queryKey: ['git'] }); }, () => undefined);
    };
    fetch();
    // Asked each minute, so a window that was hidden when a fetch was due soon has it.
    const timer = setInterval(fetch, 60_000);
    return () => clearInterval(timer);
  }, [client, sessionId, fetchMinutes]);
}

/** Whether a new worktree gets its own checkout of it. */
export const copies = (entry: GitRepository) => entry.repository && entry.hasCommits;

export const branchLabel = ({ branch, head }: GitRepository) => branch ?? head ?? 'No branch';

export { age } from '../../sent-label';
