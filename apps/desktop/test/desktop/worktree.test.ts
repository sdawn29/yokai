import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { launchWorkbench, sidePane } from './workbench';

test('a thread starts in its own worktree, and deleting it warns about work left there', { timeout: 40_000 }, async (context) => {
  // settingsMode gives the app a home of its own, which is where checkouts are made.
  const { application, page, workspace, profile } = await launchWorkbench(context, false, true, { settingsMode: true });
  const git = (...args: string[]) => execFileSync('git', ['-C', workspace, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  git('init', '--quiet', '-b', 'main');
  await writeFile(path.join(workspace, 'one.txt'), 'one\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Checkouts');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Checkouts', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Branch: main').waitFor();
  await button('Run in: Local').click();
  await page.getByRole('option', { name: 'New worktree' }).click();
  await button('Run in: New worktree').waitFor();
  // It gets a branch of its own.
  assert.equal(await button('Branch: main').count(), 0);
  await page.getByRole('textbox', { name: 'Message' }).fill('hello');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1\./).waitFor();
  // The composer says the worktree's name, which is the task's.
  await page.getByRole('button', { name: 'Where it runs: Worktree hello' }).waitFor();

  const checkouts = path.join(profile, '.yokai', 'worktrees', path.basename(workspace));
  const [id] = await readdir(checkouts);
  await writeFile(path.join(checkouts, id!, 'two.txt'), 'two\n');
  await page.locator('#thread-actions').click();
  await page.getByRole('menuitem', { name: 'Delete thread' }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete thread?' });
  await confirm.getByText('Its worktree has 1 uncommitted file').waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'worktree-delete.png') });
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
  await confirm.waitFor({ state: 'hidden' });
  assert.deepEqual(await readdir(checkouts), [id]);
});

test('a project with several folders shows them in the composer, and a worktree copies every repository', { timeout: 60_000 }, async (context) => {
  const { application, page, workspace, profile } = await launchWorkbench(context, false, true, { settingsMode: true });
  const git = (...args: string[]) => execFileSync('git', ['-C', workspace, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  git('init', '--quiet', '-b', 'main');
  await writeFile(path.join(workspace, 'one.txt'), 'one\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  const notes = path.join(profile, 'design-notes');
  await mkdir(notes);
  const site = path.join(profile, 'site');
  await mkdir(site);
  const inSite = (...args: string[]) => execFileSync('git', ['-C', site, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  inSite('init', '--quiet', '-b', 'main');
  await writeFile(path.join(site, 'index.html'), 'site\n');
  inSite('add', '.');
  inSite('commit', '--quiet', '-m', 'first');
  await application.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
  }, [workspace, notes, site]);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Several');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Several', level: 1 }).waitFor();
  await button('New thread').click();
  const where = page.getByRole('button', { name: /^Where it runs: / });
  await button('Folders: main, 3 folders').click();
  const folders = page.getByRole('listbox', { name: 'Folders' });
  const list = page.getByRole('listbox', { name: 'Where it runs' });
  await folders.getByRole('option', { name: path.basename(workspace) }).getByText('main').waitFor();
  await folders.getByRole('option', { name: 'design-notes' }).getByText('Initialize Git').waitFor();
  assert.equal(await page.getByRole('button', { name: /repositories/ }).count(), 0);
  if (process.env.YOKAI_SCREENSHOTS) {
    // Past the list's own fade.
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'composer-folders.png') });
  }
  // Switching one folder goes back to the list, for the next one.
  await folders.getByRole('option', { name: 'site' }).click();
  await page.getByRole('combobox', { name: 'Find or create a branch' }).fill('redesign');
  await page.getByRole('option', { name: 'redesign' }).click();
  await folders.getByRole('option', { name: 'site' }).getByText('redesign').waitFor();
  await page.keyboard.press('Escape');
  await button('Folders: 3 folders').waitFor();
  await button('Run in: Local').click();
  await page.getByRole('option', { name: 'New worktree' }).click();
  await page.getByText('design-notes has no Git, so it is edited in place.').waitFor();
  await button('Folders: 3 folders').click();
  await folders.getByText('Edited in place').waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'composer-folders-worktree.png') });
  await page.keyboard.press('Escape');

  await page.getByRole('textbox', { name: 'Message' }).fill('Add discount codes');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1\./).waitFor();
  await page.getByRole('button', { name: 'Where it runs: Worktree discount-codes' }).waitFor();
  // The thread's copy goes by the folder's name, not the checkout's.
  await where.click();
  for (const copied of [path.basename(workspace), 'site']) {
    await list.getByRole('option', { name: copied }).getByText('yokai/discount-codes').waitFor();
  }
  await list.getByRole('option', { name: 'design-notes' }).click();
  await list.getByRole('option', { name: 'design-notes' }).getByText(/main|master/).waitFor();
  await page.keyboard.press('Escape');

  // Each folder with changes is a section of its own, committed by itself.
  const name = path.basename(workspace);
  const checkouts = path.join(profile, '.yokai', 'worktrees', name);
  const [id] = await readdir(checkouts);
  await writeFile(path.join(checkouts, id!, 'two.txt'), 'two\n');
  await writeFile(path.join(notes, 'idea.txt'), 'idea\n');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Changes', exact: true }).click();
  const first = pane.getByRole('region', { name, exact: true });
  const second = pane.getByRole('region', { name: 'design-notes', exact: true });
  await second.getByRole('checkbox', { name: /idea\.txt/ }).waitFor();
  // A branch keeps its name in a narrow pane.
  await first.getByText(/^yokai\//).waitFor();
  assert.ok(await second.getByText(/^(main|master)$/).evaluate((element) => element.scrollWidth <= element.clientWidth));
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'changes-folders.png') });
  // New files are left out until they are chosen.
  await first.getByRole('checkbox', { name: /^Include all/ }).click();
  await first.getByRole('button', { name: /^Commit 1 file/ }).click();
  await first.getByRole('textbox', { name: 'Commit message' }).fill('second');
  await first.getByRole('form').getByRole('button', { name: 'Commit', exact: true }).click();
  await first.getByRole('checkbox', { name: /two\.txt/ }).waitFor({ state: 'detached' });
  await second.getByRole('checkbox', { name: /idea\.txt/ }).waitFor();
});

