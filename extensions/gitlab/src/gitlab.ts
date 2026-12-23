/** Reads a project's GitLab through `git` and the person's signed in `glab`. Only `send` writes. */
import { execFile } from 'node:child_process';

export type Project = { host: string; path: string; branch?: string };
export type Problem = 'no-project' | 'not-gitlab' | 'no-tool' | 'signin' | 'failed';

/** Never carries what a program printed, which may hold a token. */
export class GitLabProblem extends Error {
  constructor(readonly problem: Problem, readonly host?: string) {
    super(`GitLab: ${problem}`);
  }
}

class Missing extends Error {}
/** The program ran and said no. A call that was stopped or timed out is not this. */
class Refused extends GitLabProblem {}

function run(program: string, args: string[], signal: AbortSignal, timeout = 20_000, failed?: (killed: boolean, said: string, status: unknown) => void, env?: NodeJS.ProcessEnv) {
  return new Promise<string>((resolve, reject) => {
    execFile(program, args, { signal, timeout, maxBuffer: 32 * 1024 * 1024, env }, (error, stdout, stderr) => {
      if (error) failed?.(Boolean(error.killed), stderr, error.code);
      if (!error) resolve(stdout);
      else if (error.code === 'ENOENT') reject(new Missing());
      else reject(typeof error.code === 'number' ? new Refused('failed') : new GitLabProblem('failed'));
    });
  });
}

const hosts = /^[a-z0-9][a-z0-9.-]*(:\d{1,5})?$/i;

export function parseRemote(url: string): { host: string; path: string } | undefined {
  let host: string;
  let path: string;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
    const parsed = URL.parse(url);
    if (!parsed || !['https:', 'http:', 'ssh:'].includes(parsed.protocol)) return undefined;
    // An SSH port says nothing about where the API is.
    host = parsed.protocol === 'ssh:' ? parsed.hostname : parsed.host;
    path = parsed.pathname;
  } else {
    const scp = /^(?:[^@/]+@)?([^/:@]+):(.+)$/.exec(url);
    if (!scp) return undefined;
    [, host = '', path = ''] = scp;
  }
  path = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
  return hosts.test(host) && path.includes('/') ? { host, path } : undefined;
}

const elsewhere = new Set(['github.com', 'bitbucket.org']);

export async function openProject(folder: string | undefined, signal: AbortSignal): Promise<Project> {
  if (!folder) throw new GitLabProblem('no-project');
  const git = async (...args: string[]) => (await run('git', ['-C', folder, ...args], signal)).trim();
  try {
    await git('rev-parse', '--git-dir');
  } catch (error) {
    throw new GitLabProblem(error instanceof Missing ? 'failed' : 'no-project');
  }
  const remote = parseRemote(await git('remote', 'get-url', 'origin').catch(() => ''));
  if (!remote || elsewhere.has(remote.host.toLowerCase())) throw new GitLabProblem('not-gitlab');
  try {
    await run('glab', ['auth', 'status', '--hostname', remote.host], signal);
  } catch (error) {
    if (error instanceof Missing) throw new GitLabProblem('no-tool');
    throw new GitLabProblem(error instanceof Refused ? 'signin' : 'failed', remote.host);
  }
  const branch = await git('branch', '--show-current').catch(() => '');
  return { ...remote, ...(branch && { branch }) };
}

/** `glab api` refuses a port in `--hostname`, though it takes one in `GITLAB_HOST`. */
function api(host: string, args: string[], signal: AbortSignal, timeout?: number, failed?: Parameters<typeof run>[4]) {
  const ported = host.includes(':');
  return run('glab', ['api', ...args, ...(ported ? [] : ['--hostname', host])], signal, timeout, failed,
    ported ? { ...process.env, GITLAB_HOST: host } : undefined);
}

/** `endpoint` is under the project, the project itself when empty, or under the API when it starts with `/`. */
export async function get(project: Project, endpoint: string, signal: AbortSignal): Promise<unknown> {
  const path = endpoint.startsWith('/') ? endpoint.slice(1) : ['projects', encodeURIComponent(project.path), endpoint].filter(Boolean).join('/');
  try {
    return JSON.parse(await api(project.host, [path], signal));
  } catch (error) {
    throw new GitLabProblem(error instanceof Missing ? 'no-tool' : 'failed');
  }
}

/** Why a write did not happen. `unknown` is when it may have happened all the same. */
export class WriteProblem extends Error {
  constructor(readonly why: 'refused' | 'conflict' | 'unknown') {
    super(`GitLab write: ${why}`);
  }
}

