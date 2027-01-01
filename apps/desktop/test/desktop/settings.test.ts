import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, copyFile, mkdir, readdir, readFile, writeFile, symlink } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { Page } from 'playwright-core';
import type { DesktopApi, Preferences } from '@yokai/workbench-contract';
import { codexCli, grokAcp } from '../../src/config/constants';
import { filesProfile, inService, launchWorkbench, openProviderPage, openThread, sidePane } from './workbench';

test('Settings saves provider configuration and applies it on restart', { timeout: 40_000 }, async (context) => {
  const { application, page, profile, relaunch } = await launchWorkbench(context, true, false, { settingsMode: true });
  await application.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async (first: Electron.BrowserWindow | Electron.OpenDialogOptions, second?: Electron.OpenDialogOptions) => {
      const options = second ?? first as Electron.OpenDialogOptions;
      if (options.title !== 'Choose the Grok Build executable' || !options.properties?.includes('openFile')) throw new Error('Unexpected picker');
      return { canceled: false, filePaths: [file] };
    };
  }, path.join(profile, 'grok-fixture.mjs'));

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Settings pages' });
  const main = page.getByRole('main');
  await nav.getByRole('link', { name: 'Appearance' }).click();
  await main.getByRole('switch', { name: 'Show Files on Home' }).click();
  await nav.getByRole('link', { name: 'Providers' }).click();
  assert.equal(await nav.getByRole('link', { name: 'Providers' }).getAttribute('aria-current'), 'page');
  assert.equal(await nav.getByRole('link', { name: 'Appearance', exact: true }).getAttribute('aria-current'), null);
  // Agents share one list and open in place; the sidebar keeps one Providers entry.
  const agent = (name: string) => main.getByRole('button', { name, exact: true });
  await agent('Grok Build').waitFor();
  assert.equal(await main.getByRole('region', { name: 'Codex' }).count(), 0);
  // Local models are turned off, so nothing in Settings offers them.
  for (const name of ['Ollama', 'LM Studio']) assert.equal(await agent(name).count(), 0);
  assert.equal(await main.getByText('Local models').count(), 0);
  assert.equal(await nav.getByRole('link').count(), 14);
  assert.equal(await nav.getByRole('link', { name: 'Tools', exact: true }).count(), 1);
  await agent('Codex').press('Enter');
  await agent('Codex').and(page.locator('[aria-expanded="true"]:focus')).waitFor();
  assert.equal(await nav.getByRole('link', { name: 'Providers' }).getAttribute('aria-current'), 'true');
  const executable = main.getByRole('region', { name: 'Codex' });
  assert.equal(await executable.getByRole('button', { name: 'Choose Codex executable' }).isDisabled(), true);
  await executable.getByText('Set by the launch environment.').waitFor();
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 560));
  await page.waitForFunction(() => window.innerWidth === 760);
  assert.equal(await main.evaluate((element) => element.scrollWidth <= element.clientWidth), true);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1180, 770));
  await openProviderPage(page, 'Grok Build');
  await main.getByRole('button', { name: 'Choose Grok Build executable' }).press('Enter');
  await main.getByText(path.join(profile, 'grok-fixture.mjs'), { exact: true }).waitFor();
  assert.equal(await main.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  const grokSwitch = main.getByRole('switch', { name: 'Enable Grok Build' });
  assert.equal(await grokSwitch.getAttribute('aria-checked'), 'true');
  await grokSwitch.press('Space');
  await grokSwitch.and(page.locator('[aria-checked="false"]:focus')).waitFor();
  await agent('Grok Build').getByText('Off', { exact: true }).waitFor();
  await nav.getByRole('link', { name: 'Providers' }).click();
  assert.equal(await agent('Codex').getByText('Off', { exact: true }).count(), 0);

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await restored.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Appearance' }).click();
  assert.equal(await restored.getByRole('switch', { name: 'Show Files on Home' }).getAttribute('aria-checked'), 'false');
  await openProviderPage(restored, 'Grok Build');
  await restored.getByText(path.join(profile, 'grok-fixture.mjs'), { exact: true }).waitFor();
  assert.equal(await restored.getByRole('switch', { name: 'Enable Grok Build' }).getAttribute('aria-checked'), 'false');
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  const mockTab = restored.getByRole('tab', { name: 'Mock', exact: true });
  await mockTab.waitFor();
  assert.equal(await restored.getByRole('tab', { name: 'Ollama', exact: true }).count(), 0);
  assert.equal(await restored.getByRole('tab', { name: 'Grok Build', exact: true }).count(), 0);
  await restored.keyboard.press('Escape');

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await openProviderPage(restored, 'Grok Build');
  const restoredGrokSwitch = restored.getByRole('switch', { name: 'Enable Grok Build' });
  await restoredGrokSwitch.click();
  await restoredGrokSwitch.and(restored.locator('[aria-checked="true"]')).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await restored.getByRole('tab', { name: 'Grok Build', exact: true }).waitFor();
  await restored.keyboard.press('Escape');

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await openProviderPage(restored, 'Grok Build');
  await restoredGrokSwitch.click();
  await restoredGrokSwitch.and(restored.locator('[aria-checked="false"]')).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await mockTab.waitFor();
  assert.equal(await restored.getByRole('tab', { name: 'Grok Build', exact: true }).count(), 0);
  await restored.keyboard.press('Escape');

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await openProviderPage(restored, 'Grok Build');
  await restoredGrokSwitch.click();
  await restoredGrokSwitch.and(restored.locator('[aria-checked="true"]')).waitFor();
  const reenabled = await relaunch();
  await reenabled.getByRole('button', { name: 'New thread', exact: true }).click();
  await reenabled.getByRole('button', { name: 'Model', exact: true }).click();
  await reenabled.getByRole('tab', { name: 'Grok Build', exact: true }).waitFor();
});

