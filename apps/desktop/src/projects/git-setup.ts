/** What Settings says of this computer's Git: which one runs, and who it commits as. Read only. */
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { GitSetup } from '@yokai/workbench-contract';
import { gitEnvironment } from './git-environment';
import { write } from './workspace-git';

const readMs = 10_000;

async function findGit() {
  for (const folder of (gitEnvironment().PATH ?? '').split(path.delimiter).filter((entry) => path.isAbsolute(entry))) {
    const filename = path.join(folder, 'git');
    if (await access(filename, constants.X_OK).then(() => true, () => false)) return filename;
  }
  return undefined;
}

/** Read from the home folder, so no project's own settings are taken for the person's. */
export async function readGitSetup(signal: AbortSignal, home = homedir()): Promise<GitSetup> {
  const ask = (args: string[]) => write(home, args, signal, readMs).catch(() => { signal.throwIfAborted(); return ''; });
  const filename = await findGit();
  // The one macOS comes with only answers once the developer tools are installed.
  const version = filename && /^git version (\S+)/.exec(await ask(['--version']))?.[1];
  if (!filename || !version) return {};
  const [name, email] = await Promise.all(['user.name', 'user.email'].map(async (key) => (await ask(['config', '--get', key])).slice(0, 256)));
  return { git: { version: version.slice(0, 80), path: filename }, ...(name && { name }), ...(email && { email }) };
}
