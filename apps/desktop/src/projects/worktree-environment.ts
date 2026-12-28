/** What a project gives each new worktree: the ignored files it asked for, then its setup script. */
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, mkdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';
import type { ProjectEnvironment } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import { within } from './workspace-git';
import { worktreeRoots } from './worktree';
import type { Worktree } from './worktree';

const setupMs = 15 * 60_000;
/** How long output may still arrive after the script ended. What it left running would hold the pipe open. */
const drainMs = 500;
const outputLimit = 16_384;

/** Copies a file to the same place in the checkout. One that is missing is skipped, and one the checkout has is kept. */
async function copyInto(from: string, to: string, file: string, { source, checkout }: Worktree) {
  const original = await realpath(path.join(from, file)).catch(() => undefined);
  if (!original) return;
  // A link in the repository could otherwise bring in, or write to, a file elsewhere on this Mac.
  if (!within(source, original)) throw new YokaiError('FORBIDDEN', `${file} was not copied, as it links to a file outside the project.`);
  if (!(await stat(original)).isFile()) throw new YokaiError('INVALID_INPUT', `${file} is not a file. List the files to copy one by one.`);
  const target = path.join(to, file);
  let parent = path.dirname(target);
  let existing: string | undefined;
  while (!(existing = await realpath(parent).catch(() => undefined))) parent = path.dirname(parent);
  if (!within(checkout, existing)) throw new YokaiError('FORBIDDEN', `${file} was not copied, as its folder is outside the worktree.`);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(original, target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE).catch((error: { code?: unknown }) => {
    if (error.code !== 'EEXIST') throw new YokaiError('INTERNAL', `${file} could not be copied to the worktree.`);
  });
}

/** Runs the script in a process group of its own, which ends as a whole when it is cancelled or takes too long. */
export function runSetup(script: string, cwd: string, env: Record<string, string>, signal: AbortSignal, ms = setupMs) {
  const timeout = AbortSignal.timeout(ms);
  const stop = AbortSignal.any([signal, timeout]);
  return new Promise<void>((resolve, reject) => {
    if (stop.aborted) return reject(new YokaiError('CANCELLED', 'The setup was cancelled.'));
    const [file, ...args] = process.platform === 'win32' ? ['powershell.exe', '-Command', script] : ['/bin/sh', '-ec', script];
    // Nothing can answer it, and its output is only read when it fails.
    const child = spawn(file!, args, { cwd, env: { ...env, TERM: 'dumb' }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    let kill: NodeJS.Timeout | undefined;
    let drain: NodeJS.Timeout | undefined;
    const end = (how: NodeJS.Signals) => {
      try {
        if (child.pid) process.kill(-child.pid, how);
      } catch { /* The process group has already exited. */ }
    };
    const abort = () => {
      end('SIGTERM');
      kill = setTimeout(() => end('SIGKILL'), acpLimits.killGraceMs);
    };
    stop.addEventListener('abort', abort, { once: true });
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', (text: string) => { output = (output + text).slice(-outputLimit); });
    }
    child.once('error', () => {
      stop.removeEventListener('abort', abort);
      reject(new YokaiError('INTERNAL', 'The setup script could not be started.'));
    });
    child.once('exit', () => { drain = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); }, drainMs); });
    child.once('close', (code) => {
      clearTimeout(drain);
      stop.removeEventListener('abort', abort);
      if (stop.aborted) {
        // The script itself is gone. What it started may have ignored the first signal.
        clearTimeout(kill);
        end('SIGKILL');
        return reject(signal.aborted ? new YokaiError('CANCELLED', 'The setup was cancelled.')
          : new YokaiError('TIMEOUT', `The setup script did not finish in ${Math.ceil(ms / 60_000)} minutes.`));
      }
      if (code === 0) return resolve();
      const said = stripVTControlCharacters(output).split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean).slice(-3).join(' ').slice(-400);
      reject(new YokaiError('INTERNAL', `The setup script failed${code === null ? '' : ` with exit code ${code}`}${said ? `: ${said}` : '.'}`));
    });
  });
}

/** The script runs once, in the primary folder, or in the first one with a checkout when that is worked in where it is. */
export async function prepareWorktrees({ files = [], setup }: ProjectEnvironment, roots: readonly string[], worktrees: readonly Worktree[],
  env: Record<string, string>, signal: AbortSignal) {
  const moved = worktreeRoots(roots, worktrees);
  const copies = moved.flatMap((to, index) => to === roots[index] ? [] : [{ from: roots[index]!, to }]);
  for (const { from, to } of copies) {
    const worktree = worktrees.filter(({ checkout }) => within(checkout, to)).sort((a, b) => b.checkout.length - a.checkout.length)[0]!;
    for (const file of files) {
      signal.throwIfAborted();
      await copyInto(from, to, file, worktree);
    }
  }
  const folder = copies[0]?.to;
  if (setup && folder) await runSetup(setup, folder, env, signal);
}
