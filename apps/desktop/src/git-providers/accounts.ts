/** Who is signed in to each host, as its own tool answers. */
import type { GitAccount } from '@yokai/workbench-contract';
import { github } from './github';
import { gitlab } from './gitlab';
import { ProviderProblem } from './provider';
import type { GitProvider } from './provider';

async function account(provider: GitProvider, host: string, signal: AbortSignal): Promise<GitAccount> {
  const at = { host, path: '', provider };
  try {
    await provider.ready(at, signal);
    return { state: 'signed-in', account: `${await provider.me(at, signal)} on ${host}`.slice(0, 256) };
  } catch (error) {
    signal.throwIfAborted();
    const problem = error instanceof ProviderProblem ? error.problem : undefined;
    return { state: problem === 'no-tool' ? 'missing' : problem === 'signin' ? 'signed-out' : 'unreachable' };
  }
}

export async function readAccounts(signal: AbortSignal) {
  const [one, two] = await Promise.all([account(github, 'github.com', signal), account(gitlab, 'gitlab.com', signal)]);
  return { github: one, gitlab: two };
}
