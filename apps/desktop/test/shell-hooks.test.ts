import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { spawn } from 'node-pty';
import { reportingEnv } from '../src/terminal/shell-hooks';

async function home(context: TestContext, files: Record<string, string>) {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-shell-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await writeFile(path.join(folder, name), text);
  }
  return folder;
}

/** Types each line into a real shell once the one before has ended, and gives back what it printed. */
async function session(shell: string, folder: string, lines: string[], env: Record<string, string> = {}) {
  const pty = spawn(shell, ['-l'], { name: 'xterm-256color', cols: 200, rows: 24, cwd: folder,
    env: reportingEnv(shell, { HOME: folder, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8', ...env }, path.join(folder, 'yokai')) });
  let output = '';
  pty.onData((data) => { output += data; });
  const ended = new Promise((resolve) => { pty.onExit(resolve); });
  const prompted = async (count: number) => {
    for (const from = Date.now(); output.split('READY>').length <= count; await new Promise((resolve) => setTimeout(resolve, 10))) {
      assert.ok(Date.now() - from < 10_000, `No prompt ${count} in ${JSON.stringify(output)}`);
    }
  };
  for (const [at, line] of lines.entries()) {
    await prompted(at + 1);
    pty.write(`${line}\r`);
  }
  await prompted(lines.length + 1);
  pty.write('exit\r');
  await ended;
  return { output, reports: output.split('\u001b]6973;').slice(1).map((rest) => rest.slice(0, rest.indexOf('\u0007'))) };
}

const zsh = '/bin/zsh';
test('zsh says what it runs and how that ends, after the person’s own setup', { skip: !existsSync(zsh) }, async (context) => {
  const folder = await home(context, {
    '.zshenv': 'export FROM_ENV=env\n', '.zprofile': 'export FROM_PROFILE=profile\n',
    '.zshrc': 'PROMPT="READY>"\nprecmd() { true }\nFROM_RC=rc\n', '.zlogin': 'FROM_LOGIN=login\n',
  });
  const { output, reports } = await session(zsh, folder, ['echo "$FROM_ENV-$FROM_PROFILE-$FROM_RC-$FROM_LOGIN [$ZDOTDIR$YOKAI_ZDOTDIR]"', 'sh -c "exit 7"', '', 'true | false']);
  assert.ok(output.includes('env-profile-rc-login []'), output);
  assert.deepEqual(reports.slice(1, -1), ['C;echo "$FROM_ENV-$FROM_PROFILE-$FROM_RC-$FROM_LOGIN [$ZDOTDIR$YOKAI_ZDOTDIR]"', 'D;0', 'C;sh -c "exit 7"', 'D;7', 'D;7', 'C;true | false', 'D;1']);
});

test('zsh keeps a folder of its own that the person set, before or in .zshenv', { skip: !existsSync(zsh) }, async (context) => {
  const folder = await home(context, { '.zshenv': 'export ZDOTDIR="$HOME/later"\n', 'given/.zshrc': 'PROMPT="READY>"\nWHO=given\n', 'later/.zshrc': 'PROMPT="READY>"\nWHO=later\n' });
  assert.ok((await session(zsh, folder, ['echo "is-$WHO"'])).output.includes('is-later'));
  const given = await session(zsh, folder, ['echo "is-$WHO-$ZDOTDIR"'], { ZDOTDIR: path.join(folder, 'given') });
  assert.ok(given.output.includes(`is-given-${folder}/given`), given.output);
  assert.equal(given.reports.includes('D;0'), true);
});

const bash = ['/opt/homebrew/bin/bash', '/usr/local/bin/bash', '/bin/bash'].find((file) => existsSync(file));
test('bash runs as it does without the hook, and reports when it is new enough', { skip: !bash }, async (context) => {
  const folder = await home(context, { '.bash_profile': 'PS1="READY>"\nPROMPT_COMMAND="SEEN=\\$?${PROMPT_COMMAND:+;$PROMPT_COMMAND}"\n' });
  const { output, reports } = await session(bash!, folder, ['sh -c "exit 7"', 'echo "code-$?"', 'echo "seen-$SEEN"', 'bash -c \'echo "in-${PROMPT_COMMAND:-none}"\'', 'printf "a\\nb\\n" | wc -l']);
  assert.ok(output.includes('code-7') && output.includes('seen-0'), output);
  assert.ok(!output.includes('No such file'), output);
  const version = execFileSync(bash!, ['-c', 'echo $((BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1]))'], { encoding: 'utf8' });
  if (Number(version) < 404) return assert.deepEqual(reports, []);
  assert.ok(output.includes('in-none'), output);
  assert.deepEqual(reports.slice(1, 5), ['C;sh -c "exit 7"', 'D;7', 'C;echo "code-$?"', 'D;0']);
});

test('another shell is left as it is, and so is one whose hook cannot be written', async (context) => {
  const folder = await home(context, { taken: '' });
  const env = { HOME: '/home' };
  assert.equal(reportingEnv('/usr/bin/fish', env, path.join(folder, 'yokai')), env);
  assert.equal(reportingEnv('/bin/zsh', env, path.join(folder, 'taken')), env);
  assert.deepEqual(reportingEnv('/bin/zsh', { ZDOTDIR: '/mine' }, path.join(folder, 'yokai')), { YOKAI_ZDOTDIR: '/mine', ZDOTDIR: path.join(folder, 'yokai') });
  assert.ok((await readFile(path.join(folder, 'yokai', '.zshenv'), 'utf8')).includes('6973'));
});
