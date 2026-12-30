/** The dev servers of the projects' threads. */
import { spawn } from 'node-pty';
import { devServerChanged, terminalOutput } from '@yokai/workbench-contract/channels';
import { YokaiError } from '@yokai/workbench-contract';
import { devServerToolLimits as limits } from '../config/constants';
import { within } from '../projects/workspace-git';
import { DevServers } from '../terminal/dev-servers';
import type { DevServerPlace } from '../terminal/dev-servers';
import type { DevServerReport } from '../agents/adapter';
import { shellEnv } from '../terminal/terminals';
import { agents } from './agents';
import { publish } from './host';
import { programPath } from './login-path';
import { projects } from './runtime';
import { terminalFolder } from './workspaces';

export const devServers = new DevServers({
  spawn: (file, args, options) => spawn(file, args, options),
  env: async () => ({ ...shellEnv(process.env, process.platform), PATH: await programPath() }),
  publish: (event) => publish.event(terminalOutput, event),
  changed: () => publish.event(devServerChanged, null),
});

/** Where a thread's dev server runs: the first folder it works in. */
export async function devServerPlace(sessionId: string): Promise<DevServerPlace> {
  const { projectId, worktrees = [] } = agents.workspace(sessionId);
  if (!projectId) throw new YokaiError('NOT_FOUND', 'Only a thread of a project has a dev server.');
  const folder = await terminalFolder(sessionId);
  return { key: `${projectId}:${folder}`, projectId, folder, worktree: worktrees.some(({ checkout }) => within(checkout, folder)) };
}

/** `approved` is the command someone agreed to, which may have been changed since. */
export async function startDevServer(sessionId: string, approved?: string) {
  const place = await devServerPlace(sessionId);
  const command = (await projects.environment(place.projectId))?.devServer;
  if (!command) throw new YokaiError('NOT_FOUND', 'Set up the dev server first.');
  if (approved !== undefined && approved !== command) throw new YokaiError('CANCELLED', 'The dev server’s command has changed. Try again.');
  await devServers.start(place, command);
  return place;
}

async function report({ key, projectId, folder }: DevServerPlace): Promise<DevServerReport> {
  return { folder, command: (await projects.environment(projectId))?.devServer, state: devServers.state(key), output: devServers.text(key, limits.output) };
}

/** The dev server as agents have it. */
export const agentDevServer = {
  read: async (sessionId: string) => report(await devServerPlace(sessionId)),
  async start(sessionId: string, command: string, signal: AbortSignal) {
    const place = await startDevServer(sessionId, command);
    const until = performance.now() + limits.startMs;
    while (devServers.state(place.key).status === 'starting' && performance.now() < until) {
      signal.throwIfAborted();
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    }
    return report(place);
  },
};

/** Stops the ones no thread is left to use. */
export async function pruneDevServers() {
  if (!devServers.size) return;
  const used = new Set(await Promise.all(agents.snapshot().sessions.filter(({ movedTo }) => !movedTo)
    .map(({ id }) => devServerPlace(id).then(({ key }) => key, () => undefined))));
  await devServers.drop(({ key }) => used.has(key));
}

/** Before a thread's own checkout goes, as the server would write into the folder. */
export async function stopInWorktree(sessionId: string) {
  const place = await devServerPlace(sessionId).catch(() => undefined);
  if (place?.worktree) await devServers.drop(({ key }) => key !== place.key);
}
