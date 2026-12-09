import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { _electron as electron } from 'playwright-core';
import { macWindowChrome } from '@yokai/workbench-contract';
import { cursorAcp } from '../src/config/constants';

async function launchWorkbench(context: TestContext, useCursorFixture = false) {
  const profile = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-desktop-')));
  const workspace = path.join(profile, 'workspace');
  const executable = path.join(profile, 'cursor-fixture.mjs');
  if (useCursorFixture) {
    await mkdir(workspace);
    await copyFile(path.resolve('test/fixtures/cursor-acp.mjs'), executable);
    await chmod(executable, 0o700);
  }
  const application = await electron.launch({
    args: [`--user-data-dir=${profile}`, '.'],
    cwd: process.cwd(),
    env: {
      ...process.env,
      PATH: [path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter),
      [cursorAcp.executableEnv]: executable,
    },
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
  return { application, page, workspace };
}

test('desktop connects a Cursor ACP thread through the native workspace picker and typed bridge', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const newThread = page.getByRole('button', { name: 'New thread', exact: true });
  await newThread.and(page.locator(':enabled')).press('Enter');
  const cursor = page.getByRole('button', { name: 'Cursor', exact: true });
  await cursor.click();
  await page.getByRole('heading', { name: 'Cursor session 1', exact: true }).waitFor();
  const message = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await message.fill('approve');
  await send.click();
  await log.getByLabel('Operation details').filter({ hasText: 'sample.txt' }).waitFor();
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText(/Cursor turn 1. Permission outcome: once/).waitFor();
  await message.fill('stop');
  await send.click();
  await log.getByText('Cursor turn 2.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  await message.fill('hello');
  await send.click();
  await log.getByText(/Cursor turn 3. Reply received/).waitFor();
});

test('Home creates a named multi-folder project and runs Cursor in the chosen source folder', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true);
  const userData = await application.evaluate(({ app }) => app.getPath('userData'));
  assert.equal(await realpath(userData), path.dirname(workspace));
  const notes = path.join(userData, 'notes');
  const scratch = path.join(userData, 'scratch');
  await Promise.all([mkdir(notes), mkdir(scratch)]);
  await application.evaluate(({ dialog }, folders) => {
    let picks = 0;
    dialog.showOpenDialog = async (_owner, options?: Electron.OpenDialogOptions) => {
      if (options?.buttonLabel !== 'Add folders' || !options.properties?.includes('multiSelections')) {
        throw new Error('Expected the multi-folder picker; Cursor should use its selected project folder.');
      }
      picks++;
      return { canceled: false, filePaths: picks === 1 ? folders.slice(0, 2) : [folders[0]!, folders[2]!] };
    };
  }, [workspace, notes, scratch]);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true, level: 1 });
  const projectName = 'Research workspace';
  const project = page.getByRole('group', { name: projectName, exact: true });
  const projectLink = project.getByRole('link', { name: projectName, exact: true });
  await button('Add project').click();
  const modal = page.getByRole('dialog', { name: 'New project' });
  const name = modal.getByRole('textbox', { name: 'Project name' });
  const create = modal.getByRole('button', { name: 'Create project' });
  await modal.waitFor();
  assert.equal(await create.isEnabled(), false);
  await name.fill('Cancelled project');
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await modal.waitFor({ state: 'hidden' });
  await button('Add project').click();
  await modal.waitFor();
  assert.equal(await name.inputValue(), '');
  await name.fill(projectName);
  assert.equal(await create.isEnabled(), false);
  const folders = modal.getByRole('list', { name: 'Selected source folders' });
  const addFolders = modal.getByRole('button', { name: 'Add folders' });
  await addFolders.click();
  await folders.getByText(/^notes · /).waitFor();
  await addFolders.click();
  await folders.getByRole('button', { name: /^Remove scratch · / }).click();
  assert.equal(await folders.getByRole('listitem').count(), 2);
  await create.click();
  await modal.waitFor({ state: 'hidden' });
  await heading(projectName).waitFor();
  await projectLink.waitFor();
  assert.equal(await projectLink.count(), 1);

  assert.equal(await button('New thread').count(), 1);
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Cursor working folder' }).selectOption({ index: 1 });
  await button('Cursor').click();
  await heading('Cursor session 1').waitFor();
  await project.getByRole('link', { name: 'Cursor session 1' }).waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('workspace');
  await button('Send message').click();
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Workspace: notes/).waitFor();
  await button('New thread').click();
  await button('Mock agent').click();
  await heading('Mock session 1').waitFor();
  await project.getByRole('link', { name: 'Mock session 1' }).waitFor();
  await page.reload();
  await project.getByRole('link', { name: 'Cursor session 1' }).waitFor();
  await projectLink.click();
  await page.getByRole('main').getByText(/^notes · /).waitFor();
  await button('Remove project').click();
  await heading('Draft release notes').waitFor();
  assert.equal(await project.isVisible(), false);
  await page.getByRole('navigation', { name: 'Other sessions' }).getByRole('link', { name: 'Cursor session 1' }).waitFor();
});

