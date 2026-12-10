import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmod, copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { _electron as electron } from 'playwright-core';
import { macWindowChrome } from '@yokai/workbench-contract';
import type { DesktopApi } from '@yokai/workbench-contract';
import { claudeAcp, codexAcp, cursorAcp, lmStudioConfig, ollamaConfig } from '../src/config/constants';

async function launchWorkbench(context: TestContext, useCursorFixture: boolean | 'mcp' = false, useCodexFixture = false, useClaudeFixture = false, localModels: {
  ollamaPort?: number; lmStudioPort?: number; settingsMode?: boolean; editableLmStudio?: boolean; prepareProfile?: (profile: string) => Promise<void>;
} = {},
) {
  const { ollamaPort, lmStudioPort, settingsMode, prepareProfile } = localModels;
  const profile = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-desktop-')));
  const workspace = path.join(profile, 'workspace');
  const fixtures = [
    { config: cursorAcp, provider: 'cursor', enabled: useCursorFixture },
    { config: codexAcp, provider: 'codex', enabled: useCodexFixture },
    { config: claudeAcp, provider: 'claude', enabled: useClaudeFixture },
  ];
  const executables: Record<string, string> = {};
  if (fixtures.some(({ enabled }) => enabled)) await mkdir(workspace);
  for (const { config, provider, enabled } of fixtures) {
    const name = provider === 'cursor' && useCursorFixture === 'mcp' ? 'cursor-mcp' : provider;
    const executable = path.join(profile, `${name}-fixture.mjs`);
    executables[config.executableEnv] = executable;
    if (enabled) {
      await copyFile(path.resolve('test/fixtures/cursor-acp.mjs'), executable);
      await chmod(executable, 0o700);
    }
  }
  const launchEnv: Record<string, string> = {
    ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
    ...(settingsMode ? { HOME: profile, USERPROFILE: profile } : {}),
    PATH: [path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter),
    ...executables,
    [ollamaConfig.modelEnv]: ollamaPort ? 'fixture-model' : '',
    [ollamaConfig.portEnv]: String(ollamaPort ?? ollamaConfig.defaultPort),
    [lmStudioConfig.modelEnv]: lmStudioPort ? 'fixture-lm-studio' : '',
    [lmStudioConfig.portEnv]: String(lmStudioPort ?? lmStudioConfig.defaultPort),
    ANTHROPIC_API_KEY: 'fixture-key-must-not-be-forwarded',
    CLAUDE_AGENT_ACP_PROTOCOL: 'v2',
  };
  if (settingsMode) {
    for (const key of [cursorAcp.executableEnv, ollamaConfig.modelEnv, ollamaConfig.portEnv]) delete launchEnv[key];
  }
  if (localModels.editableLmStudio) {
    delete launchEnv[lmStudioConfig.modelEnv];
    delete launchEnv[lmStudioConfig.portEnv];
  }
  await prepareProfile?.(profile);
  const launch = () => electron.launch({
    args: [`--user-data-dir=${profile}`, '.'],
    cwd: process.cwd(),
    env: launchEnv,
    timeout: 15_000,
  }).catch(async (error: unknown) => {
    await rm(profile, { recursive: true, force: true });
    throw error;
  });
  let application = await launch();
  context.after(async () => {
    await application.close();
    await rm(profile, { recursive: true, force: true });
  });
  async function currentPage() {
    const page = await application.firstWindow();
    page.setDefaultTimeout(5000);
    return page;
  }
  return { application, page: await currentPage(), workspace, profile, async relaunch() {
    await application.close();
    application = await launch();
    return currentPage();
  } };
}

test('Settings saves provider configuration and applies it on restart', { timeout: 40_000 }, async (context) => {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (part: Buffer) => chunks.push(part));
    request.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString()) as { model: string };
      response.statusCode = request.url === '/api/chat' && body.model === 'settings-test' ? 200 : 400;
      response.end(JSON.stringify({ message: { role: 'assistant', content: 'Saved settings reached Ollama.' },
        done: true, done_reason: 'stop' }) + '\n');
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const endpoint = server.address();
  assert.ok(endpoint && typeof endpoint !== 'string');
  const { application, page, profile, relaunch } = await launchWorkbench(context, true, false, false, { settingsMode: true });
  await application.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async (first: Electron.BrowserWindow | Electron.OpenDialogOptions, second?: Electron.OpenDialogOptions) => {
      const options = second ?? first as Electron.OpenDialogOptions;
      if (options.title !== 'Choose the Cursor executable' || !options.properties?.includes('openFile')) throw new Error('Unexpected picker');
      return { canceled: false, filePaths: [file] };
    };
  }, path.join(profile, 'cursor-fixture.mjs'));

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Settings pages' });
  const main = page.getByRole('main');
  await main.getByRole('switch', { name: 'Show Browser and Files on Home' }).click();
  await nav.getByRole('link', { name: 'Providers' }).click();
  assert.equal(await nav.getByRole('link', { name: 'Providers' }).getAttribute('aria-current'), 'page');
  assert.equal(await nav.getByRole('link', { name: 'Layout', exact: true }).getAttribute('aria-current'), null);
  const providerNav = main.getByRole('navigation', { name: 'Agent providers' });
  const codex = providerNav.getByRole('link', { name: 'Codex', exact: true });
  await codex.press('Enter');
  const details = main.getByRole('region', { name: 'Codex', exact: true });
  await details.waitFor();
  assert.equal(await codex.getAttribute('aria-current'), 'page');
  assert.equal(await nav.getByRole('link', { name: 'Providers' }).getAttribute('aria-current'), 'page');
  assert.equal(await details.getByRole('button', { name: 'Choose Codex executable' }).isDisabled(), true);
  await details.getByText('Set by the launch environment.').waitFor();
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1180, 770));
  await page.waitForFunction(() => window.innerWidth === 1180);
  assert.equal((await providerNav.boundingBox())?.y, (await details.boundingBox())?.y);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 560));
  await page.waitForFunction(() => window.innerWidth === 760);
  const narrowNav = await providerNav.boundingBox();
  const narrowDetails = await details.boundingBox();
  assert.ok(narrowNav && narrowDetails && narrowDetails.y >= narrowNav.y + narrowNav.height);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1180, 770));
  await providerNav.getByRole('link', { name: 'Cursor', exact: true }).press('Enter');
  await main.getByRole('button', { name: 'Choose Cursor executable' }).press('Enter');
  await main.getByText(path.join(profile, 'cursor-fixture.mjs'), { exact: true }).waitFor();
  assert.equal(await main.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  const cursorSwitch = providerNav.getByRole('switch', { name: 'Enable Cursor' });
  assert.equal(await cursorSwitch.getAttribute('aria-checked'), 'true');
  await cursorSwitch.press('Space');
  await cursorSwitch.and(page.locator('[aria-checked="false"]:focus')).waitFor();
  await main.getByRole('region', { name: 'Cursor', exact: true }).getByText('Disabled', { exact: true }).waitFor();
  assert.equal(await providerNav.getByRole('switch', { name: 'Enable Codex' }).getAttribute('aria-checked'), 'true');
  await nav.getByRole('link', { name: 'Local models' }).click();
  assert.equal(await main.getByRole('textbox', { name: 'LM Studio model' }).isDisabled(), true);
  await main.getByRole('textbox', { name: 'Ollama model' }).fill('settings-test');
  await main.getByRole('textbox', { name: 'Ollama port' }).fill('0');
  await main.getByRole('button', { name: 'Save Ollama', exact: true }).click();
  await main.getByRole('alert').filter({ hasText: /port from 1 to 65535/ }).waitFor();
  await main.getByRole('textbox', { name: 'Ollama port' }).fill(String(endpoint.port));
  await main.getByRole('button', { name: 'Save Ollama', exact: true }).click();
  await main.getByText('Model configured', { exact: true }).waitFor();
  await main.getByText('Ollama settings saved.', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('tab', { name: 'Ollama', exact: true }).waitFor();
  await page.getByRole('option', { name: /^settings-test\b/ }).waitFor();
  await page.keyboard.press('Escape');

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  assert.equal(await restored.getByRole('switch', { name: 'Show Browser and Files on Home' }).getAttribute('aria-checked'), 'false');
  const restoredNav = restored.getByRole('navigation', { name: 'Settings pages' });
  await restoredNav.getByRole('link', { name: 'Providers' }).click();
  await restored.getByText(path.join(profile, 'cursor-fixture.mjs'), { exact: true }).waitFor();
  assert.equal(await restored.getByRole('switch', { name: 'Enable Cursor' }).getAttribute('aria-checked'), 'false');
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  const ollamaTab = restored.getByRole('tab', { name: 'Ollama', exact: true });
  await ollamaTab.waitFor();
  assert.equal(await restored.getByRole('tab', { name: 'Cursor', exact: true }).count(), 0);
  await ollamaTab.click();
  await restored.getByRole('option', { name: /^settings-test\b/ }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('Check provider settings');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('Saved settings reached Ollama.').waitFor();

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await restoredNav.getByRole('link', { name: 'Providers' }).click();
  const restoredCursorSwitch = restored.getByRole('switch', { name: 'Enable Cursor' });
  await restoredCursorSwitch.click();
  await restoredCursorSwitch.and(restored.locator('[aria-checked="true"]')).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await restored.getByRole('tab', { name: 'Cursor', exact: true }).waitFor();
  await restored.keyboard.press('Escape');

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await restoredNav.getByRole('link', { name: 'Providers' }).click();
  await restoredCursorSwitch.click();
  await restoredCursorSwitch.and(restored.locator('[aria-checked="false"]')).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await ollamaTab.waitFor();
  assert.equal(await restored.getByRole('tab', { name: 'Cursor', exact: true }).count(), 0);
  await restored.keyboard.press('Escape');

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await restoredNav.getByRole('link', { name: 'Providers' }).click();
  await restoredCursorSwitch.click();
  await restoredCursorSwitch.and(restored.locator('[aria-checked="true"]')).waitFor();
  const reenabled = await relaunch();
  await reenabled.getByRole('button', { name: 'New thread', exact: true }).click();
  await reenabled.getByRole('button', { name: 'Model', exact: true }).click();
  await reenabled.getByRole('tab', { name: 'Cursor', exact: true }).waitFor();
});

test('Local models saves and uses Ollama and LM Studio endpoints immediately', { timeout: 30_000 }, async (context) => {
  async function fixture(provider: 'Ollama' | 'LM Studio', model: string) {
    const server = createServer(async (request, response) => {
      if (request.url !== (provider === 'Ollama' ? '/api/chat' : '/v1/chat/completions')) {
        response.writeHead(404).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString()) as { model: string };
      if (body.model !== model) {
        response.writeHead(400).end();
        return;
      }
      const content = `${provider} answered using ${model}.`;
      if (provider === 'Ollama') {
        response.end(JSON.stringify({ message: { role: 'assistant', content }, done: true, done_reason: 'stop' }) + '\n');
      } else {
        response.writeHead(200, { 'Content-Type': 'text/event-stream' });
        response.end('data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n');
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    context.after(() => { server.closeAllConnections(); server.close(); });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    return { provider, model, port: String(address.port) };
  }
  const configurations = await Promise.all([fixture('Ollama', 'updated-ollama'), fixture('LM Studio', 'updated-lmstudio')]);
  const { application, page, relaunch } = await launchWorkbench(context, false, false, false, { settingsMode: true, editableLmStudio: true });
  const openLocalSettings = async (current: typeof page) => {
    await current.getByRole('link', { name: 'Settings', exact: true }).click();
    await current.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Local models' }).click();
    await current.getByRole('heading', { name: 'Local models', exact: true }).waitFor();
  };
  await openLocalSettings(page);
  const ollama = page.getByRole('form', { name: 'Ollama' });
  const lmStudio = page.getByRole('form', { name: 'LM Studio' });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1180, 760));
  await page.waitForFunction(() => window.innerWidth === 1180);
  assert.equal((await ollama.boundingBox())?.y, (await lmStudio.boundingBox())?.y);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 620));
  await page.waitForFunction(() => window.innerWidth === 760);
  const first = await ollama.boundingBox();
  const second = await lmStudio.boundingBox();
  assert.ok(first && second && second.y >= first.y + first.height);

  for (const { provider, model, port } of configurations) {
    const form = page.getByRole('form', { name: provider, exact: true });
    await form.getByRole('textbox', { name: provider + ' model' }).fill(model);
    await form.getByRole('textbox', { name: provider + ' port' }).fill(port);
    await form.getByRole('button', { name: 'Save ' + provider }).press('Enter');
    await form.getByRole('status').getByText(`${provider} settings saved.`).waitFor();
  }

  await page.getByRole('link', { name: 'Home', exact: true }).click();
  for (const { provider, model } of configurations) {
    await page.getByRole('button', { name: 'New thread', exact: true }).click();
    await page.getByRole('button', { name: 'Model', exact: true }).click();
    await page.getByRole('tab', { name: provider, exact: true }).click();
    await page.getByRole('option').getByText(model, { exact: true }).click();
    await page.getByRole('textbox', { name: 'Message' }).fill(`Check ${provider}`);
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.getByRole('log').getByText(`${provider} answered using ${model}.`, { exact: true }).waitFor();
  }
  await openLocalSettings(page);
  for (const { provider, port } of configurations) {
    const form = page.getByRole('form', { name: provider, exact: true });
    const toggle = form.getByRole('switch', { name: 'Enable ' + provider });
    const model = form.getByRole('textbox', { name: provider + ' model' });
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    await model.fill('unsaved-model');
    await toggle.press('Space');
    await toggle.and(page.locator('[aria-checked="false"]:focus')).waitFor();
    await form.getByText('Disabled', { exact: true }).waitFor();
    assert.equal(await model.inputValue(), 'unsaved-model');
    assert.equal(await form.getByRole('textbox', { name: provider + ' port' }).inputValue(), port);
  }
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  await picker.getByText('Mock agent', { exact: true }).waitFor();
  assert.equal(await picker.isDisabled(), true);

  const restored = await relaunch();
  await openLocalSettings(restored);
  for (const { provider, model, port } of configurations) {
    const form = restored.getByRole('form', { name: provider, exact: true });
    const toggle = form.getByRole('switch', { name: 'Enable ' + provider });
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
    assert.equal(await form.getByRole('textbox', { name: provider + ' model' }).inputValue(), model);
    assert.equal(await form.getByRole('textbox', { name: provider + ' port' }).inputValue(), port);
    await toggle.press('Space');
    await toggle.and(restored.locator('[aria-checked="true"]')).waitFor();
  }
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  for (const { provider } of configurations) await restored.getByRole('tab', { name: provider, exact: true }).waitFor();
});

