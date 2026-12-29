import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { Page } from 'playwright-core';
import { addProject, launchWorkbench } from './workbench';

const shot = async (page: Page, name: string) => {
  if (!process.env.YOKAI_SCREENSHOTS) return;
  // Past the box's own growth.
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, `composer-${name}.png`) });
};

test('the composer finds a project from its shortcut, switches branch and follows a turn on one line', { timeout: 60_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  const git = (...args: string[]) => execFileSync('git', ['-C', workspace, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  git('init', '--quiet', '-b', 'main');
  await writeFile(path.join(workspace, 'one.txt'), 'one\n');
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  git('branch', 'tax-rounding');
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const message = page.getByRole('textbox', { name: 'Message' });
  await addProject(page, 'Storefront');
  await button('New thread').click();
  await button('Project: Storefront').waitFor();
  await button('Run in: Local').waitFor();
  await button('Branch: main').waitFor();
  await message.fill('Add discount codes');
  await shot(page, 'new');

  // The shortcut opens the projects themselves, and choosing one is all there is to do.
  await message.press('ControlOrMeta+Shift+O');
  await page.getByRole('combobox', { name: 'Find a project or folder' }).and(page.locator(':focus')).waitFor();
  await shot(page, 'projects');
  await page.getByRole('option', { name: 'No project' }).click();
  await button('Project: No project').click();
  await page.getByRole('combobox', { name: 'Find a project or folder' }).fill('store');
  await page.keyboard.press('Enter');
  // One folder has nothing to choose before its branches, so there is no way back either.
  await button('Branch: main').click();
  await page.getByRole('combobox', { name: 'Find or create a branch' }).and(page.locator(':focus')).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Back to folders' }).count(), 0);
  await shot(page, 'branches');
  await page.getByRole('option', { name: /^tax-rounding/ }).click();
  await button('Branch: tax-rounding').waitFor();
  assert.equal(await message.innerText(), 'Add discount codes');

  await message.fill('stop');
  await button('Send message').click();
  await button('Stop response').waitFor();
  await button('Where it runs: Local, on tax-rounding').click();
  await page.getByText('Stop the agent to switch branch').waitFor();
  await shot(page, 'running-where');
  await page.keyboard.press('Escape');
  await message.fill('Keep the old endpoint too');
  await button('Steer').waitFor();
  await shot(page, 'steer');
  await button('Collapse right sidebar').click();
  await page.setViewportSize({ width: 420, height: 720 });
  await shot(page, 'steer-narrow');
  await page.setViewportSize({ width: 1180, height: 770 });
  await button('Stop response').click();
  await button('Send message').waitFor();
  await message.and(page.locator(':focus')).waitFor();
  assert.equal(await message.innerText(), 'Keep the old endpoint too');
});

test('a request takes the message box over and gives the draft back', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.fill('First prompt');
  await button('Send message').click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await message.fill('Fix the flaky test');
  await button('Send message').click();
  const plan = page.getByRole('region', { name: 'Agent plan' });
  await plan.getByText(/^Step \d of \d$/).waitFor();
  await message.fill('half a thought');
  await page.getByRole('button', { name: 'Show steps' }).click();
  await plan.getByText('Check the fix').waitFor();
  const card = page.getByRole('region', { name: 'Approval required' });
  await card.getByText('Draft kept').waitFor();
  // A key on its way when the card arrives answers nothing, and starts the wait again.
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+Enter');
  assert.equal(await card.count(), 1);
  await shot(page, 'approval');
  await page.evaluate(() => { document.documentElement.removeAttribute('style'); document.documentElement.dataset.theme = 'light'; });
  await shot(page, 'approval-light');
  await card.getByRole('button', { name: 'Allow once' }).click();
  await message.waitFor();
  assert.equal(await message.innerText(), 'half a thought');
  // The cursor is back at the end of it.
  await message.and(page.locator(':focus')).waitFor();
  await page.keyboard.type(' more');
  assert.equal(await message.innerText(), 'half a thought more');
  await shot(page, 'draft-light');
});

test('a request leaves the focus of someone working elsewhere', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.fill('First prompt');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await message.fill('Fix the flaky test');
  await page.getByRole('button', { name: 'Send message' }).click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.focus();
  const card = page.getByRole('region', { name: 'Approval required' });
  await card.waitFor();
  assert.equal(await log.evaluate((element) => element === document.activeElement), true);
  await card.getByRole('button', { name: 'Allow once' }).click();
  await message.and(page.locator(':focus')).waitFor();
});

test('a message of several lines takes the whole width, and a long one opens up', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const composer = page.getByRole('region', { name: 'Message composer' });
  const message = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message' });
  const box = composer.locator('.composer-box');
  const settled = () => page.waitForTimeout(300);
  const place = async (target: typeof send) => (await target.boundingBox())!;
  await message.click();
  await page.keyboard.type('One line');
  await settled();
  assert.equal((await place(box)).height, 44);
  assert.ok((await place(message)).x + (await place(message)).width <= (await place(send)).x);

  // The same field in both shapes, so the cursor stays where it was. The box never shrinks as words are added.
  let height = 44;
  for (const words of ['and more words '.repeat(6), 'until they do not fit beside the buttons any longer '.repeat(2)]) {
    await page.keyboard.type(words);
    await settled();
    const next = (await place(box)).height;
    assert.ok(next >= height, `shrank from ${height} to ${next}`);
    height = next;
  }
  const field = await place(message);
  assert.ok(field.y + field.height <= (await place(send)).y, 'the buttons have a row of their own');
  assert.ok(Math.abs(field.width - (await place(box)).width + 16) <= 1, 'the text has the whole width');
  await message.and(page.locator(':focus')).waitFor();
  await shot(page, 'stacked');

  assert.equal(await page.getByRole('button', { name: 'Expand message' }).count(), 0);
  await message.fill(Array.from({ length: 30 }, (_, line) => `Line ${line + 1}`).join('\n'));
  await page.getByRole('button', { name: 'Expand message' }).click();
  await settled();
  assert.ok((await place(message)).height > 200);
  await message.and(page.locator(':focus')).waitFor();
  await shot(page, 'expanded');
  await page.getByRole('button', { name: 'Collapse message' }).click();
  await settled();
  assert.equal((await place(message)).height, 192);
  await message.fill('Short');
  await settled();
  assert.equal((await place(box)).height, 44);
});