test('desktop workbench trusts the sample on consent and runs its command, view and tool', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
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

test('Home streams mock agent turns, persists across navigation, and supports approval, stopping and recovery', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const message = page.getByRole('textbox', { name: 'Message' });
  const scenario = page.getByRole('combobox', { name: 'Scenario' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const complete = page.getByRole('status').filter({ hasText: 'Response complete.' });
  const firstThread = page.getByRole('link', { name: 'Mock session 1' });
  const secondThread = page.getByRole('link', { name: 'Mock session 2' });

  async function send(text: string, mode: 'reply' | 'approval' | 'failure' = 'reply') {
    await scenario.selectOption(mode);
    await message.fill(text);
    await button('Send message').click();
    await button('Stop response').waitFor();
  }

  await button('New thread').click();
  await heading('Mock session 1').waitFor();
  // Observe the DOM before sending so the test can distinguish streaming from a final-only render.
  const streamed = page.evaluate(() => new Promise<boolean>((resolve) => {
    const log = document.querySelector('[aria-label="Agent conversation"]');
    if (!log) { resolve(false); return; }
    const observer = new MutationObserver(() => {
      const text = log.textContent ?? '';
      if (text.includes('Mock agent received your prompt.')) {
        observer.disconnect();
        resolve(!text.includes('Mock response complete.'));
      }
    });
    observer.observe(log, { subtree: true, childList: true, characterData: true });
    setTimeout(() => { observer.disconnect(); resolve(false); }, 5000);
  }));
  await send('First prompt');
  assert.equal(await streamed, true);
  await complete.waitFor();
  await log.getByText(/Prompt: First prompt/).waitFor();
  await message.fill('Draft kept when switching');

  await button('New thread').click();
  await heading('Mock session 2').waitFor();
  assert.equal(await message.inputValue(), '');
  await send('Request a check', 'approval');
  await log.getByRole('heading', { name: 'Approval required' }).waitFor();

  await firstThread.click();
  assert.equal(await message.inputValue(), 'Draft kept when switching');
  await log.getByText(/Prompt: First prompt/).waitFor();
  await secondThread.click();
  await button('Deny').click();
  await log.getByText(/Approval denied. The simulated check was skipped/).waitFor();
  await complete.waitFor();

  await send('Allow a check', 'approval');
  await button('Allow once').click();
  await log.getByText(/Approval received/).waitFor();
  await complete.waitFor();

  await send('Stop a check', 'approval');
  await button('Allow once').waitFor();
  await button('Stop response').click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  assert.equal(await button('Allow once').isVisible(), false);

  await send('Fail a turn', 'failure');
  await log.getByText(/The mock agent simulated a failure/).waitFor();
  await send('Try again');
  await log.getByText(/Prompt: Try again/).waitFor();
  await complete.waitFor();
  await page.reload();
  await heading('Mock session 2').waitFor();
  await log.getByText(/Prompt: Try again/).waitFor();
  assert.deepEqual(errors, []);
});

test('sidebar footer and history controls remain usable when collapsed', { timeout: 30_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const sidebar = page.getByRole('complementary', { name: 'Workbench sidebar' });
  const footer = sidebar.locator('footer');
  const settings = footer.getByRole('link', { name: 'Settings' });

  await heading('Draft release notes').waitFor();
  if (process.platform === 'darwin') {
    const chrome = await application.evaluate(({ BrowserWindow }) => {
      const owner = BrowserWindow.getAllWindows()[0];
      if (!owner) throw new Error('Workbench window unavailable');
      return { lights: owner.getWindowButtonPosition(), offset: owner.getContentBounds().y - owner.getBounds().y };
    });
    assert.deepEqual(chrome.lights, macWindowChrome.trafficLightPosition);
    assert.equal(chrome.offset, 0);
    assert.equal(await page.locator('.workspace-header').evaluate((header) => header.getBoundingClientRect().top), 0);
  }
  assert.equal(await button('Back').isDisabled(), true);
  assert.equal(await button('Forward').isDisabled(), true);
  await footer.getByRole('img', { name: 'Yokai' }).waitFor();
  assert.equal(await footer.evaluate((element) =>
    element.getBoundingClientRect().bottom === element.parentElement?.getBoundingClientRect().bottom), true);

  const separator = page.getByRole('separator', { name: 'Resize left sidebar' });
  const appSections = sidebar.getByRole('navigation', { name: 'App sections' });
  const homeIcon = appSections.getByRole('link', { name: 'Home', exact: true });
  const expandedIcon = await homeIcon.boundingBox();
  assert.ok(expandedIcon);
  await separator.press('ArrowRight');
  await sidebar.getByRole('link', { name: 'Plan extension settings' }).click();
  await settings.click();
  await heading('Settings').waitFor();
  await button('Reset sidebar widths').click();
  assert.equal(await button('Reset sidebar widths').isDisabled(), true);
  await page.getByRole('checkbox', { name: 'Show Browser and Files on Home' }).uncheck();
  await page.getByRole('checkbox', { name: 'Show left sidebar' }).uncheck();
  assert.equal(await settings.isVisible(), true);
  assert.equal(await button('Expand left sidebar').isVisible(), true);
  const back = await button('Back').boundingBox();
  const forward = await button('Forward').boundingBox();
  const toggle = await button('Expand left sidebar').boundingBox();
  const rail = await sidebar.boundingBox();
  const section = await sidebar.getByRole('link', { name: 'Home', exact: true }).boundingBox();
  const title = await heading('Settings').boundingBox();
  const toolbar = await sidebar.locator('.sidebar-toolbar').boundingBox();
  const header = await page.locator('.workspace-header').boundingBox();
  assert.ok(back && forward && toggle && rail && section && title && toolbar && header);
  assert.equal(back.y, forward.y);
  assert.equal(toggle.y, back.y);
  assert.ok(toggle.x < back.x && back.x < forward.x);
  assert.ok(rail.width < 64 && section.y > forward.y + forward.height);
  assert.equal(section.x, expandedIcon.x);
  assert.equal(section.y, expandedIcon.y);
  assert.ok(title.x >= forward.x + forward.width);
  assert.ok(header.x >= toolbar.x + toolbar.width, 'Workspace drag area must not overlap sidebar controls');

  await button('Expand left sidebar').click();
  await separator.waitFor();
  assert.equal(await page.getByRole('checkbox', { name: 'Show left sidebar' }).isChecked(), true);
  await button('Collapse left sidebar').click();
  assert.equal(await page.getByRole('checkbox', { name: 'Show left sidebar' }).isChecked(), false);

  await button('Back').click();
  await heading('Plan extension settings').waitFor();
  assert.equal(await page.getByRole('complementary', { name: 'Additional windows' }).isVisible(), false);
  await button('Back').click();
  await heading('Draft release notes').waitFor();
  assert.equal(await button('Back').isDisabled(), true);
  await button('Forward').click();
  await heading('Plan extension settings').waitFor();
  await button('Forward').click();
  await heading('Settings').waitFor();
  assert.equal(await button('Forward').isDisabled(), true);
  await sidebar.getByRole('link', { name: 'Tools', exact: true }).click();
  await heading('Tools').waitFor();
  assert.equal(await button('Expand left sidebar').isVisible(), true);
  assert.equal(await page.getByRole('region', { name: 'Tools sidebar' }).isVisible(), false);
  await button('Expand left sidebar').click();
  await page.getByRole('region', { name: 'Tools sidebar' }).waitFor();
  await appSections.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('region', { name: 'Extensions sidebar' }).waitFor();
  assert.deepEqual(await homeIcon.boundingBox(), expandedIcon);
});

test('macOS fullscreen reclaims the traffic-light inset in both sidebar layouts',
  { skip: process.platform !== 'darwin', timeout: 30_000 }, async (context) => {
    const { application, page } = await launchWorkbench(context);
    const toolbar = page.locator('.sidebar-toolbar');
    const title = page.getByRole('heading', { name: 'Draft release notes', exact: true });
    const button = (name: string) => toolbar.getByRole('button', { name, exact: true });
    const left = async (name: string) => {
      const box = await button(name).boundingBox();
      assert.ok(box);
      return box.x;
    };
    const fullscreen = async (enabled: boolean) => {
      // Trigger Electron's window events without depending on a macOS Spaces animation in CI.
      await application.evaluate(({ BrowserWindow }, value) => {
        const owner = BrowserWindow.getAllWindows()[0];
        if (!owner) throw new Error('Workbench window unavailable');
        owner.emit(value ? 'enter-full-screen' : 'leave-full-screen');
      }, enabled);
      await page.locator(`.workspace-shell[data-fullscreen="${enabled}"]`).waitFor();
    };

    await title.waitFor();
    const windowedToggle = await left('Collapse left sidebar');
    const windowedBack = await left('Back');
    const windowedForward = await left('Forward');
    await fullscreen(true);
    assert.ok(await left('Collapse left sidebar') < windowedToggle);
    assert.equal(await left('Forward'), windowedForward);
    assert.equal(await left('Back'), windowedBack);

    await button('Collapse left sidebar').click();
    const fullscreenTitle = await title.boundingBox();
    assert.ok(fullscreenTitle);
    assert.ok(await left('Expand left sidebar') < windowedToggle);
    const compactBack = await button('Back').boundingBox();
    const compactForward = await button('Forward').boundingBox();
    assert.ok(compactBack && compactForward && compactBack.y === compactForward.y);
    assert.ok(compactForward.x < windowedForward);

    await fullscreen(false);
    const windowedTitle = await title.boundingBox();
    assert.ok(windowedTitle && windowedTitle.x > fullscreenTitle.x);
    assert.equal(await left('Expand left sidebar'), windowedToggle);
    await button('Expand left sidebar').click();
    assert.equal(await left('Back'), windowedBack);
  });