test('choosing and resetting a provider executable refreshes its models without a restart', { timeout: 25_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, false, {
    settingsMode: true,
    async prepareProfile(directory) {
      const defaultExecutable = path.join(directory, ...cursorAcp.defaultExecutable);
      await mkdir(path.dirname(defaultExecutable), { recursive: true });
      await copyFile(path.resolve('test/fixtures/cursor-acp.mjs'), defaultExecutable);
      await chmod(defaultExecutable, 0o700);
      const fixture = await readFile(defaultExecutable, 'utf8');
      await writeFile(path.join(directory, 'replacement-cursor'), fixture.replace('fast - Fast', 'fast - Replacement model'), { mode: 0o700 });
    },
  });
  const replacement = path.join(profile, 'replacement-cursor');
  await application.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, replacement);

  const settings = page.getByRole('link', { name: 'Settings', exact: true });
  const providers = page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Providers' });
  const restart = page.getByRole('button', { name: 'Restart Yokai' });
  const chooseModel = page.getByRole('button', { name: 'Model', exact: true });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Fast', exact: true }).waitFor();
  await page.keyboard.press('Escape');

  await settings.click();
  await providers.click();
  await page.getByRole('button', { name: 'Choose Cursor executable' }).click();
  await page.getByText(replacement, { exact: true }).waitFor();
  assert.equal(await restart.count(), 0);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Replacement model', exact: true }).waitFor();
  assert.equal(await page.getByRole('option', { name: 'Fast', exact: true }).count(), 0);
  await page.keyboard.press('Escape');

  await settings.click();
  await providers.click();
  await page.getByRole('button', { name: 'Reset Cursor executable' }).click();
  await page.getByText('Default path on this device.', { exact: true }).waitFor();
  assert.equal(await restart.count(), 0);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Fast', exact: true }).waitFor();
  assert.equal(await page.getByRole('option', { name: 'Replacement model', exact: true }).count(), 0);
});

test('extension credential controls expose the endpoint and open a native confirmation by keyboard', {
  skip: process.platform !== 'darwin', timeout: 30_000,
}, async (context) => {
  const { application, page, profile } = await launchWorkbench(context);
  const folder = path.join(profile, 'credential-fixture');
  const endpoint = 'https://fixture.example.invalid/identity';
  await mkdir(folder);
  await writeFile(path.join(folder, 'yokai.json'), JSON.stringify({
    sdkVersion: 1, id: 'fixture.credential', name: 'Credential Fixture', version: '1.0.0', main: 'entry.cjs',
    credential: { endpoint, command: 'fixture.credential.identity' },
    contributes: { commands: [{ id: 'fixture.credential.identity', title: 'Read identity' }], views: [], tools: [] },
  }));
  await writeFile(path.join(folder, 'entry.cjs'), '');
  await application.evaluate(({ dialog }, { root, url }) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
    dialog.showMessageBox = async (first: Electron.BaseWindow | Electron.MessageBoxOptions, second?: Electron.MessageBoxOptions) => {
      const options = second ?? first as Electron.MessageBoxOptions;
      if (options.title === 'Trust local extension?') return { response: 1, checkboxChecked: false };
      if (options.title !== 'Remove extension token?' || options.detail !== url) throw new Error('Unexpected dialog');
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { response: 0, checkboxChecked: false };
    };
  }, { root: folder, url: endpoint });

  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Credential Fixture' }).click();
  const credentials = page.getByRole('region', { name: 'Extension credential' });
  await credentials.getByText(endpoint, { exact: true }).waitFor();
  await credentials.getByRole('button', { name: 'Set token' }).focus();
  await page.keyboard.press('Tab');
  const remove = credentials.getByRole('button', { name: 'Remove token' });
  assert.equal(await remove.evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press('Enter');
  await remove.and(page.locator('[aria-disabled="true"]')).waitFor();
  await remove.and(page.locator(':not([aria-disabled="true"])')).waitFor();
  assert.equal(await remove.evaluate((element) => element === document.activeElement), true);
  assert.equal(await credentials.getByRole('alert').count(), 0);
  assert.equal(await credentials.getByRole('textbox').count(), 0);
});

test('the GitHub read tool displays PR metadata and literal diff text', {
  skip: process.platform !== 'darwin', timeout: 30_000,
}, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const root = path.resolve('../../extensions/github');
  const sha = 'a'.repeat(40);
  const diff = 'diff --git a/one b/one\n-old\n+<new>\n';
  await application.evaluate(({ dialog }, fixture) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture.root] });
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
    const { createRequire } = process.getBuiltinModule('node:module')!;
    const requireDesktop = createRequire(process.cwd() + '/package.json');
    const broker = (requireDesktop('./dist/compiled/src/extension/credential-broker.js') as {
      CredentialBroker: { prototype: {
        get(scope: { endpoint: string }, signal: AbortSignal, format: string, input: unknown): Promise<unknown>;
      } };
    }).CredentialBroker;
    broker.prototype.get = async (scope, _signal, format, input) => {
      const expected = { owner: 'example', repo: 'fixture', number: 3 };
      if (scope.endpoint !== 'https://api.github.com/repos/{owner}/{repo}/pulls/{number}' ||
          JSON.stringify(input) !== JSON.stringify(expected)) throw new Error('Unexpected GitHub fixture scope.');
      return format === 'text' ? fixture.diff : {
        number: expected.number, title: 'Fixture pull request', head: { sha: fixture.sha },
        base: { sha: 'b'.repeat(40), repo: { full_name: 'example/fixture' } },
      };
    };
  }, { root, sha, diff });

  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'GitHub' }).click();
  await page.getByRole('link', { name: /Read GitHub pull request/ }).click();
  const owner = page.getByRole('textbox', { name: 'Owner', exact: true });
  const repository = page.getByRole('textbox', { name: 'Repository', exact: true });
  const number = page.getByRole('textbox', { name: 'Pull request number', exact: true });
  const run = page.getByRole('button', { name: 'Run tool' });
  await owner.fill('example');
  await repository.fill('fixture');
  await number.fill('3.5');
  await run.press('Enter');
  await page.getByText('Enter a whole number.', { exact: true }).waitFor();
  assert.equal(await number.evaluate((element) => element === document.activeElement), true);
  await number.fill('3');
  await page.getByRole('button', { name: 'Edit JSON' }).press('Enter');
  const editor = page.getByRole('textbox', { name: 'JSON input' });
  const valid = await editor.inputValue();
  assert.deepEqual(JSON.parse(valid), { owner: 'example', repo: 'fixture', number: 3 });
  const extra = '{"owner":"example","repo":"fixture","number":3,"extra":true}';
  await editor.fill(extra);
  await page.getByRole('button', { name: 'Use fields' }).press('Enter');
  await page.getByText('This JSON includes input that cannot be shown as fields.', { exact: true }).waitFor();
  assert.equal(await editor.inputValue(), extra);
  await editor.fill(valid);
  await page.getByRole('button', { name: 'Use fields' }).press('Enter');
  assert.equal(await number.inputValue(), '3');
  await run.press('Enter');
  const metadata = page.getByLabel('Tool result', { exact: true });
  await metadata.filter({ hasText: /Fixture pull request/ }).waitFor();
  assert.match(await metadata.textContent() ?? '', new RegExp(sha));
  assert.equal(await page.getByLabel('Diff', { exact: true }).textContent(), diff);
});

test('the Jira read tool displays issue details and description as text', {
  skip: process.platform !== 'darwin', timeout: 30_000,
}, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const root = path.resolve('../../extensions/jira');
  const input = { cloudId: '12345678-1234-1234-1234-123456789abc', issueKey: 'DEMO-42' };
  await application.evaluate(({ dialog }, fixture) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture.root] });
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
    const { createRequire } = process.getBuiltinModule('node:module')!;
    const requireDesktop = createRequire(process.cwd() + '/package.json');
    const { CredentialBroker } = requireDesktop('./dist/compiled/src/extension/credential-broker.js') as
      typeof import('../src/extension/credential-broker');
    CredentialBroker.prototype.get = async (scope, _signal, format, input) => {
      if (scope.endpoint !== 'https://api.atlassian.com/ex/jira/{cloudId}/rest/api/3/issue/{issueKey}?fields=summary,status,description&updateHistory=false' ||
          format !== 'json' || JSON.stringify(input) !== JSON.stringify(fixture.input)) throw new Error('Unexpected Jira fixture scope.');
      return { key: 'DEMO-42', fields: {
        summary: 'Preserve draft', status: { name: 'Open' },
        description: { type: 'doc', version: 1, content: [{
          type: 'paragraph', content: [{ type: 'text', text: 'Show <draft> after reopening.' }],
        }] },
      } };
    };
  }, { root, input });

  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Jira', exact: true }).click();
  await page.getByRole('link', { name: /Read Jira issue/ }).click();
  await page.getByRole('textbox', { name: 'Cloud ID', exact: true }).fill(input.cloudId);
  await page.getByRole('textbox', { name: 'Issue key', exact: true }).fill(input.issueKey);
  await page.getByRole('button', { name: 'Run tool' }).press('Enter');
  const metadata = page.getByLabel('Tool result', { exact: true });
  await metadata.filter({ hasText: /Preserve draft/ }).waitFor();
  assert.match(await metadata.textContent() ?? '', /DEMO-42/);
  assert.match(await metadata.textContent() ?? '', /Open/);
  assert.equal(await page.getByLabel('Description', { exact: true }).textContent(), 'Show <draft> after reopening.');
});

