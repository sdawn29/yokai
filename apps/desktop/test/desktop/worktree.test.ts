import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { launchWorkbench } from './workbench';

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
  await page.getByRole('combobox', { name: 'Run in' }).click();
  await page.getByRole('option', { name: /New worktree/ }).click();
  await page.getByText('Starts from the last commit on main.').waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('hello');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1\./).waitFor();
  await page.getByText('Worktree', { exact: true }).waitFor();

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

test('a project with several folders shows them in the composer, and says what a worktree copies', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, profile } = await launchWorkbench(context, false, true, { settingsMode: true });
  const git = (...args: string[]) => execFileSync('git', ['-C', workspace, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  git('init', '--quiet', '-b', 'main');
  await writeFile(path.join(workspace, 'one.txt'), 'one\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  const notes = path.join(profile, 'design-notes');
  await mkdir(notes);
  await application.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
  }, [workspace, notes]);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Several');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Several', level: 1 }).waitFor();
  await button('New thread').click();
  const folders = page.getByRole('group', { name: 'Folders' });
  const repository = `${path.basename(workspace)}, branch main, Agent starts here`;
  await folders.getByRole('button', { name: repository }).waitFor();
  await folders.getByRole('button', { name: 'design-notes, Initialize Git' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /repositories/ }).count(), 0);
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'composer-folders.png') });

  await page.getByRole('combobox', { name: 'Run in' }).click();
  await page.getByRole('option', { name: /New worktree/ }).click();
  await page.getByText(`Only ${path.basename(workspace)} is copied. design-notes is edited in place.`).waitFor();
  await folders.getByText('Copied').waitFor();
  await folders.getByText('In place').waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'composer-folders-worktree.png') });

  await page.getByRole('textbox', { name: 'Message' }).fill('hello');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1\./).waitFor();
  // The thread's copy goes by the folder's name, not the checkout's.
  await folders.getByRole('button', { name: new RegExp(`^${path.basename(workspace)}, branch yokai/`) }).waitFor();
  await folders.getByRole('button', { name: 'design-notes, Initialize Git' }).click();
  await folders.getByRole('button', { name: /^design-notes, branch / }).waitFor();
});
