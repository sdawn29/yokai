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
  await button('Where it runs: Storefront, main').waitFor();
  await message.fill('Add discount codes');
  await shot(page, 'new');

  // The shortcut opens the projects themselves, and choosing one is all there is to do.
  await message.press('ControlOrMeta+Shift+O');
  await page.getByRole('combobox', { name: 'Find a project or folder' }).and(page.locator(':focus')).waitFor();
  await shot(page, 'projects');
  await page.getByRole('option', { name: 'No project' }).click();
  await button('Where it runs: No project').click();
  // Reached from the panel, the choice goes back to it, for the rest of where it runs.
  await page.getByRole('option', { name: /Project$/ }).click();
  await page.getByRole('combobox', { name: 'Find a project or folder' }).fill('store');
  await page.keyboard.press('Enter');
  const panel = page.getByRole('listbox', { name: 'Where it runs' });
  await panel.getByRole('option', { name: /^workspace/ }).click();
  await page.getByRole('combobox', { name: 'Find or create a branch' }).and(page.locator(':focus')).waitFor();
  await shot(page, 'branches');
  await page.getByRole('option', { name: /^tax-rounding/ }).click();
  await button('Where it runs: Storefront, tax-rounding').waitFor();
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
  await shot(page, 'approval');
  await page.evaluate(() => { document.documentElement.removeAttribute('style'); document.documentElement.dataset.theme = 'light'; });
  await shot(page, 'approval-light');
  await card.getByRole('button', { name: 'Allow once' }).click();
  await message.waitFor();
  assert.equal(await message.innerText(), 'half a thought');
  await shot(page, 'draft-light');
});
