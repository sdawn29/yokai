import { z } from 'zod';
import { workspaceChange, workspaceChangeLimits } from './agents';
import { projectId } from './projects';

export const gitLimits = { folders: 16, branches: 500, commits: 50, paths: 500, message: 4000, branchName: 250, detail: 4000 } as const;

const folder = z.string().min(1).max(4096);
const branchName = z.string().min(1).max(gitLimits.branchName);
const commitHash = z.string().regex(/^[0-9a-f]{40,64}$/);
const paths = z.array(folder).min(1).max(gitLimits.paths);
const message = z.string().trim().min(1).max(gitLimits.message);
const scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('project'), projectId }),
  z.strictObject({ kind: z.literal('thread'), sessionId: z.uuid() }),
]);

/** One repository of a workspace, or a folder of it that is in none. */
const repository = z.strictObject({
  /** The repository's top folder, or the folder itself when it is in none. Actions name it by this. */
  folder,
  /** The workspace folders inside it. */
  folders: z.array(folder).min(1).max(gitLimits.folders),
  name: z.string().min(1).max(256),
  repository: z.boolean(),
  /** Not set on a detached head, where `head` names the commit. */
  branch: branchName.optional(),
  head: z.string().max(64).optional(),
  upstream: z.string().max(512).optional(),
  ahead: z.int().min(0),
  behind: z.int().min(0),
  hasRemote: z.boolean(),
  hasCommits: z.boolean(),
  defaultBranch: z.boolean(),
  operation: z.enum(['merge', 'rebase']).optional(),
  conflicts: z.int().min(0),
  changes: z.int().min(0),
  /** A thread's own checkout of the repository. */
  copied: z.literal(true).optional(),
  /** An agent is running a turn in this repository. */
  busy: z.boolean(),
});
export type GitRepository = z.infer<typeof repository>;

const branch = z.strictObject({
  name: z.string().min(1).max(512),
  remote: z.boolean(),
  current: z.boolean(),
  /** Checked out in another worktree. */
  elsewhere: z.boolean(),
  updated: z.int().min(0),
});
export type GitBranch = z.infer<typeof branch>;

const commit = z.strictObject({
  hash: commitHash,
  title: z.string().max(512),
  time: z.int().min(0),
  pushed: z.boolean(),
  /** The newest commit, not pushed, with one parent. */
  undoable: z.boolean(),
});
export type GitCommit = z.infer<typeof commit>;

const commitChanges = z.strictObject({
  limited: z.boolean(),
  /** What the commit changed inside the workspace's folders, against its first parent. */
  files: z.array(workspaceChange).max(workspaceChangeLimits.files),
});
export type GitCommitChanges = z.infer<typeof commitChanges>;

const gitAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('init') }),
  z.strictObject({ type: z.literal('commit'), paths, message, push: z.boolean().optional(), newBranch: branchName.optional() }),
  z.strictObject({ type: z.literal('push') }),
  z.strictObject({ type: z.literal('pull'), mode: z.enum(['ff', 'rebase', 'merge']) }),
  z.strictObject({ type: z.literal('fetch') }),
  z.strictObject({ type: z.literal('switch'), branch: z.string().min(1).max(512), remote: z.boolean().optional(), stash: z.boolean().optional() }),
  z.strictObject({ type: z.literal('createBranch'), branch: branchName }),
  z.strictObject({ type: z.literal('discard'), paths }),
  z.strictObject({ type: z.literal('stash') }),
  z.strictObject({ type: z.literal('unstash') }),
  z.strictObject({ type: z.literal('undo'), hash: commitHash }),
  z.strictObject({ type: z.literal('revert'), hash: commitHash }),
  z.strictObject({ type: z.literal('resolve'), paths }),
  z.strictObject({ type: z.literal('continue') }),
  z.strictObject({ type: z.literal('abort') }),
  z.strictObject({ type: z.literal('openPullRequest') }),
]);
export type GitAction = z.infer<typeof gitAction>;

const gitResult = z.strictObject({
  outcome: z.enum(['done', 'rejected', 'sign-in', 'conflict', 'dirty', 'failed']),
  /** What Git or a hook said when it did not finish. */
  detail: z.string().max(gitLimits.detail).optional(),
});
export type GitResult = z.infer<typeof gitResult>;

const requestId = z.uuid();

export const gitActions = {
  readRepositories: { args: z.strictObject({ scope, requestId }), result: z.array(repository).max(gitLimits.folders) },
  readGitBranches: { args: z.strictObject({ scope, folder, requestId }), result: z.array(branch).max(gitLimits.branches) },
  readGitHistory: { args: z.strictObject({ scope, folder, requestId }), result: z.array(commit).max(gitLimits.commits) },
  readGitCommit: { args: z.strictObject({ scope, folder, hash: commitHash, requestId }), result: commitChanges },
  runGitAction: { args: z.strictObject({ scope, folder, action: gitAction, requestId }), result: gitResult },
  writeCommitMessage: { args: z.strictObject({ sessionId: z.uuid(), folder, paths, requestId }), result: message },
};
