import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { launchWorkbench, sidePane, openThread, filesProfile } from './workbench';

test('@ puts a file in the message as a chip, and the sent message opens it', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page } = await launchWorkbench(context, false, false, { prepareProfile: filesProfile(projectId, sessionId, secondId) });
  await openThread(page, 'Files conversation', 'saved draft');
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.click();
  await message.pressSequentially('Read @dra');
  await page.getByRole('option', { name: /draft\.txt/ }).waitFor();
  await message.press('Enter');
  const chip = message.locator('[title="src/nested/draft.txt"]');
  await chip.waitFor();
  await message.pressSequentially('now');
  assert.match(await message.innerText(), /^Read [^@]*draft\.txt[^@]*now$/);
  // The draft keeps the file as text, so the chip is there again after another thread is read.
  await openThread(page, 'Another conversation', 'Another');
  await openThread(page, 'Files conversation', 'saved draft');
  await chip.waitFor();
  await message.press('Enter');
  const sent = page.getByRole('group', { name: 'You' }).last().getByRole('button', { name: 'draft.txt' });
  await sent.waitFor();
  assert.equal(await message.innerText(), '');
  await sent.click();
  await page.getByText('The last file I opened').first().waitFor();
});

test('the slash menu offers the selected agent’s commands before a thread starts', async (context) => {
  const { page } = await launchWorkbench(context, true, true);
  const message = page.getByRole('textbox', { name: 'Message' });
  const menu = page.locator('[data-slot="trigger-menu-content"][data-open]');
  await message.fill('/comp');
  await menu.getByRole('option', { name: /^compact.*Summarize older messages/ }).click();
  assert.equal(await message.innerText(), '/compact ');
});

test('the slash menu cards can be entered, moved through and chosen from with the keyboard', async (context) => {
  const { page } = await launchWorkbench(context, true, true);
  const message = page.getByRole('textbox', { name: 'Message' });
  const menu = page.locator('[data-slot="trigger-menu-content"][data-open]');
  const active = page.locator('.ui-slash-card [data-active]');
  await message.pressSequentially('/');
  const model = menu.getByRole('option', { name: /^Model/ });
  await model.waitFor();
  for (let presses = 0; presses < 8 && await model.getAttribute('data-highlighted') === null; presses++) await message.press('ArrowDown');
  await page.locator('.ui-slash-card').waitFor();
  await message.press('ArrowRight');
  await active.waitFor();
  await message.press('ArrowDown');
  // Down moves inside the card, not to the next row behind it.
  assert.notEqual(await model.getAttribute('data-highlighted'), null);
  // Escape leaves the card and keeps the menu.
  await message.press('Escape');
  await active.waitFor({ state: 'detached' });
  await menu.waitFor();
  await message.press('ArrowRight');
  await message.press('ArrowDown');
  await message.press('Enter');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await message.innerText(), '');
});