test('native Ollama thread approves Echo, respects denial, and cancels streaming', { timeout: 45_000 }, async (context) => {
  let streamingClosed = false;
  const calls: Record<string, unknown>[][] = [];
  const server = createServer((req, res) => {
    void (async () => {
      if (req.url === '/api/show') {
        res.end(JSON.stringify({ capabilities: ['completion', 'tools'] }));
        return;
      }
      assert.equal(req.url, '/api/chat');
      const body: Buffer[] = [];
      for await (const part of req) body.push(part as Buffer);
      const chat = JSON.parse(Buffer.concat(body).toString()) as {
        model: string;
        messages: Record<string, unknown>[];
        tools: { function: { name: string } }[];
      };
      assert.equal(chat.model, 'fixture-model');
      res.setHeader('Content-Type', 'application/x-ndjson');
      const line = (content: string, done: boolean, toolCalls?: unknown[]) => JSON.stringify({
        message: { role: 'assistant', content, tool_calls: toolCalls }, done, ...(done ? { done_reason: 'stop' } : {}),
      }) + '\n';
      const last = chat.messages.at(-1);
      if (typeof last?.content === 'string' && last.content.startsWith('Generate a short thread title')) {
        assert.equal(chat.messages.length, 1);
        assert.deepEqual(chat.tools, []);
        assert.match(last.content, /Echo was approved/);
        res.end(line('Echo Tool Approval', true));
        return;
      }
      calls.push(chat.messages);
      if (last?.role === 'tool') {
        res.end(line(last.content === '{"echo":"integration"}' ? 'Echo was approved.' : 'Echo was denied.', true));
        return;
      }
      if (last?.content === 'stream until stopped') {
        res.on('close', () => { streamingClosed = true; });
        res.write(line('Partial text', false));
        return;
      }
      if (last?.content === 'test saved context') {
        const retained = chat.messages.some((message) => message.role === 'assistant' && message.content === 'Echo was approved.');
        res.end(line(retained ? 'Previous answer restored.' : 'Missing previous answer.', true));
        return;
      }
      const [echo] = chat.tools;
      assert.ok(echo);
      res.end(line('', true, [{ function: { name: echo.function.name, arguments: { text: 'integration' } } }]));
    })().catch((error: unknown) => res.destroy(error instanceof Error ? error : undefined));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const endpoint = server.address();
  assert.ok(endpoint && typeof endpoint !== 'string');
  const { application, page, relaunch } = await launchWorkbench(context, false, false, false, { ollamaPort: endpoint.port });
  await application.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
  });
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const model = page.getByRole('button', { name: 'Model', exact: true });
  await model.getByText('fixture-model', { exact: true }).waitFor();
  await model.locator('img[src*="ollama"]').evaluate((img: HTMLImageElement) => img.decode());
  await model.click();
  assert.equal(await page.getByRole('tab', { name: 'Ollama', exact: true }).getAttribute('aria-selected'), 'true');
  const search = page.getByRole('combobox', { name: 'Search agents or models' });
  await search.fill('ollama fixture-model');
  await page.getByRole('option').filter({ hasText: 'fixture-model' }).waitFor();
  await search.press('Enter');

  const log = page.getByRole('log', { name: 'Agent conversation' });
  async function send(text: string) {
    await page.getByRole('textbox', { name: 'Message' }).fill(text);
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
  }
  await send('Use Echo');
  await log.getByRole('heading', { name: 'Approval required' }).waitFor();
  await log.getByRole('button', { name: 'Tool details', exact: true }).click();
  await log.getByLabel('Operation details').getByText(/example\.hello\.echo/).waitFor();
  assert.equal(calls.length, 1);
  await log.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText('Echo was approved.', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Echo Tool Approval', exact: true }).waitFor();
  assert.equal(calls[1]?.at(-1)?.content, '{"echo":"integration"}');

  await send('Try Echo again');
  await log.getByRole('button', { name: 'Deny' }).click();
  await log.getByText('Echo was denied.', { exact: true }).waitFor();
  assert.equal(calls[3]?.at(-1)?.content, 'Tool call denied.');

  await send('stream until stopped');
  await log.getByText('Partial text', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  for (let attempt = 0; attempt < 20 && !streamingClosed; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.equal(streamingClosed, true);

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Echo Tool Approval', exact: true }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('test saved context');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('Previous answer restored.', { exact: true }).waitFor();
});

test('LM Studio switches from Ollama and returns approved tools to their streamed call IDs', { timeout: 45_000 }, async (context) => {
  const requests: { model: string; messages: Record<string, unknown>[]; tools?: { function: { name: string } }[] }[] = [];
  const server = createServer((req, res) => {
    void (async () => {
      if (req.url === '/api/v1/models') {
        assert.equal(req.method, 'GET');
        res.end(JSON.stringify({ models: [
          { type: 'embedding', key: 'fixture-embed', capabilities: {} },
          { type: 'llm', key: 'publisher/fixture-llm', loaded_instances: [{ id: 'fixture-lm-studio' }],
            capabilities: { trained_for_tool_use: true } },
        ] }));
        return;
      }
      if (req.url === '/api/show') {
        res.end(JSON.stringify({ capabilities: ['completion'] }));
        return;
      }
      const body: Buffer[] = [];
      for await (const part of req) body.push(part as Buffer);
      const chat = JSON.parse(Buffer.concat(body).toString()) as (typeof requests)[number];
      const last = chat.messages.at(-1);
      if (req.url === '/api/chat' && typeof last?.content === 'string' && last.content.startsWith('Generate a short thread title')) {
        assert.equal(chat.model, 'fixture-model');
        assert.deepEqual(chat.tools, []);
        res.end(JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' }) + '\n');
        return;
      }
      requests.push(chat);
      if (req.url === '/api/chat') {
        assert.equal(chat.model, 'fixture-model');
        assert.deepEqual(chat.tools, []);
        res.end(JSON.stringify({ message: { role: 'assistant', content: 'Ollama first reply.' }, done: true, done_reason: 'stop' }) + '\n');
        return;
      }

      assert.equal(req.url, '/v1/chat/completions');
      assert.equal(chat.model, 'fixture-lm-studio');
      res.setHeader('Content-Type', 'text/event-stream');
      const frame = (delta: object, finish: string | null = null) =>
        'data: ' + JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] }) + '\r\n\r\n';
      const finish = 'data: [DONE]\r\n\r\n';
      if (last?.content === 'Check native history') {
        assert.deepEqual(chat.messages.map(({ content }) => content),
          ['Use the Echo tool', 'LM Studio received Echo.', 'Check native history']);
        res.end(frame({ content: 'LM Studio context restored.' }) + frame({}, 'stop') + finish);
        return;
      }
      if (last?.role === 'tool') {
        assert.deepEqual(last, { role: 'tool', content: '{"echo":"LM Studio"}', tool_call_id: 'call_1' });
        assert.deepEqual(chat.messages.at(-2)?.tool_calls, [
          { id: 'call_1', type: 'function', function: { name: 'yokai_tool_1', arguments: '{"text":"LM Studio"}' } },
        ]);
        res.write(frame({ content: 'LM Studio ' }));
        res.end(frame({ content: 'received Echo.' }) + frame({}, 'stop') + finish);
        return;
      }

      const [echo] = chat.tools ?? [];
      assert.ok(echo);
      assert.equal(chat.messages.length, 1);
      const fragment = frame({ tool_calls: [{ index: 0, id: 'call_1', type: 'function',
        function: { name: echo.function.name.slice(0, 6), arguments: '{"text":' },
      }] });
      res.write(': keepalive\r\n\r\n' + fragment.slice(0, 19));
      await new Promise((resolve) => setTimeout(resolve, 10));
      res.end(fragment.slice(19) + frame({ tool_calls: [{ index: 0, function: { name: echo.function.name.slice(6),
        arguments: '"LM Studio"}' } }] }) + frame({}, 'tool_calls') + finish);
    })().catch((error: unknown) => res.destroy(error instanceof Error ? error : undefined));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const endpoint = server.address();
  assert.ok(endpoint && typeof endpoint !== 'string');
  const { application, page, relaunch } = await launchWorkbench(context, false, false, false,
    { ollamaPort: endpoint.port, lmStudioPort: endpoint.port });
  await application.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
  });
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();

  const log = page.getByRole('log', { name: 'Agent conversation' });
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  const textbox = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message', exact: true });
  await textbox.fill('First Ollama prompt');
  await send.click();
  await log.getByText('Ollama first reply.', { exact: true }).waitFor();

  await picker.and(page.locator(':enabled')).click();
  await page.getByRole('tab', { name: 'LM Studio', exact: true }).click();
  await page.getByRole('option', { name: 'fixture-lm-studio', exact: true }).click();
  await picker.locator('img[src*="lm-studio"]').evaluate((img: HTMLImageElement) => img.decode());
  await textbox.fill('Use the Echo tool');
  await send.click();
  const approval = log.getByRole('region', { name: 'Approval required' });
  await approval.getByRole('button', { name: 'Tool details', exact: true }).click();
  await approval.getByLabel('Operation details').filter({ hasText: /"text": "LM Studio"/ }).waitFor();
  assert.equal(requests.length, 2);
  await approval.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText('LM Studio received Echo.', { exact: true }).waitFor();
  await log.getByText('Ollama first reply.', { exact: true }).waitFor();

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'First Ollama prompt', exact: true }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('LM Studio received Echo.', { exact: true }).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).waitFor();
  await restored.getByRole('button', { name: 'Model', exact: true }).getByText('fixture-lm-studio', { exact: true }).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).fill('Check native history');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('LM Studio context restored.', { exact: true }).waitFor();
});

