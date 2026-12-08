import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { _electron as electron } from 'playwright-core';

test('desktop workbench trusts the sample on consent and runs its command, view and tool', { timeout: 40_000 }, async (context) => {
  const profile = await mkdtemp(path.join(tmpdir(), 'yokai-desktop-'));
  const application = await electron.launch({
    args: [`--user-data-dir=${profile}`, '.'],
    cwd: process.cwd(),
    timeout: 15_000,
  }).catch(async (error: unknown) => {
    await rm(profile, { recursive: true, force: true });
    throw error;
  });
  context.after(async () => {
    await application.close();
    await rm(profile, { recursive: true, force: true });
  });
  const page = await application.firstWindow();
  page.setDefaultTimeout(5000);
  const rendererErrors: string[] = [];
  page.on('pageerror', (error) => rendererErrors.push(error.message));
  await page.getByRole('heading', { name: 'Sessions', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => typeof Reflect.get(window, 'require')), 'undefined');
  assert.equal(await page.evaluate(() => typeof Reflect.get(window, 'process')), 'undefined');
  assert.equal(await page.evaluate(() => window.location.origin), 'yokai://workbench');

  await page.getByRole('button', { name: 'Manage extensions' }).click();
  // Keep native consent deterministic while exercising the production dialog call.
  await application.evaluate(({ dialog }) => {
    let attempts = 0;
    dialog.showMessageBox = async (first: Electron.BaseWindow | Electron.MessageBoxOptions, second?: Electron.MessageBoxOptions) => {
      const options = second ?? ('buttons' in first ? first : undefined);
      if (!options?.buttons?.includes('Trust for This Session') || options.defaultId !== 0) {
        throw new Error('Missing explicit trust action');
      }
      return { response: attempts++ === 0 ? 0 : 1, checkboxChecked: false };
    };
  });
  const add = page.getByRole('button', { name: 'Add Hello Yokai' });
  await add.click();
  await page.locator('button:enabled').filter({ hasText: 'Add Hello Yokai' }).waitFor();
  assert.equal(await page.getByText('No extensions added.').count(), 1);
  await add.click();
  await page.getByRole('button', { name: 'Disable' }).waitFor();

  await page.locator('aside').getByRole('button', { name: 'Hello Yokai' }).click();
  await page.getByText('Greetings sent: 0', { exact: true }).waitFor();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await page.getByRole('searchbox', { name: 'Search commands' }).fill('say hello');
  await page.keyboard.press('Enter');
  await page.getByText('Hello from Yokai! Greeting 1.', { exact: true }).waitFor();
  await page.getByText('Greetings sent: 1', { exact: true }).waitFor();

  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  await page.getByLabel('JSON input').fill('{"text":1}');
  await page.getByRole('button', { name: 'Run tool' }).click();
  await page.getByText(/INVALID_INPUT/).waitFor();
  await page.getByLabel('JSON input').fill('{"text":"hello desktop"}');
  await page.getByRole('button', { name: 'Run tool' }).click();
  await page.locator('pre[aria-label="Tool result"]').filter({ hasText: 'hello desktop' }).waitFor();
  const result = await page.getByLabel('Tool result').textContent();
  assert.deepEqual(JSON.parse(result ?? ''), { echo: 'hello desktop' });

  await page.getByRole('button', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Disable' }).click();
  await page.getByText('No views available.').waitFor();
  await page.getByRole('button', { name: 'Enable', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Command palette' }).click();
  await page.getByText('Enable an extension to add commands.').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  await page.getByText('No tools available.').waitFor();

  await page.getByRole('button', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Enable', exact: true }).click();
  await page.locator('aside').getByRole('button', { name: 'Hello Yokai' }).click();
  await page.getByText('Greetings sent: 0', { exact: true }).waitFor();
  assert.deepEqual(rendererErrors, []);
});