test('Settings installs an agent with its vendor script after confirmation and starts using it', { timeout: 30_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, {
    settingsMode: true, editableCodex: true, toolsOnly: true,
    async prepareProfile(directory) {
      const tools = path.join(directory, 'tools');
      await mkdir(tools);
      await symlink(process.execPath, path.join(tools, 'node'));
      // Stands in for the download, so the vendor's address is never reached.
      await writeFile(path.join(tools, 'curl'), `#!/bin/sh
cat <<'SCRIPT'
mkdir -p "$HOME/.local/bin"
cp ${JSON.stringify(path.resolve('test/fixtures/codex-server.mjs'))} "$HOME/.local/bin/codex"
chmod +x "$HOME/.local/bin/codex"
SCRIPT
`, { mode: 0o755 });
    },
  });
  await application.evaluate(({ clipboard }) => {
    const state = globalThis as unknown as { copied: string[] };
    state.copied = [];
    clipboard.writeText = async (text: string) => { state.copied.push(text); };
  });
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const main = page.getByRole('main');
  await openProviderPage(page, 'Codex');
  const codex = main.getByRole('region', { name: 'Codex' });
  const command = 'curl -fsSL https://chatgpt.com/codex/install.sh | sh';
  await codex.getByRole('button', { name: 'Copy Codex command' }).click();
  await page.getByRole('status').filter({ hasText: 'Copied' }).waitFor({ state: 'attached' });
  assert.deepEqual(await application.evaluate(() => (globalThis as unknown as { copied: string[] }).copied), [command]);
  const install = codex.getByRole('button', { name: 'Install Codex' });
  const ask = async () => {
    const asked = application.waitForEvent('window');
    await install.click();
    const prompt = await asked;
    await prompt.getByRole('alertdialog', { name: 'Install Codex?' }).waitFor();
    assert.ok((await prompt.getByRole('list', { name: 'Details' }).textContent())?.includes(command));
    return prompt;
  };
  let prompt = await ask();
  let closed = prompt.waitForEvent('close');
  await prompt.getByRole('button', { name: 'Cancel' }).click();
  await closed;
  await page.waitForTimeout(300);
  assert.equal(await install.isVisible(), true);
  await assert.rejects(readFile(path.join(profile, ...codexCli.defaultExecutable)));

  prompt = await ask();
  closed = prompt.waitForEvent('close');
  await prompt.getByRole('button', { name: 'Install', exact: true }).click();
  await closed;
  await install.waitFor({ state: 'detached' });
  await codex.getByRole('switch', { name: 'Enable Codex' }).waitFor();
  const snapshot = await page.evaluate(() => (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined));
  assert.equal(snapshot.ok && snapshot.value.codexAvailable, true);
});

