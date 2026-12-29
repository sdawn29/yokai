/**
 * Puts Yokai on another Mac over SSH and pairs with it: copies this checkout, builds it there, starts it in the
 * background and takes its pairing link from the same connection. SSH is the person's own, with their keys and
 * known hosts. It never asks for a password or accepts a new host key.
 */
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { buffer } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { YokaiError } from '@yokai/workbench-contract';
import type { MachineSetup, MachineSetupStep } from '@yokai/workbench-contract';
import type { Machines } from './machines';

/** Where the copy goes, under the other Mac's home. */
const folder = '.yokai/app';
const sshOptions = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=15'];
const nodeNeeded = [24, 14, 1];
const stepMs: Record<MachineSetupStep, number> = { connect: 60_000, copy: 600_000, build: 1_200_000, start: 120_000, pair: 180_000 };
const detailChars = 2_000;

/** Run by the other Mac's login shell, so that its Node, pnpm and agents are on the PATH. No script holds a single quote. */
const inShell = (script: string) => `/bin/zsh -lic '${script}'`;
const scripts = {
  check: inShell('echo "yokai-check $(uname -s) $(node -v 2>/dev/null || echo -) $(pnpm -v 2>/dev/null || echo -)"'),
  // Emptied of everything but installed packages, and only once it is certain where this is.
  copy: `mkdir -p "$HOME/${folder}" && cd "$HOME/${folder}" && find . -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} + && tar -xzf -`,
  build: inShell(`cd "$HOME/${folder}" && pnpm install --frozen-lockfile && pnpm build && pnpm --filter @yokai/desktop exec install-electron`),
  start: inShell(`cd "$HOME/${folder}" && pnpm yokai install`),
  pair: inShell(`cd "$HOME/${folder}" && exec node apps/desktop/dist/compiled/src/cli/yokai.js pair --json`),
};

const atLeast = (version: string) => {
  const parts = version.replace(/^v/, '').split('.').map(Number);
  const short = nodeNeeded.findIndex((needed, index) => parts[index] !== needed);
  return short < 0 || (parts[short] ?? 0) > nodeNeeded[short]!;
};

export class SshSetup {
  #current?: MachineSetup & { stop: AbortController };

  constructor(private readonly machines: Machines, private readonly source: string) {}