test('project skills are previewed and inserted into an editable draft before sending', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context);
  const location = path.join(workspace, '.agents', 'skills');
  const release = path.join(location, 'release-notes');
  const oversized = path.join(location, 'long-note');
  const text = '# Release notes\n\n' + 'Check each item before writing. '.repeat(20) + '\n\nEnd with the release date.';
  await Promise.all([release, oversized].map((folder) => mkdir(folder, { recursive: true })));
  await writeFile(path.join(release, 'SKILL.md'), text);
  await writeFile(path.join(oversized, 'SKILL.md'), 'x'.repeat(8200));
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);

  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  const project = page.getByRole('dialog', { name: 'New project' });
  await project.getByRole('textbox', { name: 'Project name' }).fill('Release project');
  await project.getByRole('button', { name: 'Add folders' }).click();
  await project.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('heading', { name: 'Release project', level: 1 }).waitFor();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();

  const message = page.getByRole('textbox', { name: 'Message' });
  await message.fill('Summarize the first release.');
  const trigger = page.getByRole('button', { name: 'Skills', exact: true });
  await trigger.press('Enter');
  const picker = page.getByRole('dialog', { name: 'Project skills' });
  const select = picker.getByRole('combobox', { name: 'Skill', exact: true });
  async function choose(name: string) {
    await select.press('Enter');
    await page.getByRole('option', { name: new RegExp(name) }).click();
  }
  await choose('long-note');
  await picker.getByText(/exceed the .* character limit/).waitFor();
  assert.equal(await picker.getByRole('button', { name: 'Insert into draft' }).isEnabled(), false);
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden' });
  assert.equal(await trigger.evaluate((element) => element === document.activeElement), true);
  assert.equal(await message.inputValue(), 'Summarize the first release.');

  await trigger.press('Enter');
  await choose('release-notes');
  assert.equal(await picker.getByLabel('Skill text', { exact: true }).textContent(), text);
  assert.equal(await message.inputValue(), 'Summarize the first release.');
  await picker.getByRole('button', { name: 'Insert into draft' }).press('Enter');
  await picker.waitFor({ state: 'hidden' });
  const expected = 'Summarize the first release.\n\n' + text;
  assert.equal(await message.inputValue(), expected);
  assert.equal(await page.getByRole('log', { name: 'Agent conversation' }).count(), 0);

  const edited = expected + '\n\nAlso mention contributors.';
  await message.fill(edited);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Mock response complete/).waitFor();
  assert.equal(await log.locator('.conversation-message').textContent(), edited);
  await log.getByText('Mock agent received your prompt. Prompt: Summarize the first release.', { exact: true }).waitFor();
  await log.getByRole('heading', { name: 'Release notes', exact: true }).waitFor();
  await log.getByText('Also mention contributors.', { exact: true }).waitFor();

  const restored = await relaunch();
  await restored.getByRole('button', { name: 'Release project', exact: true }).click();
  await restored.getByRole('link', { name: 'Summarize the first release.', exact: true }).click();
  assert.equal(await restored.getByRole('log', { name: 'Agent conversation' }).locator('.conversation-message').textContent(), edited);
  await restored.getByRole('button', { name: 'Skills', exact: true }).waitFor();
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
  const { application, page, profile, relaunch } = await launchWorkbench(context, false, false, false, {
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
  await page.getByRole('button', { name: 'Imported project' }).waitFor();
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
  await log.getByRole('button', { name: 'Copy code' }).click();
  await log.getByText('Copied', { exact: true }).waitFor();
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

test('project threads and interrupted approvals survive a desktop restart', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'New project' });
  await modal.getByRole('textbox', { name: 'Project name' }).fill('Durable workspace');
  await modal.getByRole('button', { name: 'Add folders' }).click();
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
  const savedDuration = await page.getByRole('log', { name: 'Agent conversation' }).getByText(/^Worked for /).textContent();
  await page.getByRole('combobox', { name: 'Scenario', exact: true }).click();
  await page.getByRole('option', { name: 'Request approval', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Interrupt this approval');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('button', { name: 'Allow once' }).waitFor();

  const restored = await relaunch();
  const project = restored.getByRole('group', { name: 'Durable workspace', exact: true });
  await project.getByRole('button', { name: 'Durable workspace', exact: true }).click();
  const log = restored.getByRole('log', { name: 'Agent conversation' });
  await project.getByRole('link', { name: 'Persist this reply', exact: true }).click();
  await log.getByText(/Prompt: Persist this reply/).waitFor();
  assert.equal(await log.getByText(/^Worked for /).textContent(), savedDuration);
  await log.getByRole('button', { name: 'Activity Response interrupted', exact: true }).click();
  await log.getByRole('region', { name: 'Approval decisions' }).getByText('Expired', { exact: true }).waitFor();
  await log.getByText('Response interrupted when Yokai closed.', { exact: true }).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Allow once' }).count(), 0);
  await restored.getByRole('textbox', { name: 'Message' }).fill('Continue after restart');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await log.getByText(/Prompt: Continue after restart/).waitFor();
  await restored.getByRole('button', { name: 'Search', exact: true }).click();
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

test('a saved thread can continue past 24 turns when the provider loses its session', { timeout: 45_000 }, async (context) => {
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
  const original = page.url();
  assert.match(original, /[?&]session=[\da-f-]{36}/);
  const originalLog = page.getByRole('log', { name: 'Agent conversation' });
  for (let turn = 2; turn <= 24; turn++) {
    await page.getByRole('textbox', { name: 'Message' }).fill(`Saved message ${turn}`);
    await page.getByRole('button', { name: 'Send message' }).click();
    await originalLog.getByText(`Cursor turn ${turn}. Reply received.`, { exact: true }).waitFor();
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
  assert.equal(await reopened.getByText(/Saved Cursor transcript|Connecting to Cursor/).count(), 0);
  await rm(deferResume);
  await send.and(reopened.locator(':enabled')).waitFor();
  assert.equal(await reopenedMessage.inputValue(), 'check resumed context');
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
  await recovered.getByText(/Your next message will start a fresh Cursor session/).waitFor();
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

test('cached Cursor and Codex models appear after restart while live discovery is pending', { timeout: 30_000 }, async (context) => {
  const { page, profile, relaunch } = await launchWorkbench(context, true, true);
  async function openModels(target: typeof page) {
    await target.getByRole('button', { name: 'New thread', exact: true }).click();
    await target.getByRole('button', { name: 'Model', exact: true }).click();
  }
  async function expectModel(target: typeof page, provider: 'Cursor' | 'Codex', model: string) {
    await target.getByRole('tab', { name: provider, exact: true }).click();
    await target.getByRole('option', { name: model, exact: true }).waitFor();
  }

  await openModels(page);
  await expectModel(page, 'Cursor', 'Standard');
  await expectModel(page, 'Codex', 'Standard');

  const gate = path.join(profile, '.defer-catalogs');
  await writeFile(gate, '');
  await writeFile(path.join(profile, '.updated-catalogs'), '');
  const restored = await relaunch();
  await openModels(restored);
  await expectModel(restored, 'Cursor', 'Standard');
  await expectModel(restored, 'Codex', 'Standard');
  assert.equal(await restored.getByText(/Loading (Codex|Cursor) models/).count(), 0);
  await rm(gate);
  await expectModel(restored, 'Codex', 'Updated Standard');
  await expectModel(restored, 'Cursor', 'Updated Standard');
});

test('Codex resumes a multi-folder project after restart and supports turn controls', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true, true);
  const shared = path.join(workspace, 'shared');
  await mkdir(shared);
  await application.evaluate(({ dialog }, folders) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: folders });
  }, [workspace, shared]);

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const model = page.getByRole('button', { name: 'Model', exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  async function prompt(message: string) {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await button('Send message').click();
  }

  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Codex workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Codex workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await model.click();
  const search = page.getByRole('combobox', { name: 'Search agents or models' });
  await page.getByRole('tab', { name: 'Codex', exact: true }).click();
  await page.getByRole('option', { name: 'Standard', exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Cursor', exact: true }).click();
  await search.fill('codex standard');
  assert.equal(await page.getByRole('tab', { name: 'Cursor', exact: true }).getAttribute('aria-selected'), 'true');
  await page.getByRole('option').filter({ hasText: 'Standard' }).waitFor();
  assert.equal(await page.getByRole('option').count(), 1);
  const deferSettings = path.join(workspace, '.defer-model-settings');
  await writeFile(deferSettings, '');
  await search.press('Enter');
  const effort = page.getByRole('heading', { name: 'Effort', exact: true });
  const contextLength = page.getByRole('heading', { name: 'Context length', exact: true });
  await effort.and(page.locator(':focus')).waitFor();
  const modelDialog = page.getByRole('dialog', { name: 'Model', exact: true });
  assert.equal(await modelDialog.locator('[aria-busy="true"]').count(), 1);
  assert.doesNotMatch(await modelDialog.innerText(), /loading|checking/i);
  await page.getByRole('radio', { name: 'High', exact: true }).press('Space');
  await button('Continue').press('Enter');
  await contextLength.and(page.locator(':focus')).waitFor();
  await button('Back to effort').press('Enter');
  await effort.and(page.locator(':focus')).waitFor();
  await button('Back to models').press('Enter');
  await search.and(page.locator(':focus')).waitFor();
  await search.press('Enter');
  await page.getByRole('radio', { name: 'High', exact: true }).press('Space');
  await button('Continue').press('Enter');
  await page.getByRole('radio', { name: '1M', exact: true }).press('Space');
  await button('Apply').press('Enter');
  await model.and(page.locator(':focus')).waitFor();
  await rm(deferSettings);
  await model.click();
  await button('Browse models').locator('img[src*="codex"]').evaluate((image: HTMLImageElement) => image.decode());
  await page.keyboard.press('Escape');
  await prompt('workspace');
  await log.getByText(/Codex turn 1\. Workspace: workspace, shared\. Model: standard\. Effort: high\. Context: 1m/).waitFor();

  await model.and(page.locator(':enabled')).click();
  await button('Browse models').click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await effort.and(page.locator(':focus')).waitFor();
  assert.equal(await page.getByRole('radio', { name: 'High', exact: true }).count(), 0);
  await button('Apply').and(page.locator(':enabled')).waitFor();
  await effort.press('Escape');
  await model.getByText('Standard', { exact: true }).waitFor();
  await writeFile(deferSettings, '');
  await model.click();
  await button('Browse models').click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await effort.and(page.locator(':focus')).waitFor();
  assert.equal(await modelDialog.locator('[aria-busy="true"]').count(), 0);
  await rm(deferSettings);
  await page.getByRole('radio', { name: 'Medium', exact: true }).press('Space');
  await button('Apply').press('Enter');
  assert.equal(await contextLength.count(), 0);
  await model.getByText('Fast', { exact: true }).waitFor();
  await model.getByText('Medium', { exact: true }).waitFor();
  await prompt('model');
  await log.getByText(/Codex turn 2\. Model: fast\. Effort: medium/).waitFor();
  await prompt('approve');
  await button('Deny').click();
  await log.getByText(/Codex turn 3\. Permission outcome: deny/).waitFor();
  await prompt('stop');
  await log.getByText('Codex turn 4.', { exact: true }).waitFor();
  await button('Stop response').click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();

  const restored = await relaunch();
  const moved = shared + '-moved';
  await rename(shared, moved);
  await restored.getByRole('button', { name: 'Codex workspace', exact: true }).click();
  await restored.getByRole('group', { name: 'Codex workspace' }).getByRole('link', { name: 'workspace' }).click();
  await restored.getByRole('alert').filter({ hasText: /Couldn’t reconnect.*folder/i }).waitFor();
  const message = restored.getByRole('textbox', { name: 'Message' });
  await message.fill('check resumed context');
  assert.equal(await restored.getByRole('button', { name: 'Send message' }).isDisabled(), true);
  await rename(moved, shared);
  await restored.getByRole('button', { name: 'Retry connection', exact: true }).press('Enter');
  await message.and(restored.locator(':focus')).waitFor();
  assert.equal(await message.inputValue(), 'check resumed context');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  const history = restored.getByRole('log', { name: 'Agent conversation' });
  await history.getByText(/Resumed: true\. Roots: shared/).waitFor();
  assert.equal(await history.getByRole('article').count(), 5);
});

test('Cursor configures effort and context before the first message', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  await message.fill('model');
  const send = page.getByRole('button', { name: 'Send message', exact: true });
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  await picker.press('Enter');
  const option = page.getByRole('option', { name: 'Configurable', exact: true });
  await option.click();
  const effort = page.getByRole('radiogroup', { name: 'Effort', exact: true });
  await effort.waitFor();
  assert.equal(await send.isDisabled(), true);
  const low = effort.getByRole('radio', { name: 'Low', exact: true });
  await low.press('ArrowDown');
  assert.equal(await effort.getByRole('radio', { name: 'Extended', exact: true }).getAttribute('aria-checked'), 'true');
  await page.getByRole('button', { name: 'Continue', exact: true }).press('Enter');
  const length = page.getByRole('radiogroup', { name: 'Context length', exact: true });
  await length.getByRole('radio', { name: '1M', exact: true }).click();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await picker.getByText('Configurable', { exact: true }).waitFor();
  const quickSettings = page.getByRole('dialog', { name: 'Model', exact: true });
  const effortSlider = quickSettings.getByRole('slider', { name: 'Effort', exact: true });
  const popoverContext = quickSettings.getByRole('radiogroup', { name: 'Context length', exact: true });
  const contextShortcut = page.getByRole('button', { name: 'Context length', exact: true });
  await picker.getByText('Extended', { exact: true }).waitFor();
  await contextShortcut.getByText('1M', { exact: true }).waitFor();
  assert.equal(await picker.getAttribute('aria-description'), 'Configurable, Effort Extended, Context length 1M');

  await contextShortcut.press('Enter');
  await popoverContext.getByRole('radio', { name: '1M', checked: true }).and(page.locator(':focus')).waitFor();
  await popoverContext.getByRole('radio', { name: '200K' }).click();
  await popoverContext.getByRole('radio', { name: '200K', checked: true }).waitFor();
  await contextShortcut.getByText('200K', { exact: true }).waitFor();
  await effortSlider.and(page.locator('[aria-valuetext="Extended"]')).waitFor();
  await effortSlider.press('Home');
  await picker.getByText('Low', { exact: true }).waitFor();
  await effortSlider.press('End');
  await picker.getByText('Extended', { exact: true }).waitFor();
  await effortSlider.press('Escape');
  await contextShortcut.and(page.locator(':focus')).waitFor();

  const log = page.getByRole('log', { name: 'Agent conversation' });
  await send.click();
  await log.getByText(/Cursor turn 1\. Model: configurable\. Effort: high\. Context: 200k/).waitFor();
  await picker.click();
  await effortSlider.press('ArrowLeft');
  await picker.getByText('Low', { exact: true }).waitFor();
  await effortSlider.press('Escape');
  assert.equal(await picker.getAttribute('aria-description'), 'Configurable, Effort Low, Context length 200K');
  await message.fill('model');
  await send.click();
  await log.getByText(/Cursor turn 2\. Model: configurable\. Effort: low\. Context: 200k/).waitFor();
});

test('Cursor groups catalog variants by model and applies the advertised effort and context combination', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('New thread').click();
  await button('Model').click();
  const family = page.getByRole('option', { name: 'GPT-5.6 Sol', exact: true });
  await family.waitFor();
  assert.equal(await page.getByRole('option').filter({ hasText: 'GPT-5.6 Sol' }).count(), 1);
  await family.click();
  const effort = page.getByRole('radiogroup', { name: 'Effort', exact: true });
  const contextLength = page.getByRole('radiogroup', { name: 'Context length', exact: true });
  await effort.getByRole('radio', { name: 'Low', exact: true }).click();
  await button('Continue').click();
  await contextLength.getByRole('radio', { name: '272K', exact: true }).waitFor();
  assert.equal(await contextLength.getByRole('radio', { name: '1M', exact: true }).count(), 0);

  const back = button('Back to effort');
  assert.equal(await back.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const content = range.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    return content.left >= bounds.left + 4 && content.right <= bounds.right - 4;
  }), true);
  await back.click();
  await effort.getByRole('radio', { name: 'High', exact: true }).click();
  await button('Continue').click();
  await contextLength.getByRole('radio', { name: '1M', exact: true }).click();
  await button('Continue').click();
  const variants = page.getByRole('radiogroup', { name: 'Variant', exact: true });
  await variants.getByRole('radio', { name: 'GPT-5.6 Sol 1M High', exact: true }).click();
  await button('Apply').click();
  await button('Model').getByText('GPT-5.6 Sol', { exact: true }).waitFor();
  await button('Context length').getByText('1M', { exact: true }).waitFor();
  assert.equal(await button('Model').getAttribute('aria-description'), 'GPT-5.6 Sol, Effort High, Context length 1M');

  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('model');
  await button('Send message').click();
  await page.getByRole('log', { name: 'Agent conversation' }).getByText('Cursor turn 1. Model: gpt-5.6-sol-high', { exact: true }).waitFor();
  const contextShortcut = button('Context length');
  await contextShortcut.getByText('1M', { exact: true }).waitFor();
  assert.equal(await button('Model').getAttribute('aria-description'), 'GPT-5.6 Sol, Effort High, Context length 1M');
  await contextShortcut.click();
  const quickSettings = page.getByRole('dialog', { name: 'Model', exact: true });
  const effortSlider = quickSettings.getByRole('slider', { name: 'Effort', exact: true });
  const popoverContext = quickSettings.getByRole('radiogroup', { name: 'Context length', exact: true });
  await popoverContext.getByRole('radio', { name: '1M', checked: true }).and(page.locator(':focus')).waitFor();
  assert.equal(await effortSlider.count(), 0);
  await popoverContext.getByRole('radio', { name: '272K' }).click();
  await popoverContext.getByRole('radio', { name: '272K', checked: true }).waitFor();
  await contextShortcut.getByText('272K', { exact: true }).waitFor();
  await button('Model').getByText('High', { exact: true }).waitFor();
  await effortSlider.press('Home');
  await button('Model').getByText('Low', { exact: true }).waitFor();
  await quickSettings.getByText('272K', { exact: true }).waitFor();
  assert.equal(await button('Model').getAttribute('aria-description'), 'GPT-5.6 Sol, Effort Low, Context length 272K');
});

test('Claude Code advertises its models, receives every project root and preserves its transcript', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, false, false, true);
  const shared = path.join(workspace, 'shared');
  await mkdir(shared);
  await application.evaluate(({ dialog }, folders) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: folders });
  }, [workspace, shared]);

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Claude workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Claude workspace', level: 1 }).waitFor();

  await button('New thread').click();
  await button('Model').getByText('Claude Code default', { exact: true }).waitFor();
  await button('Model').click();
  assert.equal(await page.getByRole('tab', { name: 'Claude Code', exact: true }).getAttribute('aria-selected'), 'true');
  const search = page.getByRole('combobox', { name: 'Search agents or models' });
  await search.fill('claude code haiku');
  const results = page.getByRole('listbox', { name: 'Search results' }).getByRole('option');
  await results.filter({ hasText: 'Haiku' }).waitFor();
  assert.equal(await results.count(), 1);
  await search.press('Enter');
  const effort = page.getByRole('radiogroup', { name: 'Effort', exact: true });
  await effort.getByRole('radio', { name: 'Agent default', checked: true }).waitFor();
  await effort.getByRole('radio', { name: 'Medium', exact: true }).click();
  await button('Apply').click();
  await button('Model').getByText('Haiku', { exact: true }).waitFor();
  await button('Model').click();
  await button('Browse models').locator('img[src*="claude"]').evaluate((image: HTMLImageElement) => image.decode());
  await page.keyboard.press('Escape');
  await page.getByRole('textbox', { name: 'Message' }).fill('workspace');
  await button('Send message').click();
  await log.getByText('Claude Code turn 1. Workspace: workspace, shared. Model: fast. Effort: medium', { exact: true }).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Multi-folder Workspace Setup', exact: true }).waitFor();
  assert.equal(await log.getByRole('article').count(), 1);

  const restored = await relaunch();
  await restored.getByRole('button', { name: 'Claude workspace', exact: true }).click();
  await restored.getByRole('group', { name: 'Claude workspace' })
    .getByRole('link', { name: 'Multi-folder Workspace Setup', exact: true }).click();
  const message = restored.getByRole('textbox', { name: 'Message' });
  await message.fill('check resumed context');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText(/Resumed: true\. Roots: shared/).waitFor();
});

