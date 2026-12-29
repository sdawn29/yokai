import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { actionSchemas } from '@yokai/workbench-contract';
import type { Machines } from '../src/service/remote/machines';
import { SshSetup } from '../src/service/remote/ssh-setup';

const exists = (file: string) => access(file).then(() => true, () => false);

/** An `ssh` that runs the copy for real under another home, and plays the rest of the other Mac. */
async function otherMac(context: TestContext, failure?: string) {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-ssh-'));
  const bin = path.join(folder, 'bin');
  const home = path.join(folder, 'home');
  const source = path.join(folder, 'source');
  const before = process.env.PATH;
  context.after(() => { process.env.PATH = before; return rm(folder, { recursive: true, force: true }); });
  await mkdir(bin);
  await mkdir(home);
  execFileSync('git', ['init', '--quiet', source]);
  await writeFile(path.join(source, '.gitignore'), '.env\n');
  await writeFile(path.join(source, 'package.json'), '{}\n');
  await writeFile(path.join(source, '.env'), 'SECRET=1\n');
  await writeFile(path.join(bin, 'ssh'), `#!/bin/sh
for last; do :; done
echo "$@" >> '${folder}/asked'
${failure ? `echo '${failure}' >&2; exit 255` : ''}
case "$last" in
  *yokai-check*) echo 'welcome to the shell'; echo 'yokai-check Darwin v24.14.1 12.9.1' ;;
  *"tar -xzf"*) HOME='${home}' exec /bin/sh -c "$last" ;;
  *"pair --json"*)
    echo '{"link":"https://mac-mini.local:47821/pair#code=c&cert=f"}'
    echo '{"ask":"MacBook, Yokai"}'
    read answer; echo "$answer" > '${folder}/answer'
    echo '{"paired":true}' ;;
esac
`);
  await chmod(path.join(bin, 'ssh'), 0o700);
  process.env.PATH = `${bin}:${before}`;
  const paired: unknown[] = [];
  const machines = { pair: async (...args: unknown[]) => { paired.push(args); }, cancel: () => {} } as unknown as Machines;
  const setup = new SshSetup(machines, source);
  const settled = async () => {
    for (let waited = 0; setup.status() && !setup.status()!.error; waited += 20) {
      assert.ok(waited < 20_000, `Still at ${setup.status()?.step}`);
      await delay(20);
    }
    return setup.status();
  };
  return { folder, copy: path.join(home, '.yokai', 'app'), setup, settled, paired };
}

test('setting up over SSH copies what Git keeps, builds, starts and pairs', async (context) => {
  const { folder, copy, setup, settled, paired } = await otherMac(context);
  // What a setup before this one left: its packages stay, its files do not.
  await mkdir(path.join(copy, 'node_modules'), { recursive: true });
  await writeFile(path.join(copy, 'node_modules', 'kept'), '');
  await writeFile(path.join(copy, 'stale.ts'), '');
  setup.start('me@mac-mini', 'studio');
  assert.equal(await settled(), undefined);

  assert.equal(await readFile(path.join(copy, 'package.json'), 'utf8'), '{}\n');
  assert.equal(await exists(path.join(copy, '.env')), false);
  assert.equal(await exists(path.join(copy, 'stale.ts')), false);
  assert.equal(await exists(path.join(copy, 'node_modules', 'kept')), true);
  assert.deepEqual(paired, [['https://mac-mini.local:47821/pair#code=c&cert=f', 'studio']]);
  assert.equal(await readFile(path.join(folder, 'answer'), 'utf8'), 'allow\n');
  const asked = (await readFile(path.join(folder, 'asked'), 'utf8')).trim().split('\n');
  assert.equal(asked.length, 5);
  for (const line of asked) assert.match(line, /^-o BatchMode=yes .* -- me@mac-mini /);
  assert.match(asked[2]!, /pnpm install --frozen-lockfile && pnpm build/);
});

test('a packaged copy has nothing to send, and says so before it connects', async (context) => {
  const { folder, setup, settled } = await otherMac(context);
  await rm(path.join(folder, 'source', '.git'), { recursive: true });
  setup.start('me@mac-mini');
  assert.match((await settled())?.error ?? '', /Git checkout.*yokai pair/);
  assert.equal(await exists(path.join(folder, 'asked')), false);
});

test('an unknown host key stops the setup and says what to do', async (context) => {
  const { setup, settled, paired } = await otherMac(context, 'Host key verification failed.');
  setup.start('mac-mini');
  const status = await settled();
  assert.equal(status?.step, 'connect');
  assert.match(status?.error ?? '', /Run ssh mac-mini in Terminal once/);
  assert.match(status?.detail ?? '', /Host key verification failed/);
  assert.deepEqual(paired, []);
});

test('an address SSH would read as an option is refused', () => {
  const { args } = actionSchemas.setUpMachine;
  for (const host of ['-oProxyCommand=x', 'me@-x', 'a b', 'host;rm', '$(x)']) assert.equal(args.safeParse({ host }).success, false, host);
  for (const host of ['mac-mini', 'me@mac-mini.local', 'user.name@192.168.1.4']) assert.equal(args.safeParse({ host }).success, true, host);
});
