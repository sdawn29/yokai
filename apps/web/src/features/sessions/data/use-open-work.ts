import { useEffect, useMemo } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import type { AgentSessionView, Project } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { threadActivity, threadStatus } from '../thread-status';
import { openItems, projectsToRead } from './open-work';

// Under `git`, so that what refreshes the rest of Git refreshes it too.
const workKey = ['git', 'open-work'] as const;
const requestsKey = ['pull-requests', 'failed'] as const;

/** What the project was left with, or without one the projects worked on last. Each part shows once it is read, and one that fails is left out. */
export function useOpenWork({ projects, sessions, projectId, enabled }: {
  projects: readonly Project[]; sessions: readonly AgentSessionView[]; projectId?: string; enabled: boolean;
}) {
  const cache = useQueryClient();
  const read = useMemo(() => {
    if (!enabled) return [];
    const worked = new Map<string, number>();
    for (const session of sessions) {
      if (session.projectId && !session.machine) worked.set(session.projectId, Math.max(worked.get(session.projectId) ?? 0, threadActivity(session) ?? 0));
    }
    return projectsToRead(projects, worked, projectId);
  }, [enabled, projects, sessions, projectId]);
  const ids = read.map(({ id }) => id);
  const work = useQueries({ queries: ids.map((id) => ({
    queryKey: [...workKey, id], retry: false, refetchOnWindowFocus: true,
    queryFn: ({ signal }: { signal: AbortSignal }) => workbenchClient.projects.readOpenWork(id, { signal }),
  })) });
  const requests = useQueries({ queries: ids.map((id) => ({
    queryKey: [...requestsKey, id], retry: false, refetchOnWindowFocus: true,
    queryFn: ({ signal }: { signal: AbortSignal }) => workbenchClient.pullRequests.readFailed(id, { signal }),
  })) });
  useEffect(() => {
    if (!enabled) return;
    const servers = workbenchClient.devServer.subscribe(() => void cache.invalidateQueries({ queryKey: workKey }));
    const hosts = workbenchClient.pullRequests.subscribe(() => void cache.invalidateQueries({ queryKey: requestsKey }, { cancelRefetch: false }));
    return () => { servers(); hosts(); };
  }, [cache, enabled]);
  if (!enabled) return [];
  const waiting = sessions.filter((session) => (!projectId || session.projectId === projectId) && !session.archived && !session.movedTo && threadStatus(session)?.state === 'needs')
    .map(({ id, title, projectId: at }) => ({ id, title, projectId: at, projectName: projects.find((project) => project.id === at)?.name }));
  return openItems({ projects: read, waiting,
    work: Object.fromEntries(ids.map((id, index) => [id, work[index]?.data])),
    requests: Object.fromEntries(ids.map((id, index) => [id, requests[index]?.data])) });
}