test('an HTTP-capable ACP agent runs the shared Echo tool through workbench approval', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, 'mcp');
  await application.evaluate(({ dialog }, folder) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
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
    await log.getByRole('button', { name: 'Tool details', exact: true }).click();
    await log.getByLabel('Operation details').filter({ hasText: message }).waitFor();
  }

  await send('Run Echo with approval');
  await log.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText(/"echo":"Run Echo with approval"/).waitFor();
  await send('Run Echo with denial');
  await log.getByRole('button', { name: 'Deny' }).click();
  await log.getByText(/Tool call denied/).waitFor();
  await send('Run Echo and stop');
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  await send('Run Echo again');
  await log.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText(/"echo":"Run Echo again"/).waitFor();
});

test('Files restores each conversation’s visibility and workspace state after restart', { timeout: 35_000 }, async (context) => {
  const projectId = randomUUID();
  const sessionId = randomUUID();
  const secondId = randomUUID();
  const { page, relaunch } = await launchWorkbench(context, false, false, false, {
    prepareProfile: async (profile) => {
      const root = path.join(profile, 'source');
      await mkdir(path.join(root, 'src', 'nested'), { recursive: true });
      await mkdir(path.join(root, 'notes'));
      await writeFile(path.join(root, 'src', 'nested', 'draft.txt'),
        ['The last file I opened', ...Array.from({ length: 90 }, (_, index) => `Line ${index + 2} ${'content '.repeat(24)}`)].join('\n'));
      await Promise.all(Array.from({ length: 40 }, (_, index) =>
        writeFile(path.join(root, 'src', 'nested', `file-${index + 1}.txt`), 'Another file')));
      await writeFile(path.join(root, 'notes', 'note.txt'), 'Another folder');
      const workbench = path.join(profile, 'workbench');
      await mkdir(workbench);
      await Promise.all([
        writeFile(path.join(workbench, 'projects.json'), JSON.stringify({
          version: 2, projects: [{ id: projectId, name: 'File project', folders: [{ id: randomUUID(), root }] }],
        })),
        writeFile(path.join(workbench, 'threads.json'), JSON.stringify({ version: 2, sessions: [
          { id: sessionId, title: 'Files conversation', provider: 'mock', projectId, turns: [
            { id: randomUUID(), prompt: 'Locate the saved draft', response: 'Here is the draft.', status: 'completed' },
          ] },
          { id: secondId, title: 'Another conversation', provider: 'mock', projectId, turns: [
            { id: randomUUID(), prompt: 'Review the independent workspace', response: 'Workspace opened.', status: 'completed' },
          ] },
        ] })),
      ]);
    },
  });
  async function openThread(target: typeof page, title: string, query: string) {
    await target.getByRole('button', { name: 'Search', exact: true }).click();
    const search = target.getByRole('dialog', { name: 'Search' });
    await search.getByRole('combobox').fill(query);
    await search.getByRole('option', { name: title }).click();
  }
  await openThread(page, 'Files conversation', 'saved draft');
  await page.getByRole('tab', { name: 'Files', exact: true }).click();
  const closePane = (target: typeof page) => target.getByRole('button', { name: 'Collapse right sidebar' });
  const expandPane = (target: typeof page) => target.getByRole('button', { name: 'Expand right sidebar' });
  const paneDivider = (target: typeof page) => target.getByRole('separator', { name: 'Resize right sidebar' });
  const paneWidth = (target: typeof page) => paneDivider(target).getAttribute('aria-valuenow').then(Number);
  const defaultPaneWidth = await paneWidth(page);
  const paneHandle = await paneDivider(page).boundingBox();
  assert.ok(paneHandle);
  const paneHandleX = paneHandle.x + paneHandle.width / 2;
  const paneHandleY = paneHandle.y + paneHandle.height / 2;
  await page.mouse.move(paneHandleX, paneHandleY);
  await page.mouse.down();
  await page.mouse.move(paneHandleX - 56, paneHandleY, { steps: 5 });
  const firstPaneWidth = await paneWidth(page);
  assert.equal(firstPaneWidth, defaultPaneWidth + 56);
  await page.mouse.up();
  await closePane(page).press('Enter');
  await expandPane(page).press('Enter');
  assert.equal(await paneWidth(page), firstPaneWidth);
  const tree = page.getByRole('tree', { name: 'Workspace file tree' });
  const folder = (name: string) => tree.getByRole('treeitem', { name, exact: true });
  await folder('source').press('ArrowRight');
  await folder('src').press('ArrowRight');
  await folder('nested').press('ArrowRight');
  await folder('notes').press('ArrowRight');
  await folder('notes').and(tree.locator('[aria-expanded="true"]')).waitFor();
  await folder('notes').press('ArrowLeft');
  await folder('draft.txt').press('Enter');
  const preview = page.getByLabel('Selected file preview');
  await preview.getByText('The last file I opened').waitFor();
  const previewBounds = await preview.boundingBox();
  const treeBounds = await tree.boundingBox();
  assert.ok(previewBounds && treeBounds && previewBounds.x + previewBounds.width <= treeBounds.x);
  const divider = page.getByRole('separator', { name: 'Resize file preview and tree', exact: true });
  const initialWidth = Number(await divider.getAttribute('aria-valuenow'));
  const handle = await divider.boundingBox();
  assert.ok(handle);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 - 30, handle.y + handle.height / 2, { steps: 6 });
  await page.mouse.up();
  const draggedWidth = Number(await divider.getAttribute('aria-valuenow'));
  assert.ok(draggedWidth < initialWidth);
  await divider.press('ArrowRight');
  const previewWidth = Number(await divider.getAttribute('aria-valuenow'));
  assert.ok(previewWidth > draggedWidth && previewWidth < initialWidth);
  await tree.evaluate((element) => { element.parentElement!.scrollTop = 120; });
  await preview.evaluate((element) => {
    element.scrollTop = 180;
    element.scrollLeft = 45;
  });
  const readState = (target: typeof page) => target.evaluate(async (id) => {
    const snapshot = await (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined);
    return snapshot.ok ? snapshot.value.sessions.find((entry) => entry.id === id)?.filesPane : undefined;
  }, sessionId);
  let saved = await readState(page);
  for (let attempt = 0; attempt < 50 && (saved?.treeScroll?.top !== 120 || saved.file?.scroll?.top !== 180); attempt++) {
    await delay(20);
    saved = await readState(page);
  }
  assert.ok(saved?.file);
  assert.ok(saved.file.path.endsWith(path.join('nested', 'draft.txt')));
  assert.deepEqual(saved.expanded.map((folder) => path.basename(folder)), ['source', 'src', 'nested']);
  assert.deepEqual(saved.treeScroll, { top: 120, left: 0 });
  assert.deepEqual(saved.file.scroll, { top: 180, left: 45 });
  assert.ok(saved.treeWidthPercent && Math.abs(saved.treeWidthPercent - (100 - previewWidth)) <= 1);
  assert.equal(saved.open, true);
  assert.equal(saved.tab, 'files');
  assert.equal(saved.width, firstPaneWidth);
  await openThread(page, 'Another conversation', 'independent workspace');
  await page.getByRole('tab', { name: 'Files', exact: true }).click();
  await page.getByRole('tab', { name: 'Files', exact: true, selected: true }).waitFor();
  assert.equal(await paneWidth(page), defaultPaneWidth);
  await paneDivider(page).press('ArrowLeft');
  const secondPaneWidth = await paneWidth(page);
  assert.ok(secondPaneWidth > defaultPaneWidth && secondPaneWidth < firstPaneWidth);
  await closePane(page).press('Enter');
  await expandPane(page).waitFor();
  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  const restoredPreview = restored.getByLabel('Selected file preview');
  await restoredPreview.getByText('The last file I opened').waitFor();
  assert.equal(await paneWidth(restored), firstPaneWidth);
  assert.equal((await restored.locator('#home-utility').boundingBox())?.width, firstPaneWidth);
  const restoredTree = restored.getByRole('tree', { name: 'Workspace file tree' });
  const restoredDivider = restored.getByRole('separator', { name: 'Resize file preview and tree', exact: true });
  assert.ok(Math.abs(Number(await restoredDivider.getAttribute('aria-valuenow')) - previewWidth) <= 1);
  assert.equal(await restoredTree.evaluate((element) => element.parentElement!.scrollTop), 120);
  assert.deepEqual(await restoredPreview.evaluate((element) => ({
    top: element.scrollTop, left: element.scrollLeft,
  })), { top: 180, left: 45 });
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'draft.txt', exact: true }).getAttribute('aria-selected'), 'true');
  for (const name of ['source', 'src', 'nested']) {
    assert.equal(await restoredTree.getByRole('treeitem', { name, exact: true }).getAttribute('aria-expanded'), 'true');
  }
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'notes', exact: true }).getAttribute('aria-expanded'), 'false');
  await openThread(restored, 'Another conversation', 'independent workspace');
  await expandPane(restored).waitFor();
  assert.equal(await restoredTree.count(), 0);
  await expandPane(restored).press('Enter');
  await restored.getByRole('tab', { name: 'Files', exact: true, selected: true }).waitFor();
  assert.equal(await paneWidth(restored), secondPaneWidth);
  await restoredTree.getByRole('treeitem', { name: 'source', exact: true }).waitFor();
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'source', exact: true }).getAttribute('aria-expanded'), 'false');
  assert.equal(await restored.getByLabel('Selected file preview').count(), 0);
});