  status(): MachineSetup | undefined {
    if (!this.#current) return undefined;
    const { host, step, error, detail } = this.#current;
    return { host, step, ...(error && { error }), ...(detail && { detail }) };
  }

  /** Starts in the background; `status` says how far it is. */
  start(host: string, name?: string) {
    this.cancel();
    const current = { host, step: 'connect' as MachineSetupStep, stop: new AbortController() };
    this.#current = current;
    void this.#run(current, name).then(
      () => { if (this.#current === current) this.#current = undefined; },
      (error: unknown) => {
        if (this.#current !== current) return;
        const known = error instanceof SetupError || error instanceof YokaiError;
        this.#current = { ...current, error: known ? error.message : 'The setup did not finish.', ...(error instanceof SetupError && error.detail && { detail: error.detail }) };
      });
  }

  cancel() {
    this.#current?.stop.abort();
    this.#current = undefined;
  }

  #ssh(host: string, command: string, signal: AbortSignal) {
    const child = spawn('ssh', [...sshOptions, '--', host, command], { stdio: 'pipe', signal });
    let said = '';
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { said = (said + chunk).slice(-detailChars); });
    child.stdin.on('error', () => {});
    const ended = new Promise<void>((resolve, reject) => {
      child.on('error', (error) => reject(signal.aborted ? error : new SetupError('SSH could not be started.')));
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new SetupError(failure(host, said), said.trim()));
      });
    });
    // Read by whoever waits for it.
    ended.catch(() => {});
    return { child, ended, said: () => said.trim() };
  }

  async #run(current: { host: string; step: MachineSetupStep; stop: AbortController }, name?: string) {
    const { host, stop } = current;
    const step = (next: MachineSetupStep) => {
      stop.signal.throwIfAborted();
      current.step = next;
      if (this.#current?.stop === stop) this.#current.step = next;
      return AbortSignal.any([stop.signal, AbortSignal.timeout(stepMs[next])]);
    };
    // The build's own words are on its output, so both are kept for when it fails.
    const run = async (command: string, signal: AbortSignal, input?: (child: ChildProcess) => Promise<void>) => {
      const { child, ended, said } = this.#ssh(host, command, signal);
      let output = '';
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => { output = (output + chunk).slice(-detailChars); });
      if (input) await input(child).catch(() => {});
      else child.stdin.end();
      await ended.catch((error: unknown) => {
        if (error instanceof SetupError) error.detail = [output.trim(), said()].filter(Boolean).join('\n').slice(-detailChars);
        throw error;
      });
      return output;
    };

    if (!await access(path.join(this.source, '.git')).then(() => true, () => false)) {
      throw new SetupError(`Setting up over SSH needs Yokai to run from its Git checkout. Install Yokai on ${host}, run yokai pair there and paste its link.`);
    }
    const check = /yokai-check (\S+) (\S+) (\S+)/.exec(await run(scripts.check, step('connect')));
    if (!check) throw new SetupError(`${host} did not answer as expected.`);
    const [, system, node, pnpm] = check;
    if (system !== 'Darwin') throw new SetupError(`${host} is not a Mac.`);
    if (!atLeast(node!)) throw new SetupError(`Install Node.js ${nodeNeeded.join('.')} or newer on ${host}.`);
    if (pnpm === '-') throw new SetupError(`Install pnpm on ${host}.`);

    const copying = step('copy');
    const files = await sourceFiles(this.source, copying);
    await run(scripts.copy, copying, async (child) => {
      const tar = spawn('/usr/bin/tar', ['-czf', '-', '-C', this.source, '--null', '-T', '-'], {
        stdio: ['pipe', 'pipe', 'ignore'], signal: copying, env: { ...process.env, COPYFILE_DISABLE: '1' },
      });
      tar.on('error', () => {});
      tar.stdin!.end(files);
      await pipeline(tar.stdout!, child.stdin!);
    });
    await run(scripts.build, step('build'));
    await run(scripts.start, step('start'));

    const pairing = step('pair');
    const { child, ended } = this.#ssh(host, scripts.pair, pairing);
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    // A login shell may print of its own accord, so only the lines that are ours count.
    const next = async (key: 'link' | 'ask' | 'paired') => {
      for (let line = await lines.next(); !line.done; line = await lines.next()) {
        const value = parse(line.value)?.[key];
        if (value !== undefined) return value;
      }
      await ended;
      throw new SetupError(`${host} stopped before pairing.`);
    };
    try {
      const link = await next('link');
      // The code is claimed before the other Mac is told to allow, so what it allows is this Mac.
      await this.machines.pair(String(link), name);
      await next('ask');
      child.stdin.write('allow\n');
      if (await next('paired') !== true) throw new SetupError(`${host} did not pair.`);
      await ended;
    } catch (error) {
      this.machines.cancel();
      throw error;
    } finally {
      child.kill();
    }
  }
}

class SetupError extends Error {
  constructor(message: string, public detail?: string) {
    super(message);
  }
}

function parse(line: string) {
  try {
    const value: unknown = JSON.parse(line);
    return value && typeof value === 'object' ? value as Partial<Record<'link' | 'ask' | 'paired', unknown>> : undefined;
  } catch {
    return undefined;
  }
}

/** What went wrong, in the words that say what to do about it. */
function failure(host: string, said: string) {
  if (/host key verification failed/i.test(said)) return `This Mac does not know ${host} yet. Run ssh ${host} in Terminal once and check the key, then try again.`;
  if (/permission denied \(|too many authentication/i.test(said)) return `${host} did not accept a key. Set up SSH key sign-in to it, then try again.`;
  if (/could not resolve|timed out|no route|connection refused/i.test(said)) return `${host} could not be reached. Turn on Remote Login there and check the address.`;
  return `A step failed on ${host}.`;
}

/** This checkout's files, without what Git ignores: no packages, builds or `.env`. */
async function sourceFiles(source: string, signal: AbortSignal) {
  const git = spawn('git', ['-C', source, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { stdio: ['ignore', 'pipe', 'ignore'], signal });
  const code = new Promise<number | null>((resolve, reject) => { git.on('error', reject); git.on('close', resolve); });
  const listed = (await buffer(git.stdout)).toString('utf8').split('\0').filter(Boolean);
  if (await code !== 0 || !listed.length) throw new SetupError('Setting up over SSH needs Yokai to run from its Git checkout.');
  // A file deleted but not yet committed is still listed.
  const present = await Promise.all(listed.map((file) => access(path.join(source, file)).then(() => file, () => undefined)));
  return present.filter(Boolean).map((file) => file + '\0').join('');
}
