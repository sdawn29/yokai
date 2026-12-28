import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { ElectronApplication, Page } from 'playwright-core';
import type { DesktopApi } from '@yokai/workbench-contract';
import { launchWorkbench, waitForImage, openProviderPage, chooseEffort, sidePane, togglePlan, addProject } from './workbench';

test('Grok Build takes a model before the first message and changes its effort in the thread', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  const effort = page.getByRole('slider', { name: 'Effort', exact: true });
  const use = page.getByRole('button', { name: 'Use model', exact: true });
  await picker.press('Enter');
  await page.getByRole('option', { name: 'Configurable', exact: true }).click();
  await chooseEffort(effort, 'High');
  await use.click();
  await picker.getByText('High', { exact: true }).waitFor();
  await message.fill('model');
  const send = page.getByRole('button', { name: 'Send message', exact: true });
  await send.click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Grok turn 1\. Model: configurable\. Effort: high/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await picker.press('Enter');
  await chooseEffort(effort, 'Low');
  await use.click();
  await picker.getByText('Low', { exact: true }).waitFor();
  await message.fill('model');
  await send.click();
  await log.getByText(/Grok turn 2\. Model: configurable\. Effort: low/).waitFor();

  const access = page.getByRole('combobox', { name: 'Access', exact: true });
  await access.getByText('Ask', { exact: true }).waitFor();
  await togglePlan(page);
  await page.getByRole('button', { name: 'Turn off Plan mode', exact: true }).waitFor();
  await message.fill('mode');
  await send.click();
  await log.getByText(/Permissions: ask, planning/).waitFor();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await access.and(page.locator(':enabled')).click();
  await page.getByRole('option', { name: /^Auto/ }).click();
  await access.getByText('Auto', { exact: true }).waitFor();
  await picker.press('Enter');
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await message.fill('mode');
  await send.click();
  await log.getByText(/Permissions: auto$/).waitFor();
});

test('Yokai asks once before an agent runs in a folder, and remembers the answer', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, profile, relaunch, current } = await launchWorkbench(context, false, false, { cursor: true, askTrust: true });
  const chooseFolder = (app: ElectronApplication) => app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const send = async (target: Page) => {
    await target.getByRole('button', { name: 'New thread', exact: true }).click();
    await target.getByRole('textbox', { name: 'Message', exact: true }).fill('state');
    await target.getByRole('button', { name: 'Send message', exact: true }).click();
  };
  /** A confirmation is a page of its own over the window. */
  const question = async (asked: Promise<Page>) => {
    const prompt = await asked;
    await prompt.getByRole('alertdialog', { name: `Trust ${path.basename(workspace)}?` }).waitFor();
    assert.equal(await prompt.getByRole('list', { name: 'Details' }).textContent(), workspace);
    return prompt;
  };

  // Enough to need scrolling in the dialog.
  const servers = Array.from({ length: 40 }, (_, index) => [`server-${index}`, { command: 'never-run' }]);
  await writeFile(path.join(workspace, '.mcp.json'), JSON.stringify({ mcpServers: Object.fromEntries(servers) }));
  await chooseFolder(application);
  await addProject(page);
  let asked = application.waitForEvent('window');
  await send(page);
  let prompt = await question(asked);
  assert.equal(await prompt.getByRole('button', { name: 'Cancel' }).evaluate((button) => button === document.activeElement), true);
  // Focus on Cancel must not have scrolled the question away.
  assert.equal(await prompt.getByRole('alertdialog').evaluate((dialog) => dialog.scrollTop), 0);
  await prompt.getByText('Cursor is about to start in this folder.').waitFor();
  const row = prompt.getByRole('button', { name: /40 MCP servers/ });
  assert.equal(await row.getAttribute('aria-expanded'), 'true');
  await prompt.getByText('server-0: never-run', { exact: true }).waitFor();
  await row.press('Enter');
  await prompt.getByText('server-0: never-run', { exact: true }).waitFor({ state: 'detached' });
  await row.press('Enter');
  // Fully open again, so the dialog has more than it can show.
  await prompt.waitForFunction(() => { const dialog = document.querySelector('[role="alertdialog"]')!; return dialog.scrollHeight > dialog.clientHeight + 300; });
  // The answers stay in reach however long the list is, and nothing shows below them.
  const agree = prompt.getByRole('button', { name: 'Trust folder' });
  assert.ok(await agree.evaluate((button) => {
    const [bar, dialog] = [button.parentElement!.getBoundingClientRect(), button.closest('[role="alertdialog"]')!.getBoundingClientRect()];
    return dialog.bottom <= innerHeight && Math.abs(bar.bottom - dialog.bottom) <= 2;
  }));
  assert.equal(await prompt.evaluate(() => 'yokai' in window), false);
  if (process.env.YOKAI_SCREENSHOTS) await prompt.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'folder-trust.png') });
  let closed = prompt.waitForEvent('close');
  // The view closes on the way down, so the key may have nowhere to come up.
  await prompt.keyboard.press('Escape').catch(() => {});
  await closed;
  // Cancelling starts nothing and keeps what was typed.
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  assert.equal(await message.innerText(), 'state');
  assert.equal(await page.getByRole('log', { name: 'Agent conversation' }).count(), 0);

  asked = application.waitForEvent('window');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  prompt = await question(asked);
  closed = prompt.waitForEvent('close');
  await prompt.getByRole('button', { name: 'Trust folder' }).click();
  await closed;
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Mode: agent/).waitFor();
  const stored = JSON.parse(await readFile(path.join(profile, 'trusted-folders.json'), 'utf8'));
  assert.deepEqual(stored, { version: 1, folders: [workspace] });

  const reopened = await relaunch();
  await chooseFolder(current());
  await send(reopened);
  await reopened.getByRole('log', { name: 'Agent conversation' }).getByText(/Mode: agent/).waitFor();
  assert.equal(current().windows().length, 1);
});