test('desktop can pick a catalog model before the first Cursor ACP thread', { timeout: 40_000 }, async (context) => {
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
  const newThread = page.getByRole('button', { name: 'New thread', exact: true });
  await newThread.and(page.locator(':enabled')).press('Enter');
  assert.equal(await page.getByRole('combobox', { name: 'Agent', exact: true }).count(), 0);
  const model = page.getByRole('button', { name: 'Model', exact: true });
  const logo = model.locator('img[src*="cursor-cube"]');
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
  await model.getByText('Catalog only').waitFor();
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  const approval = log.getByRole('region', { name: 'Approval required' });
  const details = approval.getByRole('button', { name: 'Tool details', exact: true });
  await details.waitFor();
  const workingActivity = log.getByRole('button', { name: /^Working for [1-9]\d*s$/ });
  const plan = log.getByRole('region', { name: 'Agent plan' });
  await plan.waitFor();
  await workingActivity.waitFor();
  assert.equal(await workingActivity.getAttribute('aria-expanded'), 'true');
  assert.equal(await workingActivity.getAttribute('aria-disabled'), 'true');
  assert.equal(await workingActivity.evaluate((element) => getComputedStyle(element.parentElement!).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.match(await approval.evaluate((element) => getComputedStyle(element).backdropFilter), /blur\(/);
  assert.equal(await details.getAttribute('aria-expanded'), 'false');
  assert.equal(await log.getByLabel('Operation details').count(), 0);
  await details.press('Enter');
  await log.getByLabel('Operation details').filter({ hasText: 'sample.txt' }).waitFor();
  assert.equal(await details.getAttribute('aria-expanded'), 'true');
  await page.getByRole('button', { name: 'Allow once' }).click();
  const reply = log.getByText(/Cursor turn 1. Permission outcome: once/);
  await reply.waitFor();
  const activity = log.getByRole('button', { name: /^Worked for [1-9]\d*s$/ });
  await activity.waitFor();
  assert.equal(await activity.getAttribute('aria-expanded'), 'false');
  await plan.waitFor({ state: 'hidden' });
  const activityBounds = await activity.boundingBox();
  const replyBounds = await reply.boundingBox();
  assert.ok(activityBounds && replyBounds && activityBounds.y + activityBounds.height <= replyBounds.y);
  await activity.press('Enter');
  await log.getByRole('region', { name: 'Agent plan' }).getByText('Inspect the sample').waitFor();
  assert.equal(await activity.getAttribute('aria-expanded'), 'true');
  const tools = log.getByRole('region', { name: 'Tool calls' });
  const reads = tools.getByRole('button', { name: 'read_file 2 calls · 1 completed · 1 failed', exact: true });
  const edit = tools.getByRole('button', { name: 'Edit sample Completed', exact: true });
  const command = tools.getByRole('button', { name: /Run check.*echo Check complete.*Completed/ });
  const standaloneRead = tools.getByRole('button', { name: 'Read result Completed', exact: true });
  await standaloneRead.waitFor();
  const icons = await Promise.all([reads, edit, command, standaloneRead].map((row) => row.locator('svg').first().innerHTML()));
  assert.equal(new Set(icons.slice(0, 3)).size, 3);
  assert.equal(icons[0], icons[3]);
  assert.equal(await reads.getAttribute('aria-expanded'), 'false');
  await reads.press('Enter');
  await tools.getByRole('button', { name: 'Read notes Failed', exact: true }).waitFor();
  const tool = tools.getByRole('button', { name: 'Read sample Completed', exact: true });
  await tool.press('Space');
  await log.getByLabel('Input', { exact: true }).getByText(/sample.txt/).waitFor();
  await log.getByLabel('Output', { exact: true }).getByText(/Contents read/).waitFor();
  await log.getByRole('region', { name: 'Approval decisions' }).getByText('Allowed once', { exact: true }).waitFor();
  assert.equal(await log.getByText('Fixture private reasoning').count(), 0);
  await tool.press('Space');
  await log.getByLabel('Output', { exact: true }).waitFor({ state: 'hidden' });
  await standaloneRead.press('Enter');
  const filePaths = tools.getByRole('list', { name: 'File paths' });
  const pane = page.getByRole('tabpanel', { name: 'Files' });
  await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click();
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
  await edit.press('Enter');
  const diff = tools.getByLabel(`Changes to ${samplePath}`, { exact: true });
  await diff.waitFor();
  assert.deepEqual(await diff.getByRole('columnheader').allTextContents(), ['Old', 'New', 'Change']);
  const showContext = diff.getByRole('button', { name: 'Show 11 unchanged lines', exact: true });
  const hideContext = diff.getByRole('button', { name: 'Hide 11 unchanged lines', exact: true });
  const showPrefix = diff.getByRole('button', { name: 'Show 5 unchanged lines', exact: true });
  const hidePrefix = diff.getByRole('button', { name: 'Hide 5 unchanged lines', exact: true });
  const contextControls = tools.getByRole('group', { name: 'Unchanged lines', exact: true });
  const expandAll = contextControls.getByRole('button', { name: 'Expand All', exact: true });
  const collapseAll = contextControls.getByRole('button', { name: 'Collapse All', exact: true });
  await showContext.waitFor();
  assert.equal(await showContext.getAttribute('aria-expanded'), 'false');
  assert.equal(await collapseAll.isDisabled(), true);
  assert.equal(await diff.getByText('context 6', { exact: true }).count(), 0);
  await diff.getByText('context 3', { exact: true }).waitFor();
  await diff.getByText('context 15', { exact: true }).waitFor();
  await showContext.press('Enter');
  assert.equal(await hideContext.getAttribute('aria-expanded'), 'true');
  await showPrefix.waitFor();
  await expandAll.click();
  await hidePrefix.waitFor();
  assert.equal(await expandAll.isDisabled(), true);
  const diffRows = diff.locator('tbody tr:not(:has(td[colspan]))');
  assert.deepEqual(await diffRows.evaluateAll((rows) =>
    rows.map((row) => Array.from(row.children, (cell) => (cell.querySelector('code') ?? cell).textContent?.trim()))), [
    ...Array.from({ length: 8 }, (_, index) => [String(index + 1), String(index + 1), `prefix ${index + 1}`]),
    ['9', '', '- old'], ['', '9', '+ new'], ['10', '10', 'shared'],
    ['11', '', '- old tail'], ['', '11', '+ new tail'],
    ...Array.from({ length: 16 }, (_, index) => [String(index + 12), String(index + 12), `context ${index + 1}`]),
    ['28', '28', 'keep'], ['29', '', '- remove final'],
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
    ['9', '- old', '9', '+ new'], ['10', 'shared', '10', 'shared'],
    ['11', '- old tail', '11', '+ new tail'],
    ...Array.from({ length: 16 }, (_, index) => [String(index + 12), `context ${index + 1}`, String(index + 12), `context ${index + 1}`]),
    ['28', 'keep', '28', 'keep'], ['29', '- remove final', '', ''],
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
  await collapseAll.press('Enter');
  await showPrefix.waitFor();
  assert.equal(await collapseAll.isDisabled(), true);
  assert.equal(await diff.getByText('context 6', { exact: true }).count(), 0);
  assert.equal(await navigation.getByRole('status').textContent(), 'Change 2 of 3');
  await diff.getByRole('button', { name: /^Open added line 9:/ }).click();
  await pane.getByText('Line 9', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'new');
  await diff.getByRole('button', { name: /^Open line 28 for removed line 29:/ }).press('Enter');
  await pane.getByText('Line 28', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'keep');
  await unified.click();
  assert.deepEqual(await diff.getByRole('columnheader').allTextContents(), ['Old', 'New', 'Change']);
  await showContext.waitFor();
  await showPrefix.waitFor();
  await showPrefix.press('Enter');
  await split.click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('yokai:layout') ?? '{}').state?.diffView), 'split');
  await edit.press('Enter');
  await diff.waitFor({ state: 'hidden' });
  const secondEdit = tools.getByRole('button', { name: 'Edit sample again Completed', exact: true });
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
  await tools.getByRole('region', { name: 'Shell details' }).getByText('Success', { exact: true }).waitFor();
  const copyOutput = tools.getByRole('button', { name: 'Copy command output' });
  await copyOutput.click();
  await copyOutput.getByText('Copied', { exact: true }).waitFor();
  assert.equal((await application.evaluate(({ clipboard }) => clipboard.readText())).trim(), 'Check complete');
  await message.fill('stop');
  await send.click();
  await log.getByText('Cursor turn 2.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  await message.fill('model');
  await send.click();
  await log.getByText(/Cursor turn 3. Model: catalog-only/).waitFor();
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
  await restored.getByRole('navigation', { name: 'Standalone threads' }).getByRole('link', { name: 'approve', exact: true }).click();
  const restoredLog = restored.getByRole('log', { name: 'Agent conversation' });
  const savedTools = restoredLog.getByRole('region', { name: 'Tool calls' });
  const savedDiff = savedTools.getByLabel(`Changes to ${samplePath}`, { exact: true });
  await savedDiff.getByRole('button', { name: 'Hide 5 unchanged lines', exact: true }).waitFor();
  assert.equal(await restoredLog.getByRole('button', { name: /^Worked for / }).getAttribute('aria-expanded'), 'true');
  assert.equal(await savedTools.getByRole('button', { name: 'Edit sample Completed', exact: true }).getAttribute('aria-expanded'), 'true');
  assert.equal(await savedTools.getByRole('button', { name: 'Edit sample again Completed', exact: true }).getAttribute('aria-expanded'), 'false');
  await savedDiff.getByRole('button', { name: 'Show 11 unchanged lines', exact: true }).waitFor();
  await savedTools.getByRole('group', { name: 'Change navigation' }).getByText('Change 3 of 3', { exact: true }).waitFor();
  assert.equal(await savedDiff.evaluate((element) => element.scrollTop), scrollTop);
  await savedDiff.getByRole('button', { name: /^Open added line 11:/ }).click();
  const savedPreview = restored.getByRole('tabpanel', { name: 'Files' });
  await savedPreview.getByText('Line 11', { exact: true }).waitFor();
  assert.equal(await savedPreview.locator('mark').textContent(), 'new tail');
  assert.equal(await savedTools.getByText('Run check').count(), 0);
});

test('an idle thread switches agents and keeps its workspace, transcript, and turn ownership', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true, true, true);
  await application.evaluate(({ dialog }, folder) => {
    let attempts = 0;
    dialog.showOpenDialog = async () => {
      if (attempts++ !== 0) throw new Error('Expected the confirmed standalone workspace to be reused');
      return { canceled: false, filePaths: [folder] };
    };
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const composer = page.getByRole('textbox', { name: 'Message' });
  async function choose(agent: string, model: string, fromEffortSettings = false) {
    await button('Model').click();
    if (fromEffortSettings) await button('Browse models').click();
    await page.getByRole('tab', { name: agent, exact: true }).click();
    await page.getByRole('option', { name: model, exact: true }).click();
    if (agent === 'Claude Code') await button('Apply').click();
    await button('Model').getByText(model, { exact: true }).waitFor();
  }
  async function send(prompt: string) {
    await composer.fill(prompt);
    await button('Send message').click();
  }

  await button('New thread').click();
  await choose('Mock', 'Mock agent');
  await send('Keep this reply');
  await log.getByText(/Prompt: Keep this reply/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  const threadUrl = page.url();

  await composer.fill('workspace');
  await button('Model').click();
  await page.getByRole('tab', { name: 'Codex', exact: true }).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await page.getByRole('radio', { name: 'Medium', exact: true }).press('Space');
  await button('Apply').press('Enter');
  await page.getByText(/Codex will answer the next message in a fresh agent session/).waitFor();
  assert.equal(await composer.inputValue(), 'workspace');
  await button('Send message').click();
  await log.getByText(/Codex turn 1\. Workspace: workspace\. Model: fast\. Effort: medium/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await send('approve');
  await button('Allow once').waitFor();
  assert.equal(await button('Model').isDisabled(), true);
  await button('Deny').click();
  await log.getByText(/Permission outcome: deny/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await choose('Cursor', 'Standard', true);
  await send('workspace');
  await log.getByText(/Cursor turn 1\. Workspace: workspace/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await choose('Claude Code', 'Haiku');
  await send('workspace');
  await log.getByRole('group', { name: 'Claude Code', exact: true })
    .getByText('Claude Code turn 1. Workspace: workspace. Model: fast', { exact: true }).waitFor();
  await log.getByRole('group', { name: 'Claude Code', exact: true }).getByText('Haiku', { exact: true }).waitFor();
  assert.equal(await log.getByRole('group', { name: 'Codex', exact: true }).getByText('Fast', { exact: true }).count(), 2);
  await log.getByRole('group', { name: 'Mock', exact: true }).getByText(/Prompt: Keep this reply/).waitFor();
  assert.equal(page.url(), threadUrl);
  assert.equal(await page.getByRole('heading', { name: 'Keep this reply', exact: true }).count(), 1);
  assert.equal(await log.getByRole('article').count(), 5);
});

test('Home scopes threads to a whole project and supports the unified model picker', { timeout: 40_000 }, async (context) => {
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
        throw new Error('Expected the multi-folder picker; Cursor should use all project folders.');
      }
      picks++;
      return { canceled: false, filePaths: picks === 1 ? folders.slice(0, 2) : [folders[0]!, folders[2]!] };
    };
  }, [workspace, notes, scratch]);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true, level: 1 });
  const projectName = 'Research workspace';
  const project = page.getByRole('group', { name: projectName, exact: true });
  const projectToggle = project.getByRole('button', { name: projectName, exact: true });
  const details = page.getByRole('region', { name: `${projectName} details`, exact: true });
  const projectLink = details.getByRole('link', { name: `Open ${projectName} overview`, exact: true });
  async function openProjectOverview() {
    await projectToggle.hover();
    await projectLink.click();
    await details.waitFor({ state: 'hidden' });
  }
  const addProject = button('Add project');
  const addProjectOpacity = () => addProject.evaluate((element) => getComputedStyle(element).opacity);
  assert.equal(await addProjectOpacity(), '0');
  await page.getByRole('heading', { name: 'Projects', exact: true }).hover();
  assert.equal(await addProjectOpacity(), '1');
  await addProject.hover();
  assert.equal(await addProjectOpacity(), '1');
  const newThread = button('New thread');
  await newThread.hover();
  assert.equal(await addProjectOpacity(), '0');
  await newThread.focus();
  await page.keyboard.press('Tab');
  const search = button('Search');
  assert.equal(await search.evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await addProject.evaluate((element) => element === document.activeElement), true);
  assert.equal(await addProjectOpacity(), '1');
  await page.keyboard.press('Enter');
  const modal = page.getByRole('dialog', { name: 'New project' });
  const name = modal.getByRole('textbox', { name: 'Project name' });
  const create = modal.getByRole('button', { name: 'Create project' });
  await modal.waitFor();
  await name.and(page.locator(':focus')).waitFor();
  await modal.getByRole('status').getByText('0 of 16 selected').waitFor();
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
  await folders.getByText('notes', { exact: true }).waitFor();
  await folders.getByRole('listitem').filter({ hasText: 'Working directory' }).getByText('workspace', { exact: true }).waitFor();
  await modal.getByRole('status').getByText('2 of 16 selected').waitFor();
  await addFolders.click();
  await folders.getByRole('button', { name: /^Remove scratch · / }).click();
  await addFolders.and(page.locator(':focus')).waitFor();
  assert.equal(await folders.getByRole('listitem').count(), 2);
  assert.equal(await create.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).backgroundColor;
  }), 'rgb(53, 53, 53)');
  await create.click();
  await modal.waitFor({ state: 'hidden' });
  await heading(projectName).waitFor();
  assert.equal(await projectToggle.locator('svg').count(), 1);
  assert.equal(await project.evaluate((element) => getComputedStyle(element.parentElement!).borderTopWidth), '0px');
  assert.equal(await project.evaluate((element) => getComputedStyle(element).borderBottomWidth), '0px');
  assert.equal(await projectLink.count(), 0);
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'true');
  await projectToggle.hover();
  await details.getByRole('heading', { name: projectName, exact: true }).waitFor();
  assert.equal(await details.evaluate((element) => getComputedStyle(element.parentElement!).padding), '0px');
  await details.getByText('0 threads', { exact: true }).waitFor();
  await details.getByRole('heading', { name: 'Source folders · 2', exact: true }).waitFor();
  assert.match(await details.getByRole('list').textContent() ?? '', /notes · /);
  await projectToggle.focus();
  await page.keyboard.press('Tab');
  assert.equal(await projectLink.evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press('Escape');
  await details.waitFor({ state: 'hidden' });
  const standalone = page.getByRole('navigation', { name: 'Standalone threads' });
  assert.equal(await newThread.count(), 1);
  const idleBackground = await newThread.evaluate((element) => getComputedStyle(element).backgroundColor);
  assert.equal(idleBackground, 'rgba(0, 0, 0, 0)');
  async function hoverBackground(row: typeof newThread) {
    await row.hover();
    return row.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
      return getComputedStyle(element).backgroundColor;
    });
  }
  const sampleThread = standalone.getByRole('link', { name: 'Draft release notes' });
  assert.deepEqual(await sampleThread.evaluate((element) => {
    const { backgroundColor, borderWidth } = getComputedStyle(element);
    return { backgroundColor, borderWidth };
  }), { backgroundColor: idleBackground, borderWidth: '0px' });
  const sidebarInk = await newThread.evaluate((element) => getComputedStyle(element).color);
  assert.equal(await sampleThread.locator('span').evaluate((element) => getComputedStyle(element).color), sidebarInk);
  async function fontWeight(row: typeof newThread) {
    return row.evaluate((element) => Number(getComputedStyle(element).fontWeight));
  }
  assert.ok(await fontWeight(page.getByRole('heading', { name: 'Projects', exact: true })) < await fontWeight(projectToggle));
  assert.ok(await fontWeight(standalone.getByRole('heading')) < await fontWeight(sampleThread));
  const hoveredBackground = await hoverBackground(sampleThread);
  assert.equal(await page.getByRole('tooltip', { includeHidden: true }).filter({ hasText: 'Draft release notes' }).count(), 0);
  assert.equal(hoveredBackground, 'rgb(38, 38, 38)');
  assert.equal(await hoverBackground(projectToggle), hoveredBackground);
  assert.equal(await hoverBackground(addProject), idleBackground);
  assert.deepEqual(await addProject.evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return { width, height, border: getComputedStyle(element).borderWidth };
  }), { width: 24, height: 24, border: '0px' });
  assert.equal(await hoverBackground(newThread), hoveredBackground);
  assert.equal(await sampleThread.evaluate((element) => getComputedStyle(element.parentElement!, '::before').content), 'none');

  await newThread.click();
  const composer = page.getByRole('region', { name: 'Message composer' });
  const select = (label: string) => composer.getByRole(label === 'Model' ? 'button' : 'combobox', { name: label, exact: true });
  async function choose(label: string, value: string) {
    await select(label).click();
    if (label === 'Model') {
      const tab = value === 'Mock agent' ? 'Mock' : 'Cursor';
      await page.getByRole('tab', { name: tab, exact: true }).click();
    }
    await page.getByRole('option', { name: value, exact: true }).click();
  }
  const message = composer.getByRole('textbox', { name: 'Message' });
  await select('Project').getByText(projectName).waitFor();
  assert.equal(await message.evaluate((element) => element === document.activeElement), true);
  const focusedBackground = await composer.evaluate((element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return { backgroundColor, backgroundImage };
  });
  await select('Project').focus();
  assert.deepEqual(await composer.evaluate((element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return { backgroundColor, backgroundImage };
  }), focusedBackground);
  await select('Project').press('Shift+Tab');
  await message.and(page.locator(':focus')).waitFor();
  assert.equal(await composer.evaluate((element) => getComputedStyle(element).outlineStyle), 'solid');
  await message.press('x');
  assert.equal(await message.inputValue(), 'x');
  await message.and(page.locator(':focus')).waitFor();
  await composer.evaluate(async (element) => {
    const fades = element.getAnimations().filter((animation) =>
      animation instanceof CSSAnimation && animation.animationName === 'ui-input-focus-fade');
    await Promise.all(fades.map((fade) => fade.finished));
  });
  assert.equal(await composer.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  await message.press('Backspace');
  const emptyHeight = await composer.evaluate((element) => element.getBoundingClientRect().height);
  assert.ok(emptyHeight < 90);
  assert.match(await composer.evaluate((element) => getComputedStyle(element).backdropFilter), /blur\(/);
  const send = button('Send message');
  assert.equal(await send.evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width === 32 && height === 32 && parseFloat(getComputedStyle(element).borderTopLeftRadius) >= width / 2;
  }), true);
  async function fillAlpha(control: typeof send) {
    return control.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
      const context = document.createElement('canvas').getContext('2d')!;
      context.fillStyle = getComputedStyle(element).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data[3]!;
    });
  }
  for (const control of [composer, select('Model'), send]) {
    const alpha = await fillAlpha(control);
    assert.ok(alpha > 0 && alpha < 255);
  }
  assert.equal(await send.isDisabled(), true);
  await message.fill('One line\nTwo lines\nThree lines');
  assert.ok(await composer.evaluate((element) => element.getBoundingClientRect().height) > emptyHeight);
  await send.and(page.locator(':enabled')).waitFor();
  assert.equal(await fillAlpha(send), 255);
  assert.equal(await send.evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(53, 53, 53)');
  await message.clear();
  const projectSelect = select('Project');
  assert.equal(await projectSelect.evaluate((element) => getComputedStyle(element, '::after').content), 'none');
  await projectSelect.press('Enter');
  const projectChoices = page.getByRole('listbox');
  await projectChoices.waitFor();
  assert.equal(await projectChoices.getAttribute('data-side'), 'top');
  assert.ok((await projectChoices.getByRole('option', { name: projectName }).boundingBox())!.height <= 30);
  assert.equal(await projectChoices.getByRole('option', { name: projectName }).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Escape');
  await projectChoices.waitFor({ state: 'hidden' });
  assert.equal(await projectSelect.evaluate((element) => element === document.activeElement), true);
  await choose('Project', 'No project');
  await choose('Model', 'Mock agent');
  await select('Model').getByText('Mock agent').waitFor();
  assert.equal(await select('Model').locator('img').count(), 0);
  await select('Project').getByText('No project').waitFor();
  const standaloneTitle = 'Walk through wide screens and window resizing';
  await message.fill(standaloneTitle);
  await button('Send message').click();
  const standaloneThread = standalone.getByRole('link', { name: standaloneTitle, exact: true });
  const standaloneLabel = standaloneThread.locator('span');
  assert.deepEqual(await standaloneLabel.evaluate((element) => {
    const { textAlign, whiteSpace, textOverflow } = getComputedStyle(element);
    return { textAlign, whiteSpace, textOverflow, clipped: element.scrollWidth > element.clientWidth };
  }), { textAlign: 'left', whiteSpace: 'nowrap', textOverflow: 'ellipsis', clipped: true });
  const titleTooltip = page.getByRole('tooltip').filter({ hasText: standaloneTitle });
  assert.equal(await standaloneThread.getAttribute('aria-current'), 'page');
  assert.equal(await hoverBackground(standaloneThread), 'rgb(46, 46, 46)');
  await titleTooltip.waitFor();
  assert.equal(await titleTooltip.textContent(), standaloneTitle);
  assert.deepEqual(await titleTooltip.evaluate((element) => {
    const { backgroundColor, color, textAlign } = getComputedStyle(element);
    return { backgroundColor, color, textAlign };
  }), { backgroundColor: 'rgb(30, 30, 30)', color: sidebarInk, textAlign: 'left' });
  await page.keyboard.press('Escape');
  await titleTooltip.waitFor({ state: 'hidden' });
  assert.equal(await projectToggle.getAttribute('data-active-project'), 'false');
  assert.equal(await projectToggle.locator('span').evaluate((element) => getComputedStyle(element).color), sidebarInk);

  await button('New thread').click();
  await choose('Project', projectName);
  await choose('Model', 'Standard');
  await select('Model').getByText('Standard', { exact: true }).waitFor();
  const projectControl = await select('Project').boundingBox();
  const modelControl = await select('Model').boundingBox();
  const sendControl = await button('Send message').boundingBox();
  assert.ok(projectControl && modelControl && sendControl);
  assert.ok(projectControl.x < modelControl.x && modelControl.x + modelControl.width <= sendControl.x);
  await message.fill('workspace');
  await button('Send message').click();
  await heading('workspace').waitFor();
  const sidebarThread = project.getByRole('link', { name: 'workspace', exact: true });
  await sidebarThread.waitFor();
  assert.equal(await sidebarThread.getAttribute('aria-current'), 'page');
  assert.equal(await hoverBackground(sidebarThread), 'rgb(46, 46, 46)');
  assert.equal(await standaloneThread.evaluate((element) => getComputedStyle(element).backgroundColor), idleBackground);
  await projectToggle.press('Enter');
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'false');
  await sidebarThread.waitFor({ state: 'hidden' });
  await heading('workspace').waitFor();
  await projectToggle.click();
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'true');
  await sidebarThread.waitFor();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Workspace: workspace, notes/).waitFor();
  await choose('Model', 'Fast');
  await select('Model').getByText('Fast').waitFor();
  await message.fill('model');
  await button('Send message').click();
  await log.getByText(/Model: fast/).waitFor();

  await button('New thread').click();
  await choose('Model', 'Fast');
  await select('Model').getByText('Fast', { exact: true }).waitFor();
  await message.fill('model');
  await button('Send message').click();
  await heading('model').waitFor();
  await log.getByText(/Model: fast/).waitFor();
  await button('New thread').click();
  await choose('Model', 'Mock agent');
  await select('Project').getByText(projectName).waitFor();
  await select('Model').getByText('Mock agent').waitFor();

  await page.reload();
  await project.getByRole('link', { name: 'workspace' }).waitFor();
  await openProjectOverview();
  await page.getByRole('main').getByText(/^notes · /).waitFor();
  const projectThreads = page.getByRole('region', { name: 'Project threads' });
  await projectThreads.getByRole('link', { name: 'workspace', exact: true }).click();
  await heading('workspace').waitFor();
  await openProjectOverview();
  await button('Remove project').click();
  await heading('Draft release notes').waitFor();
  assert.equal(await project.isVisible(), false);
  await standalone.getByRole('link', { name: 'workspace' }).waitFor();

  const leftDivider = page.getByRole('separator', { name: 'Resize left sidebar' });
  await leftDivider.press('End');
  const mountedTitleTooltip = page.getByRole('tooltip', { includeHidden: true }).filter({ hasText: standaloneTitle });
  await mountedTitleTooltip.waitFor({ state: 'detached' });
  assert.equal(await standaloneLabel.evaluate((element) => element.scrollWidth > element.clientWidth), false);
});