test('A provider update shows on the rail and runs after it is confirmed', { timeout: 30_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, {
    settingsMode: true, editableClaude: true, toolsOnly: true,
    service: inService(() => { globalThis.fetch = async () => new Response('2.0.0\n'); }, null),
    async prepareProfile(directory) {
      await mkdir(path.join(directory, '.local', 'bin'), { recursive: true });
      await writeFile(path.join(directory, '.local', 'bin', 'claude'), `#!/bin/sh
case "$*" in
  --version) cat "$HOME/version" 2>/dev/null || echo 1.0.0 ;;
  "auth status") echo '{"loggedIn":true}' ;;
  update) echo 2.0.0 > "$HOME/version" ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
    },
  });
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const main = page.getByRole('main');
  await openProviderPage(page, 'Claude Code');
  await main.getByText(/^1\.0\.0\. /).waitFor();
  const notice = page.getByRole('button', { name: '1 provider update' });
  assert.equal(await notice.count(), 0);
  await main.getByRole('button', { name: 'Check for updates' }).click();
  await notice.click({ timeout: 20_000 });
  const dialog = page.getByRole('dialog', { name: 'Update Claude Code' });
  await dialog.getByText('claude update', { exact: true }).waitFor();
  const asked = application.waitForEvent('window');
  await dialog.getByRole('button', { name: 'Update', exact: true }).click();
  const prompt = await asked;
  await prompt.getByRole('alertdialog', { name: 'Update Claude Code?' }).waitFor();
  await prompt.getByRole('button', { name: 'Update', exact: true }).click();
  await dialog.getByText('Updated', { exact: true }).waitFor();
  assert.equal((await readFile(path.join(profile, 'version'), 'utf8')).trim(), '2.0.0');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await notice.waitFor({ state: 'detached' });
});

test('choosing and resetting a provider executable refreshes its models without a restart', { timeout: 25_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, {
    settingsMode: true,
    async prepareProfile(directory) {
      const defaultExecutable = path.join(directory, ...grokAcp.defaultExecutable);
      await mkdir(path.dirname(defaultExecutable), { recursive: true });
      await copyFile(path.resolve('test/fixtures/grok-acp.mjs'), defaultExecutable);
      await chmod(defaultExecutable, 0o700);
      const fixture = await readFile(defaultExecutable, 'utf8');
      await writeFile(path.join(directory, 'replacement-grok'), fixture.replace("const fastName = 'Fast'", "const fastName = 'Replacement model'"), { mode: 0o700 });
    },
  });
  const replacement = path.join(profile, 'replacement-grok');
  await application.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, replacement);

  const settings = page.getByRole('link', { name: 'Settings', exact: true });
  const restart = page.getByRole('button', { name: 'Restart Yokai' });
  const chooseModel = page.getByRole('button', { name: 'Model', exact: true });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Fast', exact: true }).waitFor();
  await page.keyboard.press('Escape');

  await settings.click();
  await openProviderPage(page, 'Grok Build');
  await page.getByRole('button', { name: 'Choose Grok Build executable' }).click();
  await page.getByText(replacement, { exact: true }).waitFor();
  assert.equal(await restart.count(), 0);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Replacement model', exact: true }).waitFor();
  assert.equal(await page.getByRole('option', { name: 'Fast', exact: true }).count(), 0);
  await page.keyboard.press('Escape');

  await settings.click();
  await openProviderPage(page, 'Grok Build');
  await page.getByRole('button', { name: 'Use the default Grok Build executable' }).click();
  await page.getByRole('button', { name: 'Use the default Grok Build executable' }).waitFor({ state: 'detached' });
  assert.equal(await restart.count(), 0);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Fast', exact: true }).waitFor();
  assert.equal(await page.getByRole('option', { name: 'Replacement model', exact: true }).count(), 0);
});

test('shortcuts run actions, show as hints and can be changed in Settings', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { application, page, relaunch } = await launchWorkbench(context, false, false, { prepareProfile: filesProfile(projectId, sessionId, secondId) });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  await openThread(page, 'Files conversation', 'saved draft');
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const press = (keys: string, on: Page = page) => on.keyboard.press(mod + '+' + keys);
  const pane = sidePane(page);

  await press('b');
  await page.getByRole('button', { name: 'Expand left sidebar' }).waitFor();
  await press('b');
  await page.getByRole('button', { name: 'Collapse left sidebar' }).waitFor();

  await press('Alt+b');
  await page.getByRole('button', { name: 'Expand right sidebar' }).waitFor();
  const tabs = pane.getByRole('tablist', { name: 'Open tabs' });
  await press('Shift+d');
  await tabs.getByRole('tab', { name: 'Changes', exact: true, selected: true }).waitFor();
  await press('Shift+e');
  await tabs.getByRole('tab', { name: 'Files', selected: true }).waitFor();
  const count = await tabs.getByRole('tab').count();
  await press('Alt+t');
  await tabs.getByRole('tab').nth(count).waitFor();
  assert.equal(await tabs.getByRole('tab').count(), count + 1);
  await press('Alt+w');
  await tabs.getByRole('tab').nth(count).waitFor({ state: 'detached' });
  assert.equal(await tabs.getByRole('tab').count(), count);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Files' }).waitFor();
  await page.keyboard.press('Escape');

  await press('Shift+s');
  await page.getByRole('button', { name: 'Summary', exact: true, expanded: true }).waitFor();
  await press('Shift+s');
  await page.getByRole('button', { name: 'Thread actions' }).click();
  await page.getByRole('menuitem', { name: 'Review changes' }).waitFor();
  await page.keyboard.press('Escape');

  await press('k');
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('combobox').fill('focus message');
  await search.getByRole('option', { name: 'Focus message box' }).waitFor();
  await page.keyboard.press('Enter');
  const message = page.getByRole('textbox', { name: 'Message' });
  await search.waitFor({ state: 'hidden' });
  await message.and(page.locator(':focus')).waitFor();
  await press('n');
  await page.getByRole('heading', { name: /^What’s next/ }).waitFor();
  await press('Shift+m');
  await page.getByRole('combobox', { name: 'Search agents or models' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Search agents or models' }).waitFor({ state: 'hidden' });
  await press('Shift+o');
  await page.getByRole('option', { name: /^No project/ }).waitFor();
  await page.keyboard.press('Escape');
  await press('Shift+BracketRight');
  await message.waitFor();
  await press('BracketLeft');
  await page.getByRole('heading', { name: /^What’s next/ }).waitFor();

  await press('Slash');
  await page.getByRole('heading', { name: 'Shortcuts', exact: true }).waitFor();
  const change = (label: string) => page.getByRole('button', { name: new RegExp('^Change shortcut for ' + label + ',') });
  await change('Toggle left sidebar').click();
  await press('c');
  await page.getByRole('alert').filter({ hasText: 'kept for the system' }).waitFor();
  await change('Toggle left sidebar').click();
  await press('k');
  await page.getByRole('alert').filter({ hasText: 'is used by Search' }).waitFor();
  await page.getByRole('button', { name: 'Move it here' }).click();
  await page.getByRole('button', { name: /^Change shortcut for Search, not set/ }).waitFor();
  await press('k');
  await page.getByRole('button', { name: 'Expand left sidebar' }).waitFor();
  assert.equal(await page.getByRole('dialog', { name: 'Search' }).count(), 0);
  await press('k');

  const after = await relaunch();
  await after.getByRole('link', { name: 'Settings', exact: true }).click();
  await after.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Shortcuts' }).click();
  await after.getByRole('button', { name: /^Change shortcut for Search, not set/ }).waitFor();
  await after.getByRole('button', { name: 'Reset shortcut for Search' }).click();
  await after.getByRole('button', { name: /^Change shortcut for Toggle left sidebar, not set/ }).waitFor();
  await after.getByRole('button', { name: 'Reset all' }).click();
  await press('b', after);
  await after.getByRole('button', { name: 'Expand left sidebar' }).waitFor();
});

test('settings shape a new thread and a queued message, and clear trust and history', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace, profile } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog, shell }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    shell.showItemInFolder = () => {};
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const input = page.getByRole('textbox', { name: 'Message' });
  const pages = page.getByRole('navigation', { name: 'Settings pages' });
  const openSettings = async (name: string) => {
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await pages.getByRole('link', { name, exact: true }).click();
    await page.getByRole('heading', { name, level: 1 }).waitFor();
  };
  const choose = async (label: string, option: string) => {
    await page.getByRole('combobox', { name: label, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };

  await openSettings('Git');
  const commitPrompt = page.getByRole('textbox', { name: 'Commit message prompt' });
  const standard = await commitPrompt.inputValue();
  assert.match(standard, /^Write a Git commit message/);
  await commitPrompt.fill('Use Conventional Commits.');
  await commitPrompt.blur();
  await button('Use the default').waitFor();
  await openSettings('General');
  await openSettings('Git');
  assert.equal(await commitPrompt.inputValue(), 'Use Conventional Commits.');
  await button('Use the default').click();
  await button('Use the default').waitFor({ state: 'detached' });
  assert.equal(await commitPrompt.inputValue(), standard);
  await openSettings('Permissions');
  await page.getByRole('radiogroup', { name: 'Access level for new threads' }).getByRole('radio', { name: 'Accept edits' }).click();
  await openSettings('General');
  await page.getByRole('radio', { name: 'Queue' }).click();
  await page.getByRole('switch', { name: 'Confirm before deleting a thread' }).click();
  // Found from any page, and changed where it is found.
  const settingsSearch = page.getByRole('searchbox', { name: 'Search settings' });
  await page.keyboard.press('/');
  assert.equal(await settingsSearch.evaluate((element) => element === document.activeElement), true);
  assert.equal(await settingsSearch.inputValue(), '');
  const marked = page.getByRole('navigation', { name: 'Settings pages' }).locator('[aria-current]');
  assert.equal(await marked.count(), 1);
  await settingsSearch.fill('theme');
  // Results come from every page, so none is marked until the search is cleared.
  await page.getByRole('heading', { name: 'Results for “theme”' }).waitFor();
  assert.equal(await marked.count(), 0);
  await page.getByRole('radio', { name: 'Light' }).click();
  await page.locator('html[data-theme="light"]').waitFor();
  // A color theme tints the surfaces and fills the primary button, in either mode.
  await page.getByRole('radio', { name: 'Matcha' }).click();
  const color = (name: string) => page.evaluate((token) => document.documentElement.style.getPropertyValue(`--color-${token}`), name);
  const saved = async () => (JSON.parse(await readFile(path.join(profile, 'workbench', 'preferences.json'), 'utf8')) as { preferences: Preferences }).preferences;
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--color-canvas') === '#fafbf6');
  await openSettings('Appearance');
  await button('Customize').click();
  // The three values change the theme as they are typed, and one that is not a color changes nothing.
  await page.getByRole('textbox', { name: 'Accent color as hex' }).fill('#1f6feb');
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--color-primary') === '#1f6feb');
  await page.getByRole('textbox', { name: 'Accent color as hex' }).fill('blue');
  assert.equal(await color('primary'), '#1f6feb');
  // The swatch opens a picker of the app's own, whose handles work from the keyboard.
  await page.getByRole('button', { name: 'Accent color', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Accent color' });
  await picker.getByRole('slider', { name: /hue/i }).press('ArrowRight');
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--color-primary') !== '#1f6feb');
  assert.match(await page.getByRole('textbox', { name: 'Accent color as hex' }).inputValue(), /^#[0-9a-f]{6}$/);
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden' });
  await page.getByRole('textbox', { name: 'Accent color as hex' }).fill('#1f6feb');
  const line = await color('line');
  await page.getByRole('slider', { name: 'Contrast' }).fill('90');
  assert.notEqual(await color('line'), line);
  assert.equal(await page.getByRole('radiogroup', { name: 'Color theme' }).getByRole('radio', { checked: true }).count(), 0);
  // A pasted dark theme shows in dark mode, and the light one keeps its values.
  await page.getByRole('textbox', { name: 'Paste a theme' }).fill('#101c2c,#f0875a,60');
  await page.locator('html[data-theme="dark"]').waitFor();
  assert.equal(await color('canvas'), '#101c2c');
  await delay(400);
  const { theme, themes } = await saved();
  assert.deepEqual({ theme, themes }, { theme: 'dark', themes: {
    dark: { base: '#101c2c', accent: '#f0875a', contrast: 60 }, light: { base: '#fafbf6', accent: '#1f6feb', contrast: 90 },
  } });
  await page.getByRole('radio', { name: 'Ink' }).click();
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--color-canvas') === '#0f0f0f');

  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Settings workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Settings workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Access', exact: true }).getByText('Accept edits', { exact: true }).waitFor();
  await input.fill('pause');
  await button('Send message').click();
  await button('Stop response').waitFor();
  await input.fill('show mode');
  await input.press('Enter');
  await page.getByText('Queued show mode').waitFor();
  await button('Remove queued message').waitFor();
  // The queued message is sent once the turn it waited for has completed.
  await log.getByText(/Active mode is workspace-write/).waitFor();
  assert.equal(await page.getByText(/^Queued/).count(), 0);

  await openSettings('Data and support');
  // UI SDK squares a named button that holds only an icon, which must not catch one with words.
  assert.deepEqual(await page.locator('main button').evaluateAll((all) => all.filter((element) => element.scrollWidth > element.clientWidth + 1)
    .map((element) => element.getAttribute('aria-label') ?? element.textContent)), []);
  await button('Export: Export threads').click();
  await page.getByText('Exported 1 threads.').waitFor();
  const exported = (await readdir(workspace)).find((name) => name.startsWith('Yokai threads'));
  assert.ok(exported);
  const [file] = await readdir(path.join(workspace, exported));
  assert.match(await readFile(path.join(workspace, exported, file!), 'utf8'), /Active mode is workspace-write/);

  await openSettings('Permissions');
  const revoke = page.getByRole('button', { name: `Revoke ${workspace}`, exact: true });
  await revoke.click();
  await page.getByRole('alertdialog', { name: 'Revoke trust?' }).getByRole('button', { name: 'Revoke', exact: true }).click();
  await revoke.waitFor({ state: 'detached' });

  await openSettings('Data and support');
  await button('Copy diagnostics').click();
  await page.getByRole('status').filter({ hasText: 'Copied' }).waitFor({ state: 'attached' });
  const diagnostics = await application.evaluate(({ clipboard }) => clipboard.readText());
  assert.ok(!diagnostics.includes(workspace) && !diagnostics.includes('show mode'));

  await openSettings('Data and support');
  const asked = application.waitForEvent('window');
  await button('Delete: Delete all threads').click();
  const confirm = await asked;
  await confirm.getByRole('button', { name: /^Delete/ }).click();
  await page.getByText('Deleted 1 threads.').waitFor();

  // A project's override wins over the default, and Reset all settings drops both.
  await openSettings('Projects');
  await page.getByRole('main').getByRole('button', { name: /^Settings workspace/ }).click();
  await choose('Access level', 'Auto');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Access', exact: true }).getByText('Auto', { exact: true }).waitFor();
  await openSettings('Data and support');
  const reset = application.waitForEvent('window');
  await button('Reset: Reset all settings').click();
  await (await reset).getByRole('button', { name: /^Reset/ }).click();
  await page.getByText('Settings are back to their defaults.').waitFor();
  await page.locator('html[data-theme="dark"]').waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Access', exact: true }).getByText('Ask', { exact: true }).waitFor();
});

test('Tools retains a disabled MCP server, tests it on demand and removes it after confirmation', { timeout: 35_000 }, async context => {
  const { application, page, relaunch, current } = await launchWorkbench(context, false, false, { settingsMode: true });
  const open = async (window: Page) => {
    await window.getByRole('link', { name: 'Tools', exact: true }).first().click();
    return window.getByRole('switch', { name: 'Enable tracker' });
  };
  const toggle = await open(page);
  await page.getByRole('button', { name: 'Add server' }).click();
  const dialog = page.getByRole('dialog');
  const paste = async (server: object) => {
    await dialog.getByRole('radio', { name: 'JSON' }).click();
    await dialog.getByRole('textbox', { name: 'Paste a server’s configuration' }).fill(JSON.stringify({ mcpServers: { tracker: server } }));
    await dialog.getByRole('button', { name: 'Continue' }).click();
  };
  // A literal secret is never kept: the form offers a reference in its place.
  await paste({ url: 'https://example.invalid', headers: { Authorization: 'literal' } });
  assert.equal(await dialog.getByRole('textbox', { name: 'Kept in Keychain' }).inputValue(), 'Bearer ${AUTHORIZATION}');
  assert.equal(application.windows().length, 1);
  await paste({ command: process.execPath, args: [path.resolve('test/fixtures/mcp-echo.mjs')] });
  await dialog.getByRole('button', { name: 'Add server' }).click();
  await toggle.click();
  await page.locator('[role="switch"][aria-label="Enable tracker"][aria-checked="false"]').waitFor();
  const restarted = await relaunch();
  const restored = await open(restarted);
  assert.equal(await restored.getAttribute('aria-checked'), 'false');
  const menu = async (action: string) => {
    await restarted.getByRole('button', { name: 'Actions for tracker' }).click();
    await restarted.getByRole('menuitem', { name: action }).click();
  };
  await menu('Test connection');
  await restarted.getByText('1 tool', { exact: true }).waitFor();
  assert.equal(await restored.getAttribute('aria-checked'), 'false');
  const ask = current().waitForEvent('window');
  await menu('Remove');
  await (await ask).getByRole('button', { name: 'Remove', exact: true }).click();
  await restarted.getByText('No MCP servers').waitFor();
});

test('the look of conversations, fonts and Git defaults are changed in Settings', { timeout: 60_000 }, async (context) => {
  const { page, profile } = await launchWorkbench(context, false, true, { settingsMode: true });
  const tools = path.join(profile, 'tools');
  await mkdir(tools, { recursive: true });
  // The person's own tools and accounts are never asked.
  await writeFile(path.join(tools, 'gh'), '#!/bin/sh\necho \'{"login":"mika-tanaka"}\'\n', { mode: 0o700 });
  await writeFile(path.join(tools, 'glab'), '#!/bin/sh\necho "401 Unauthorized" >&2\nexit 1\n', { mode: 0o700 });
  await writeFile(path.join(profile, '.gitconfig'), '[user]\n\tname = Mika Tanaka\n\temail = mika@example.invalid\n');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const main = page.getByRole('main');
  const open = async (name: string) => {
    await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name, exact: true }).click();
    await page.getByRole('heading', { name, level: 1 }).waitFor();
  };
  const choose = async (label: string, option: string) => {
    await main.getByRole('combobox', { name: label, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const sample = main.getByRole('group', { name: 'Sample conversation' });
  const style = (selector: string, name: string) => sample.locator(selector).first().evaluate((element, property) => getComputedStyle(element).getPropertyValue(property), name);

  await open('Appearance');
  const size = await style('pre code', 'font-size');
  assert.equal(size, '13px');
  await choose('Code size', '16 px');
  await page.locator('html[data-code-size="16"]').waitFor();
  assert.equal(await style('pre code', 'font-size'), '16px');
  if (process.platform === 'darwin') {
    await choose('Code font', 'Menlo');
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--font-mono').startsWith('"Menlo", '));
    assert.match(await style('pre code', 'font-family'), /^"?Menlo/);
    await choose('Interface font', 'Verdana');
    await page.waitForFunction(() => getComputedStyle(document.body).fontFamily.startsWith('Verdana'));
    await main.getByRole('button', { name: 'Reset Interface font' }).click();
    await page.waitForFunction(() => !document.documentElement.style.getPropertyValue('--font-sans'));
    // A font without letters of one width is not offered for code.
    await main.getByRole('combobox', { name: 'Code font' }).click();
    await page.getByRole('option', { name: 'Menlo', exact: true }).waitFor();
    assert.equal(await page.getByRole('option', { name: 'Verdana', exact: true }).count(), 0);
    await page.keyboard.press('Escape');
  }

  await open('Conversation');
  assert.equal(await sample.getByRole('table').count(), 0);
  await main.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Open', exact: true }).click();
  await sample.getByRole('table').waitFor();
  await main.getByRole('radio', { name: 'Clock' }).click();
  await sample.getByText(/^\d{1,2}:\d{2}/).first().waitFor();
  await main.getByRole('radio', { name: 'Full' }).click();
  await page.locator('html[data-width="full"]').waitFor();

  await open('Git');
  await main.getByText('Mika Tanaka, mika@example.invalid. From your Git configuration.').waitFor();
  await main.getByText('mika-tanaka on github.com').waitFor();
  await main.getByText('glab auth login').waitFor();
  const prefix = main.getByRole('textbox', { name: 'Branch prefix' });
  await prefix.fill('mika/');
  await main.getByText('mika/add-discount-codes').waitFor();
  await prefix.fill('mika //');
  await main.getByText('Git does not allow this in a branch name.').waitFor();
  assert.equal(await prefix.getAttribute('aria-invalid'), 'true');
  await main.getByRole('textbox', { name: 'Pull request prompt' }).waitFor();
  await main.getByRole('switch', { name: 'Agent writes the title and description' }).click();
  await main.getByRole('textbox', { name: 'Pull request prompt' }).waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.querySelector('main')!.scrollWidth <= document.querySelector('main')!.clientWidth);

  await open('General');
  await main.getByRole('switch', { name: 'Do not disturb' }).click();
  await delay(300);
  const { preferences } = JSON.parse(await readFile(path.join(profile, 'workbench', 'preferences.json'), 'utf8')) as { preferences: Preferences };
  const { branchPrefix, requestWrite, doNotDisturb, activity, timeFormat, codeSize } = preferences;
  assert.deepEqual({ branchPrefix, requestWrite, doNotDisturb, activity, timeFormat, codeSize },
    { branchPrefix: 'mika/', requestWrite: false, doNotDisturb: true, activity: 'open', timeFormat: 'clock', codeSize: 16 });

  const search = page.getByRole('searchbox', { name: 'Search settings' });
  await search.fill('squash');
  await main.getByRole('combobox', { name: 'Switching with uncommitted changes' }).waitFor({ state: 'detached' });
  await search.fill('branch prefix');
  await main.getByRole('textbox', { name: 'Branch prefix' }).waitFor();
});

test('what Settings says of activity, Changes and file previews is what a thread does', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { application, profile, relaunch } = await launchWorkbench(context, false, false, { prepareProfile: filesProfile(projectId, sessionId, secondId) });
  await application.close();
  const root = path.join(profile, 'source');
  const remote = path.join(profile, 'remote.git');
  const git = (...args: string[]) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  git('init', '--quiet', '--initial-branch=main');
  for (const [key, value] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['commit.gpgsign', 'false']]) git('config', key!, value!);
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', remote]);
  git('remote', 'add', 'origin', remote);
  git('push', '--quiet', '--set-upstream', 'origin', 'main');
  await writeFile(path.join(root, 'new.txt'), 'A new file\n');
  await writeFile(path.join(profile, 'workbench', 'preferences.json'), JSON.stringify({ version: 1, preferences: { confirmQuit: false, keepAwake: false, notifyDone: 'never', notifyAsk: 'never',
    activity: 'open', messageTimes: 'always', lineNumbers: false, includeNewFiles: true, pushAfterCommit: true } }));
  const page = await relaunch();
  await openThread(page, 'Files conversation', 'saved draft');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Changes', exact: true }).click();
  await pane.getByRole('checkbox', { name: /new\.txt/ }).and(page.locator('[aria-checked="true"]')).first().waitFor();
  await pane.getByRole('button', { name: /^Commit/ }).first().click();
  await pane.getByRole('textbox', { name: /message/i }).fill('Add a file');
  await pane.getByRole('form', { name: 'Commit' }).getByRole('button', { name: 'Commit and push', exact: true }).click();
  for (let attempt = 0; attempt < 100 && git('log', '-1', '--format=%s', 'origin/main') !== 'Add a file'; attempt++) await delay(100);
  assert.equal(git('log', '-1', '--format=%s', 'origin/main'), 'Add a file');
  assert.equal(git('show', '--name-only', '--format=', 'HEAD'), 'new.txt');

  // The activity of a new turn is open from the start, and stays shut once closed.
  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('edit something');
  await page.getByRole('button', { name: 'Send message' }).click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const summary = log.locator('[data-turn-summary]').last();
  await log.getByRole('region', { name: 'Tool calls' }).last().waitFor();
  assert.equal(await summary.getAttribute('aria-expanded'), 'true');
  await summary.press('Enter');
  await summary.and(page.locator('[aria-expanded="false"]')).waitFor();
  await openThread(page, 'Another conversation', 'independent workspace');
  await openThread(page, 'Files conversation', 'saved draft');
  await summary.waitFor();
  assert.equal(await summary.getAttribute('aria-expanded'), 'false');
  // The time is in sight without the pointer on the message.
  const time = log.locator('time').first();
  await time.waitFor();
  // Once the thread has faded in, nothing over it dims it.
  await page.waitForFunction(() => {
    let shown = 1;
    for (let at = document.querySelector('[role="log"] time'); at; at = at.parentElement) shown *= Number(getComputedStyle(at).opacity);
    return shown === 1;
  });
});