test('a Cursor thread shows its plan for approval', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { cursor: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  await picker.press('Enter');
  await page.getByRole('option', { name: 'Configurable', exact: true }).click();
  await chooseEffort(page.getByRole('slider', { name: 'Effort', exact: true }), 'High');
  await page.getByRole('button', { name: 'Use model', exact: true }).click();
  const send = page.getByRole('button', { name: 'Send message', exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await message.fill('state');
  await send.click();
  await log.getByText(/Model: configurable\. Effort: high\./).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await message.fill('plan');
  await send.click();
  await page.getByRole('button', { name: 'Approve plan' }).click();
  await log.getByText(/"outcome":"accepted"/).waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'cursor-thread.png') });
  const reply = async (words: string, expected: RegExp) => {
    await message.fill(words);
    await send.click();
    await log.getByText(expected).waitFor();
  };

  await reply('changes', /^Changed\.$/);
  const changed = log.getByRole('region', { name: 'Changed files' });
  await changed.getByText('3 files changed', { exact: true }).waitFor();

  await reply('picture', /^Drew it\.$/);
  const drawn = log.getByRole('img', { name: 'Picture the agent made: square.png' });
  await drawn.waitFor();
  await waitForImage(drawn);

  await message.fill('delegate');
  await send.click();
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText('Delegated. allow-once', { exact: true }).waitFor();
  // The finished subagent stays in the Subagents tab of the right sidebar.
  const activity = page.getByRole('region', { name: 'Agent activity' });
  await activity.getByText('Find the settings', { exact: true }).waitFor();

  // Q&A replaces Plan, and both switches sit in the Add menu.
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Q&A mode' }).click();
  const asking = page.getByRole('button', { name: 'Turn off Q&A mode' });
  await asking.waitFor();
  await reply('state', /Mode: ask\./);
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'cursor-four.png') });
  await asking.click();
  await asking.waitFor({ state: 'hidden' });

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await openProviderPage(page, 'Cursor');
  await page.getByRole('switch', { name: 'Enable Cursor' }).waitFor();
  await page.getByRole('button', { name: 'Choose Cursor executable' }).waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'cursor-settings.png') });
});

test('an HTTP-capable ACP agent runs the shared Echo tool through workbench approval', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, 'mcp');
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'Standard', exact: true }).click();

  const log = page.getByRole('log', { name: 'Agent conversation' });
  async function send(message: string) {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await page.getByLabel('Arguments').filter({ hasText: message }).waitFor();
  }

  await send('Run Echo with approval');
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText(/"echo":"Run Echo with approval"/).waitFor();
  await send('Run Echo with denial');
  await page.getByRole('button', { name: 'Deny' }).click();
  await log.getByText(/Tool call denied/).waitFor();
  await send('Run Echo and stop');
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  await send('Run Echo again');
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText(/"echo":"Run Echo again"/).waitFor();
});

