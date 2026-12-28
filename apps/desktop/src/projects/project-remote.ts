/** A project's repository as another Mac can find it: by its origin, never by its folder. */
import { execFile } from 'node:child_process';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';
import { gitEnvironment } from './git-environment';

const run = promisify(execFile);
const cloneTimeout = 600_000;

const git = async (args: string[], timeout = 10_000) =>
  (await run('git', args, { timeout, maxBuffer: 1024 * 1024, env: gitEnvironment() })).stdout.trim();

/** The origin of a folder's repository, without any password or token written into it. */
export async function originUrl(folder: string) {
  const url = await git(['-C', folder, 'remote', 'get-url', 'origin']).catch(() => '');
  if (!/^https?:/i.test(url) || !URL.canParse(url)) return url || undefined;
  const clean = new URL(url);
  clean.username = clean.password = '';
  return clean.href;
}

/** One repository however its address is spelled: `git@host:a/b.git` is `https://host/a/b`. */
export function repositoryKey(url: string) {
  const scp = /^(?:[\w.-]+@)?([\w.-]+):(?!\/\/)(.+)$/.exec(url);
  const parsed = !scp && URL.canParse(url) ? new URL(url) : undefined;
  const [host, name] = scp ? [scp[1]!, scp[2]!] : parsed ? [parsed.host, parsed.pathname] : ['', url];
  return `${host.toLowerCase()}/${name.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')}`;
}

export function repositoryName(url: string) {
  const name = repositoryKey(url).split('/').pop()!.replace(/[^\w.-]/g, '-').replace(/^[.-]+/, '');
  return name.slice(0, 64) || 'repository';
}

/** Clones into a new folder under `parent`, with this Mac's own Git sign-in. */
export async function cloneRepository(url: string, parent: string) {
  const folder = path.join(parent, repositoryName(url));
  if (await access(folder).then(() => true, () => false)) throw new YokaiError('INVALID_INPUT', `${folder} is already there.`);
  await mkdir(parent, { recursive: true });
  try {
    // `ext` addresses run commands.
    await git(['-c', 'protocol.ext.allow=never', 'clone', '--', url, folder], cloneTimeout);
  } catch (error) {
    const said = String((error as { stderr?: string }).stderr ?? '').split('\n').find((line) => /^(fatal|error|git@|remote:)|denied/i.test(line.trim()));
    throw new YokaiError('INTERNAL', `Git could not clone it. ${said?.trim().slice(0, 300) ?? ''}`.trim());
  }
  return folder;
}
