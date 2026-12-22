/** Reads a project's GitLab through `git` and the person's signed in `glab`. Nothing here writes. */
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

function run(program: string, args: string[], signal: AbortSignal, timeout = 20_000, failed?: (killed: boolean, said: string) => void) {
  return new Promise<string>((resolve, reject) => {
    execFile(program, args, { signal, timeout, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) failed?.(Boolean(error.killed), stderr);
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

/** `endpoint` is under the project, or under the API itself when it starts with `/`. */
export async function get(project: Project, endpoint: string, signal: AbortSignal): Promise<unknown> {
  const path = endpoint.startsWith('/') ? endpoint.slice(1) : `projects/${encodeURIComponent(project.path)}/${endpoint}`;
  try {
    return JSON.parse(await run('glab', ['api', path, '--hostname', project.host], signal));
  } catch (error) {
    throw new GitLabProblem(error instanceof Missing ? 'no-tool' : 'failed');
  }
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
