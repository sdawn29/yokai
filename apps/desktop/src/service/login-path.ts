import { spawn } from 'node:child_process';
import path from 'node:path';
import { shellEnv, userShell } from '../terminal/terminals';

/** An app opened from Finder and a launchd service get a bare PATH, without Homebrew, npm or version managers. */
const system = '/usr/bin:/bin';
const mark = '__YOKAI_PATH__';

/** The PATH a terminal would have, with this process's folders after it. A shell that fails leaves this process's own. */
export function loginPath(env: NodeJS.ProcessEnv, timeout = 5000): Promise<string> {
  const own = env.PATH ?? system;
  return new Promise((resolve) => {
    // Interactive, since version managers are often set up in .zshrc. Detached, so it cannot take over a terminal.
    const child = spawn(userShell(process.platform, env).file,
      ['-ilc', `echo ${mark}; /usr/bin/printenv PATH; echo ${mark}`],
      { env: shellEnv(env, process.platform), detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let output = '';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      // What a profile started in the background would otherwise hold the pipe open.
      try { if (child.pid) process.kill(-child.pid, 'SIGKILL'); } catch { /* Already gone. */ }
      child.stdout.destroy();
      const found = output.split(mark + '\n')[1]?.trim() ?? '';
      const folders = [...found.split(path.delimiter), ...own.split(path.delimiter)].filter((folder) => path.isAbsolute(folder));
      resolve([...new Set(folders)].join(path.delimiter) || own);
    };
    const timer = setTimeout(finish, timeout);
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      output = (output + text).slice(-65536);
      if (output.split(mark).length > 2) finish();
    });
    child.on('error', finish).on('close', finish);
  });
}

let shell: NodeJS.ProcessEnv | undefined;
let found: Promise<string> | undefined;

/** Turned on by the backend as it starts, so that tests never run the person's shell profile. */
export function useLoginShell(env: NodeJS.ProcessEnv | undefined) {
  shell = env;
  found = undefined;
}

/** Where local programs are looked for. The shell is asked once, when the first one starts. */
export function programPath() {
  if (!shell || process.platform === 'win32') return Promise.resolve(process.env.PATH ?? system);
  return found ??= loginPath(shell);
}
