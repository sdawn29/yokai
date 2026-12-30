/** What the Pull requests tab needs of a Git host. GitHub and GitLab each answer it through their own command line tool. */
import type { ViewState } from '@yokai/workbench-contract';

export type Project = { host: string; path: string; branch?: string; provider: GitProvider };

export type Request = {
  number: number; title: string; author: string; state: 'opened' | 'merged' | 'closed'; sha: string; source: string; target: string;
  created: string; updated: string; comments: number; description: string; cut: boolean; draft: boolean;
  /** Left out when the host has not worked it out, or a list does not say. */
  conflicts?: boolean;
  /** How many files change. Only a request read by itself says. */
  files?: string;
  /** Once it is merged. Only a request read by itself says. */
  merged?: { by: string; at: string; commit: string };
  link?: string; labels: string[]; reviewers: string[]; fork: boolean;
};
/** How the automatic checks of a commit went, in the host's own word for them. */
export type Check = { text: string; state: ViewState };
export type Listed = { requests: Request[]; /** By commit. */ checks: Record<string, Check>; main: string; /** There may be more than were read. */ more: boolean };
export type File = { path: string; diff: string; added: number; removed: number; large: boolean; deleted: boolean };
export type Diffs = { files: File[]; more: boolean };
export type Thread = {
  /** Left out when it cannot be resolved. */
  resolved?: boolean;
  file?: string; line?: number; old?: boolean;
  /** The commit it was written on, or that the host says the code has changed since. */
  head?: string; outdated?: boolean;
  notes: { author: string; created: string; text: string; cut: boolean }[];
};
export type Comments = { threads: Thread[]; /** Some were not read. */ more: boolean };
export type Approvals = {
  /** Whether one is still missing, and how many when the host says. */
  needed: boolean; left?: number;
  by: string[]; mine: boolean;
  /** Who asked for changes. */
  against: string[];
};
export type Checks = Check & { failed: string[]; link?: string };
export type NewRequest = { source: string; target: string; title: string; description: string; draft: boolean };

/** `squash` makes one commit, `merge` keeps them and joins them, and `rebase` adds them to the end. */
export type MergeMethod = 'squash' | 'merge' | 'rebase';
export type Merging = {
  /**
   * What the host says of a merge now. `optional` can be merged though a check it does not require is not green,
   * `denied` is a person who may not merge, and `queue` a branch that takes requests through one.
   */
  state: 'ready' | 'optional' | 'blocked' | 'running' | 'unknown' | 'denied' | 'queue';
  /** The commit this was said of. */
  sha: string;
  /** The ways it allows here, the usual one first. */
  methods: MergeMethod[];
  commits?: number;
  /** The words it would give the one commit. */
  title: string; description: string;
  /** Whether the branch can be deleted with it, or is by the host in any case. */
  branch: 'ask' | 'deleted' | 'kept';
};
export type MergeRequest = { sha: string; method: MergeMethod; title: string; description: string; /** The branch to delete with it. */ remove?: string };

/** Reads are cut to what is shown. Only the five at the end write, and none is tried again. */
export interface GitProvider {
  readonly id: 'github' | 'gitlab';
  readonly name: string;
  /** Its command line tool, which holds the sign-in. */
  readonly tool: string;
  readonly noun: string;
  /** Stands before a request's number. */
  readonly mark: string;
  /** Whether an approval can be taken back. */
  readonly revokes: boolean;
  readonly methods: Record<MergeMethod, string>;
  /** Why the request's commits can be gone from the remote. */
  readonly gone: string;
  /** Where the remote keeps the commits of a request. */
  headRef(number: number): string;
  /** Throws `no-tool` or `signin` when the person has more to set up. */
  ready(at: Project, signal: AbortSignal): Promise<void>;
  me(at: Project, signal: AbortSignal): Promise<string>;
  /** The default branch. */
  main(at: Project, signal: AbortSignal): Promise<string>;
  /** The open requests, the newest first, 200 at most. */
  list(at: Project, signal: AbortSignal): Promise<Listed>;
  /** The open requests from one branch. */
  from(at: Project, branch: string, signal: AbortSignal): Promise<Request[]>;
  request(at: Project, number: number, signal: AbortSignal): Promise<Request>;
  approvals(at: Project, number: number, signal: AbortSignal): Promise<Approvals>;
  /** Null when none ran. */
  checks(at: Project, number: number, signal: AbortSignal): Promise<Checks | null>;
  /** The first 100. */
  files(at: Project, number: number, signal: AbortSignal): Promise<Diffs>;
  comments(at: Project, number: number, signal: AbortSignal): Promise<Comments>;
  /** What a merge needs to be asked about, and whether the host takes it now. */
  merging(at: Project, number: number, signal: AbortSignal): Promise<Merging>;
  comment(at: Project, number: number, text: string, signal: AbortSignal): Promise<void>;
  /** Approves `sha`, and says `conflict` when the request has moved on from it. */
  approve(at: Project, number: number, sha: string, signal: AbortSignal): Promise<void>;
  revoke(at: Project, number: number, signal: AbortSignal): Promise<void>;
  /**
   * Merges `sha`, and says `conflict` when the request has moved on from it.
   * Returns whether the branch that was to go with it is still there.
   */
  merge(at: Project, number: number, request: MergeRequest, signal: AbortSignal): Promise<{ left: boolean }>;
  /** Returns the number of the new request. */
  create(at: Project, request: NewRequest, signal: AbortSignal): Promise<number>;
}

export type Problem = 'no-project' | 'unsupported' | 'no-tool' | 'signin' | 'failed';

/** Never carries what a program printed, which may hold a token. */
export class ProviderProblem extends Error {
  constructor(readonly problem: Problem, readonly at?: { provider: GitProvider; host: string }) {
    super(`Git provider: ${problem}`);
  }
}

/** Why a write did not happen. `unknown` is when it may have happened all the same. */
export class WriteProblem extends Error {
  constructor(readonly why: 'refused' | 'conflict' | 'unknown') {
    super(`Git provider write: ${why}`);
  }
}