/** One POST under the project, never tried again. Values are sent as the text they are. */
export async function send(project: Project, endpoint: string, fields: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  let why: WriteProblem['why'] = 'unknown';
  let out: string;
  try {
    out = await api(project.host, [`projects/${encodeURIComponent(project.path)}/${endpoint}`, '--method', 'POST',
      ...Object.entries(fields).flatMap(([name, value]) => ['-f', `${name}=${value}`])], signal, 20_000, (_killed, said, status) => {
      // Only a program that ended by itself was answered. A stopped or killed one may have sent it.
      // Nor is one that ended on a dropped connection or a failing gateway: only GitLab's own no is a refusal.
      const http = typeof status === 'number' ? Number(/\(HTTP (\d{3})\)/.exec(said)?.[1]) : NaN;
      if (http >= 400 && http < 500) why = http === 409 ? 'conflict' : 'refused';
    });
  } catch (error) {
    if (error instanceof Missing) throw new GitLabProblem('no-tool');
    throw new WriteProblem(why);
  }
  return out.trim() ? JSON.parse(out) : undefined;
}

/**
 * Brings the request's head into the repository with the person's own git sign-in. No branch is made.
 * `commit` is what GitLab says the head is, so a fetch of someone else's cannot take its place.
 */
export async function fetchHead(folder: string, iid: number, commit: string, signal: AbortSignal) {
  // What git printed only chooses the message. It can hold addresses, so it is never shown.
  let why = 'The change could not be fetched. Check that git fetch works in this project.';
  try {
    await run('git', ['-C', folder, 'fetch', '--quiet', '--no-tags', '--no-recurse-submodules', 'origin', `refs/merge-requests/${iid}/head`],
      signal, 120_000, (killed, said) => {
        if (/couldn't find remote ref/i.test(said)) why = 'GitLab no longer keeps this change. It is removed 14 days after a request is closed or merged.';
        else if (/permission denied|could not read from remote|authentication failed|could not read username/i.test(said)) {
          why = 'git could not sign in to the remote. Check that git fetch works in this project.';
        } else if (killed) why = 'git fetch took too long.';
      });
  } catch {
    throw new Error(why);
  }
  try {
    await run('git', ['-C', folder, 'cat-file', '-e', `${commit}^{commit}`], signal);
  } catch {
    throw new Error('The request changed while it was fetched. Refresh and review again.');
  }
}

const git = async (folder: string, signal: AbortSignal, ...args: string[]) => (await run('git', ['-C', folder, ...args], signal)).trim();

/** The branches `origin` had at the last fetch, the ones changed last first. */
export async function remoteBranches(folder: string, signal: AbortSignal) {
  const refs = await git(folder, signal, 'for-each-ref', '--sort=-committerdate', '--format=%(refname:lstrip=3)', 'refs/remotes/origin');
  return refs.split('\n').filter((name) => name && name !== 'HEAD' && name.length <= 256);
}

/** What the branch adds to the target, and how much of it `origin` does not have. */
export async function commits(folder: string, branch: string, target: string, signal: AbortSignal) {
  // What was fetched before will do when this cannot run.
  // The refspec is named so that a clone of one branch gets the tracking ref too.
  await run('git', ['-C', folder, 'fetch', '--quiet', '--no-tags', '--no-recurse-submodules', 'origin', `+refs/heads/${target}:refs/remotes/origin/${target}`], signal, 120_000)
    .catch(() => {});
  const head = `refs/heads/${branch}`;
  const count = async (from: string) => Number(await git(folder, signal, 'rev-list', '--count', `${from}..${head}`));
  const beyond = await count(`refs/remotes/origin/${target}`);
  // %x00 parts the subject from the body.
  const [title = '', body = ''] = (await git(folder, signal, 'log', '-1', '--no-show-signature', '--format=%s%x00%b', head)).split('\0');
  return { newest: { title, body: body.trim() }, count: beyond, unpushed: await count(`refs/remotes/origin/${branch}`).catch(() => beyond) };
}

/** Pushes the branch under its own name, never by force. The person's own hooks run. */
export async function pushBranch(folder: string, branch: string, signal: AbortSignal) {
  let why = 'git push was refused. Your text is kept.';
  try {
    await run('git', ['-C', folder, 'push', '--quiet', '--no-follow-tags', '--no-recurse-submodules', 'origin', `refs/heads/${branch}:refs/heads/${branch}`],
      signal, 120_000, (killed) => { if (killed) why = 'git push took too long. Check the branch before trying again.'; });
  } catch {
    throw new Error(why);
  }
}

/** The commit messages and diff the branch adds to the target. A diff program the repository names does not run. */
export async function changeText(folder: string, branch: string, target: string, signal: AbortSignal) {
  const from = `refs/remotes/origin/${target}`;
  const head = `refs/heads/${branch}`;
  return {
    log: await git(folder, signal, 'log', '--no-show-signature', '--format=%s%n%n%b', `${from}..${head}`),
    diff: await git(folder, signal, 'diff', '--no-ext-diff', '--no-textconv', `${from}...${head}`),
  };
}

/** How many commits a branch has beyond the target, as of the last fetch. Unknown when that was never fetched. */
export async function ahead(folder: string, branch: string, target: string, signal: AbortSignal) {
  const count = await git(folder, signal, 'rev-list', '--count', `refs/remotes/origin/${target}..refs/heads/${branch}`).then(Number).catch(() => NaN);
  return Number.isSafeInteger(count) ? count : undefined;
}
