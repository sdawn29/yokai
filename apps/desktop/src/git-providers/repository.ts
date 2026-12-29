/** The project's own repository: which host it points at, and what a request needs from or sends to its remote. */
import { YokaiError } from '@yokai/workbench-contract';
import { git } from '../projects/workspace-changes';
import { read, write } from '../projects/workspace-git';
import { github } from './github';
import { gitlab } from './gitlab';
import { ProviderProblem } from './provider';
import type { GitProvider, Project } from './provider';
import { ask } from './tool';

const networkMs = 120_000;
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

const known: Record<string, GitProvider | null> = { 'github.com': github, 'ssh.github.com': github, 'gitlab.com': gitlab, 'altssh.gitlab.com': gitlab,
  'bitbucket.org': null, 'ssh.dev.azure.com': null, 'dev.azure.com': null, 'codeberg.org': null };

/** Which provider runs a host. A company's own is GitHub when `gh` is signed in to it or its name says so. */
async function providerOf(host: string, signal: AbortSignal) {
  const name = host.toLowerCase();
  if (Object.hasOwn(known, name)) return known[name]!;
  if (name.endsWith('.ghe.com') || name.includes('github')) return github;
  if (name.includes('gitlab')) return gitlab;
  const answer = await ask('gh', ['auth', 'status', '--hostname', host], signal);
  signal.throwIfAborted();
  return answer.ok ? github : gitlab;
}

/** SSH over the HTTPS port has a name of its own, which the API does not answer on. */
const apiHost = (host: string) => ({ 'ssh.github.com': 'github.com', 'altssh.gitlab.com': 'gitlab.com' })[host.toLowerCase()] ?? host;

export async function openProject(folder: string | undefined, signal: AbortSignal): Promise<Project> {
  if (!folder) throw new ProviderProblem('no-project');
  try {
    await read(folder, ['rev-parse', '--git-dir'], signal);
  } catch {
    signal.throwIfAborted();
    throw new ProviderProblem('no-project');
  }
  const remote = parseRemote(await read(folder, ['remote', 'get-url', 'origin'], signal).catch(() => ''));
  const provider = remote && await providerOf(remote.host, signal);
  if (!remote || !provider || (provider === github && !/^[\w.-]+\/[\w.-]+$/.test(remote.path))) throw new ProviderProblem('unsupported');
  const branch = await read(folder, ['branch', '--show-current'], signal).catch(() => '');
  const project: Project = { ...remote, host: apiHost(remote.host), provider, ...(branch && { branch }) };
  // Asked first, so a missing tool or sign-in is said once and not by every part of the screen.
  await provider.ready(project, signal);
  return project;
}

/** A sentence written for the person. What Git printed can hold addresses, so it only ever chooses one. */
const told = (message: string) => new YokaiError('INTERNAL', message);
const failure = (error: unknown) => {
  const { killed, stderr } = error as { killed?: boolean; stderr?: unknown };
  return { killed: Boolean(killed), said: String(stderr ?? '') };
};

/**
 * Brings the request's head into the repository with the person's own Git sign-in. No branch is made.
 * `commit` is what the host says the head is, so a fetch of someone else's cannot take its place.
 */
export async function fetchHead(folder: string, provider: GitProvider, number: number, commit: string, signal: AbortSignal) {
  try {
    await write(folder, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', 'origin', provider.headRef(number)], signal, networkMs);
  } catch (error) {
    signal.throwIfAborted();
    const { killed, said } = failure(error);
    throw told(/couldn't find remote ref/i.test(said) ? provider.gone
      : /permission denied|could not read from remote|authentication failed|could not read username/i.test(said)
        ? 'git could not sign in to the remote. Check that git fetch works in this project.'
        : killed ? 'git fetch took too long.' : 'The change could not be fetched. Check that git fetch works in this project.');
  }
  await read(folder, ['cat-file', '-e', `${commit}^{commit}`], signal).catch(() => {
    signal.throwIfAborted();
    throw told('The request changed while it was fetched. Refresh and review again.');
  });
}

/** The branches `origin` had at the last fetch, the ones changed last first. */
export async function remoteBranches(folder: string, signal: AbortSignal) {
  const refs = await read(folder, ['for-each-ref', '--sort=-committerdate', '--format=%(refname:lstrip=3)', 'refs/remotes/origin'], signal);
  return refs.split('\n').filter((name) => name && name !== 'HEAD' && name.length <= 256);
}

/** What the branch adds to the target, and how much of it `origin` does not have. */
export async function commits(folder: string, branch: string, target: string, signal: AbortSignal) {
  // What was fetched before will do when this cannot run.
  // The refspec is named so that a clone of one branch gets the tracking ref too.
  await write(folder, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', 'origin', `+refs/heads/${target}:refs/remotes/origin/${target}`], signal, networkMs)
    .catch(() => signal.throwIfAborted());
  const head = `refs/heads/${branch}`;
  const count = async (from: string) => Number(await read(folder, ['rev-list', '--count', `${from}..${head}`], signal));
  const beyond = await count(`refs/remotes/origin/${target}`);
  // %x00 parts the subject from the body.
  const [title = '', body = ''] = (await read(folder, ['log', '-1', '--no-show-signature', '--format=%s%x00%b', head], signal)).split('\0');
  return { newest: { title, body: body.trim() }, count: beyond, unpushed: await count(`refs/remotes/origin/${branch}`).catch(() => beyond) };
}

/** Pushes the branch under its own name, never by force. The person's own hooks run. */
export async function pushBranch(folder: string, branch: string, signal: AbortSignal) {
  try {
    await write(folder, ['push', '--quiet', '--no-follow-tags', '--no-recurse-submodules', 'origin', `refs/heads/${branch}:refs/heads/${branch}`], signal, networkMs);
  } catch (error) {
    throw told(failure(error).killed || signal.aborted ? 'git push took too long. Check the branch before trying again.' : 'git push was refused. Your text is kept.');
  }
}

/** The commit messages and diff the branch adds to the target. A diff program the repository names does not run. */
export async function changeText(folder: string, branch: string, target: string, signal: AbortSignal) {
  const from = `refs/remotes/origin/${target}`;
  const head = `refs/heads/${branch}`;
  const text = async (args: string[]) => (await git(folder, args, signal, 32 * 1024 * 1024)).toString('utf8').trim();
  return {
    log: await text(['log', '--no-show-signature', '--format=%s%n%n%b', `${from}..${head}`]),
    diff: await text(['diff', '--no-ext-diff', '--no-textconv', `${from}...${head}`]),
  };
}

/** How many commits a branch has beyond the target, as of the last fetch. Unknown when that was never fetched. */
export async function ahead(folder: string, branch: string, target: string, signal: AbortSignal) {
  const count = await read(folder, ['rev-list', '--count', `refs/remotes/origin/${target}..refs/heads/${branch}`], signal).then(Number).catch(() => NaN);
  return Number.isSafeInteger(count) ? count : undefined;
}
