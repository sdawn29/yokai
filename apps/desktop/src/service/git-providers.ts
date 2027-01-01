/** The Pull requests tab, with the person's agents, folders and window. */
import { createReviews } from '../agents/review-run';
import { createPullRequests } from '../git-providers/pane';
import { createThreadRequests } from '../git-providers/threads';
import { withReviewCheckout } from '../projects/review-checkout';
import type { Confirmation, WorkspaceScope } from '@yokai/workbench-contract';
import { pullRequestsChanged } from '@yokai/workbench-contract/channels';
import { agents } from './agents';
import { publish, withDialog } from './host';
import { preferences } from './runtime';
import { reviewModels } from './model-catalogs';
import { trustFolders, workspaceRoots } from './workspaces';

const confirm = (question: Confirmation) => withDialog((host) => host.confirm(question), 'A dialog is already open.');

export const reviews = createReviews({
  agents: () => agents.reviewers(),
  models: (id) => reviewModels(id),
  external: (id) => agents.externalFactory(id),
  native: (id) => agents.nativeModel(id),
  confirm,
  checkout: withReviewCheckout,
  write: (instructions, signal) => agents.writeText(instructions, signal),
});

/** What the sidebar and the links in replies show. */
export const threadRequests = createThreadRequests({
  threads: () => agents.snapshot().sessions,
  folder: async (sessionId) => agents.workspace(sessionId).worktrees?.[0]?.source ?? requestsFolder({ kind: 'thread', sessionId }),
  save: (sessionId, request) => agents.noteRequest(sessionId, request),
});

export const pullRequests = createPullRequests({
  agents: reviews,
  changed: () => publish.event(pullRequestsChanged, null),
  created: (folder, number, thread) => { if (thread) void threadRequests.created(thread, folder, number); },
  outdated: (folder) => void threadRequests.outdated(folder),
  trusted: (folder, action) => trustFolders([folder], { action }),
  confirm,
  preferences: preferences.get,
});

/** The first folder of the project or thread. One that cannot be read is as good as none. */
export async function requestsFolder(scope?: WorkspaceScope) {
  try {
    return scope && (await workspaceRoots(scope))[0];
  } catch {
    return undefined;
  }
}
