/** The Pull requests tab, with the person's agents, folders and window. */
import { createReviews } from '../agents/review-run';
import { createPullRequests } from '../git-providers/pane';
import { withReviewCheckout } from '../projects/review-checkout';
import type { Confirmation, WorkspaceScope } from '@yokai/workbench-contract';
import { pullRequestsChanged } from '@yokai/workbench-contract/channels';
import { agents } from './agents';
import { publish, withDialog } from './host';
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

export const pullRequests = createPullRequests({
  agents: reviews,
  changed: () => publish.event(pullRequestsChanged, null),
  trusted: (folder, action) => trustFolders([folder], { action }),
  confirm,
});

/** The first folder of the project or thread. One that cannot be read is as good as none. */
export async function requestsFolder(scope?: WorkspaceScope) {
  try {
    return scope && (await workspaceRoots(scope))[0];
  } catch {
    return undefined;
  }
}
