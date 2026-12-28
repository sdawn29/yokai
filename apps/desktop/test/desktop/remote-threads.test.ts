import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { access, chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { launchWorkbench, memoryKeychain } from './workbench';

const url = 'https://example.invalid/acme/site.git';
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' });

test('a project is cloned to a paired Mac, and a thread runs there and moves both ways', { timeout: 120_000 }, async (context) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-two-macs-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const source = path.join(folder, 'site');
  git('init', '--quiet', '-b', 'main', source);
  await writeFile(path.join(source, 'a.txt'), 'a\n');
  git('-C', source, 'add', '.');
  git('-C', source, 'commit', '--quiet', '-m', 'first');
  git('-C', source, 'remote', 'add', 'origin', url);

  // The other Mac: a second Yokai with a home of its own, listening on loopback only.
  Object.assign(process.env, { YOKAI_REMOTE_PORT: '0', YOKAI_REMOTE_BIND: '127.0.0.1' });
  const other = await launchWorkbench(context, false, true, {
    settingsMode: true,
    terminal: true,
    // Its Git reaches the made-up address in the local repository, so nothing goes on the network.
    prepareProfile: async (profile) => {
      await mkdir(path.join(profile, 'tools'), { recursive: true });
      await writeFile(path.join(profile, 'tools', 'git'), `#!/bin/sh
for last; do :; done
for a; do if [ "$a" = clone ]; then /usr/bin/git clone -q '${source}' "$last" && exec /usr/bin/git -C "$last" remote set-url origin '${url}'; exit 1; fi; done
exec /usr/bin/git "$@"
`);
      await chmod(path.join(profile, 'tools', 'git'), 0o700);
    },
  });
  delete process.env.YOKAI_REMOTE_PORT;
  delete process.env.YOKAI_REMOTE_BIND;
  // The other Mac's own window turns remote access on and allows this one.
  const answer = (name: string) => other.application.on('window', (page) => {
    void page.getByRole('button', { name, exact: true }).click().catch(() => {});
  });
  answer('Turn on');
  answer('Allow');
  type Api = { yokai: { setRemoteAccess(args: object): Promise<unknown>; startPairing(): Promise<{ value: { machineLink: string } }> } };
  await other.page.evaluate(() => (window as unknown as Api).yokai.setRemoteAccess({ enabled: true }));
  const link = await other.page.evaluate(async () => (await (window as unknown as Api).yokai.startPairing()).value.machineLink);

  // With a home of its own too, so a moved thread's worktree stays out of the real one.
  const { application, page, profile, relaunch } = await launchWorkbench(context, false, true, { service: memoryKeychain(path.join(folder, 'stub-used')), askTrust: false, terminal: true });
  const shot = async (name: string) => {
    if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, name + '.png') });
  };
  await application.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] });
  }, source);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('site');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'site', level: 1 }).waitFor();

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Devices' }).click();
  await button('Add machine').click();
  await page.getByRole('textbox', { name: 'Pairing link' }).fill(link.replace(/\/\/[^:]+:/, '//127.0.0.1:'));
  await page.getByRole('textbox', { name: 'Name' }).fill('mac-mini');
  await button('Pair').click();
  await page.getByText('Connected', { exact: true }).waitFor({ timeout: 15_000 });
  // The token went to the stand-in, never the real Keychain.
  await access(path.join(folder, 'stub-used'));
  await page.getByText('Back to app', { exact: true }).click();

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await button('Run in: Local').click();
  await page.getByRole('option', { name: 'mac-mini' }).click();
  await button('Run in: mac-mini').waitFor();
  await page.getByText('site is not on mac-mini yet.').waitFor({ timeout: 15_000 });
  await shot('remote-1-missing');
  await button('Clone to mac-mini').click();
  const dialog = page.getByRole('dialog', { name: 'Clone to mac-mini' });
  await dialog.getByText(url).waitFor();
  await shot('remote-2-clone');
  await dialog.getByRole('button', { name: 'Clone', exact: true }).click();
  await page.getByText('site is not on mac-mini yet.').waitFor({ state: 'hidden', timeout: 20_000 });
  await button('Model').getByText('Standard', { exact: true }).waitFor({ timeout: 15_000 });
  await page.getByRole('textbox', { name: 'Message' }).fill('hello');
  await shot('remote-3-ready');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Codex turn 1\./).waitFor({ timeout: 20_000 });
  await page.getByRole('img', { name: 'On mac-mini' }).waitFor();
  await shot('remote-4-thread');
  await page.getByRole('textbox', { name: 'Message' }).fill('again');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  await log.getByText(/Codex turn 2\./).waitFor({ timeout: 20_000 });

  // Work the agent left uncommitted over there comes back with the thread.
  const clone = path.join(other.profile, 'Developer', 'site');
  await writeFile(path.join(clone, 'a.txt'), 'changed\n');
  await writeFile(path.join(clone, 'notes.txt'), 'new\n');

  // Its changes and files are read from over there.
  if (await button('Expand right sidebar').isVisible()) await button('Expand right sidebar').click();
  const pane = page.locator('#home-utility');
  await pane.getByRole('button', { name: /^Changes/ }).click();
  await pane.getByRole('tab', { name: 'Changes', exact: true, selected: true }).waitFor();
  await pane.getByRole('region', { name: /^Changes to .*a\.txt$/ }).getByText('changed', { exact: true }).waitFor({ timeout: 15_000 });
  await shot('remote-4b-changes');
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: /^Files/ }).click();
  await pane.getByRole('tree', { name: 'Workspace file tree' }).getByRole('treeitem', { name: 'site', exact: true }).click({ timeout: 15_000 });
  await pane.getByRole('tree', { name: 'Workspace file tree' }).getByRole('treeitem', { name: 'notes.txt' }).click({ timeout: 15_000 });
  await pane.getByText('new', { exact: true }).waitFor({ timeout: 15_000 });
  await shot('remote-4c-files');
  assert.equal(await pane.getByRole('button', { name: /^Open in/ }).count(), 0);

  // Its terminal is a shell over there, and what is typed arrives in order.
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: /^Terminal/ }).click();
  const screen = pane.locator('.xterm-rows');
  await pane.getByRole('region', { name: 'Terminal' }).locator('textarea').focus();
  await page.keyboard.type('echo shell-$((40+2)) && cat notes.txt && pwd > where.txt');
  await page.keyboard.press('Enter');
  await screen.filter({ hasText: 'shell-42' }).filter({ hasText: 'new' }).waitFor({ timeout: 15_000 });
  await shot('remote-4d-terminal');
  const where = await readFile(path.join(clone, 'where.txt'), 'utf8');
  assert.match(where, /Developer\/site\n$/);
  await rm(path.join(clone, 'where.txt'));

  // A fork is made over there too, and shares its files.
  await log.getByRole('button', { name: 'Fork conversation' }).first().press('Enter');
  await page.getByRole('heading', { name: /^Fork · / }).waitFor({ timeout: 20_000 });
  await page.getByRole('img', { name: 'On mac-mini' }).nth(1).waitFor();
  await shot('remote-4e-fork');
  await button('Thread actions').click();
  await page.getByRole('menuitem', { name: 'Delete thread' }).click();
  await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('heading', { name: /^Fork · / }).waitFor({ state: 'hidden', timeout: 20_000 });
  await page.getByRole('link', { name: /^hello/ }).click();
  await page.getByRole('button', { name: /^Where it runs: On mac-mini/ }).click();
  await page.getByRole('option', { name: 'Continue on Local' }).click();
  const move = page.getByRole('dialog', { name: 'Continue on Local' });
  await move.getByText(/including 2 uncommitted files/).waitFor({ timeout: 15_000 });
  await shot('remote-5-move');
  await move.getByRole('button', { name: 'Continue', exact: true }).click();
  await move.waitFor({ state: 'hidden', timeout: 30_000 });
  await page.getByText('Moved', { exact: true }).waitFor();
  const moved = async (home: string) => {
    const base = path.join(home, '.yokai', 'worktrees', 'site');
    const [checkout] = await readdir(base);
    const found = path.join(base, checkout!);
    assert.equal(await readFile(path.join(found, 'a.txt'), 'utf8'), 'changed\n');
    assert.equal(await readFile(path.join(found, 'notes.txt'), 'utf8'), 'new\n');
    assert.equal(execFileSync('git', ['-C', found, 'status', '--porcelain'], { encoding: 'utf8' }), ' M a.txt\n?? notes.txt\n');
  };
  await moved(profile);
  // The person's own checkout and refs are as they were.
  assert.equal(execFileSync('git', ['-C', source, 'status', '--porcelain'], { encoding: 'utf8' }), '');
  assert.equal(execFileSync('git', ['-C', clone, 'for-each-ref', 'refs/yokai'], { encoding: 'utf8' }), '');
  await shot('remote-6-local');
  await page.getByRole('textbox', { name: 'Message' }).fill('carry on');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  await assert.doesNotReject(log.getByText(/Codex turn 1\./).nth(1).waitFor({ timeout: 20_000 }));

  // And back again, from the thread's menu.
  await button('Thread actions').click();
  await page.getByRole('menuitem', { name: 'Continue on mac-mini' }).click();
  const back = page.getByRole('dialog', { name: 'Continue on mac-mini' });
  await back.getByRole('button', { name: 'Continue', exact: true }).click();
  await back.waitFor({ state: 'hidden', timeout: 30_000 });
  await page.getByRole('button', { name: /^Where it runs: On mac-mini/ }).waitFor();
  await moved(other.profile);
  await shot('remote-7-back');

  // The other Mac goes away: the thread stays, and says so.
  await other.application.close();
  await page.getByText('Reconnecting to mac-mini. The agent there keeps working.').waitFor({ timeout: 15_000 });
  await shot('remote-8-reconnecting');
  await page.getByText('mac-mini is offline. Wake it, or choose another machine.').waitFor({ timeout: 60_000 });
  await shot('remote-9-offline');

  // Quit and started again with that Mac still away, its threads are still listed, without what was said.
  const saved = await readFile(path.join(profile, 'machine-threads.json'), 'utf8');
  assert.match(saved, /"title":"hello"/);
  assert.doesNotMatch(saved, /Codex turn|"turns"/);
  const again = await relaunch();
  const rows = again.getByRole('group', { name: 'site', exact: true }).getByRole('link', { name: /^hello/ });
  await again.getByText('Offline', { exact: true }).waitFor({ timeout: 60_000 });
  assert.equal(await rows.count(), 3);
  await rows.filter({ hasText: 'Offline' }).click();
  await again.getByText('This conversation is on mac-mini. It shows here once that Mac can be reached.').waitFor();
  await again.getByText('mac-mini is offline. Wake it, or choose another machine.').waitFor();
  assert.equal(await again.getByText(/is unavailable/).count(), 0);
  if (process.env.YOKAI_SCREENSHOTS) await again.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'remote-10-restarted.png') });
});
