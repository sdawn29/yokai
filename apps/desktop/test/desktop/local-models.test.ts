import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { offeredNativeAgents } from '@yokai/workbench-contract';
import { launchWorkbench, openProviderPage } from './workbench';

test('Local models saves and uses Ollama and LM Studio endpoints immediately', { timeout: 30_000, skip: !offeredNativeAgents.length && 'Local models are turned off' }, async (context) => {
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
  const { application, page, relaunch } = await launchWorkbench(context, false, false, { settingsMode: true, editableLmStudio: true });
  const openLocalSettings = async (current: typeof page) => {
    await current.getByRole('link', { name: 'Settings', exact: true }).click();
  };
  const openProvider = async (current: typeof page, provider: string) => {
    await openProviderPage(current, provider);
  };
  await openLocalSettings(page);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 620));
  await page.waitForFunction(() => window.innerWidth === 760);
  await openProvider(page, 'Ollama');
  assert.equal(await page.getByRole('main').evaluate((element) => element.scrollWidth <= element.clientWidth), true);

  for (const { provider, model, port } of configurations) {
    await openProvider(page, provider);
    const form = page.getByRole('form', { name: provider, exact: true });
    await form.getByRole('textbox', { name: provider + ' model' }).fill(model);
    await form.getByRole('textbox', { name: provider + ' port' }).fill(port);
    await form.getByRole('button', { name: 'Save ' + provider }).press('Enter');
    await form.getByRole('status').getByText(`${provider} settings saved.`).waitFor();
  }

  await page.getByRole('link', { name: 'Home', exact: true }).click();
  // In a window this narrow the side pane lies over the conversation until it is closed.
  await page.getByRole('button', { name: 'Collapse right sidebar' }).click();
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
    await openProvider(page, provider);
    const form = page.getByRole('form', { name: provider, exact: true });
    const toggle = page.getByRole('switch', { name: 'Enable ' + provider });
    const model = form.getByRole('textbox', { name: provider + ' model' });
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    await model.fill('unsaved-model');
    await toggle.press('Space');
    await toggle.and(page.locator('[aria-checked="false"]:focus')).waitFor();
    await page.getByRole('navigation', { name: 'Providers' }).getByRole('link', { name: provider }).getByText('Off', { exact: true }).waitFor();
    assert.equal(await model.inputValue(), 'unsaved-model');
    assert.equal(await form.getByRole('textbox', { name: provider + ' port' }).inputValue(), port);
  }
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  await picker.getByText('Mock agent', { exact: true }).waitFor();
  // Both are off, so neither is listed; the picker still opens, for adding one.
  await picker.click();
  assert.equal(await page.getByRole('tablist', { name: 'Agents' }).getByRole('tab').count(), 1);
  await page.keyboard.press('Escape');

  const restored = await relaunch();
  await openLocalSettings(restored);
  for (const { provider, model, port } of configurations) {
    await openProvider(restored, provider);
    const form = restored.getByRole('form', { name: provider, exact: true });
    const toggle = restored.getByRole('switch', { name: 'Enable ' + provider });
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

test('native Ollama thread approves Echo, respects denial, and cancels streaming', { timeout: 45_000, skip: !offeredNativeAgents.length && 'Local models are turned off' }, async (context) => {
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
  const { page, relaunch } = await launchWorkbench(context, false, false, { ollamaPort: endpoint.port });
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
  await page.getByRole('region', { name: 'Approval required' }).waitFor();
  await page.getByLabel('Arguments').getByText('example.hello.echo', { exact: true }).waitFor();
  assert.equal(calls.length, 1);
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText('Echo was approved.', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Echo Tool Approval', exact: true }).waitFor();
  assert.equal(calls[1]?.at(-1)?.content, '{"echo":"integration"}');

  await send('Try Echo again');
  await page.getByRole('button', { name: 'Deny' }).click();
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

test('LM Studio switches from Ollama and returns approved tools to their streamed call IDs', { timeout: 45_000, skip: !offeredNativeAgents.length && 'Local models are turned off' }, async (context) => {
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

      // Every reply starts with what the model is told about Yokai.
      const briefing = chat.messages.shift();
      assert.match(String(briefing?.content), /running in Yokai/);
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
  const { page, relaunch } = await launchWorkbench(context, false, false,
    { ollamaPort: endpoint.port, lmStudioPort: endpoint.port });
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
  const approval = page.getByRole('region', { name: 'Approval required' });
  await approval.getByLabel('Arguments').filter({ hasText: 'LM Studio' }).waitFor();
  await approval.getByRole('button', { name: 'Full request' }).click();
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
