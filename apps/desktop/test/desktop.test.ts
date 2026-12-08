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
  const nav = page.getByRole('navigation', { name: 'App sections' });
  const main = page.getByRole('main');
  const utility = page.getByRole('complementary', { name: 'Additional windows' });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('heading', { name: 'Draft release notes', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => typeof Reflect.get(window, 'require')), 'undefined');
  assert.equal(await page.evaluate(() => typeof Reflect.get(window, 'process')), 'undefined');
  assert.equal(await page.evaluate(() => window.location.origin), 'yokai://workbench');

  // A long thread scrolls to its latest message while the input and docked shell stay put.
  const composer = page.getByRole('region', { name: 'Message composer' });
  const message = composer.getByRole('textbox', { name: 'Message' });
  const composerTop = await composer.evaluate((element) => element.getBoundingClientRect().top);
  await message.focus();
  assert.equal(await message.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  assert.ok(await composer.evaluate((element) => element.matches(':focus-within')));
  for (let index = 0; index < 9; index++) {
    await message.fill(`Follow-up ${index + 1}. ${'Review the extension and its registered tools. '.repeat(9)}`);
    await message.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
  }
  const log = page.getByRole('log', { name: 'Sample conversation' });
  await page.waitForFunction(() => {
    const log = document.querySelector('[role="log"]');
    return log && log.scrollTop > 0 && log.scrollHeight - log.clientHeight - log.scrollTop <= 1;
  });
  assert.ok(await log.getByText(/^Follow-up 9\./).isVisible());
  assert.equal(await composer.evaluate((element) => element.getBoundingClientRect().top), composerTop);
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), await page.evaluate(() => window.innerHeight));

  const leftDivider = page.getByRole('separator', { name: 'Resize left sidebar' });
  const rightDivider = page.getByRole('separator', { name: 'Resize right sidebar' });
  const width = (divider: typeof leftDivider) => divider.getAttribute('aria-valuenow').then(Number);
  const previousLeft = await width(leftDivider);
  const previousRight = await width(rightDivider);
  const handle = await leftDivider.boundingBox();
  assert.ok(handle);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  assert.deepEqual(await leftDivider.evaluate((element) => ({
    outline: getComputedStyle(element).outlineStyle,
    guide: getComputedStyle(element, '::after').width,
  })), { outline: 'none', guide: '1px' });
  await page.mouse.move(handle.x + handle.width / 2 + 56, handle.y + handle.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.equal(await width(leftDivider), previousLeft + 56);
  assert.equal(await width(rightDivider), previousRight);
  assert.equal(await page.locator('#workbench-sidebar').evaluate((element) => element.getBoundingClientRect().width), previousLeft + 56);

  await rightDivider.press('ArrowLeft');
  assert.equal(await rightDivider.evaluate((element) => {
    const guide = getComputedStyle(element, '::after');
    return guide.content === '""' && guide.width === '1px';
  }), true);
  assert.ok(await width(rightDivider) > previousRight);
  assert.equal(await width(leftDivider), previousLeft + 56);
  await rightDivider.press('End');
  await leftDivider.press('End');
  assert.equal(await leftDivider.getAttribute('aria-valuenow'), await leftDivider.getAttribute('aria-valuemax'));
  assert.ok(await main.evaluate((element) => element.getBoundingClientRect().width) >= 360);
  const retainedLeft = await width(leftDivider);
  const retainedRight = await width(rightDivider);

  await utility.getByRole('tab', { name: 'Files' }).click();
  await utility.getByRole('button', { name: 'yokai.json' }).click();
  await utility.getByLabel('Selected file preview').filter({ hasText: 'sdkVersion' }).waitFor();
  await button('Collapse right sidebar').click();
  assert.equal(await utility.isVisible(), false);
  assert.equal(await rightDivider.isVisible(), false);
  await button('Expand right sidebar').click();
  assert.equal(await width(rightDivider), retainedRight);
  await button('Collapse right sidebar').click();
  await button('Collapse left sidebar').click();
  assert.equal(await page.getByRole('navigation', { name: 'Yokai workspace' }).isVisible(), false);
  await button('Expand left sidebar').click();
  assert.equal(await width(leftDivider), retainedLeft);
  await main.getByRole('link', { name: 'Set up Hello Yokai' }).click();
  await main.getByRole('heading', { name: 'Installed extensions' }).waitFor();
  assert.equal(await utility.isVisible(), false);
  assert.equal(await button('Expand right sidebar').isVisible(), false);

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
  assert.equal(await main.getByText('No extensions added.').count(), 1);
  await add.click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await button('Disable').waitFor();
  await main.getByRole('link', { name: 'Hello Yokai View' }).click();
  const viewUrl = page.url();
  assert.match(viewUrl, /#\/views\/example\.hello\.panel$/);
  await page.reload();
  await page.getByText('Greetings sent: 0', { exact: true }).waitFor();

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox', { name: 'Search commands' }).fill('say hello');
  await page.keyboard.press('Enter');
  await page.getByText('Hello from Yokai! Greeting 1.', { exact: true }).waitFor();
  await page.getByText('Greetings sent: 1', { exact: true }).waitFor();
  await button('Dismiss message').click();

  await nav.getByRole('link', { name: 'Tools' }).click();
  assert.equal(await utility.isVisible(), false);
  const output = page.getByLabel('Tool result');
  await button('Run tool').click();
  await output.filter({ hasText: 'Hello Yokai' }).waitFor();
  await page.getByLabel('JSON input').fill('{"text":1}');
  await button('Run tool').click();
  await page.getByText(/INVALID_INPUT/).waitFor();
  await button('Use example').click();
  assert.deepEqual(JSON.parse(await page.getByLabel('JSON input').inputValue()), { text: 'Hello Yokai' });
  await page.getByLabel('JSON input').fill('{"text":"hello desktop"}');
  await button('Run tool').click();
  await output.filter({ hasText: 'hello desktop' }).waitFor();
  assert.deepEqual(JSON.parse(await output.textContent() ?? ''), { echo: 'hello desktop' });

  await nav.getByRole('link', { name: 'Extensions' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await button('Disable').click();
  await button('Enable').waitFor();
  await button('Command palette').click();
  await page.getByText('Enable an extension to add commands.').waitFor();
  await page.keyboard.press('Escape');
  await nav.getByRole('link', { name: 'Tools' }).click();
  await page.getByText('No tools available.').waitFor();

  await main.getByRole('link', { name: 'Manage extensions' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await button('Enable').click();
  await main.getByRole('link', { name: 'Hello Yokai View' }).click();
  await page.getByText('Greetings sent: 0', { exact: true }).waitFor();
  await nav.getByRole('link', { name: 'Home' }).click();
  await utility.getByRole('tab', { name: 'Files' }).click();
  await main.getByRole('link', { name: 'Open Hello Yokai' }).waitFor();
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(800, 600));
  await button('Jump to Browser and Files').click();
  assert.equal(await utility.getByRole('tab', { name: 'Files' }).evaluate((element) => element === document.activeElement), true);
  assert.deepEqual(rendererErrors, []);
});