test('tool calls show where they happened in the reply, and each line stays as it was left', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await addProject(page);
  await page.getByRole('button', { name: 'New thread', exact: true }).and(page.locator(':enabled')).press('Enter');
  await page.getByRole('textbox', { name: 'Message' }).fill('work in order');
  await page.getByRole('button', { name: 'Send message' }).click();
  // Text, lines of work and single calls, from the top of the thread to its end.
  const order = async (window: Page) => (await window.getByRole('log', { name: 'Agent conversation' })
    .locator('.markdown-reply:not(.activity-step *), [data-turn-summary], section[aria-label="Tool calls"]')
    .evaluateAll((nodes) => nodes.map((node) => ({ top: node.getBoundingClientRect().top, text: (node as HTMLElement).innerText.replace(/\s+/g, ' ').trim() }))))
    .sort((a, b) => a.top - b.top).map(({ text }) => text);
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const live = log.locator('[data-live]');
  await live.getByText('echo ok').waitFor();
  assert.equal(await live.count(), 1);
  assert.match((await order(page)).join(' | '),
    /I’ll look first\. \| Read note.* \| Now I’ll change it\. \| Read 1 file, edited 3 files \+3 −3 \| Last, the check\. \| Run check Running echo ok/);

  // Opening the line leaves the group in it closed, and other lines as they were.
  const line = log.locator('[data-turn-summary]').first();
  await line.press('Enter');
  const group = log.getByRole('button', { name: /^Edited 3 files/ });
  await group.waitFor();
  assert.equal(await group.getAttribute('aria-expanded'), 'false');
  await writeFile(path.join(workspace, '.finish'), '');
  await log.getByText('All in order.').waitFor();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor({ state: 'attached' });
  assert.equal(await live.count(), 0);
  assert.equal(await line.getAttribute('aria-expanded'), 'true');
  await line.press('Enter');
  await group.waitFor({ state: 'detached' });
  const finished = /I’ll look first\. \| Read note.* \| Now I’ll change it\. \| Read 1 file, edited 3 files \| Last, the check\. \| Run check .*echo ok.* \| All in order\.$/;
  assert.match((await order(page)).join(' | '), finished);
  await line.press('Enter');
  await group.waitFor();

  const restored = await relaunch();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('All in order.').waitFor();
  const saved = restored.getByRole('log', { name: 'Agent conversation' }).locator('[data-turn-summary]');
  assert.equal(await saved.getAttribute('aria-expanded'), 'true');
  await saved.press('Enter');
  await restored.getByRole('button', { name: /^Edited 3 files/ }).waitFor({ state: 'detached' });
  assert.match((await order(restored)).join(' | '), finished);
});