test('the slash menu inserts skills and agent commands and runs app and extension commands', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context);
  const release = path.join(workspace, '.agents', 'skills', 'release-notes');
  const oversized = path.join(workspace, '.agents', 'skills', 'long-note');
  const text = '# Release notes\n\nCheck each item before writing.';
  await Promise.all([release, oversized].map((folder) => mkdir(folder, { recursive: true })));
  await writeFile(path.join(release, 'SKILL.md'), text);
  await writeFile(path.join(oversized, 'SKILL.md'), 'x'.repeat(8300));
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();

  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  const project = page.getByRole('dialog', { name: 'New project' });
  await project.getByRole('textbox', { name: 'Project name' }).fill('Release project');
  await project.getByRole('button', { name: 'Add folders' }).click();
  await project.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('heading', { name: 'Release project', level: 1 }).waitFor();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();

  const message = page.getByRole('textbox', { name: 'Message' });
  const menu = page.locator('[data-slot="trigger-menu-content"][data-open]');
  async function choose(typed: string, name: string) {
    await message.fill('');
    await message.pressSequentially(typed);
    await menu.getByRole('option', { name: new RegExp('^' + name) }).click();
  }

  await message.pressSequentially('/');
  await menu.getByRole('option', { name: /^release-notes/ }).waitFor();
  assert.equal(await menu.getByRole('option', { name: /^delete/ }).count(), 0);
  await message.press('Escape');
  await menu.waitFor({ state: 'hidden' });

  await message.fill('');
  await message.pressSequentially('/rel');
  await menu.getByRole('option', { name: /^release-notes/ }).waitFor();
  await message.press('Enter');
  await page.waitForFunction((expected) => document.querySelector<HTMLElement>('[aria-label="Message"]')?.innerText === expected, text);

  await choose('/long', 'long-note');
  await page.getByText(/exceed the .* character limit/).waitFor();
  assert.equal(await message.innerText(), '');

  await choose('/say', 'say-hello');
  await page.getByText(/Hello/).first().waitFor();
  assert.equal(await message.innerText(), '');

  await choose('/project', 'project');
  await page.getByRole('option', { name: 'No project', exact: true }).waitFor();
  await page.keyboard.press('Escape');

  await message.fill('Start the thread.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Mock response complete/).waitFor();

  await choose('/summ', 'summarize');
  assert.equal(await message.innerText(), '/summarize ');

  await choose('/delete', 'delete');
  const confirm = page.getByRole('dialog', { name: 'Delete thread?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await confirm.waitFor({ state: 'hidden' });
  assert.equal(await message.innerText(), '');

  await choose('/new', 'new');
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();
});

test('Command palette opens projects and files, shares thread pins and restores saved choices', { timeout: 40_000 }, async context => {
  const project = randomUUID();
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(project, randomUUID(), randomUUID()),
  });
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const dialog = page.getByRole('dialog', { name: 'Search', exact: true });
  const field = dialog.getByRole('combobox');
  const filter = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  const option = (name: string) => dialog.getByRole('option', { name });
  const open = async () => {
    await page.keyboard.press(mod + '+k');
    await field.and(page.locator(':focus')).waitFor();
  };
  await page.getByRole('button', { name: 'File project', exact: true }).waitFor();
  await open();
  await dialog.getByText('Quick actions').waitFor();
  await filter('Actions');
  await field.fill('Keyboard shortcuts');
  await field.press(mod + '+p');
  await dialog.getByRole('button', { name: /Unpin/ }).click();
  await dialog.getByRole('button', { name: /^Pin/ }).waitFor();
  await filter('Projects');
  await dialog.getByRole('button', { name: 'Search all' }).click();
  await option('Keyboard shortcuts').waitFor();
  await field.fill('');
  await filter('Projects');
  await field.press(mod + '+p');
  await dialog.getByRole('button', { name: /Unpin/ }).waitFor();
  await field.press('Enter');
  await page.waitForURL(url => url.hash.includes(project));
  await open();
  await filter('Files');
  await field.fill('draft.txt');
  await option('draft.txt').waitFor();
  await field.press(mod + '+p');
  await dialog.getByRole('button', { name: /Unpin/ }).waitFor();
  await field.press('Enter');
  await sidePane(page).getByLabel('Selected file preview').getByText('The last file I opened').waitFor();
  await open();
  await filter('Threads');
  await field.fill('saved draft');
  await option('Files conversation').waitFor();
  await field.press(mod + '+p');
  await dialog.getByRole('button', { name: /Unpin/ }).waitFor();
  await field.press('Enter');
  await page.getByRole('log', { name: 'Agent conversation' }).waitFor();
  await open();
  await dialog.getByText('Pinned', { exact: true }).waitFor();
  await option('draft.txt').click();
  await sidePane(page).getByLabel('Selected file preview').getByText('The last file I opened').waitFor();
  const restored = await relaunch();
  await restored.getByRole('button', { name: 'Search', exact: true }).click();
  const pinned = restored.getByRole('dialog', { name: 'Search' }).getByRole('group', { name: 'Pinned' });
  await pinned.getByText('File project', { exact: true }).first().waitFor();
  assert.equal(await pinned.getByRole('option').count(), 3);
  await pinned.getByRole('option', { name: 'Files conversation' }).waitFor();
  await pinned.getByRole('option', { name: 'draft.txt' }).waitFor();
});

