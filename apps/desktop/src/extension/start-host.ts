import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { sandboxArguments, sandboxProgram } from './sandbox';
import type { Transport } from './supervisor';

/** Starts the process that runs one extension, in its folder and with only `env`. `execPath` is the program that runs it. */
export function startExtensionHost(root: string, env: Record<string, string>, execPath = process.execPath, sandboxed = false): Transport {
  // Not the parent's flags. A promise nobody awaits is only reported, so it does not end the extension.
  const args = ['--unhandled-rejections=warn', path.join(__dirname, 'entry.js')];
  // A folder that is gone fails below, as a process that never started.
  const [program, before] = sandboxed && existsSync(root) ? [sandboxProgram, sandboxArguments(root, execPath)] : [execPath, []];
  // `sandbox-exec` becomes the program it starts, so the process and its channel are the extension's.
  const child = spawn(program, [...before, ...args], {
    cwd: root,
    // Electron's binary runs as Node only when told to. entry.ts removes the variable again.
    env: process.versions.electron ? { ...env, ELECTRON_RUN_AS_NODE: '1' } : env,
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  const ended = new Promise<void>((resolve) => {
    child.once('exit', () => resolve());
    // Without a process id it never started, and no exit follows.
    child.on('error', () => { if (child.pid === undefined) resolve(); });
  });
  return {
    // The channel can close at any time. The callback takes the failure in place of an 'error' event.
    send: (message) => { if (child.connected) child.send(message, () => {}); },
    // A signal the extension cannot handle.
    kill: () => { child.kill('SIGKILL'); },
    onMessage: (callback) => { child.on('message', callback); },
    onExit: (callback) => { void ended.then(callback); },
  };
}