test('desktop can pick a catalog model before the first Grok ACP thread', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true);
  const resultPath = path.join(workspace, 'src', 'nested', 'result.ts');
  const samplePath = path.join(workspace, 'sample.txt');
  const outsidePath = path.join(workspace, '..', 'outside.txt');
  await mkdir(path.dirname(resultPath), { recursive: true });
  await mkdir(path.join(workspace, 'notes'));
  await Promise.all([
    writeFile(resultPath, Array.from({ length: 100 }, (_, index) => `const result${index + 1} = "Result line ${index + 1}";`).join('\n')),
    writeFile(samplePath, `${Array.from({ length: 8 }, (_, index) => `prefix ${index + 1}\n`).join('')}new\nshared\nnew tail\n${Array.from({ length: 16 }, (_, index) => `context ${index + 1}\n`).join('')}keep\n`),
    writeFile(outsidePath, 'Out-of-scope file contents'),
    writeFile(path.join(workspace, 'notes', 'manual.txt'), 'Opened from the workspace tree'),
  ]);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await addProject(page);
  const newThread = page.getByRole('button', { name: 'New thread', exact: true });
  await newThread.and(page.locator(':enabled')).press('Enter');
  assert.equal(await page.getByRole('combobox', { name: 'Agent', exact: true }).count(), 0);
  const model = page.getByRole('button', { name: 'Model', exact: true });
  const logo = model.locator('.picker-choice:not([aria-hidden="true"]) img[src*="grok"]');
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  assert.equal(await model.getAttribute('title'), null);
  await model.click();
  await page.getByRole('option', { name: 'Standard', exact: true }).waitFor();
  const fast = page.getByRole('option', { name: 'Fast', exact: true });
  await fast.hover();
  await fast.and(page.locator('[data-highlighted]')).waitFor();
  assert.equal(await fast.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  await page.getByRole('option', { name: 'Catalog only', exact: true }).click();
  await model.getByText('Catalog only', { exact: true }).waitFor();
  const message = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await message.fill('approve');
  await send.click();
  await page.getByRole('heading', { name: 'approve', exact: true }).waitFor();
  const approval = page.getByRole('region', { name: 'Approval required' });
  await approval.getByRole('group').filter({ hasText: 'sample.txt' }).first().waitFor();
  const plan = log.getByRole('region', { name: 'Agent plan' });
  assert.equal(await log.locator('[data-live]').count(), 0);
  // The request has the box to itself. What the message needs comes back with it.
  assert.equal(await model.count(), 0);
  await page.getByRole('button', { name: 'Allow once' }).click();
  await model.getByText('Catalog only').waitFor();
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  const reply = log.getByText(/Permission outcome: allow-once/);
  await reply.waitFor();
  const activity = log.locator('[data-turn-summary]');
  await activity.waitFor();
  assert.equal(await activity.getAttribute('aria-expanded'), 'false');
  await plan.waitFor({ state: 'hidden' });
  const activityBounds = await activity.boundingBox();
  const replyBounds = await reply.boundingBox();
  assert.ok(activityBounds && replyBounds && activityBounds.y + activityBounds.height <= replyBounds.y, 'the work came before the reply');
  await activity.press('Enter');
  await log.getByRole('region', { name: 'Agent plan' }).getByText('Inspect the sample').waitFor();
  assert.equal(await activity.getAttribute('aria-expanded'), 'true');
  const tools = log.getByRole('region', { name: 'Tool calls' });
  const edit = tools.getByRole('button', { name: /^Edit sample\b(?! again).*Completed$/ });
  const command = tools.getByRole('button', { name: /Run check.*echo Check complete.*Completed/ });
  const standaloneRead = tools.getByRole('button', { name: /^Read result\b.*Completed$/ });
  await standaloneRead.waitFor();
  await tools.getByRole('button', { name: /^Read notes\b.*Failed$/ }).waitFor();
  const tool = tools.getByRole('button', { name: /^Read sample\b.*Completed$/ });
  await tool.press('Space');
  await log.getByLabel('Input', { exact: true }).getByText(/sample.txt/).waitFor();
  await log.getByLabel('Output', { exact: true }).getByText(/Contents read/).waitFor();
  await log.getByRole('region', { name: 'Approval decisions' }).getByText('Allowed once', { exact: true }).waitFor();
  await tools.getByText('Fixture private reasoning').waitFor();
  await tool.press('Space');
  await log.getByLabel('Output', { exact: true }).waitFor({ state: 'hidden' });
  await standaloneRead.press('Enter');
  const filePaths = tools.getByRole('list', { name: 'File paths' });
  // Long paths wrap inside their row instead of running past the conversation.
  await filePaths.getByRole('button').nth(1).waitFor();
  assert.deepEqual(await filePaths.getByRole('button').evaluateAll((buttons) => buttons.map((button) => {
    const list = button.closest('ul')!.getBoundingClientRect();
    const text = button.querySelector('code')!.getBoundingClientRect();
    return text.right <= list.right + 1;
  })), [true, true]);
  const pane = page.getByRole('region', { name: 'Files', exact: true });
  // The toggle stays put: opening and closing is one spot to click.
  const corner = (name: string) => page.getByRole('button', { name, exact: true }).boundingBox();
  const collapseAt = await corner('Collapse right sidebar');
  await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click();
  assert.deepEqual(await corner('Expand right sidebar'), collapseAt);
  await filePaths.getByRole('button', { name: `${resultPath}:60`, exact: true }).press('Enter');
  await pane.getByText('Line 60', { exact: true }).waitFor();
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  assert.equal(await tree.getByRole('treeitem', { name: 'src', exact: true }).getAttribute('aria-expanded'), 'true');
  assert.equal(await tree.getByRole('treeitem', { name: 'nested', exact: true }).getAttribute('aria-expanded'), 'true');
  assert.equal(await tree.getByRole('treeitem', { name: 'result.ts', exact: true }).getAttribute('aria-selected'), 'true');
  const preview = pane.getByLabel('Selected file preview');
  assert.equal(await preview.locator('mark').textContent(), 'const result60 = "Result line 60";');
  assert.equal(await preview.locator('mark .hljs-keyword').textContent(), 'const');
  assert.equal(await preview.locator('[data-line-numbers] span').textContent(), '60');
  assert.ok(await preview.evaluate((element) => element.scrollTop > 0));
  await filePaths.getByRole('button', { name: outsidePath, exact: true }).press('Enter');
  await pane.getByRole('alert').getByText('This file is outside the thread workspace.').waitFor();
  assert.equal(await pane.getByText('Out-of-scope file contents').count(), 0);
  // The turn has one diff, so a changed file opens its patch in place.
  const changed = log.getByRole('region', { name: 'Changed files' });
  await changed.getByText('1 file changed', { exact: true }).waitFor();
  await changed.getByText('sample.txt', { exact: true }).waitFor();
  await changed.getByRole('button', { name: 'View changes', exact: true }).press('Enter');
  await sidePane(page).getByRole('region', { name: 'Changes', exact: true }).getByText('new tail').first().waitFor();
  await edit.press('Enter');
  const diff = tools.getByLabel(`Changes to ${samplePath}`, { exact: true });
  await diff.waitFor();
  assert.deepEqual(await diff.getByRole('columnheader').allTextContents(), ['Line', 'Change']);
  const showContext = diff.getByRole('button', { name: 'Show 11 unchanged lines', exact: true });
  const hideContext = diff.getByRole('button', { name: 'Hide 11 unchanged lines', exact: true });
  const showPrefix = diff.getByRole('button', { name: 'Show 5 unchanged lines', exact: true });
  const hidePrefix = diff.getByRole('button', { name: 'Hide 5 unchanged lines', exact: true });
  await showContext.waitFor();
  assert.equal(await showContext.getAttribute('aria-expanded'), 'false');
  assert.equal(await tools.getByRole('button', { name: /^(Expand|Collapse) All$/ }).count(), 0);
  assert.equal(await diff.getByText('context 6', { exact: true }).count(), 0);
  await diff.getByText('context 3', { exact: true }).waitFor();
  await diff.getByText('context 15', { exact: true }).waitFor();
  await showContext.press('Enter');
  assert.equal(await hideContext.getAttribute('aria-expanded'), 'true');
  await showPrefix.waitFor();
  await showPrefix.click();
  await hidePrefix.waitFor();
  const diffRows = diff.locator('tbody tr:not(:has(td[colspan]))');
  assert.deepEqual(await diffRows.evaluateAll((rows) =>
    rows.map((row) => Array.from(row.children, (cell) => (cell.querySelector('code') ?? cell).textContent?.trim()))), [
    ...Array.from({ length: 8 }, (_, index) => [String(index + 1), `prefix ${index + 1}`]),
    ['9−', 'old'], ['9+', 'new'], ['10', 'shared'],
    ['11−', 'old tail'], ['11+', 'new tail'],
    ...Array.from({ length: 16 }, (_, index) => [String(index + 12), `context ${index + 1}`]),
    ['28', 'keep'], ['29−', 'remove final'],
  ]);
  const navigation = tools.getByRole('group', { name: 'Change navigation' });
  const previousChange = navigation.getByRole('button', { name: 'Previous change' });
  const nextChange = navigation.getByRole('button', { name: 'Next change' });
  await navigation.getByText('3 changes', { exact: true }).waitFor();
  assert.equal(await previousChange.isDisabled(), true);
  await nextChange.press('Enter');
  await navigation.getByText('Change 1 of 3', { exact: true }).waitFor();
  assert.equal(await diff.locator('[data-current-change]').count(), 2);
  await nextChange.press('Enter');
  await navigation.getByText('Change 2 of 3', { exact: true }).waitFor();
  await nextChange.press('Enter');
  await navigation.getByText('Change 3 of 3', { exact: true }).waitFor();
  assert.equal(await nextChange.isDisabled(), true);
  assert.ok(await diff.evaluate((element) => element.scrollTop > 0));
  await tools.getByRole('button', { name: `${samplePath}:10`, exact: true }).press('Enter');
  await pane.getByText('Line 10', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'shared');
  await diff.getByRole('button', { name: /^Open added line 11:/ }).click();
  await pane.getByText('Line 11', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'new tail');
  await diff.getByRole('button', { name: /^Open line 28 for removed line 29:/ }).press('Enter');
  await pane.getByText('Line 28', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'keep');
  const view = tools.getByRole('radiogroup', { name: 'Diff view', exact: true });
  const unified = view.getByRole('radio', { name: 'Unified', exact: true });
  const split = view.getByRole('radio', { name: 'Split', exact: true });
  assert.equal(await unified.getAttribute('aria-checked'), 'true');
  await unified.press('ArrowRight');
  assert.equal(await split.getAttribute('aria-checked'), 'true');
  assert.deepEqual(await diff.getByRole('columnheader').allTextContents(), ['Old', 'Before', 'New', 'After']);
  assert.equal(await hideContext.getAttribute('aria-expanded'), 'true');
  assert.equal(await hidePrefix.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await diffRows.evaluateAll((rows) =>
    rows.map((row) => Array.from(row.children, (cell) => (cell.querySelector('code') ?? cell).textContent?.trim()))), [
    ...Array.from({ length: 8 }, (_, index) => [String(index + 1), `prefix ${index + 1}`, String(index + 1), `prefix ${index + 1}`]),
    ['9−', 'old', '9+', 'new'], ['10', 'shared', '10', 'shared'],
    ['11−', 'old tail', '11+', 'new tail'],
    ...Array.from({ length: 16 }, (_, index) => [String(index + 12), `context ${index + 1}`, String(index + 12), `context ${index + 1}`]),
    ['28', 'keep', '28', 'keep'], ['29−', 'remove final', '', ''],
  ]);
  assert.equal(await navigation.getByRole('status').textContent(), 'Change 3 of 3');
  assert.ok(await diff.evaluate((element) => element.scrollTop > 0));
  assert.match(await diff.locator('[data-current-change]').textContent() ?? '', /remove final/);
  await previousChange.click();
  await navigation.getByText('Change 2 of 3', { exact: true }).waitFor();
  assert.match(await diff.locator('[data-current-change]').textContent() ?? '', /old tail.*new tail/);
  await hideContext.press('Space');
  await showContext.waitFor();
  await hidePrefix.waitFor();
  await hidePrefix.press('Enter');
  await showPrefix.waitFor();
  assert.equal(await diff.getByText('context 6', { exact: true }).count(), 0);
  assert.equal(await navigation.getByRole('status').textContent(), 'Change 2 of 3');
  await diff.getByRole('button', { name: /^Open added line 9:/ }).click();
  await pane.getByText('Line 9', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'new');
  await diff.getByRole('button', { name: /^Open line 28 for removed line 29:/ }).press('Enter');
  await pane.getByText('Line 28', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'keep');
  await unified.click();
  assert.deepEqual(await diff.getByRole('columnheader').allTextContents(), ['Line', 'Change']);
  await showContext.waitFor();
  await showPrefix.waitFor();
  await showPrefix.press('Enter');
  await split.click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('yokai:layout') ?? '{}').state?.diffView), 'split');
  await edit.press('Enter');
  await diff.waitFor({ state: 'hidden' });
  const secondEdit = tools.getByRole('button', { name: /^Edit sample again\b.*Completed$/ });
  await secondEdit.press('Enter');
  await showPrefix.waitFor();
  await showContext.waitFor();
  assert.equal(await split.getAttribute('aria-checked'), 'true');
  await unified.click();
  await secondEdit.press('Enter');
  await diff.waitFor({ state: 'hidden' });
  await edit.press('Enter');
  await hidePrefix.waitFor();
  await showContext.waitFor();
  assert.equal(await unified.getAttribute('aria-checked'), 'true');
  await tree.getByRole('treeitem', { name: 'notes', exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'manual.txt', exact: true }).press('Enter');
  await preview.getByText('Opened from the workspace tree', { exact: true }).waitFor();
  assert.equal(await tree.getByRole('treeitem', { name: 'manual.txt', exact: true }).getAttribute('aria-selected'), 'true');
  await command.press('Enter');
  assert.equal(await tools.getByLabel('Command', { exact: true }).textContent(), '$ echo Check complete');
  assert.equal((await tools.getByLabel('Command output', { exact: true }).textContent())?.trim(), 'Check complete');
  assert.equal(await tools.getByRole('region', { name: 'Shell details' }).getByText('Success').count(), 0);
  // A call that simply worked shows no status; screen readers still hear it in the row's name.
  assert.equal(await command.locator('.ui-status').count(), 0);
  const copyOutput = tools.getByRole('button', { name: 'Copy command output' });
  assert.equal((await copyOutput.textContent())?.trim(), '');
  await copyOutput.click();
  await tools.getByRole('status').filter({ hasText: 'Copied' }).waitFor({ state: 'attached' });
  assert.equal((await application.evaluate(({ clipboard }) => clipboard.readText())).trim(), 'Check complete');
  await message.fill('stop');
  await send.click();
  await log.getByText('Grok turn 2.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  await message.fill('model');
  await send.click();
  await log.getByText(/Grok turn 3. Model: catalog-only/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await diff.getByRole('button', { name: /^Open line 28 for removed line 29:/ }).press('Enter');
  await navigation.getByText('Change 3 of 3', { exact: true }).waitFor();
  await pane.getByText('Line 28', { exact: true }).waitFor();
  const scrollTop = await diff.evaluate((element) => {
    element.scrollTop = 34;
    return element.scrollTop;
  });
  assert.equal(scrollTop, 34);
  const readPosition = (target: typeof page) => target.evaluate(async (path) => {
    const snapshot = await (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined);
    if (!snapshot.ok) return undefined;
    return snapshot.value.sessions.flatMap((session) => session.turns).flatMap((turn) => turn.toolCalls ?? [])
      .find((call) => call.title === 'Edit sample')?.diffs?.find((diff) => diff.path === path)?.position;
  }, samplePath);
  let position = await readPosition(page);
  for (let attempt = 0; attempt < 50 && position?.unified?.top !== scrollTop; attempt++) {
    await delay(20);
    position = await readPosition(page);
  }
  assert.equal(position?.change, 2);
  assert.equal(position?.unified?.top, scrollTop);
  const restored = await relaunch();
  const persistedPosition = await readPosition(restored);
  assert.equal(persistedPosition?.unified?.top, scrollTop, JSON.stringify(persistedPosition));
  await restored.getByRole('link', { name: 'approve', exact: true }).click();
  const restoredLog = restored.getByRole('log', { name: 'Agent conversation' });
  const savedTools = restoredLog.getByRole('region', { name: 'Tool calls' });
  const savedDiff = savedTools.getByLabel(`Changes to ${samplePath}`, { exact: true });
  await savedDiff.getByRole('button', { name: 'Hide 5 unchanged lines', exact: true }).waitFor();
  assert.equal(await restoredLog.locator('[data-turn-summary]').getAttribute('aria-expanded'), 'true');
  assert.equal(await savedTools.getByRole('button', { name: /^Edit sample\b(?! again).*Completed$/ }).getAttribute('aria-expanded'), 'true');
  assert.equal(await savedTools.getByRole('button', { name: /^Edit sample again\b.*Completed$/ }).getAttribute('aria-expanded'), 'false');
  await savedDiff.getByRole('button', { name: 'Show 11 unchanged lines', exact: true }).waitFor();
  await savedTools.getByRole('group', { name: 'Change navigation' }).getByText('Change 3 of 3', { exact: true }).waitFor();
  assert.equal(await savedDiff.evaluate((element) => element.scrollTop), scrollTop);
  await savedDiff.getByRole('button', { name: /^Open added line 11:/ }).click();
  const savedPreview = restored.getByRole('region', { name: 'Files', exact: true });
  await savedPreview.getByText('Line 11', { exact: true }).waitFor();
  assert.equal(await savedPreview.locator('mark').textContent(), 'new tail');
  // The chain is restored with its command output.
  const savedCommand = savedTools.getByRole('button', { name: /^Run check.*echo Check complete/ });
  await savedCommand.press('Enter');
  await restoredLog.getByLabel('Command output').filter({ hasText: 'Check complete' }).first().waitFor();
});
