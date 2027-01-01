import type { AgentSessionView, FailedRequest, OpenWork, Project } from '@yokai/workbench-contract';

/** Something left open. It either opens its thread or writes a message for its project. */
export type OpenItem = { id: string; title: string; project?: { id: string; name: string } } & (
  | { kind: 'thread'; sessionId: string }
  | { kind: 'server' | 'request' | 'changes'; prompt: string; fact?: string; lines?: { added: number; removed: number } }
);

type Thread = Pick<AgentSessionView, 'id' | 'title' | 'projectId'>;

/** With no project open, only the ones worked on last are read, as each asks Git and its host. */
export const readProjects = 5;
const shown = 8;

/** The project of a new thread, or without one those worked on last, newest first. `worked` holds when each was. */
export function projectsToRead(projects: readonly Project[], worked: ReadonlyMap<string, number>, projectId?: string) {
  if (projectId) return projects.filter(({ id }) => id === projectId);
  return projects.filter(({ id }) => worked.has(id)).sort((a, b) => worked.get(b.id)! - worked.get(a.id)!).slice(0, readProjects);
}

/** What was left open, the most pressing first: threads that wait for an answer, a dev server that stopped, failed checks, then changes. */
export function openItems({ projects, waiting, work, requests }: {
  /** The ones that were read, in the order they are listed. */
  projects: readonly Project[];
  /** Threads that need an answer. */
  waiting: readonly (Thread & { projectName?: string })[];
  work: Readonly<Record<string, OpenWork | undefined>>;
  requests: Readonly<Record<string, readonly FailedRequest[] | undefined>>;
}): OpenItem[] {
  const from = ({ id, name }: Project) => ({ project: { id, name } });
  const threads = waiting.map(({ id, title, projectId, projectName }): OpenItem => ({
    id: `thread:${id}`, kind: 'thread', sessionId: id, title, ...(projectId && projectName && { project: { id: projectId, name: projectName } }),
  }));
  const servers = projects.filter(({ id }) => work[id]?.serverFailed).map((project): OpenItem => ({
    id: `server:${project.id}`, kind: 'server', title: 'Fix the dev server', fact: 'Stopped', prompt: 'The dev server stopped with an error. Find out why and fix it.', ...from(project),
  }));
  const failed = projects.flatMap((project) => (requests[project.id] ?? []).map((request): OpenItem => ({
    id: `request:${project.id}:${request.number}`, kind: 'request', title: `Fix the checks on ${request.label}`, fact: request.state,
    prompt: `The checks failed on ${request.noun} ${request.label}, ${request.title}. Find out why and fix them.`, ...from(project),
  })));
  const changes = projects.flatMap((project): OpenItem[] => {
    const found = work[project.id]?.changes;
    if (!found) return [];
    return [{
      id: `changes:${project.id}`, kind: 'changes', title: found.partial ? 'Review changed files' : `Review ${found.files} changed ${found.files === 1 ? 'file' : 'files'}`,
      ...(!found.partial && { lines: { added: found.added, removed: found.removed } }),
      prompt: 'Review my uncommitted changes. Look for bugs and missing tests before I commit.', ...from(project),
    }];
  });
  return [...threads, ...servers, ...failed, ...changes].slice(0, shown);
}