test('overflowing conversations keep space above the composer at the bottom', { timeout: 20_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const message = page.getByRole('textbox', { name: 'Message' });
  const composer = page.getByRole('region', { name: 'Message composer' });
  const longPrompt = 'Long line\n'.repeat(45).trim();
  const send = page.getByRole('button', { name: 'Send message', exact: true });

  await message.fill(longPrompt);
  await send.click();
  await checkGap('Sample conversation');

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await message.fill(longPrompt);
  await send.click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  await checkGap('Agent conversation');

  async function checkGap(name: string) {
    const log = page.getByRole('log', { name });
    const latest = await log.getByRole('group').last().boundingBox();
    const input = await composer.boundingBox();
    assert.ok(latest && input);
    assert.ok(await log.evaluate((element) => element.scrollTop > 0 && element.scrollHeight - element.clientHeight - element.scrollTop <= 1));
    const gap = input.y - latest.y - latest.height;
    assert.ok(gap >= 24, `Expected at least 24 px above the composer in ${name}, measured ${gap} px`);
  }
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
  assert.equal(await page.locator('.workspace-header').evaluate((element) => element.getBoundingClientRect().height), 44);
  const searchButton = page.getByRole('region', { name: 'Home sidebar' }).getByRole('button', { name: 'Search', exact: true });
  const searchDialog = page.getByRole('dialog', { name: 'Search', exact: true });
  const searchInput = searchDialog.getByRole('combobox', { name: 'Search conversations and commands' });
  assert.equal(await main.getByRole('button', { name: 'Search', exact: true }).count(), 0);
  await searchButton.click();
  await searchInput.and(page.locator(':focus')).waitFor();
  const panelAlpha = await searchDialog.evaluate((element) => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3]!;
  });
  assert.ok(panelAlpha > 0 && panelAlpha < 255);
  await page.keyboard.press('Escape');
  await searchButton.and(page.locator(':focus')).waitFor();
  const utilityBar = utility.getByRole('tablist').locator('..');
  assert.equal(await utilityBar.evaluate((element) => element.getBoundingClientRect().height), 44);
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
  await log.getByRole('group', { name: 'Yokai', exact: true }).getByRole('heading', { name: 'Desktop workbench preview' }).waitFor();
  await log.getByRole('group', { name: 'You', exact: true }).first().getByText(/Draft a short release note/).waitFor();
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
    const { backgroundImage, outlineStyle } = getComputedStyle(element);
    return backgroundImage.startsWith('linear-gradient(') && outlineStyle === 'none';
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
  await searchInput.fill('say hello');
  await page.keyboard.press('Enter');
  const commandNotice = page.getByText('Hello from Yokai! Greeting 1.', { exact: true });
  await commandNotice.waitFor();
  assert.match(await commandNotice.locator('..').evaluate((element) => getComputedStyle(element).backdropFilter), /blur\(/);
  await page.getByText('Greetings sent: 1', { exact: true }).waitFor();
  await button('Dismiss message').click();

  await nav.getByRole('link', { name: 'Tools' }).click();
  assert.equal(await utility.isVisible(), false);
  await button('Edit JSON').click();
  await button('Use example').click();
  const editor = page.getByRole('textbox', { name: 'JSON input' });
  const result = page.getByRole('region', { name: 'Result' });
  assert.ok((await result.boundingBox())!.x > (await editor.boundingBox())!.x);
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
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 560));
  await page.waitForFunction(() => window.innerWidth <= 760);
  assert.ok((await result.boundingBox())!.y > (await editor.boundingBox())!.y);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth), true);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1180, 770));
  await page.waitForFunction(() => window.innerWidth >= 1180);

  await nav.getByRole('link', { name: 'Extensions' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await button('Disable').click();
  await button('Enable').waitFor();
  assert.equal(await button('Search').count(), 0);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await page.getByText('Find a past conversation by its title or messages.').waitFor();
  await page.keyboard.press('Escape');
  await nav.getByRole('link', { name: 'Tools' }).click();
  await page.getByText('No tools available.').waitFor();

  await main.getByRole('link', { name: 'Manage extensions' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await button('Enable').click();
  await main.getByRole('link', { name: 'Hello Yokai View' }).click();
  await page.getByText('Greetings sent: 0', { exact: true }).waitFor();
  await nav.getByRole('link', { name: 'Home' }).click();
  assert.equal(await utility.isVisible(), false);
  await button('Expand right sidebar').click();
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
  const firstThread = page.getByRole('link', { name: 'First prompt' });
  const secondThread = page.getByRole('link', { name: 'Second thread' });

  async function send(text: string, mode: 'reply' | 'approval' | 'failure' = 'reply') {
    const label = { reply: 'Reply', approval: 'Request approval', failure: 'Simulate failure' }[mode];
    await scenario.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await message.fill(text);
    await button('Send message').click();
    await button('Stop response').waitFor();
  }

  await button('New thread').click();
  // Observe the DOM before sending so the test can distinguish streaming from a final-only render.
  const streamed = page.evaluate(() => new Promise<boolean>((resolve) => {
    const observer = new MutationObserver(() => {
      const text = document.querySelector('[aria-label="Agent conversation"]')?.textContent ?? '';
      if (text.includes('Mock agent received your prompt.')) {
        observer.disconnect();
        resolve(!text.includes('Mock response complete.'));
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    setTimeout(() => { observer.disconnect(); resolve(false); }, 5000);
  }));
  await message.fill('First prompt');
  await button('Send message').click();
  await heading('First prompt').waitFor();
  assert.equal(await streamed, true);
  await complete.waitFor();
  const userBubble = log.getByRole('group', { name: 'You', exact: true }).getByText('First prompt', { exact: true });
  const agentBubble = log.getByRole('group', { name: 'Mock', exact: true }).getByText(/Prompt: First prompt/).locator('..');
  async function bubbleStyle(bubble: typeof userBubble) {
    return bubble.evaluate((element) => {
      const turn = element.closest('article')!.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const context = document.createElement('canvas').getContext('2d')!;
      context.fillStyle = style.backgroundColor;
      context.fillRect(0, 0, 1, 1);
      return {
        left: box.left - turn.left, right: turn.right - box.right,
        fill: style.backgroundColor, alpha: context.getImageData(0, 0, 1, 1).data[3]!,
      };
    });
  }
  const [userStyle, agentStyle] = await Promise.all([bubbleStyle(userBubble), bubbleStyle(agentBubble)]);
  assert.ok(userStyle.left > 0 && Math.abs(userStyle.right) < 1);
  assert.ok(Math.abs(agentStyle.left) < 1 && Math.abs(agentStyle.right) < 1);
  assert.ok(userStyle.alpha > 0 && userStyle.alpha < 255);
  assert.equal(agentStyle.alpha, 0);
  await message.fill('Draft kept when switching');

  await button('New thread').click();
  assert.equal(await message.inputValue(), '');
  await message.fill('Second thread');
  await button('Send message').click();
  await heading('Second thread').waitFor();
  await complete.waitFor();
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
  await heading('Second thread').waitFor();
  await log.getByText(/Prompt: Try again/).waitFor();
  assert.deepEqual(errors, []);
});

test('Yokai mascot and Outfit wordmark stay beside the sidebar toggle', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const toolbar = page.locator('.sidebar-toolbar');
  const brand = toolbar.getByRole('img', { name: 'Yokai' });
  const collapse = toolbar.getByRole('button', { name: 'Collapse left sidebar' });
  const expand = toolbar.getByRole('button', { name: 'Expand left sidebar' });
  const back = toolbar.getByRole('button', { name: 'Back' });

  await brand.waitFor();
  assert.equal((await brand.textContent())?.trim(), 'yokai');
  assert.ok(await brand.locator('img').evaluate(async (mascot: HTMLImageElement) => {
    await mascot.decode();
    return mascot.naturalWidth > 0;
  }));
  assert.equal(await brand.evaluate(async (wordmark) => {
    const { fontFamily, fontWeight, fontSize } = getComputedStyle(wordmark);
    const faces = await document.fonts.load(`${fontWeight} ${fontSize} ${fontFamily}`, 'yokai');
    return faces.some((face) => face.family === 'Outfit' && face.weight === '700' && face.status === 'loaded');
  }), true);
  assert.equal(await page.locator('#workbench-sidebar footer').getByRole('img', { name: 'Yokai' }).count(), 0);

  for (const toggle of [collapse, expand]) {
    await toggle.waitFor();
    const [control, wordmark, history] = await Promise.all([toggle.boundingBox(), brand.boundingBox(), back.boundingBox()]);
    assert.ok(control && wordmark && history);
    assert.ok(control.x + control.width <= wordmark.x && wordmark.x + wordmark.width <= history.x);
    await toggle.press('Space');
  }
  await collapse.waitFor();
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
  assert.equal(await footer.evaluate((element) =>
    element.getBoundingClientRect().bottom === element.parentElement?.getBoundingClientRect().bottom), true);

  const separator = page.getByRole('separator', { name: 'Resize left sidebar' });
  const appSections = sidebar.getByRole('navigation', { name: 'App sections' });
  const homeIcon = appSections.getByRole('link', { name: 'Home', exact: true });
  const expandedIcon = await homeIcon.boundingBox();
  assert.ok(expandedIcon);
  for (const iconLink of [...await appSections.getByRole('link').all(), settings]) {
    const active = await iconLink.getAttribute('aria-current') === 'page';
    assert.deepEqual(await iconLink.evaluate((element) => {
      const style = getComputedStyle(element);
      const icon = element.querySelector('svg')?.getBoundingClientRect();
      const control = element.getBoundingClientRect();
      return {
        border: style.borderInlineStartWidth,
        padding: style.paddingInlineStart,
        filled: style.backgroundColor !== 'rgba(0, 0, 0, 0)',
        centered: icon && Math.abs(icon.x + icon.width / 2 - control.x - control.width / 2) < 1,
        iconWidth: icon?.width,
      };
    }), { border: '0px', padding: '0px', filled: active, centered: true, iconWidth: 16 });
  }
  assert.ok(await sidebar.locator('#section-sidebar').evaluate((element) => parseFloat(getComputedStyle(element).borderInlineStartWidth) > 0));
  assert.equal(await homeIcon.evaluate((element) => getComputedStyle(element, '::before').content), 'none');
  assert.equal(await page.locator('.workspace-shell [title]').count(), 0);
  await homeIcon.hover();
  await page.getByRole('tooltip', { name: 'Home', exact: true }).waitFor();
  await separator.press('ArrowRight');
  await sidebar.getByRole('link', { name: 'Plan extension settings' }).click();
  await settings.click();
  await heading('Settings').waitFor();
  await button('Reset sidebar widths').click();
  assert.equal(await button('Reset sidebar widths').isDisabled(), true);
  const utilityToggle = page.getByRole('switch', { name: 'Show Browser and Files on Home' });
  const sidebarToggle = page.getByRole('switch', { name: 'Show left sidebar' });
  await utilityToggle.press('Space');
  await sidebarToggle.press('Space');
  assert.equal(await utilityToggle.getAttribute('aria-checked'), 'false');
  assert.equal(await settings.isVisible(), true);
  assert.equal(await button('Expand left sidebar').isVisible(), true);
  assert.ok(await sidebar.evaluate((element) => parseFloat(getComputedStyle(element).borderInlineEndWidth) > 0));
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
  assert.equal(await sidebarToggle.getAttribute('aria-checked'), 'true');
  await button('Collapse left sidebar').click();
  assert.equal(await sidebarToggle.getAttribute('aria-checked'), 'false');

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
