import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { launchWorkbench, addProject, openSearch, filesProfile, openThread } from './workbench';

test('a thread opened from Search has no focus fill, and a line once Tab reaches it', { timeout: 45_000 }, async (context) => {
  const { page } = await launchWorkbench(context, false, false, { prepareProfile: filesProfile(randomUUID(), randomUUID(), randomUUID()), paneOpen: false });
  await openThread(page, 'Files conversation', 'Files conversation');
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText('Here is the draft.').waitFor();
  const look = () => log.evaluate((element) => {
    const { backgroundColor, outlineStyle } = getComputedStyle(element);
    return { focused: element.matches(':focus-visible'), backgroundColor, outlineStyle };
  });
  await log.and(page.locator(':focus-visible')).waitFor();
  assert.deepEqual(await look(), { focused: true, backgroundColor: 'rgba(0, 0, 0, 0)', outlineStyle: 'none' });
  await page.keyboard.press('Tab');
  assert.equal((await look()).focused, false);
  await page.keyboard.press('Shift+Tab');
  assert.deepEqual(await look(), { focused: true, backgroundColor: 'rgba(0, 0, 0, 0)', outlineStyle: 'solid' });
});

test('Yokai reopens the thread that was last open', { timeout: 45_000 }, async (context) => {
  const { page, relaunch } = await launchWorkbench(context);
  const threads = (target: typeof page) => target.getByRole('group', { name: 'No project', exact: true }).getByRole('link');
  for (const prompt of ['First thread', 'Second thread']) {
    await page.getByRole('button', { name: 'New thread', exact: true }).click();
    await page.getByRole('textbox', { name: 'Message' }).fill(prompt);
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Mock response complete/).waitFor();
  }
  await threads(page).filter({ hasText: 'First thread' }).click();
  // Looking around elsewhere keeps the thread that was open.
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();

  const restored = await relaunch();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText(/Prompt: First thread/).waitFor();
  assert.equal(await threads(restored).filter({ hasText: 'First thread' }).getAttribute('aria-current'), 'page');
});

test('Recent threads opens on the thread before this one and works from the keyboard', { timeout: 45_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  for (const prompt of ['First thread', 'Second thread', 'Third thread']) {
    await page.getByRole('button', { name: 'New thread', exact: true }).click();
    await page.getByRole('textbox', { name: 'Message' }).fill(prompt);
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Mock response complete/).waitFor();
  }
  await page.keyboard.press('ControlOrMeta+e');
  const list = page.getByRole('listbox', { name: 'Recent threads' });
  const on = (name: string) => list.getByRole('option', { name }).and(page.locator(':focus')).waitFor();
  await on('Second thread');
  await page.keyboard.press('End');
  await on('First thread');
  await page.keyboard.press('ArrowDown');
  await on('Third thread');
  await page.keyboard.type('fir');
  await on('First thread');
  await page.keyboard.press('Enter');
  await list.waitFor({ state: 'hidden' });
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Prompt: First thread/).waitFor();
});

test('project threads and interrupted approvals survive a desktop restart', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'New project' });
  await modal.getByRole('button', { name: /^Choose folders/ }).click();
  await modal.getByRole('textbox', { name: 'Name', exact: true }).fill('Durable workspace');
  await modal.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('heading', { name: 'Durable workspace', level: 1 }).waitFor();

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).getByText('Fast', { exact: true }).waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('model');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Model: fast/).waitFor();

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('tab', { name: 'Mock', exact: true }).click();
  await page.getByRole('option', { name: 'Mock agent', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Persist this reply');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Scenario', exact: true }).click();
  await page.getByRole('option', { name: 'Request approval', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Interrupt this approval');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('button', { name: 'Allow once' }).waitFor();

  const restored = await relaunch();
  const project = restored.getByRole('group', { name: 'Durable workspace', exact: true });
  const log = restored.getByRole('log', { name: 'Agent conversation' });
  await project.getByRole('link', { name: 'Persist this reply', exact: true }).click();
  await log.getByText(/Prompt: Persist this reply/).waitFor();
  assert.equal(await log.getByText(/Work(ed|ing) for/).count(), 0);
  await log.locator('[data-turn-summary]').click();
  await log.getByRole('region', { name: 'Approval decisions' }).getByText('Expired', { exact: true }).waitFor();
  await log.getByText('Response interrupted when Yokai closed.', { exact: true }).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Allow once' }).count(), 0);
  await restored.getByRole('textbox', { name: 'Message' }).fill('Continue after restart');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await log.getByText(/Prompt: Continue after restart/).waitFor();
  await openSearch(restored);
  const search = restored.getByRole('dialog', { name: 'Search', exact: true });
  await search.getByRole('combobox').fill('continue after restart');
  await search.getByRole('option', { name: 'Persist this reply' }).click();
  await search.waitFor({ state: 'hidden' });
  await project.getByRole('link', { name: 'model', exact: true }).click();
  await log.getByText(/Model: fast/).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).fill('check resumed context');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  await log.getByText(/Resumed: true/).waitFor();
  assert.equal(await log.getByRole('article').count(), 2);
  assert.equal(await log.getByText(/Provider replay/).count(), 0);
});

test('a saved thread with no provider session continues from its transcript without asking', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace, profile, relaunch } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Remember the violet key');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await application.close();
  const database = new DatabaseSync(path.join(profile, 'workbench', 'workbench.sqlite'));
  database.exec('UPDATE threads SET resume = NULL');
  database.close();

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Remember the violet key', exact: true }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('What should you remember?');
  assert.equal(await restored.getByRole('button', { name: 'Continue from transcript' }).count(), 0);
  assert.equal(await restored.getByRole('button', { name: 'Connection options' }).count(), 0);
  await restored.getByRole('button', { name: 'Send message' }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText(/I remember the violet key from the transcript/).waitFor();
});

