import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmod, copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { _electron as electron } from 'playwright-core';
import { macWindowChrome } from '@yokai/workbench-contract';
import { claudeAcp, codexAcp, cursorAcp, lmStudioConfig, ollamaConfig } from '../src/config/constants';

async function launchWorkbench(context: TestContext, useCursorFixture: boolean | 'mcp' = false, useCodexFixture = false, useClaudeFixture = false, localModels: {
  ollamaPort?: number; lmStudioPort?: number; settingsMode?: boolean; prepareProfile?: (profile: string) => Promise<void>;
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
  await nav.getByRole('link', { name: 'External agents' }).click();
  assert.equal(await nav.getByRole('link', { name: 'External agents' }).getAttribute('aria-current'), 'page');
  assert.equal(await nav.getByRole('link', { name: 'Layout', exact: true }).getAttribute('aria-current'), null);
  await main.getByRole('button', { name: 'Choose Cursor executable' }).press('Enter');
  await main.getByText(path.join(profile, 'cursor-fixture.mjs'), { exact: true }).waitFor();
  await main.getByRole('button', { name: 'Restart Yokai' }).waitFor();
  await nav.getByRole('link', { name: 'Local models' }).click();
  assert.equal(await main.getByRole('textbox', { name: 'LM Studio model' }).isDisabled(), true);
  await main.getByRole('textbox', { name: 'Ollama model' }).fill('settings-test');
  await main.getByRole('textbox', { name: 'Ollama port' }).fill('0');
  await main.getByRole('button', { name: 'Save Ollama', exact: true }).click();
  await main.getByRole('alert').filter({ hasText: /port from 1 to 65535/ }).waitFor();
  await main.getByRole('textbox', { name: 'Ollama port' }).fill(String(endpoint.port));
  await main.getByRole('button', { name: 'Save Ollama', exact: true }).click();
  await main.getByText('Model configured', { exact: true }).waitFor();
  await main.getByText('Restart Yokai to apply saved provider changes.', { exact: true }).waitFor();

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  assert.equal(await restored.getByRole('switch', { name: 'Show Browser and Files on Home' }).getAttribute('aria-checked'), 'false');
  const restoredNav = restored.getByRole('navigation', { name: 'Settings pages' });
  await restoredNav.getByRole('link', { name: 'External agents' }).click();
  await restored.getByText(path.join(profile, 'cursor-fixture.mjs'), { exact: true }).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await restored.getByRole('tab', { name: 'Ollama', exact: true }).click();
  await restored.getByRole('option', { name: 'settings-test', exact: true }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('Check provider settings');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('Saved settings reached Ollama.').waitFor();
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
  assert.equal(await log.getByText(/Prompt: Summarize the first release/).textContent(),
    'Mock agent received your prompt. Prompt: ' + edited + '\n\nMock response complete.');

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
  const { page, profile, relaunch } = await launchWorkbench(context, false, false, false, {
    async prepareProfile(directory) {
      const workbench = path.join(directory, 'workbench');
      await mkdir(workbench);
      const projects = [{ id: projectId, name: 'Imported project', folders: [{ id: randomUUID(), root: directory }] }];
      legacyThreads = JSON.stringify({ version: 2, sessions: [{ id: threadId, projectId, title: 'Saved conversation', provider: 'mock', turns: [
        { id: randomUUID(), prompt: 'Review release readiness', response: 'The marigold checklist passed.', status: 'completed' },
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
  await page.getByRole('log', { name: 'Agent conversation' }).getByText('The marigold checklist passed.').waitFor();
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
  await project.getByRole('button', { name: 'Durable workspace', exact: true }).click();
  const log = restored.getByRole('log', { name: 'Agent conversation' });
  await project.getByRole('link', { name: 'Persist this reply', exact: true }).click();
  await log.getByText(/Prompt: Persist this reply/).waitFor();
  await log.getByText('Approval · Expired', { exact: true }).waitFor();
  await log.getByText('Response interrupted when Yokai closed.', { exact: true }).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Allow once' }).count(), 0);
  await restored.getByRole('textbox', { name: 'Message' }).fill('Continue after restart');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await log.getByText(/Prompt: Continue after restart/).waitFor();
  await restored.getByRole('button', { name: 'Search', exact: true }).click();
  const search = restored.getByRole('dialog', { name: 'Search', exact: true });
  await search.getByRole('combobox').fill('continue after restart');
  await search.getByRole('option', { name: 'Persist this reply', exact: true }).click();
  await search.waitFor({ state: 'hidden' });
  await project.getByRole('link', { name: 'model', exact: true }).click();
  await log.getByText(/Model: fast/).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).fill('check resumed context');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  await log.getByText(/Resumed: true/).waitFor();
  assert.equal(await log.getByRole('article').count(), 2);
  assert.equal(await log.getByText(/Provider replay/).count(), 0);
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
  await search.fill('codex fast');
  assert.equal(await page.getByRole('tab', { name: 'Cursor', exact: true }).getAttribute('aria-selected'), 'true');
  const result = page.getByRole('option').filter({ hasText: 'Fast' });
  await result.waitFor();
  assert.equal(await page.getByRole('option').count(), 1);
  await search.press('Enter');
  await model.locator('img[src*="codex"]').evaluate((image: HTMLImageElement) => image.decode());
  await prompt('workspace');
  await log.getByText(/Codex turn 1\. Workspace: workspace, shared\. Model: fast/).waitFor();

  await model.and(page.locator(':enabled')).click();
  await page.getByRole('option', { name: 'Standard', exact: true }).click();
  await model.getByText('Standard', { exact: true }).waitFor();
  await prompt('approve');
  await button('Deny').click();
  await log.getByText(/Codex turn 2\. Permission outcome: deny/).waitFor();
  await prompt('stop');
  await log.getByText('Codex turn 3.', { exact: true }).waitFor();
  await button('Stop response').click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();

  const restored = await relaunch();
  const moved = shared + '-moved';
  await rename(shared, moved);
  await restored.getByRole('button', { name: 'Codex workspace', exact: true }).click();
  await restored.getByRole('group', { name: 'Codex workspace' }).getByRole('link', { name: 'workspace' }).click();
  await restored.getByText('Saved Codex transcript', { exact: true }).waitFor();
  await restored.getByText('Last model · Standard', { exact: true }).waitFor();
  await restored.getByRole('alert').filter({ hasText: /Couldn’t reconnect.*folder/i }).waitFor();
  assert.equal(await restored.getByRole('textbox', { name: 'Message' }).count(), 0);
  await rename(moved, shared);
  await restored.getByRole('button', { name: 'Retry connection', exact: true }).press('Enter');
  const message = restored.getByRole('textbox', { name: 'Message' });
  await message.and(restored.locator(':focus')).waitFor();
  await message.fill('check resumed context');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  const history = restored.getByRole('log', { name: 'Agent conversation' });
  await history.getByText(/Resumed: true\. Roots: shared/).waitFor();
  assert.equal(await history.getByRole('article').count(), 4);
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
  await button('Model').locator('img[src*="claude"]').evaluate((image: HTMLImageElement) => image.decode());
  await page.getByRole('textbox', { name: 'Message' }).fill('workspace');
  await button('Send message').click();
  await log.getByText('Claude Code turn 1. Workspace: workspace, shared. Model: fast', { exact: true }).waitFor();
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

test('desktop can pick a catalog model before the first Cursor ACP thread', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true);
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
  const message = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await message.fill('approve');
  await send.click();
  await page.getByRole('heading', { name: 'approve', exact: true }).waitFor();
  await model.getByText('Catalog only').waitFor();
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  await log.getByLabel('Operation details').filter({ hasText: 'sample.txt' }).waitFor();
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText(/Cursor turn 1. Permission outcome: once/).waitFor();
  await message.fill('stop');
  await send.click();
  await log.getByText('Cursor turn 2.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  await message.fill('model');
  await send.click();
  await log.getByText(/Cursor turn 3. Model: catalog-only/).waitFor();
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
  async function choose(agent: string, model: string) {
    await button('Model').click();
    await page.getByRole('tab', { name: agent, exact: true }).click();
    await page.getByRole('option', { name: model, exact: true }).click();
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
  await choose('Codex', 'Fast');
  await page.getByText(/Codex will answer the next message in a fresh agent session/).waitFor();
  assert.equal(await composer.inputValue(), 'workspace');
  await button('Send message').click();
  await log.getByText(/Codex turn 1\. Workspace: workspace\. Model: fast/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await send('approve');
  await button('Allow once').waitFor();
  assert.equal(await button('Model').isDisabled(), true);
  await button('Deny').click();
  await log.getByText(/Permission outcome: deny/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await choose('Cursor', 'Standard');
  await send('workspace');
  await log.getByText(/Cursor turn 1\. Workspace: workspace/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await choose('Claude Code', 'Haiku');
  await send('workspace');
  await log.getByText('Claude Code turn 1. Workspace: workspace. Model: fast', { exact: true }).waitFor();
  await log.getByText(/Prompt: Keep this reply/).waitFor();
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
  const sidebarInk = await newThread.evaluate((element) => getComputedStyle(element).color);
  assert.equal(await sampleThread.locator('span').evaluate((element) => getComputedStyle(element).color), sidebarInk);
  async function fontWeight(row: typeof newThread) {
    return row.evaluate((element) => Number(getComputedStyle(element).fontWeight));
  }
  assert.ok(await fontWeight(page.getByRole('heading', { name: 'Projects', exact: true })) < await fontWeight(projectToggle));
  assert.ok(await fontWeight(standalone.getByRole('heading')) < await fontWeight(sampleThread));
  const hoveredBackground = await hoverBackground(sampleThread);
  assert.notEqual(hoveredBackground, idleBackground);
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
  const emptyHeight = await composer.evaluate((element) => element.getBoundingClientRect().height);
  assert.ok(emptyHeight < 90);
  assert.equal(await button('Send message').evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width === 32 && height === 32 && parseFloat(getComputedStyle(element).borderTopLeftRadius) >= width / 2;
  }), true);
  await message.fill('One line\nTwo lines\nThree lines');
  assert.ok(await composer.evaluate((element) => element.getBoundingClientRect().height) > emptyHeight);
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
  await message.fill('Standalone prompt');
  await button('Send message').click();
  await standalone.getByRole('link', { name: 'Standalone prompt' }).waitFor();
  assert.equal(await projectToggle.getAttribute('data-active-project'), 'false');
  assert.equal(await projectToggle.locator('span').evaluate((element) => getComputedStyle(element).color), sidebarInk);

  await button('New thread').click();
  await choose('Project', projectName);
  await choose('Model', 'Standard');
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
  await searchInput.fill('say hello');
  await page.keyboard.press('Enter');
  await page.getByText('Hello from Yokai! Greeting 1.', { exact: true }).waitFor();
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
  await log.getByText(/Prompt: First prompt/).waitFor();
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
