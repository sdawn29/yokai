import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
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
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Checkouts');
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
  // Its dev server runs in the copy, on a port of its own.
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Alt+o' : 'Control+Alt+o');
  await button('Set up dev server').click();
  await page.getByRole('textbox', { name: 'Command' }).fill(`"${process.execPath}" -e "require('http').createServer((_, r) => r.end(process.cwd())).listen(process.env.PORT, '127.0.0.1', () => console.log('http://127.0.0.1:' + process.env.PORT))"`);
  await button('Save and start').click();
  const server = button('Dev server');
  await server.getByText(/^\d+$/).waitFor({ timeout: 10_000 });
  const address = `http://127.0.0.1:${await server.innerText()}`;
  assert.equal(path.basename(await (await fetch(address)).text()), id);
  await writeFile(path.join(checkouts, id!, 'two.txt'), 'two\n');
  await page.locator('#thread-actions').click();
  await page.getByRole('menuitem', { name: 'Delete thread' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Delete thread?' });
  await confirm.getByText('1 file is not committed').waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'worktree-delete.png') });
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
  await confirm.waitFor({ state: 'hidden' });
  assert.deepEqual(await readdir(checkouts), [id]);
  await assert.rejects(fetch(address), 'The server went with the thread');
});

test('a worktree is merged, removed and restored from its thread', { timeout: 90_000 }, async (context) => {
  const { application, page, workspace, profile } = await launchWorkbench(context, false, true, { settingsMode: true });
  const git = (...args: string[]) => execFileSync('git', ['-C', workspace, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const shoot = async (name: string) => {
    if (!process.env.YOKAI_SCREENSHOTS) return;
    // Past any fade.
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, `finish-${name}.png`) });
  };
  git('init', '--quiet', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  await writeFile(path.join(workspace, 'one.txt'), 'one\n');
  await writeFile(path.join(workspace, '.gitignore'), '.env\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Finish');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Finish', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Run in: Local').click();
  await page.getByRole('option', { name: 'New worktree' }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Add tax');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1\./).waitFor();
  await page.getByRole('button', { name: 'Where it runs: Worktree tax' }).waitFor();

  const checkouts = path.join(profile, '.yokai', 'worktrees', path.basename(workspace));
  const checkout = path.join(checkouts, (await readdir(checkouts))[0]!);
  const commit = async (folder: string, file: string, text: string) => {
    await writeFile(path.join(folder, file), text);
    execFileSync('git', ['-C', folder, 'add', '.']);
    execFileSync('git', ['-C', folder, 'commit', '--quiet', '-m', `Change ${file}`]);
  };
  await writeFile(path.join(checkout, '.env'), 'A=1\n');
  await commit(checkout, 'one.txt', 'worktree\n');
  await commit(checkout, 'tax.txt', 'tax\n');
  await commit(workspace, 'one.txt', 'main\n');

  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Changes', exact: true }).click();
  const changes = pane.getByRole('region', { name: 'Changes', exact: true });
  // With everything committed, all of the thread's work is what shows.
  await changes.getByRole('button', { name: 'Changes shown: Compared with main' }).waitFor();
  await changes.getByText('2 ahead of main').waitFor();
  await changes.getByText('tax.txt').first().waitFor();
  const start = changes.getByRole('button', { name: 'Merge into main', exact: true });
  await start.click();
  const form = changes.getByRole('form', { name: 'Merge 2 commits into main' });
  await form.getByText('main has 1 new commit.').waitFor();
  await shoot('merge');
  // Nothing runs past the pane, however narrow.
  assert.ok(await form.evaluate((element) => element.scrollWidth <= element.clientWidth));
  await page.keyboard.press('Escape');
  await form.waitFor({ state: 'detached' });

  // Both changed one.txt, so the conflict is in the worktree and main is as it was.
  const main = git('rev-parse', 'main');
  await start.click();
  await form.getByRole('button', { name: 'Merge', exact: true }).click();
  await changes.getByText('1 file has conflicts').waitFor();
  await changes.getByText('main is unchanged.').waitFor();
  assert.equal(git('rev-parse', 'main'), main);
  assert.equal(git('status', '--porcelain'), '');
  await shoot('conflict');
  await writeFile(path.join(checkout, 'one.txt'), 'both\n');
  await changes.getByRole('button', { name: 'Mark resolved' }).click();
  await changes.getByRole('button', { name: 'Continue', exact: true }).click();
  await changes.getByText('3 ahead of main').waitFor();

  // An edit in the project folder that would be overwritten stops it.
  await writeFile(path.join(workspace, 'one.txt'), 'mine\n');
  await start.click();
  const again = changes.getByRole('form', { name: 'Merge 3 commits into main' });
  await again.getByRole('radio', { name: 'Squash' }).click();
  await again.getByRole('textbox', { name: 'Commit message' }).fill('Add tax');
  await shoot('squash');
  await again.getByRole('button', { name: 'Merge', exact: true }).click();
  await changes.getByText('main has uncommitted changes in the way').waitFor();
  assert.equal(git('rev-parse', 'main'), main);
  await shoot('blocked');
  git('restore', 'one.txt');

  // What was typed is still there. The worktree goes with the merge, and the thread stays.
  await start.click();
  assert.equal(await again.getByRole('textbox', { name: 'Commit message' }).inputValue(), 'Add tax');
  await again.getByRole('button', { name: 'Merge', exact: true }).click();
  await changes.getByText('Worktree removed').waitFor();
  await changes.getByText('Its commits are in main.').waitFor();
  assert.equal(git('log', '--format=%s'), 'Add tax\nChange one.txt\nfirst');
  assert.equal(await readFile(path.join(workspace, 'one.txt'), 'utf8'), 'both\n');
  assert.deepEqual(await readdir(checkouts), []);
  assert.equal(git('branch', '--list', 'yokai/*'), '');
  await page.getByText('Worktree removed. Restore it to go on from main.').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Where it runs/ }).count(), 0);
  await shoot('removed');

  // Restored in the same folder, where its agent finds its session.
  await button('Restore worktree').first().click();
  await page.getByRole('button', { name: 'Where it runs: Worktree tax' }).waitFor();
  assert.equal(await readFile(path.join(checkout, 'one.txt'), 'utf8'), 'both\n');
  await page.getByRole('textbox', { name: 'Message' }).fill('check resumed context');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Resumed: true/).waitFor();

  // Removed by hand with a commit main lacks: the branch keeps it.
  await commit(checkout, 'rate.txt', 'rate\n');
  await writeFile(path.join(checkout, '.env'), 'A=1\n');
  await page.locator('#thread-actions').click();
  await page.getByRole('menuitem', { name: 'Remove worktree' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Remove worktree?' });
  await confirm.getByText('1 commit is not in main. yokai/tax stays in the repository with it.').waitFor();
  await confirm.getByText('Files Git ignores are deleted: .env').waitFor();
  await shoot('remove');
  await confirm.getByRole('button', { name: 'Remove', exact: true }).click();
  await confirm.waitFor({ state: 'hidden' });
  await page.getByText('Worktree removed. Restore it to go on from yokai/tax.').waitFor();
  assert.deepEqual(await readdir(checkouts), []);
  assert.equal(git('log', '-1', '--format=%s', 'yokai/tax'), 'Change rate.txt');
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
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Several');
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
  const siteCheckouts = path.join(profile, '.yokai', 'worktrees', 'site');
  const siteCheckout = path.join(siteCheckouts, (await readdir(siteCheckouts))[0]!);
  await writeFile(path.join(siteCheckout, 'about.html'), 'about\n');
  execFileSync('git', ['-C', siteCheckout, 'add', '.']);
  execFileSync('git', ['-C', siteCheckout, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'about']);
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Changes', exact: true }).click();
  const first = pane.getByRole('region', { name, exact: true });
  const second = pane.getByRole('region', { name: 'design-notes', exact: true });
  await second.getByRole('checkbox', { name: /idea\.txt/ }).waitFor();
  const oneLine = async () => assert.deepEqual(await pane.locator('.changes-folders').evaluate((list: HTMLElement) => {
    const problems: string[] = [];
    for (const width of [0, 300, 360, 400, 460, 520, 700]) {
      list.style.width = width ? `${width}px` : '';
      for (const heading of Array.from(list.querySelectorAll<HTMLElement>('.folder-head'))) {
        const at = `${heading.textContent} at ${width || 'the pane’s width'}`;
        if (heading.clientHeight > 36) problems.push(`${at} is ${heading.clientHeight} px tall`);
        for (const part of [heading, ...Array.from(heading.children)]) if (part.scrollWidth > part.clientWidth) problems.push(`${at} is ${part.scrollWidth - part.clientWidth} px too wide`);
        const boxes = Array.from(heading.querySelectorAll('button'), (button) => button.getBoundingClientRect()).filter((box) => box.width);
        boxes.forEach((box, index) => { if (index && box.left < boxes[index - 1]!.right) problems.push(`${at} has buttons over each other`); });
      }
    }
    list.style.width = '';
    return problems;
  }), []);
  // In a narrow pane each folder's heading stays on one line inside the pane, and its branch is only a glyph.
  await first.getByRole('button', { name: /^Branch yokai\// }).waitFor();
  await oneLine();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'changes-folders.png') });
  // New files are left out until they are chosen.
  await first.getByRole('checkbox', { name: /^Include all/ }).click();
  await first.getByRole('button', { name: /^Commit 1 file/ }).click();
  await first.getByRole('textbox', { name: 'Commit message' }).fill('second');
  await first.getByRole('form').getByRole('button', { name: 'Commit', exact: true }).click();
  await first.getByRole('checkbox', { name: /two\.txt/ }).waitFor({ state: 'detached' });
  await second.getByRole('checkbox', { name: /idea\.txt/ }).waitFor();

  // Each copy goes back to its own branch, and the worktree goes with the last of them.
  await pane.getByRole('button', { name: /^Changes shown/ }).click();
  await page.getByRole('menuitemcheckbox', { name: /^Compared with base/ }).click();
  const third = pane.getByRole('region', { name: 'site', exact: true });
  await second.getByText('Edited in place').waitFor();
  await oneLine();
  await first.getByRole('button', { name: /^Merge into main/ }).click();
  await first.getByText('Remove worktree once every folder is merged').waitFor();
  if (process.env.YOKAI_SCREENSHOTS) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'finish-folders.png') });
  }
  await first.getByRole('button', { name: 'Merge', exact: true }).click();
  await first.getByText('Merged into main').waitFor();
  assert.equal((await readdir(checkouts)).length, 1);
  await third.getByRole('button', { name: /^Merge into redesign/ }).click();
  await third.getByText('Remove worktree after merging').waitFor();
  await third.getByRole('button', { name: 'Merge', exact: true }).click();
  await pane.getByText('Worktree removed').waitFor();
  assert.deepEqual([await readdir(checkouts), await readdir(siteCheckouts)], [[], []]);
  assert.equal(git('log', '-1', '--format=%s', 'main').toString().trim(), 'second');
  assert.equal(inSite('log', '-1', '--format=%s', 'redesign').toString().trim(), 'about');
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
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Editing');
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