test('a saved thread can continue past 24 turns when the provider loses its session', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace, profile, relaunch } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await addProject(page);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Remember the violet key');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  const original = page.url();
  assert.match(original, /[?&]session=[\da-f-]{36}/);
  const originalLog = page.getByRole('log', { name: 'Agent conversation' });
  for (let turn = 2; turn <= 24; turn++) {
    await page.getByRole('textbox', { name: 'Message' }).fill(`Saved message ${turn}`);
    await page.getByRole('button', { name: 'Send message' }).click();
    await originalLog.getByText(`Grok turn ${turn}. Reply received.`, { exact: true }).waitFor();
    await page.getByText('Response complete.', { exact: true }).waitFor();
  }

  await writeFile(path.join(workspace, '.forget-session'), '');
  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Remember the violet key', exact: true }).click();
  await restored.getByRole('alert').filter({ hasText: /Couldn’t reconnect/ }).waitFor();
  const fallback = restored.getByRole('button', { name: 'Continue from transcript', exact: true });
  const log = restored.getByRole('log', { name: 'Agent conversation' });
  await fallback.press('Enter');
  const message = restored.getByRole('textbox', { name: 'Message' });
  await message.and(restored.locator(':focus')).waitFor();
  assert.equal(await log.getByRole('article').count(), 24);
  await message.fill('What should you remember?');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await log.getByText(/I remember the violet key from the transcript/).waitFor();
  await restored.getByText('Response complete.', { exact: true }).waitFor();
  assert.equal(restored.url(), original);
  assert.equal(await log.getByRole('article').count(), 25);
  assert.equal(await log.getByText('What should you remember?', { exact: true }).count(), 1);
  assert.equal(await log.getByText(/Saved transcript:/).count(), 0);

  const deferResume = path.join(profile, '.defer-resume');
  await writeFile(deferResume, '');
  const reopened = await relaunch();
  await reopened.getByRole('link', { name: 'Remember the violet key', exact: true }).click();
  const reopenedMessage = reopened.getByRole('textbox', { name: 'Message' });
  const send = reopened.getByRole('button', { name: 'Send message' });
  await reopenedMessage.fill('check resumed context');
  assert.equal(await send.isDisabled(), true);
  assert.equal(await reopened.getByText(/Saved Grok Build transcript|Connecting to Grok Build/).count(), 0);
  await rm(deferResume);
  await send.and(reopened.locator(':enabled')).waitFor();
  assert.equal(await reopenedMessage.innerText(), 'check resumed context');
  assert.equal(await reopenedMessage.evaluate((element) => element === document.activeElement), true);
  await send.click();
  const reopenedLog = reopened.getByRole('log', { name: 'Agent conversation' });
  await reopenedLog.getByText(/Resumed: true/).waitFor();
  assert.equal(await reopenedLog.getByRole('article').count(), 26);
  assert.equal(await reopenedLog.getByText('Remember the violet key', { exact: true }).count(), 1);
  assert.equal(reopened.url(), original);

  await reopenedMessage.fill('fill context window');
  await reopened.getByRole('button', { name: 'Send message' }).click();
  await reopenedLog.getByText('The model’s context window is full.', { exact: true }).waitFor();
  assert.equal(await reopenedLog.getByRole('article').count(), 27);

  const recovered = await relaunch();
  await recovered.getByRole('link', { name: 'Remember the violet key', exact: true }).click();
  await recovered.getByText(/Your next message will start a fresh Grok Build session/).waitFor();
  await recovered.getByRole('textbox', { name: 'Message' }).fill('Continue with a shorter context');
  await recovered.getByRole('button', { name: 'Send message' }).click();
  const recoveredLog = recovered.getByRole('log', { name: 'Agent conversation' });
  await recoveredLog.getByText(/Recovered the violet key from the shorter context/).waitFor();
  assert.equal(await recoveredLog.getByRole('article').count(), 28);
  assert.equal(await recoveredLog.getByText('fill context window', { exact: true }).count(), 1);
  assert.equal(await recoveredLog.getByText('Remember the violet key', { exact: true }).count(), 1);
  assert.equal(await recoveredLog.getByText('The user asked the agent to remember a violet key.', { exact: true }).count(), 0);
  assert.equal(recovered.url(), original);
});

test('a thread is deleted only after confirmation and stays deleted after restart', { timeout: 40_000 }, async (context) => {
  const { page, relaunch } = await launchWorkbench(context);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('alertdialog', { name: 'Delete thread?' });
  const thread = page.getByRole('link', { name: 'Disposable prompt' });
  await button('New thread').click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Disposable prompt');
  await button('Send message').click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();

  const deleteItem = page.getByRole('menuitem', { name: 'Delete thread' });
  await button('Thread actions').click();
  await deleteItem.click();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await button('Thread actions').and(page.locator(':focus')).waitFor();
  assert.equal(await thread.count(), 1);

  await button('Thread actions').press('Enter');
  await deleteItem.press('Enter');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await thread.waitFor({ state: 'detached' });
  await page.getByRole('heading', { name: 'Thread unavailable' }).waitFor({ state: 'hidden' });

  const restored = await relaunch();
  await restored.getByRole('group', { name: 'No project', exact: true }).waitFor();
  assert.equal(await restored.getByRole('link', { name: 'Disposable prompt' }).count(), 0);
});