test('editing a project changes its new threads, and leaves started ones their folders', { timeout: 60_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, true, { settingsMode: true });
  const notes = path.join(profile, 'design-notes');
  await mkdir(notes);
  const pick = (filePaths: string[]) => application.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths });
  }, filePaths);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const first = path.join(profile, 'shop');
  await mkdir(first);
  await pick([first]);
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Editing');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Editing', level: 1 }).waitFor();
  await button('New thread').click();
  await page.getByRole('textbox', { name: 'Message' }).fill('hello');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1\./).waitFor();

  await page.getByRole('group', { name: 'Editing', exact: true }).getByRole('button', { name: 'Editing', exact: true }).hover();
  await page.getByRole('link', { name: 'Open Editing overview', exact: true }).click();
  await page.getByRole('heading', { name: 'Editing', level: 1 }).waitFor();
  const list = page.getByRole('list', { name: 'Folders' });
  await pick([notes]);
  await button('Add folders').click();
  await list.getByRole('listitem').nth(1).getByText('design-notes').waitFor();
  await page.getByText('New threads use these folders. Started threads keep the ones they began with.').waitFor();
  await list.getByRole('button', { name: /^Actions for design-notes/ }).click();
  await page.getByRole('menuitem', { name: 'Make primary' }).click();
  await list.getByRole('listitem').first().getByText('design-notes').waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'project-folders.png') });

  const where = page.getByRole('button', { name: /^Where it runs: / });
  const rows = page.getByRole('listbox', { name: 'Where it runs' }).getByRole('option', { name: /^(design-notes|shop)/ });
  await button('New thread').click();
  await page.getByRole('button', { name: /^Folders: / }).click();
  const started = page.getByRole('listbox', { name: 'Folders' }).getByRole('option');
  await started.nth(1).waitFor();
  assert.match(await started.first().innerText(), /design-notes/);
  await page.keyboard.press('Escape');
  // The thread from before has its one folder, and still answers there.
  await page.getByRole('group', { name: 'Editing', exact: true }).getByText('hello', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('again');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 2\./).waitFor();
  await where.click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
});
