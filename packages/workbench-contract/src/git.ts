import { z } from 'zod';
import { workspaceChange, workspaceChangeLimits } from './agents';
import { projectId } from './projects';

export const gitLimits = { folders: 16, branches: 500, commits: 50, paths: 500, message: 4000, branchName: 250, detail: 4000, blocked: 20 } as const;
export const worktreeLimits = { ignored: 8 } as const;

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
  /** The branch a checkout's work goes back to, and the commits each has that the other lacks. */
  base: z.strictObject({
    branch: branchName, ahead: z.int().min(0), behind: z.int().min(0),
    /** Work was done here, and the base has all of it. */
    merged: z.literal(true).optional(),
  }).optional(),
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
  /** Puts a thread's own checkout on the branch it was made from. With a message its commits become one. */
  z.strictObject({ type: z.literal('merge'), squash: message.optional() }),
  z.strictObject({ type: z.literal('openPullRequest') }),
]);
export type GitAction = z.infer<typeof gitAction>;

const gitResult = z.strictObject({
  outcome: z.enum(['done', 'rejected', 'sign-in', 'conflict', 'dirty', 'failed']),
  /** What Git or a hook said when it did not finish. */
  detail: z.string().max(gitLimits.detail).optional(),
  /** Files in the project folder with uncommitted edits that a merge would overwrite. */
  blocked: z.array(z.string().min(1).max(4096)).max(gitLimits.blocked).optional(),
});
export type GitResult = z.infer<typeof gitResult>;

/** One repository of a thread's worktree, and what removing it would delete or leave behind. */
const threadWorktree = z.strictObject({
  name: z.string().min(1).max(256),
  /** Not set on a detached head. */
  branch: branchName.optional(),
  /** The branch is the one made for the thread, which is deleted once merged. */
  made: z.literal(true).optional(),
  base: branchName.optional(),
  /** Commits the base does not have. */
  unmerged: z.int().min(0),
  uncommitted: z.int().min(0),
  /** Commits that are on no branch. */
  loose: z.literal(true).optional(),
  /** Its folder was deleted by hand. */
  missing: z.literal(true).optional(),
  /** Files and folders Git ignores, which are deleted with it. */
  ignored: z.strictObject({ count: z.int().min(0), names: z.array(z.string().min(1).max(512)).max(worktreeLimits.ignored) }),
});
export type ThreadWorktree = z.infer<typeof threadWorktree>;

/** How a host's own tool stands on this computer. Its sign-in stays with it. */
const gitAccount = z.strictObject({
  state: z.enum(['signed-in', 'signed-out', 'missing', 'unreachable']),
  account: z.string().min(1).max(256).optional(),
});
export type GitAccount = z.infer<typeof gitAccount>;

/** What this computer's Git is and who it commits as. */
const gitSetup = z.strictObject({
  /** Not set where Git is not installed. */
  git: z.strictObject({ version: z.string().max(80), path: z.string().max(4096) }).optional(),
  name: z.string().max(256).optional(),
  email: z.string().max(256).optional(),
});
export type GitSetup = z.infer<typeof gitSetup>;

const requestId = z.uuid();

export const gitActions = {
  readRepositories: { args: z.strictObject({ scope, requestId }), result: z.array(repository).max(gitLimits.folders) },
  readGitBranches: { args: z.strictObject({ scope, folder, requestId }), result: z.array(branch).max(gitLimits.branches) },
  readGitHistory: { args: z.strictObject({ scope, folder, requestId }), result: z.array(commit).max(gitLimits.commits) },
  readGitCommit: { args: z.strictObject({ scope, folder, hash: commitHash, requestId }), result: commitChanges },
  readGitSetup: { args: z.strictObject({ requestId }), result: gitSetup },
  /** Asks github.com and gitlab.com who is signed in, through `gh` and `glab`. */
  readGitAccounts: { args: z.strictObject({ requestId }), result: z.strictObject({ github: gitAccount, gitlab: gitAccount }) },
  /** The timed fetch for a thread that is open. True when it fetched: never in an untrusted folder, nor before it is due. */
  fetchInBackground: { args: z.strictObject({ sessionId: z.uuid(), requestId }), result: z.boolean() },
  runGitAction: { args: z.strictObject({ scope, folder, action: gitAction, requestId }), result: gitResult },
  readThreadWorktree: { args: z.strictObject({ sessionId: z.uuid(), requestId }), result: z.strictObject({
    repositories: z.array(threadWorktree).max(gitLimits.folders),
    /** Forks that work in the same checkout. */
    others: z.int().min(0),
  }) },
  removeWorktree: { args: z.strictObject({ sessionId: z.uuid(), requestId }), result: z.null() },
  restoreWorktree: { args: z.strictObject({ sessionId: z.uuid(), requestId }), result: z.null() },
  /** Without paths it is for all the work since the thread left its base. */
  writeCommitMessage: { args: z.strictObject({ sessionId: z.uuid(), folder, paths: paths.optional(), requestId }), result: message },
};