test('a project’s environment readies its worktrees, offers its actions and is edited in Settings', { timeout: 90_000, skip: process.platform === 'win32' }, async (context) => {
  const { application, page, workspace, profile } = await launchWorkbench(context, false, true, { settingsMode: true, terminal: true });
  const git = (...args: string[]) => execFileSync('git', ['-C', workspace, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
  git('init', '--quiet', '-b', 'main');
  await writeFile(path.join(workspace, '.gitignore'), '.env\nready\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  await writeFile(path.join(workspace, '.env'), 'NAME=test\n');
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const field = (name: string) => page.getByRole('textbox', { name, exact: true });
  const focused = page.locator(':focus');
  const gate = path.join(profile, 'gate');

  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await field('Name').fill('Prepared');
  await button('Add setup script').click();
  await field('Setup script').and(focused).waitFor();
  // Enter starts a line in the script and does not send the form.
  await page.keyboard.type(`while [ ! -e '${gate}' ]; do sleep 0.1; done`);
  await page.keyboard.press('Enter');
  await page.keyboard.type('cat .env > ready');
  await button('Add files to copy').click();
  await field('Files to copy').and(focused).waitFor();
  await field('Files to copy').fill('../.env');
  await page.getByText('Use files inside the project folder, such as .env').waitFor();
  assert.equal(await button('Create project').isEnabled(), false);
  await field('Files to copy').fill('.env');
  await button('Add action').click();
  await field('Action name').and(focused).waitFor();
  await field('Action name').fill('Greet');
  await page.getByText('Finish or remove the empty action').waitFor();
  await field('Command').fill('echo "from $(basename "$(dirname "$PWD")") $((40 + 2))"');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Prepared', level: 1 }).waitFor();

  const checkouts = path.join(profile, '.yokai', 'worktrees', path.basename(workspace));
  const listed = () => readdir(checkouts).catch(() => []);
  await button('New thread').click();
  await button('Run in: Local').click();
  await page.getByRole('option', { name: 'New worktree' }).click();
  await field('Message').fill('hello');
  await button('Send message').click();
  // Cancelled, nothing is left and the message is still there.
  await page.getByText('Setting up worktree').waitFor();
  while (!(await listed()).length) await page.waitForTimeout(50);
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'environment-setup.png') });
  await button('Cancel new thread').click();
  await page.getByText('Setting up worktree').waitFor({ state: 'detached' });
  assert.deepEqual(await listed(), []);
  assert.equal(git('branch', '--list', 'yokai/*'), '');
  assert.equal(await field('Message').textContent(), 'hello');

  await writeFile(gate, '');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1\./).waitFor();
  const [id] = await listed();
  assert.equal(await readFile(path.join(checkouts, id!, 'ready'), 'utf8'), 'NAME=test\n');

  // The action runs in a terminal of the thread's own checkout.
  await button('Run an action').click();
  await page.getByRole('menuitem', { name: /^Greet/ }).waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'environment-action.png') });
  await page.getByRole('menuitem', { name: /^Greet/ }).click();
  await sidePane(page).locator('.xterm-rows').filter({ hasText: `from ${path.basename(workspace)} 42` }).waitFor();

  // Edited in Settings, where a part is kept as its field is left.
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('main').getByRole('button', { name: /^Prepared/ }).click();
  assert.equal(await field('Files to copy').inputValue(), '.env');
  await field('Setup script').fill('echo broken && exit 7');
  await page.getByText('Saved when you leave the field.').waitFor();
  await page.keyboard.press('Tab');
  await page.getByText('Saved when you leave the field.').waitFor({ state: 'detached' });
  await button('Remove Greet').click();
  await button('Add action').and(focused).waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'environment-settings.png') });
  await page.getByRole('link', { name: 'Home', exact: true }).click();

  // With no actions there is no menu, and a script that fails says why.
  await page.getByRole('link', { name: /^hello/ }).first().click();
  await page.locator('#thread-actions').waitFor();
  assert.equal(await button('Run an action').count(), 0);
  await button('New thread').click();
  await button('Run in: Local').click();
  await page.getByRole('option', { name: 'New worktree' }).click();
  await field('Message').fill('again');
  await button('Send message').click();
  await page.getByText('The setup script failed with exit code 7: broken').waitFor();
  assert.deepEqual(await listed(), [id]);
});