test('Search opens migrated conversations and SQLite preserves project membership across restart', { timeout: 35_000 }, async (context) => {
  const projectId = randomUUID();
  const threadId = randomUUID();
  const legacySettings = JSON.stringify({ version: 1, external: {}, local: {} });
  let legacyThreads = '';
  const code = 'const status = "<ready>";\n  console.log(status);\n';
  const markdown = [
    'The marigold checklist passed.', '### Release summary', '- **Ready** to publish', '- Run a final check',
    '| Check | Result |\n| --- | --- |\n| Build | Passed |',
    '```typescript\n' + code + '```',
    '[Release guide](https://example.com/guide) and [Untrusted link](javascript:alert(1)).',
    '<img src="https://example.com/pixel" alt="Tracking pixel">',
  ].join('\n\n');
  const { application, page, profile, relaunch } = await launchWorkbench(context, false, false, {
    async prepareProfile(directory) {
      const workbench = path.join(directory, 'workbench');
      await mkdir(workbench);
      const projects = [{ id: projectId, name: 'Imported project', folders: [{ id: randomUUID(), root: directory }] }];
      legacyThreads = JSON.stringify({ version: 2, sessions: [{ id: threadId, projectId, title: 'Saved conversation', provider: 'mock', turns: [
        { id: randomUUID(), prompt: 'Review release readiness', response: markdown, status: 'completed' },
      ] }] });
      await Promise.all([
        writeFile(path.join(workbench, 'projects.json'), JSON.stringify({ version: 2, projects })),
        writeFile(path.join(workbench, 'threads.json'), legacyThreads),
        writeFile(path.join(workbench, 'settings.json'), legacySettings),
      ]);
    },
  });
  await page.getByRole('button', { name: 'Imported project', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('combobox').fill('marigold');
  const result = search.getByRole('option', { name: 'Saved conversation' });
  await result.getByText(/marigold/).waitFor();
  await page.keyboard.press('Enter');
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText('The marigold checklist passed.', { exact: true }).waitFor();
  await log.getByRole('heading', { name: 'Release summary' }).waitFor();
  assert.equal(await log.getByRole('listitem').count(), 2);
  await log.getByRole('table').getByRole('cell', { name: 'Passed' }).waitFor();
  const highlighted = log.locator('pre .hljs-keyword').getByText('const', { exact: true });
  await highlighted.waitFor();
  assert.equal(await log.locator('pre code').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await log.getByRole('link', { name: 'Untrusted link' }).count(), 0);
  assert.equal(await log.getByRole('img', { name: 'Tracking pixel' }).count(), 0);
  await application.evaluate(({ clipboard, shell }) => {
    clipboard.writeText = async (value) => { Reflect.set(clipboard, 'testCopy', value); };
    shell.openExternal = async (value) => { Reflect.set(shell, 'testLink', value); };
  });
  const copyCode = log.getByRole('button', { name: 'Copy code' });
  assert.equal((await copyCode.textContent())?.trim(), '');
  await copyCode.click();
  await log.getByRole('status').filter({ hasText: 'Copied' }).waitFor({ state: 'attached' });
  assert.equal(await application.evaluate(({ clipboard }) => Reflect.get(clipboard, 'testCopy')), code);
  await log.getByRole('link', { name: 'Release guide' }).click();
  assert.equal(await application.evaluate(({ shell }) => Reflect.get(shell, 'testLink')), 'https://example.com/guide');
  assert.ok(page.url().includes(threadId));
  const restored = await relaunch();
  await restored.getByRole('button', { name: 'Search', exact: true }).click();
  await restored.getByRole('dialog', { name: 'Search' }).getByRole('combobox').fill('readiness');
  await restored.getByRole('option', { name: 'Saved conversation' }).click();
  await restored.getByRole('group', { name: 'Imported project' }).getByRole('link', { name: 'Saved conversation' }).waitFor();
  const workbench = path.join(profile, 'workbench');
  assert.ok((await stat(path.join(workbench, 'workbench.sqlite'))).size > 0);
  assert.equal(await readFile(path.join(workbench, 'threads.json'), 'utf8'), legacyThreads);
  assert.equal(await readFile(path.join(workbench, 'settings.json'), 'utf8'), legacySettings);
});
