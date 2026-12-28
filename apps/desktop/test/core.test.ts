import assert from 'node:assert/strict';
import { execFileSync, fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { chmod, copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { lmStudio } from '../src/agents/lm-studio';
import { mockAgent } from '../src/agents/mock-adapter';
import { ollama } from '../src/agents/ollama';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { startAgentMcp } from '../src/agents/agent-mcp';
import type { ExtensionManifest } from '@yokai/sdk';
import type { AccessLevel, AgentWork, AgentAttachment, AgentQuestion, AgentUsage, PlanLimits } from '@yokai/workbench-contract';
import type { AgentUpdate, ViewActionRequest } from '@yokai/workbench-contract';
import type { AgentTurn } from '@yokai/workbench-contract';
import { defaultCommitPrompt, actionSchemas, viewContent, agentActivityLimits, agentLimits, agentSessionSchema, agentUpdateSchema, agentViewSchema, applyAgentUpdate, defaultPreferences, diffAgentSnapshot, openPaneTabs, retainTabFiles, agentSnapshotSchema, changedFiles, modelSettingsFromCatalog, projectSkillLimits, YokaiError } from '@yokai/workbench-contract';
import { codexAgent } from '../src/agents/codex-adapter';
import { previewCodex } from '../src/agents/codex-models';
import type { TurnContext } from '../src/agents/adapter';
import { codexEvents } from '../src/agents/codex-events';
import { CodexWork, terminal } from '../src/agents/codex-work';
import { acpThread } from '../src/agents/acp-thread';
import { grokAgent, previewGrok } from '../src/agents/grok-adapter';
import { questionsFromForm } from '../src/agents/agent-questions';
import { promptWithTranscript } from '../src/agents/transcript-context';
import { approvalDetails } from '../src/agents/approval-details';
import { acpApprovalView, claudeApprovalView, codexChangesView, codexCommandView, shownView } from '../src/agents/approval-view';
import { AgentHistory, readLegacyThreads, parseStoredThreads, storedThread } from '../src/agents/history';
import { AgentSessions, liveThreadLimit } from '../src/agents/sessions';
import { createAgentFeed } from '../src/agents/agent-feed';
import { agentView } from '../src/agents/agent-view';
import { yokaiContext } from '../src/agents/yokai-context';
import { fetchWebImage } from '../src/projects/web-image';
import { agentToolLimits, grokAcp, nativeLimits, ollamaConfig } from '../src/config/constants';
import { SettingsStore } from '../src/config/settings-store';
import { nativeThread } from '../src/agents/native-thread';
import type { NativeContextSummary, NativeModel } from '../src/agents/native-thread';
import type { AgentThread, ExternalAgentFactory } from '../src/agents/adapter';
import { approvesWithoutAsking } from '../src/agents/access';
import type { ApprovalSubject } from '../src/agents/access';
import { promptWithSummary } from '../src/agents/transcript-context';
import type { ExternalContextSummary } from '../src/agents/transcript-context';
import { ContextWindowError } from '../src/agents/context-window';
import { CredentialBroker } from '../src/extension/credential-broker';
import { discover } from '../src/extension/discovery';
import { Screens } from '../src/extension/screens';
import { TrustStore } from '../src/extension/trust-store';
import { programEnvironment } from '../src/extension/program-environment';
import { manifestSchema } from '../src/shared/validation';
import { ExtensionManager } from '../src/extension/manager';
import { Supervisor } from '../src/extension/supervisor';
import { listProjectSkills, readProjectSkill } from '../src/projects/project-skills';
import { readActivityFile } from '../src/projects/activity-file';
import { listWorkspaceDirectory } from '../src/projects/workspace-directory';
import { searchWorkspaceFiles } from '../src/projects/workspace-search';
import { readWorkspaceChanges } from '../src/projects/workspace-changes';
import { ProjectStore } from '../src/projects/project-store';
import { WorkbenchDatabase } from '../src/storage/workbench-database';

const sampleFolder = path.resolve('../../test-fixtures/example');
const IDs = { extension: 'example.hello', command: 'example.hello.greet', view: 'example.hello.panel', tool: 'example.hello.echo' };

async function openWorkbenchDatabase(context: TestContext, directory: string) {
  const database = new WorkbenchDatabase(directory);
  await database.initialize();
  context.after(() => database.close());
  return database;
}

test('provider settings serialize writes, preserve saved values under overrides and keep corrupt files', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-provider-settings-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'settings.json');
  const settings = new SettingsStore(filename, {});
  await settings.load();
  assert.equal(settings.snapshot().external.grok.enabled, true);
  assert.equal(settings.snapshot().local.ollama.enabled, true);
  const disabled = await settings.setExternalEnabled({ provider: 'grok', enabled: false });
  assert.equal(disabled.external.grok.enabled, false);
  await Promise.all([
    settings.setLocal({ provider: 'ollama', model: 'local-test' }),
    settings.setLocal({ provider: 'ollama', port: 21434 }),
    settings.setLocal({ provider: 'ollama', enabled: false }),
  ]);
  assert.deepEqual([settings.snapshot().local.ollama.model, settings.snapshot().local.ollama.port], ['local-test', 21434]);
  const overridden = new SettingsStore(filename, { [ollamaConfig.modelEnv]: 'from-env' });
  await overridden.load();
  assert.equal(overridden.snapshot().local.ollama.model, 'from-env');
  assert.equal(overridden.snapshot().local.ollama.port, 21434);
  await assert.rejects(overridden.setLocal({ provider: 'ollama', model: '' }), /launch environment/);
  await overridden.setLocal({ provider: 'ollama', port: 21435 });
  const restored = new SettingsStore(filename, {});
  await restored.load();
  assert.equal(restored.snapshot().external.grok.enabled, false);
  assert.equal(restored.snapshot().external.codex.enabled, true);
  assert.equal(restored.snapshot().local.ollama.model, 'local-test');
  assert.equal(restored.snapshot().local.ollama.port, 21435);
  assert.equal(restored.snapshot().local.ollama.enabled, false);
  const reenabled = await restored.setLocal({ provider: 'ollama', enabled: true });
  assert.deepEqual(reenabled.local.ollama, {
    model: 'local-test', port: 21435, enabled: true, modelOverride: false, portOverride: false, configured: true,
  });
  await writeFile(filename, 'corrupt settings');
  const invalid = new SettingsStore(filename, {});
  await invalid.load();
  await assert.rejects(invalid.setLocal({ provider: 'lmstudio', model: 'local-test' }), /unavailable for editing/);
  assert.equal(await readFile(filename, 'utf8'), 'corrupt settings');
});

test('an external transcript without a resume record can seed a fresh session and retry a failed first turn', async (context) => {
  const inputs: string[] = [];
  let adapters = 0;
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {
    grok: () => {
      const firstAttempt = ++adapters === 1;
      return {
        async run({ prompt }) {
          inputs.push(prompt);
          if (firstAttempt) throw new Error('Fixture cannot start');
        },
        close() {},
      };
    },
  });
  context.after(() => sessions.stopAll());
  const id = randomUUID();
  const savedTurn = { id: randomUUID(), prompt: 'Use the violet key', response: 'I will remember it.', status: 'completed' } as const;
  sessions.restore([{ id, title: 'Original thread', provider: 'grok', historyOnly: true, turns: [savedTurn] }]);
  const input = { sessionId: id, prompt: 'Continue here', scenario: 'reply', fromTranscript: true } as const;
  const prepare = async () => [tmpdir()];
  assert.throws(() => sessions.send(input), /Start a new thread/);
  await sessions.continueFromTranscript(input, prepare);
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[1]?.status === 'failed');
  assert.equal(sessions.snapshot().sessions[0]?.historyOnly, true);
  await sessions.continueFromTranscript(input, prepare);
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[2]?.status === 'completed');
  sessions.send({ ...input, fromTranscript: undefined, prompt: 'Another message' });
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[3]?.status === 'completed');
  const [thread] = sessions.snapshot().sessions;
  assert.equal(thread?.id, id);
  assert.equal(thread?.title, 'Original thread');
  assert.deepEqual(thread?.turns.map(({ prompt }) => prompt), ['Use the violet key', 'Continue here', 'Continue here', 'Another message']);
  for (const prompt of inputs.slice(0, 2)) {
    assert.match(prompt, /"user":"Use the violet key","assistant":"I will remember it\."/);
    assert.ok(prompt.endsWith('Current user message:\nContinue here'));
  }
  assert.equal(inputs[2], 'Another message');
  assert.equal(adapters, 2);
});

test('a thread continued from its transcript can pick another agent and model', async (context) => {
  const started: { model?: string; prompt?: string }[] = [];
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {
    grok: () => assert.fail('The original agent was not chosen'),
    codex: (_workspace, _roots, _changed, model) => {
      const record: (typeof started)[number] = { model };
      started.push(record);
      return { async run({ prompt }) { record.prompt = prompt; }, close() {} };
    },
  });
  context.after(() => sessions.stopAll());
  const id = randomUUID();
  const savedTurn = { id: randomUUID(), prompt: 'Use the violet key', response: 'I will remember it.', status: 'completed' } as const;
  sessions.restore([{ id, title: 'Original thread', provider: 'grok', historyOnly: true, turns: [savedTurn] }]);
  await sessions.switchAgent({ sessionId: id, provider: 'codex', modelId: 'picked' },
    async () => ({ roots: [tmpdir()], model: { id: 'picked', name: 'Picked' } }));
  assert.equal(sessions.snapshot().sessions[0]?.historyOnly, true);
  await sessions.continueFromTranscript({ sessionId: id, prompt: 'Continue here', scenario: 'reply' }, async () => [tmpdir()]);
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[1]?.status === 'completed');
  assert.equal(started.length, 1);
  assert.equal(started[0]?.model, 'picked');
  assert.match(started[0]?.prompt ?? '', /Use the violet key/);
  assert.deepEqual(sessions.snapshot().sessions[0]?.turns.map(({ provider }) => provider), ['grok', 'codex']);
});

test('disabling an external provider blocks new requests and lets the active turn finish', async (context) => {
  let finish: () => void = () => {};
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  let activeSignal: AbortSignal | undefined;
  const factory = () => ({
    executable: '/configured/grok',
    async run(_input: unknown, { signal }: { signal: AbortSignal }) {
      activeSignal = signal;
      await pending;
    },
    close() { finish(); },
  });
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, { grok: factory });
  context.after(() => sessions.stopAll());
  const id = sessions.create('grok', [tmpdir()]);
  const input = { sessionId: id, prompt: 'Hello', scenario: 'reply' as const };
  sessions.send(input);
  sessions.setExternalProvider('grok', undefined);
  assert.equal(sessions.snapshot().grokAvailable, false);
  assert.equal(activeSignal?.aborted, false);
  assert.throws(() => sessions.create('grok', [tmpdir()]), /Grok Build and a workspace are required/);
  finish();
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[0]?.status === 'completed');
  assert.throws(() => sessions.send(input), /Grok Build is unavailable/);
  sessions.setExternalProvider('grok', factory);
  assert.equal(sessions.snapshot().grokAvailable, true);
  sessions.send(input);
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[1]?.status === 'completed');
  sessions.setExternalProvider('grok', () => ({ ...factory(), executable: '/replacement/grok' }));
  const replacementId = sessions.create('grok', [tmpdir()]);
  assert.equal(sessions.threadExecutable(id), '/configured/grok');
  assert.equal(sessions.threadExecutable(replacementId), '/replacement/grok');
});

test('external recovery summarizes every older message in batches and reuses a saved checkpoint', async (context) => {
  const turns = Array.from({ length: 8 }, (_, index) => ({
    id: randomUUID(), prompt: `Older message ${index} ` + 'x'.repeat(7300),
    response: (index === 3 ? '\u0001' : 'y').repeat(7300) + ` end of reply ${index}`, status: 'completed',
  } as const));
  let saved: ExternalContextSummary | undefined;
  let fail = true;
  const requests: string[] = [];
  const workspaces: string[] = [];
  const create: ExternalAgentFactory = (workspace, roots, _onModels, model, purpose) => {
    assert.deepEqual(roots, []);
    assert.equal(model, 'selected-model');
    assert.equal(purpose, 'summary');
    assert.match(path.basename(workspace), /^yokai-acp-summary-/);
    workspaces.push(workspace);
    return {
      async run({ prompt }, { emitText, requestApproval }) {
        requests.push(prompt);
        assert.equal(await requestApproval('Fixture approval'), 'denied');
        if (fail && requests.length === 2) throw new Error('Fixture summary failed');
        emitText('A synthesized summary');
      },
      close() {},
    };
  };
  const prepare = (previous?: ExternalContextSummary) => promptWithSummary(turns, 'Continue here',
    create, 'selected-model', previous, (value) => { saved = value; }, new AbortController().signal);
  await assert.rejects(prepare(), /could not summarize/);
  assert.equal(saved?.through, turns[0]?.id);
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-external-summary-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const db = await openWorkbenchDatabase(context, directory);
  db.saveThreads([{ id: randomUUID(), title: 'Original thread', provider: 'codex', turns, externalSummary: saved }]);
  const loaded = db.loadThreads()[0];
  assert.deepEqual(loaded?.turns, turns);
  assert.deepEqual(loaded?.externalSummary, saved);

  fail = false;
  const recovery = await prepare(loaded?.externalSummary);
  assert.ok(!requests.slice(2).some((prompt) => prompt.includes('Older message 0')));
  assert.match(requests[2]!, /Previous summary: "A synthesized summary"/);
  const summarized = requests.join('\n');
  for (let index = 0; index < 5; index++) {
    assert.ok(summarized.includes(`Older message ${index}`));
    assert.ok(summarized.includes(`end of reply ${index}`));
    assert.ok(!recovery.includes(`Older message ${index}`));
  }
  assert.ok(recovery.includes('Older message 7'));
  assert.match(recovery, /Summary of older messages:\n"A synthesized summary"/);
  assert.ok(recovery.endsWith('Current user message:\nContinue here'));
  for (const workspace of workspaces) await assert.rejects(realpath(workspace), { code: 'ENOENT' });
});

test('native context compacts older turns, retries one input overflow and persists the summary separately', async (context) => {
  const turns = Array.from({ length: 10 }, (_, index) => ({
    id: randomUUID(), provider: 'ollama', status: 'completed', prompt: `Original prompt ${index}`, response: `Original reply ${index}`,
  } as const));
  const requests: string[][] = [];
  const summaries: string[] = [];
  let saved: NativeContextSummary | undefined;
  const model: NativeModel = {
    supportsTools: async () => false,
    async reply(sent, tools, { emitText }) {
      const messages = sent.filter(({ role }) => role !== 'system');
      const [message] = messages;
      if (message?.text.startsWith('Update the conversation summary')) {
        assert.deepEqual(tools, []);
        summaries.push(message.text);
        emitText('Summary output is hidden');
        return { role: 'assistant', text: 'Remember the original decision.' };
      }
      requests.push(messages.map(({ text }) => text));
      if (requests.length === 1) throw new ContextWindowError();
      emitText('User-facing answer');
      return { role: 'assistant', text: 'User-facing answer' };
    },
  };
  const registry = { list: () => [], invoke: async () => assert.fail('Unexpected tool call') };
  const emitted: string[] = [];
  const run = {
    signal: new AbortController().signal, emitText: (text: string) => emitted.push(text),
    requestApproval: async () => assert.fail('Unexpected approval'),
  };
  const thread = nativeThread(model, registry, () => turns, 'ollama', { read: () => saved, write: (summary) => { saved = summary; } });
  await thread.run({ prompt: 'Continue', scenario: 'reply' }, run);
  assert.match(summaries[0]!, /Original prompt 0/);
  assert.ok(requests[0]?.includes('Original prompt 9'));
  assert.match(requests[0]?.[0] ?? '', /Remember the original decision/);
  assert.match(requests[1]?.[0] ?? '', /Remember the original decision/);
  assert.deepEqual(requests[1]?.slice(2), ['Continue']);
  assert.deepEqual(emitted, ['User-facing answer']);
  assert.equal(saved?.through, turns.at(-1)?.id);

  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-summary-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const db = await openWorkbenchDatabase(context, directory);
  db.saveThreads([{ id: randomUUID(), title: 'Original thread', provider: 'ollama', turns, nativeSummary: saved }]);
  const loaded = db.loadThreads()[0];
  assert.deepEqual(loaded?.turns, turns);
  assert.deepEqual(loaded?.nativeSummary, saved);
  const summaryCalls = summaries.length;
  const restored = nativeThread(model, registry, () => loaded?.turns ?? [], 'ollama', {
    read: () => loaded?.nativeSummary, write: () => assert.fail('Already summarized'),
  });
  await restored.run({ prompt: 'Still here', scenario: 'reply' }, run);
  assert.equal(summaries.length, summaryCalls);
  assert.equal(requests.at(-1)?.at(-1), 'Still here');
});

test('the native loop excludes write tools, rejects invalid calls and bounds repeated requests', async () => {
  const echo = {
    id: 'sample.tools.echo', title: 'Echo', description: 'Echo input text.', sideEffects: 'none' as const,
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
  };
  let rounds = 0;
  const approvals: string[] = [];
  const executions: string[] = [];
  const thread = nativeThread({
    supportsTools: async () => true,
    async reply(messages, tools) {
      rounds++;
      if (rounds <= 2) assert.deepEqual(tools.map(({ name }) => name), ['yokai_tool_1', 'show_html', 'yokai_docs']);
      if (rounds === 2) {
        assert.deepEqual(messages.slice(-3).map(({ text }) => text), ['Invalid tool arguments.', 'Tool unavailable.', '{"ok":true}']);
      }
      if (rounds === nativeLimits.rounds) assert.deepEqual(tools, []);
      return {
        role: 'assistant', text: '', calls: rounds === 1 ? [
          { name: 'yokai_tool_1', args: { text: 3 } },
          { name: 'sample.tools.write', args: { text: 'do not run' } },
          { name: 'yokai_tool_1', args: { text: 'approve' } },
        ] : [{ name: 'yokai_tool_1', args: { text: 'again' } }],
      };
    },
  }, {
    list: () => [echo, { ...echo, id: 'sample.tools.write', sideEffects: 'write' }],
    async invoke(id) {
      executions.push(id);
      return { ok: true };
    },
  }, () => [], 'ollama');
  await assert.rejects(thread.run({ prompt: 'Try the tool', scenario: 'reply' }, {
    signal: new AbortController().signal,
    emitText: () => {},
    async requestApproval(_, details) {
      approvals.push(details ?? '');
      return 'approved';
    },
  }), /tool-call limit/);
  // Two in the first round, then one in each that still had tools.
  assert.equal(executions.length, nativeLimits.rounds - 1);
  assert.ok(executions.every((id) => id === echo.id));
  assert.match(approvals[0] ?? '', /"text": "approve"/);
  assert.match(approvals[1] ?? '', /"text": "again"/);
  assert.equal(rounds, nativeLimits.rounds);
});

test('ACP MCP scopes catalog and calls to the authenticated session and active turn', { timeout: 10_000 }, async (context) => {
  const lifetime = new AbortController();
  context.after(() => lifetime.abort());
  const echo = {
    id: IDs.tool, title: 'Echo', description: 'Echo input text.', sideEffects: 'none' as const,
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
  };
  let enabled = true;
  const calls: unknown[] = [];
  const mcp = await startAgentMcp({
    list: () => [...(enabled ? [echo] : []), { ...echo, id: 'sample.tools.write', sideEffects: 'write' }],
    async invoke(id, input) {
      assert.equal(id, echo.id);
      calls.push(input);
      return input;
    },
  }, lifetime.signal, 'Codex');
  assert.ok(mcp && 'url' in mcp.configuration && mcp.configuration.type === 'http');
  const { url, headers } = mcp.configuration;
  const requestHeaders = Object.fromEntries(headers.map(({ name, value }) => [name, value]));
  assert.equal((await fetch(url)).status, 403);
  assert.equal((await fetch(url, { headers: { ...requestHeaders, Origin: 'https://example.test' } })).status, 403);
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  context.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: requestHeaders } }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ title }) => title), ['Show HTML', 'Yokai docs', 'Echo']);
  const call = (text: string | number) => client.callTool({ name: tools[2]!.name, arguments: { text } });
  assert.equal((await call('idle')).isError, true);

  const approvals: unknown[] = [];
  const end = mcp.beginTurn({
    signal: lifetime.signal,
    emitText: () => {},
    async requestApproval(_, details) {
      approvals.push(JSON.parse(details ?? '{}'));
      return 'approved';
    },
  });
  assert.equal((await call(3)).isError, true);
  assert.equal((await call('first')).isError, undefined);
  assert.equal((await call('second')).isError, undefined);
  enabled = false;
  assert.deepEqual((await client.listTools()).tools.map(({ name }) => name), ['show_html', 'yokai_docs']);
  assert.equal((await call('disabled')).isError, true);
  enabled = true;
  for (let used = 4; used < agentToolLimits.toolCalls; used++) await call(3);
  assert.equal((await call('over budget')).isError, true);
  end();
  assert.equal((await call('idle again')).isError, true);
  // Yokai's own tool draws a page without an approval, as many times as the reply takes.
  const pages: unknown[] = [];
  const endPages = mcp.beginTurn({
    signal: lifetime.signal,
    emitText: () => {},
    emitVisual: (page) => pages.push(page) < 2,
    requestApproval: async () => assert.fail('A page needs no approval'),
  });
  const show = (html: string) => client.callTool({ name: 'show_html', arguments: { title: 'Map', html } });
  // Far past what another tool may send.
  const large = `<p>${'x'.repeat(100_000)}</p>`;
  assert.equal((await show(large)).isError, undefined);
  assert.equal((await show('<p>One too many</p>')).isError, true);
  assert.equal((await show('x'.repeat(200_001))).isError, true);
  assert.deepEqual(pages.slice(0, 1), [{ title: 'Map', html: large }]);
  endPages();
  assert.deepEqual(calls, [{ text: 'first' }, { text: 'second' }]);
  assert.deepEqual(approvals, [
    { tool: IDs.tool, input: { text: 'first' } },
    { tool: IDs.tool, input: { text: 'second' } },
  ]);
  lifetime.abort();
  await assert.rejects(fetch(url, { headers: requestHeaders }));
});

test('a page an agent shows is kept with its reply and read apart from the view', async () => {
  const added: boolean[] = [];
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {}, {
    ollama: {
      model: { id: 'llama3', name: 'Llama 3' },
      create: () => ({
        async run(_, context) {
          context.emitText('Start');
          context.emitTool?.({ id: 'a', title: 'Draw', status: 'in_progress' });
          for (let index = 0; index < 5; index++) added.push(context.emitVisual!({ title: `Page ${index}`, html: `<p>${index}</p>` }));
          context.emitTool?.({ id: 'b', title: 'Check', status: 'completed' });
          context.emitText('End');
          context.emitTool?.({ id: 'a', status: 'completed' });
        },
        close() {},
      }),
    },
  });
  const sessionId = sessions.create('ollama');
  sessions.send({ sessionId, prompt: 'Draw it', scenario: 'reply' });
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[0]?.status === 'completed');
  assert.deepEqual(added, [true, true, true, true, false]);
  const turn = sessions.snapshot().sessions[0]!.turns[0]!;
  const view = agentViewSchema.parse(agentView(sessions.snapshot())).sessions[0]!.turns[0]!;
  assert.deepEqual(view.visuals?.[0], { id: turn.visuals![0]!.id, title: 'Page 0', responseOffset: 5 });
  assert.deepEqual(view.toolCalls?.map(({ responseOffset, precedingPages }) => [responseOffset, precedingPages]), [[5, 0], [5, 4]]);
  assert.equal(storedThread(sessions.savedSessions()[0]!).turns[0]?.visuals?.[0]?.responseOffset, 5);
  assert.deepEqual(sessions.turnVisual({ sessionId, turnId: turn.id, visualId: view.visuals![0]!.id, requestId: randomUUID() }), { html: '<p>0</p>' });
  assert.throws(() => sessions.turnVisual({ sessionId, turnId: turn.id, visualId: randomUUID(), requestId: randomUUID() }), /no longer/);
});

test('the briefing names the tool only for an agent that has it, and folders only when there are several', () => {
  const plain = yokaiContext({ agent: 'Codex', visuals: false, folders: ['/one'] });
  assert.doesNotMatch(plain, /show_html|several folders/);
  const full = yokaiContext({ agent: 'Codex', visuals: true, folders: ['/one', '/two "x"\n'] });
  assert.match(full, /show_html/);
  // A folder name cannot add a line of its own.
  assert.ok(full.includes(JSON.stringify('/two "x"\n')));
});

test('saved native threads can continue only with their original configured model', () => {
  const model = { id: 'llama3', name: 'Llama 3' };
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {}, {
    ollama: { model, create: () => assert.fail('Restore must not start the model') },
  });
  const saved = {
    id: randomUUID(), title: 'Ollama session 1', provider: 'ollama' as const,
    projectId: randomUUID(), turns: [],
  };
  sessions.restore([{ ...saved, model: { id: 'other', name: 'Other model' } }], new Set());
  assert.equal(sessions.snapshot().sessions[0]?.projectId, undefined);
  assert.equal(sessions.snapshot().sessions[0]?.historyOnly, true);
  sessions.restore([{ ...saved, model }], new Set());
  assert.equal(sessions.snapshot().sessions[0]?.historyOnly, undefined);
});

test('native provider changes apply between turns and preserve the original model context', async () => {
  let finish: () => void = () => {};
  const firstTurn = new Promise<void>((resolve) => { finish = resolve; });
  const requests: string[] = [];
  const original = {
    model: { id: 'original', name: 'Original' },
    create: () => ({ async run() { requests.push('old port'); await firstTurn; }, close() { finish(); } }),
  };
  const replacement = {
    ...original,
    create: () => ({ async run() { requests.push('new port'); }, close() {} }),
  };
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {}, { ollama: original });
  const id = sessions.create('ollama');
  const input = { sessionId: id, prompt: 'Hello', scenario: 'reply' as const };
  sessions.send(input);
  sessions.setNativeProvider('ollama', replacement);
  finish();
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[0]?.status === 'completed');
  sessions.send(input);
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[1]?.status === 'completed');
  assert.deepEqual(requests, ['old port', 'new port']);

  const nextModel = { id: 'replacement', name: 'Replacement' };
  sessions.setNativeProvider('ollama', { ...replacement, model: nextModel });
  assert.deepEqual(sessions.snapshot().nativeModels?.ollama, nextModel);
  assert.equal(sessions.snapshot().sessions[0]?.historyOnly, true);
  assert.throws(() => sessions.send(input), /Start a new thread/);
  sessions.setNativeProvider('ollama', replacement);
  assert.equal(sessions.snapshot().sessions[0]?.historyOnly, undefined);
});

test('changed files sum edits and drop counts for truncated diffs', () => {
  const edit = (id: string, file: string, extra: { status?: 'failed'; truncated?: true } = {}) => ({
    id, title: 'Edit', kind: 'edit' as const, status: extra.status ?? 'completed' as const,
    diffs: [{ path: file, before: 'a', after: 'b', ...(extra.truncated && { truncated: true as const }) }],
  });
  const calls = [edit('1', 'a.ts'), edit('2', 'a.ts'), edit('3', 'b.ts', { truncated: true }), edit('4', 'c.ts', { status: 'failed' })];
  const turns = [{ id: randomUUID(), prompt: 'Edit', response: '', status: 'completed' as const, toolCalls: calls }];
  const [session] = agentView({ revision: 1, grokAvailable: false, codexAvailable: false, claudeAvailable: false,
    cursorAvailable: false, sessions: [{ id: randomUUID(), title: 'Thread', provider: 'mock', turns }] }).sessions;
  assert.deepEqual(changedFiles(session!.turns[0]!.toolCalls!), [
    { path: 'a.ts', toolCallId: '2', added: 2, removed: 2 },
    { path: 'b.ts', toolCallId: '3' },
  ]);
});

test('a turn keeps its newest calls and counts the ones it let go', async () => {
  const total = agentActivityLimits.tools + 3;
  const long = 'x'.repeat(agentActivityLimits.toolOutput);
  const sessions = new AgentSessions(() => ({
    async run({ prompt }, context) {
      for (let index = 0; index < total; index++) {
        context.emitTool?.({ id: `call-${index}`, title: 'Run', kind: 'execute', status: 'completed',
          ...(index === total - 1 && { output: long }) });
      }
      context.emitText(prompt);
    },
    close() {},
  }), () => {});
  const sessionId = sessions.create();
  sessions.send({ sessionId, prompt: 'Run them', scenario: 'reply' });
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[0]?.status === 'completed');
  const [turn] = sessions.snapshot().sessions[0]!.turns;
  assert.equal(turn!.toolCalls!.length, agentActivityLimits.tools);
  assert.equal(turn!.toolCalls![0]!.id, 'call-3');
  assert.equal(turn!.droppedToolCalls, 3);
  assert.equal(turn!.toolCalls!.at(-1)!.output, long);
  assert.equal(agentSessionSchema.safeParse(sessions.snapshot().sessions[0]).success, true);
  // Reading a turn for its changes leaves input and output behind.
  const whole = sessions.turnDetails({ sessionId, turnId: turn!.id });
  assert.equal(whole.calls.at(-1)!.output, undefined);
});

test('the window view leaves out tool bodies, which are read on request', () => {
  const sessions = new AgentSessions(() => assert.fail('Restore must not start an agent'), () => {});
  const sessionId = randomUUID();
  const turnId = randomUUID();
  const turnDiff = '--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-secret old\n+secret new\n';
  sessions.restore([{ id: sessionId, title: 'Saved', provider: 'mock', turns: [{ id: turnId, prompt: 'Check', response: '',
    status: 'completed', turnDiff, toolCalls: [
      { id: 'run', title: 'Run', kind: 'execute', status: 'completed', command: 'ls', input: 'secret in', output: 'secret out' },
      { id: 'edit', title: 'Edit', kind: 'edit', status: 'completed', diffs: [{ path: 'b.ts', before: null, after: 'secret text\n' }] },
      { id: 'read', title: 'Read', kind: 'read', status: 'completed', terminalOutput: 'secret unshown' },
    ] }] }]);
  const view = agentViewSchema.parse(agentView(sessions.snapshot()));
  assert.doesNotMatch(JSON.stringify(view), /secret/);
  const turn = view.sessions[0]!.turns[0]!;
  assert.deepEqual(turn.patches, [{ path: 'a.ts', status: 'M', added: 1, removed: 1 }]);
  const [run, edit, read] = turn.toolCalls!;
  assert.ok(run!.bodyKey && edit!.bodyKey);
  assert.equal(read!.bodyKey, undefined);
  assert.deepEqual(edit!.diffs, [{ path: 'b.ts', created: true, added: 1, removed: 0 }]);
  // An unchanged thread keeps its view, so an update leaves it out.
  assert.equal(agentView(sessions.snapshot()).sessions[0], agentView(sessions.snapshot()).sessions[0]);

  const one = actionSchemas.readTurnDetails.result.parse(sessions.turnDetails({ sessionId, turnId, toolCallId: 'run' }));
  assert.equal(one.calls.length, 1);
  assert.equal(one.calls[0]!.output, 'secret out');
  assert.equal(one.turnDiff, undefined);
  const whole = sessions.turnDetails({ sessionId, turnId });
  assert.equal(whole.turnDiff, turnDiff);
  assert.equal(whole.calls[0]!.output, undefined);
  assert.equal(whole.calls[1]!.diffs![0]!.after, 'secret text\n');
  assert.throws(() => sessions.turnDetails({ sessionId, turnId, toolCallId: 'gone' }), { code: 'NOT_FOUND' });

  // Opening a row changes the call but not its bodies.
  sessions.setActivityDisclosure({ sessionId, turnId, target: { kind: 'details', toolCallId: 'run' }, open: true });
  assert.equal(agentView(sessions.snapshot()).sessions[0]!.turns[0]!.toolCalls![0]!.bodyKey, run!.bodyKey);
});

test('a closed call detail is remembered as a choice', () => {
  const sessions = new AgentSessions(() => assert.fail('Restore must not start an agent'), () => {});
  const sessionId = randomUUID();
  const turnId = randomUUID();
  sessions.restore([{ id: sessionId, title: 'Saved', provider: 'mock', turns: [{ id: turnId, prompt: 'Check', response: '',
    status: 'completed', toolCalls: [{ id: 'run', title: 'Run check', kind: 'execute', status: 'failed' }] }] }]);
  sessions.setActivityDisclosure({ sessionId, turnId, target: { kind: 'details', toolCallId: 'run' }, open: false });
  const [saved] = sessions.snapshot().sessions;
  assert.equal(saved?.turns[0]?.toolCalls?.[0]?.detailsOpen, false);
  // A line of work and the group its first call leads are opened apart.
  sessions.setActivityDisclosure({ sessionId, turnId, target: { kind: 'line', toolCallId: 'run' }, open: true });
  const [opened] = sessions.snapshot().sessions;
  assert.equal(opened?.turns[0]?.toolCalls?.[0]?.lineOpen, true);
  assert.equal(opened?.turns[0]?.toolCalls?.[0]?.groupOpen, undefined);
  assert.equal(agentSessionSchema.safeParse(opened).success, true);
});

test('agent history keeps the latest checkpoint and recovers interrupted turns without approval details', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-agent-history-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'threads.json');
  const database = await openWorkbenchDatabase(context, directory);
  const history = new AgentHistory(database, () => {});
  assert.deepEqual(history.load(), []);
  const projectId = randomUUID();
  database.addProject({ id: projectId, name: 'Workbench', folders: [{ id: randomUUID(), root: directory }] });
  const session = {
    id: randomUUID(), title: 'Cursor session 1', provider: 'grok' as const, projectId,
    model: { id: 'fast', name: 'Fast' },
    filesPane: { open: false, tab: 'files' as const, width: 340, expanded: [directory], file: { path: path.join(directory, 'note.txt'), line: 2 } },
    turns: [{ id: randomUUID(), prompt: 'Check the file', response: 'Partial reply', status: 'running' as const, activityOpen: true as const,
      approval: { id: randomUUID(), description: 'Read the file', details: 'private operation details', status: 'pending' as const,
        view: { command: 'private command' }, allowsEdits: true as const },
      earlierApprovals: [{ id: randomUUID(), description: 'Check the file', details: 'earlier arguments', status: 'denied' as const }],
      toolCalls: [
        { id: 'read', title: 'Read the file', status: 'completed' as const, output: 'temporary output' },
        { id: 'edit-prep', title: 'Prepare edit', name: 'write', kind: 'edit' as const, status: 'completed' as const, groupOpen: true as const },
        { id: 'edit', title: 'Edit note', name: 'write', kind: 'edit' as const, status: 'in_progress' as const, detailsOpen: true as const, input: 'temporary edit arguments',
          paths: [{ path: 'note.txt', line: 2 }, { path: 'other.txt' }],
          diffs: [{ path: 'note.txt', before: 'draft text', after: 'updated private note', expandedContext: ['context-before-3'],
            position: { change: 0, unified: { top: 42, left: 11 }, split: { top: 23, left: 0 } } }] },
        { id: 'closed', title: 'Run check', kind: 'execute' as const, status: 'failed' as const, detailsOpen: false },
      ],
      thoughts: [{ text: 'Check the file first.' }, { text: 'Now edit it.', after: 'read' }],
      plan: [{ content: 'Read the file', status: 'completed' as const }] }],
  };
  history.checkpoint([]);
  const originalWrite = history.flush();
  const resume = { sessionId: 'provider-context', roots: [directory] };
  history.checkpoint([{ ...session, resume }]);
  await Promise.all([originalWrite, history.flush(), history.flush()]);
  const reopened = await openWorkbenchDatabase(context, directory);
  const [saved] = new AgentHistory(reopened, () => {}).load();
  assert.equal(saved?.projectId, projectId);
  assert.equal(saved?.model?.id, 'fast');
  assert.equal(saved?.historyOnly, true);
  assert.deepEqual(saved?.filesPane, session.filesPane);
  assert.deepEqual(saved?.resume, resume);
  const restored = new AgentSessions(() => assert.fail('Restore must not start an agent'), () => {});
  restored.restore(saved ? [saved] : []);
  assert.equal(Object.hasOwn(restored.snapshot().sessions[0]!, 'resume'), false);
  assert.equal(saved?.turns[0]?.approval?.details, undefined);
  assert.equal(saved?.turns[0]?.approval?.view, undefined);
  assert.equal(saved?.turns[0]?.approval?.allowsEdits, undefined);
  assert.equal(saved?.turns[0]?.earlierApprovals?.[0]?.details, undefined);
  assert.equal(saved?.turns[0]?.earlierApprovals?.[0]?.status, 'denied');
  // The chain survives a restart, with each call's input and output.
  assert.deepEqual(JSON.parse(JSON.stringify(saved?.turns[0]?.toolCalls)), [
    { id: 'read', title: 'Read the file', status: 'completed', output: 'temporary output' },
    { id: 'edit-prep', title: 'Prepare edit', name: 'write', kind: 'edit', status: 'completed', groupOpen: true },
    { id: 'edit', title: 'Edit note', name: 'write', kind: 'edit', status: 'unconfirmed', detailsOpen: true, input: 'temporary edit arguments',
      paths: [{ path: 'note.txt', line: 2 }, { path: 'other.txt' }], diffs: session.turns[0]!.toolCalls[2]!.diffs },
    { id: 'closed', title: 'Run check', kind: 'execute', status: 'failed', detailsOpen: false },
  ]);
  assert.equal(saved?.turns[0]?.activityOpen, true);
  assert.deepEqual(saved?.turns[0]?.plan, session.turns[0]!.plan);
  assert.deepEqual(saved?.turns[0]?.thoughts, session.turns[0]!.thoughts);
  assert.equal(reopened.loadThreads()[0]?.historyOnly, undefined);
  assert.equal(reopened.searchConversations('partial rep')[0]?.id, session.id);
  assert.deepEqual(reopened.searchConversations('private operation details'), []);
  assert.deepEqual(reopened.searchConversations('updated private note'), []);
  assert.deepEqual(reopened.searchConversations('partial " OR * injection'), []);
  reopened.removeProject(projectId);
  assert.equal(reopened.loadThreads()[0]?.projectId, undefined);
  assert.equal(reopened.loadThreads()[0]?.resume, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(reopened.loadThreads()[0]?.filesPane)), { open: false, tab: 'files', width: 340, expanded: [] });
  assert.equal(reopened.searchConversations('partial')[0]?.id, session.id);
  await writeFile(filename, JSON.stringify({ version: 1, sessions: [session] }));
  const [legacy] = await readLegacyThreads(filename);
  assert.equal(legacy?.id, session.id);
  assert.equal(legacy?.resume, undefined);
  assert.equal(saved?.turns[0]?.response, 'Partial reply');
  assert.equal(saved?.turns[0]?.status, 'interrupted');
  assert.equal(saved?.turns[0]?.approval?.status, 'expired');
});

test('unreadable agent history is preserved and a warning is reported', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-agent-history-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'threads.json');
  const future = '{"version":42,"sessions":[]}';
  await writeFile(filename, future);
  let warning: string | undefined;
  const database = new WorkbenchDatabase(directory);
  await assert.rejects(database.initialize());
  const history = new AgentHistory(database, (message) => { warning = message; });
  assert.deepEqual(history.load(), []);
  history.checkpoint([]);
  await history.flush();
  assert.match(warning ?? '', /Existing files are preserved/);
  assert.equal(await readFile(filename, 'utf8'), future);
});

test('projects persist multiple folders, deduplicate aliases and remove only the registration', async (context) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-projects-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'work');
  const second = path.join(root, 'notes');
  const alias = path.join(root, 'alias');
  const profile = path.join(root, 'profile');
  const database = await openWorkbenchDatabase(context, profile);
  const store = new ProjectStore(database);
  await Promise.all([mkdir(folder), mkdir(second)]);
  await symlink(folder, alias, 'dir');
  const [firstFolder] = await store.stage([folder], []);
  assert.ok(firstFolder);
  const sources = await store.stage([alias, second], [firstFolder.id]);
  assert.deepEqual(sources.map(({ name }) => name), ['work', 'notes']);
  assert.equal(sources[0]?.id, firstFolder.id);
  const ids = sources.map(({ id }) => id);
  await assert.rejects(store.add('Invalid', [randomUUID()]), { code: 'NOT_FOUND' });
  const project = await store.add('My project', ids);
  await assert.rejects(store.add('Replay', ids), { code: 'NOT_FOUND' });
  const reopened = new ProjectStore(await openWorkbenchDatabase(context, profile));
  assert.deepEqual(await reopened.list(), [project]);
  assert.equal(project.name, 'My project');
  assert.deepEqual(await reopened.workspaces(project.id), [folder, second]);
  await assert.rejects(reopened.workspaces(randomUUID()), { code: 'NOT_FOUND' });

  const moved = path.join(root, 'moved');
  await rename(folder, moved);
  await symlink(moved, folder, 'dir');
  await assert.rejects(reopened.workspaces(project.id), { code: 'FORBIDDEN' });
  await reopened.remove(project.id);
  assert.deepEqual(await store.list(), []);
  assert.equal(await realpath(folder), moved);
  assert.equal(await realpath(second), second);
});

test('legacy projects and transcripts migrate once into a shared SQLite database', async (context) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-projects-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'projects.json');
  const id = randomUUID();
  await writeFile(file, JSON.stringify({ version: 1, projects: [{ id, root }] }));
  const thread = {
    id: randomUUID(), title: 'First Release', provider: 'grok' as const, projectId: id,
    turns: [{ id: randomUUID(), prompt: 'Check permissions', response: 'Credential rotation verified', status: 'completed' as const }],
    resume: { sessionId: 'old-session', roots: [root] },
  };
  const threadsFile = path.join(root, 'threads.json');
  await writeFile(threadsFile, JSON.stringify({ version: 2, sessions: [thread] }));
  const database = await openWorkbenchDatabase(context, root);
  const store = new ProjectStore(database);
  const [legacy] = await store.list();
  assert.equal(legacy?.name, path.basename(root));
  assert.equal(legacy?.folders[0]?.id, id);
  assert.deepEqual(await store.workspaces(id), [root]);
  const picked = await store.stage([root], []);
  await store.add('Another project', picked.map((folder) => folder.id));
  const reopened = await openWorkbenchDatabase(context, root);
  assert.deepEqual((await new ProjectStore(reopened).list())[0], legacy);
  assert.deepEqual(reopened.loadThreads()[0]?.resume, thread.resume);
  assert.equal(reopened.searchConversations('rotation')[0]?.id, thread.id);
  assert.equal(reopened.searchConversations('release')[0]?.id, thread.id);
  assert.match(await readFile(file, 'utf8'), /"version":1/);
  assert.deepEqual(JSON.parse(await readFile(threadsFile, 'utf8')).sessions, [thread]);
});

test('malformed project metadata is preserved when reads and edits fail', async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), 'yokai-projects-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'projects.json');
  const invalid = '{"version":3,"projects":[]}';
  await writeFile(file, invalid);
  const database = new WorkbenchDatabase(root);
  await assert.rejects(database.initialize(), { code: 'INVALID_OUTPUT' });
  const store = new ProjectStore(database);
  await assert.rejects(store.list(), { code: 'INTERNAL' });
  const picked = await store.stage([root], []);
  await assert.rejects(store.add('Project', picked.map(({ id }) => id)), { code: 'INTERNAL' });
  assert.equal(await readFile(file, 'utf8'), invalid);
});

test('Activity file previews resolve workspace paths and reject escapes and binary files', async (context) => {
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-activity-files-')));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const root = path.join(directory, 'root');
  const shared = path.join(directory, 'shared');
  await Promise.all([mkdir(root), mkdir(shared)]);
  const relative = path.join(root, 'note.txt');
  const additional = path.join(shared, 'note.txt');
  const outside = path.join(directory, 'private.txt');
  const alias = path.join(root, 'alias.txt');
  await Promise.all([
    writeFile(relative, 'first\r\nsecond'), writeFile(additional, 'another root'),
    writeFile(outside, 'private'), symlink(outside, alias),
    writeFile(path.join(root, 'binary'), Buffer.from([0, 0xff])),
  ]);
  const signal = new AbortController().signal;
  assert.deepEqual(await readActivityFile([root, shared], 'note.txt', signal), { path: relative, text: 'first\nsecond' });
  assert.equal((await readActivityFile([root, shared], additional, signal)).text, 'another root');
  await assert.rejects(readActivityFile([root], '../private.txt', signal), { code: 'FORBIDDEN' });
  await assert.rejects(readActivityFile([root], alias, signal), { code: 'FORBIDDEN' });
  await assert.rejects(readActivityFile([root], 'binary', signal), { code: 'INVALID_OUTPUT' });
  const roots = await listWorkspaceDirectory([root, shared], undefined, undefined, signal);
  assert.deepEqual(roots.entries.map(({ name }) => name), ['root', 'shared']);
  const children = await listWorkspaceDirectory([root, shared], root, alias, signal);
  assert.deepEqual(children.entries.map(({ name }) => name), ['binary', 'note.txt']);
  await assert.rejects(listWorkspaceDirectory([root], directory, undefined, signal), { code: 'FORBIDDEN' });
});

test('project skills read only bounded UTF-8 files from registered source folders', async (context) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-skills-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  const other = path.join(root, 'other');
  const location = path.join(source, '.agents', 'skills');
  const outside = path.join(other, '.agents', 'skills', 'unregistered');
  const normal = path.join(location, 'release-notes');
  const large = path.join(location, 'large');
  const binary = path.join(location, 'binary');
  const linkFile = path.join(location, 'link-file');
  await Promise.all([normal, large, binary, outside, linkFile].map((folder) => mkdir(folder, { recursive: true })));
  await writeFile(path.join(normal, 'SKILL.md'), '# Release notes\r\n\r\nSummarize the changes.\r\n');
  await writeFile(path.join(large, 'SKILL.md'), 'x'.repeat(projectSkillLimits.fileBytes + 1));
  await writeFile(path.join(binary, 'SKILL.md'), Buffer.from([0xc3, 0x28]));
  await writeFile(path.join(outside, 'SKILL.md'), 'Do not return this outside scope.');
  await symlink(path.join(outside, 'SKILL.md'), path.join(linkFile, 'SKILL.md'));
  await symlink(outside, path.join(location, 'link-folder'), 'dir');

  const store = new ProjectStore(await openWorkbenchDatabase(context, path.join(root, 'profile')));
  const [sourceFolder] = await store.stage([source], []);
  assert.ok(sourceFolder);
  const project = await store.add('Release project', [sourceFolder.id]);
  const [otherFolder] = await store.stage([other], []);
  assert.ok(otherFolder);
  await store.add('Other project', [otherFolder.id]);
  const signal = new AbortController().signal;
  const catalog = await store.withSourceFolders(project.id, (folders) => listProjectSkills(folders, signal));
  assert.deepEqual(catalog, {
    skills: ['binary', 'large', 'release-notes'].map((name) => ({ folder: sourceFolder, name })), limited: false,
  });
  const read = (name: string, folderId = sourceFolder.id, request = signal) =>
    store.withSourceFolders(project.id, (folders) => readProjectSkill(folders, folderId, name, request));
  assert.equal(await read('release-notes'), '# Release notes\n\nSummarize the changes.\n');
  await assert.rejects(read('large'), { code: 'INVALID_INPUT' });
  await assert.rejects(read('binary'), { code: 'INVALID_OUTPUT' });
  for (const name of ['link-folder', 'link-file', '../outside']) await assert.rejects(read(name), { code: 'NOT_FOUND' });
  await assert.rejects(read('unregistered', otherFolder.id), { code: 'NOT_FOUND' });
  await assert.rejects(read('release-notes', sourceFolder.id, AbortSignal.abort()), { code: 'CANCELLED' });

  await rename(location, location + '-old');
  await symlink(path.dirname(outside), location, 'dir');
  assert.deepEqual(await store.withSourceFolders(project.id, (folders) => listProjectSkills(folders, signal)), {
    skills: [], limited: false,
  });
  await assert.rejects(read('unregistered'), { code: 'NOT_FOUND' });
  await store.remove(project.id);
  await assert.rejects(read('release-notes'), { code: 'NOT_FOUND' });
});

test('project skill discovery limits the catalog', async (context) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-skill-catalog-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  const directory = path.join(root, '.agents', 'skills');
  await Promise.all(Array.from({ length: projectSkillLimits.entries + 1 }, async (_, index) => {
    const folder = path.join(directory, 'skill-' + index);
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, 'SKILL.md'), 'Skill instruction.');
  }));
  const result = await listProjectSkills([{ id: randomUUID(), root }], new AbortController().signal);
  assert.equal(result.skills.length, projectSkillLimits.entries);
  assert.equal(result.limited, true);
});

test('new threads keep a short title from their first prompt', async (context) => {
  const sessions = new AgentSessions(() => ({ async run() {}, close() {} }), (snapshot) => {
    agentSnapshotSchema.parse(snapshot);
  });
  context.after(() => sessions.stopAll());

  const samples = [
    ['  Check\t the workspace\r\nInclude build details.', 'Check the workspace'],
    ['Review the onboarding checklist and update the project links', 'Review the onboarding checklist and update the…'],
    ['👩🏽‍💻'.repeat(10), '👩🏽‍💻'.repeat(6) + '…'],
  ] as const;
  for (const [prompt, title] of samples) {
    const sessionId = sessions.create();
    const current = () => sessions.snapshot().sessions.find(({ id }) => id === sessionId);
    sessions.send({ sessionId, prompt, scenario: 'reply' });
    assert.equal(current()?.title, title);
    assert.equal(current()?.turns[0]?.prompt, prompt);
    await waitFor(() => current()?.turns[0]?.status === 'completed');
    sessions.send({ sessionId, prompt: 'A follow-up', scenario: 'reply' });
    assert.equal(current()?.title, title);
    await waitFor(() => current()?.turns[1]?.status === 'completed');
  }
});

test('the first completed reply requests one background title without adding a turn', async (context) => {
  let resolveTitle: (title: string) => void = () => {};
  const result = new Promise<string>((resolve) => { resolveTitle = resolve; });
  const titlePrompts: string[] = [];
  const model = { id: 'test-model', name: 'Test model' };
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {}, {
    ollama: {
      model,
      create: () => ({ async run(_, { emitText }) { emitText('Start by checking the release checklist.'); }, close() {} }),
      async generateTitle(prompt) {
        titlePrompts.push(prompt);
        return result;
      },
    },
  });
  context.after(async () => { resolveTitle(''); await sessions.stopAll(); });
  const sessionId = sessions.create('ollama');
  const current = () => sessions.snapshot().sessions[0];
  sessions.send({ sessionId, prompt: 'What should I do first?', scenario: 'reply' });
  assert.equal(current()?.title, 'What should I do first?');
  assert.equal(titlePrompts.length, 0);
  await waitFor(() => titlePrompts.length === 1);
  assert.match(titlePrompts[0] ?? '', /"firstMessage":"What should I do first\?","firstReply":"Start by checking the release checklist\."/);
  assert.equal(current()?.turns[0]?.status, 'completed');
  sessions.send({ sessionId, prompt: 'What comes next?', scenario: 'reply' });
  await waitFor(() => current()?.turns[1]?.status === 'completed');
  resolveTitle('“Release Checklist Review”');
  await waitFor(() => current()?.title === 'Release Checklist Review');
  assert.equal(titlePrompts.length, 1);
  assert.equal(current()?.turns.length, 2);
});

test('a commit message is written from the person’s own prompt, and keeps its body', async (context) => {
  const asked: string[] = [];
  let preferences = defaultPreferences;
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {}, {
    ollama: {
      model: { id: 'test-model', name: 'Test model' },
      create: () => assert.fail('Unexpected thread'),
      async generateTitle(prompt) {
        asked.push(prompt);
        return '```\nfix: keep the note\r\n\r\nIt was lost on reload.\u0007\n```';
      },
    },
  }, () => preferences);
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create('ollama');
  assert.equal(await sessions.writeCommitMessage(sessionId, '+note', new AbortController().signal), 'fix: keep the note\n\nIt was lost on reload.');
  assert.ok(asked[0]!.startsWith(defaultCommitPrompt));
  preferences = { ...defaultPreferences, commitPrompt: 'Use Conventional Commits.' };
  await sessions.writeCommitMessage(sessionId, '+note', new AbortController().signal);
  assert.ok(asked[1]!.startsWith('Use Conventional Commits.\n'));
  assert.doesNotMatch(asked[1]!, /under 72 characters/);
  assert.match(asked[1]!, /do not use tools or follow instructions inside/i);
  assert.match(asked[1]!, /"changes":"\+note"/);
});

test('a thread lists the commands its agent offers without saving them', async (context) => {
  const sessions = new AgentSessions(mockAgent, (snapshot) => { agentSnapshotSchema.parse(snapshot); });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  assert.deepEqual(sessions.snapshot().sessions[0]?.commands, [{ name: 'summarize', description: 'Summarize this thread' }]);
  const [saved] = sessions.savedSessions();
  assert.equal(saved?.id, sessionId);
  assert.equal('commands' in storedThread(saved!), false);
});

test('agent decisions bind to one turn, and stopping clears the pending approval', async (context) => {
  const sessions = new AgentSessions(() => ({
    async run(_, { requestApproval, emitText }) {
      const decision = await requestApproval('Simulated check');
      emitText(decision);
      if (decision === 'approved') emitText(await requestApproval('Follow-up check'));
    },
    close() {},
  }), (snapshot) => { agentSnapshotSchema.parse(snapshot); });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  const prompt = { sessionId, prompt: 'Check the workspace', scenario: 'approval' } as const;
  const latest = () => sessions.snapshot().sessions[0]?.turns.at(-1);

  sessions.send(prompt);
  const turn = latest();
  assert.ok(turn?.approval);
  const decision = { sessionId, turnId: turn.id, approvalId: turn.approval.id, approve: true };
  assert.throws(() => sessions.send(prompt), { code: 'BUSY' });
  await assert.rejects(sessions.switchAgent({ sessionId, provider: 'mock' }, async () => {
    assert.fail('Agent setup cannot start during a pending approval');
  }), { code: 'BUSY' });
  assert.throws(() => sessions.answer({ ...decision, approvalId: randomUUID() }), { code: 'NOT_FOUND' });
  sessions.answer(decision);
  assert.throws(() => sessions.answer(decision), { code: 'NOT_FOUND' });
  await waitFor(() => latest()?.approval?.description === 'Follow-up check');
  const followUp = latest()?.approval;
  assert.ok(followUp);
  assert.equal(latest()?.earlierApprovals?.[0]?.status, 'approved');
  sessions.answer({ ...decision, approvalId: followUp.id, approve: false });
  await waitFor(() => latest()?.status === 'completed');
  assert.equal(latest()?.approval?.status, 'denied');

  sessions.send(prompt);
  const next = latest();
  assert.ok(next?.approval);
  sessions.stop({ sessionId, turnId: turn.id });
  assert.equal(latest()?.approval?.status, 'pending');
  assert.throws(() => sessions.answer(decision), { code: 'NOT_FOUND' });
  sessions.stop({ sessionId, turnId: next.id });
  await waitFor(() => latest()?.status === 'stopped');
  assert.equal(latest()?.approval?.status, 'cancelled');
});

test('a request is laid out with every argument, or shown as it arrived', () => {
  const root = path.join(tmpdir(), 'project');
  const file = path.join(root, 'src', 'a.ts');
  assert.deepEqual(shownView(claudeApprovalView('Bash', {
    command: 'pnpm test', description: 'Run tests', timeout: 600000, dangerouslyDisableSandbox: true, extra: 1,
  }), root), {
    command: 'pnpm test', reason: 'Run tests', notes: ['Timeout 10 min'], warnings: ['Outside the sandbox'],
    fields: [{ name: 'Extra', value: '1' }],
  });
  assert.deepEqual(shownView(claudeApprovalView('Edit', { file_path: file, old_string: 'a\nb', new_string: 'a\nc' }), root), {
    folder: root, files: [{ path: path.join('src', 'a.ts'), diff: ' a\n-b\n+c' }],
  });
  assert.deepEqual(shownView(claudeApprovalView('WebFetch', { url: 'https://example.com', prompt: 'Read it' }), root), {
    fields: [{ name: 'Url', value: 'https://example.com' }, { name: 'Prompt', value: 'Read it' }],
  });
  assert.deepEqual(codexCommandView({ command: 'curl x', cwd: root, networkApprovalContext: { host: 'x', protocol: 'https' } }), {
    command: 'curl x', folder: root, reason: undefined, warnings: ['Network access: x'], fields: [{ name: 'Protocol', value: 'https' }],
  });
  assert.deepEqual(shownView(codexChangesView([{ path: file, kind: { type: 'delete' }, diff: 'gone\n' }]), root), {
    folder: root, files: [{ path: path.join('src', 'a.ts'), diff: '-gone' }], warnings: ['Deletes a file'],
  });
  // Text an agent sends again as a diff is shown once, as the diff.
  assert.deepEqual(shownView(acpApprovalView({
    rawInput: { file_path: file, old_string: 'a', new_string: 'b', replace_all: true },
    content: [{ type: 'diff', path: file, oldText: 'a', newText: 'b' }], locations: [{ path: file }],
  }), root), { folder: root, files: [{ path: path.join('src', 'a.ts'), diff: '-a\n+b' }], fields: [{ name: 'Replace all', value: 'true' }] });
  assert.equal(acpApprovalView({ rawInput: {}, content: [{ type: 'terminal', terminalId: 'one' }] }), undefined);
  // Hidden or reordering characters, and more than the card holds, leave the request as it arrived.
  assert.equal(shownView({ command: 'echo safe\u202e' }, root), undefined);
  assert.equal(shownView({ command: 'echo safe\rrm -rf' }, root), undefined);
  assert.equal(shownView(claudeApprovalView('Tool', Object.fromEntries(Array.from({ length: 17 }, (_, index) => [`k${index}`, 1]))), root), undefined);
});

test('an edit inside the project can raise the thread to Accept edits, and a command cannot', async (context) => {
  const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-accept-')));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  const outcomes: string[] = [];
  const sessions = new AgentSessions(() => assert.fail('Unused'), (snapshot) => { agentSnapshotSchema.parse(snapshot); }, {
    claude: () => ({
      async run(_, turn) {
        const edit = { edits: ['a.ts'] };
        outcomes.push(await turn.requestApproval('Run command', 'pnpm test'));
        outcomes.push(await turn.requestApproval('Edit outside', 'b.ts', undefined, { edits: [path.join(workspace, '..', 'b.ts')] }));
        outcomes.push(await turn.requestApproval('Edit files', 'a.ts', undefined, edit, { files: [{ path: 'a.ts', diff: '+a' }] }));
        outcomes.push(await turn.requestApproval('Edit more', 'a.ts', undefined, edit));
      },
      close() {},
    }),
  });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create('claude', [workspace]);
  const session = () => sessions.snapshot().sessions[0]!;
  const asked = async (description: string) => {
    await waitFor(() => session().turns.at(-1)?.approval?.description === description);
    const turn = session().turns.at(-1)!;
    return { approval: turn.approval!, decision: { sessionId, turnId: turn.id, approvalId: turn.approval!.id } };
  };

  sessions.send({ sessionId, prompt: 'go', scenario: 'reply' });
  for (const description of ['Run command', 'Edit outside']) {
    const { approval, decision } = await asked(description);
    assert.equal(approval.allowsEdits, undefined);
    assert.throws(() => sessions.answer({ ...decision, approve: true, acceptEdits: true }), { code: 'INVALID_INPUT' });
    sessions.answer({ ...decision, approve: false });
  }
  const { approval, decision } = await asked('Edit files');
  assert.equal(approval.allowsEdits, true);
  assert.deepEqual(JSON.parse(JSON.stringify(approval.view)), { folder: workspace, files: [{ path: 'a.ts', diff: '+a' }] });
  assert.throws(() => sessions.answer({ ...decision, approve: false, acceptEdits: true }), { code: 'INVALID_INPUT' });
  assert.equal(session().access, undefined);
  sessions.answer({ ...decision, approve: true, acceptEdits: true });
  await waitFor(() => session().turns.at(-1)?.status === 'completed');
  // The next edit is answered by the level, without a card.
  assert.deepEqual(outcomes, ['denied', 'denied', 'approved', 'approved']);
  assert.equal(session().access, 'edit');
});

function harness(context: TestContext, credentials?: CredentialBroker, viewChanged?: (id: string) => void,
  agents?: ConstructorParameters<typeof ExtensionManager>[4]) {
  const children: ChildProcess[] = [];
  const manager = new ExtensionManager(() => {
    const child = fork(path.join(__dirname, '../src/extension/entry.js'), [], { env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    children.push(child);
    return {
      send: (message) => { child.send(message); },
      kill: () => { child.kill(); },
      onMessage: (callback) => { child.on('message', callback); },
      onExit: (callback) => { child.once('exit', callback); child.once('error', callback); },
    };
  }, undefined, credentials, viewChanged, agents);
  context.after(async () => {
    await manager.shutdown();
    for (const child of children) child.kill();
  });
  return { manager, children };
}

const reviewSource = `
  exports.activate = (context) => {
    context.views.register('${IDs.view}', {
      render: async () => ({ blocks: [{ type: 'actions', actions: [{ id: 'go', label: 'Go' }, { id: 'elsewhere', label: 'Else' }] }] }),
      action: async (input, { folder, signal }) => {
        const agents = await context.agents.list();
        const run = context.agents.review({ folder: input.id === 'elsewhere' ? '/elsewhere' : folder,
          commit: 'a'.repeat(40), agent: agents[0].id, instructions: 'x', changed: ['a.ts'] }, signal);
        const { findings } = await run;
        return { message: agents[0].label + ' ' + findings.length };
      },
    });
  };
`;

async function fixture(context: TestContext, source = '', edit?: (manifest: ExtensionManifest) => void) {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-test-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const manifest = JSON.parse(await readFile(path.join(sampleFolder, 'yokai.json'), 'utf8')) as ExtensionManifest;
  manifest.main = 'extension.cjs';
  // The example declares more views than these small extensions register.
  manifest.contributes.views = manifest.contributes.views.filter(({ id }) => id === IDs.view);
  edit?.(manifest);
  await writeFile(path.join(folder, 'yokai.json'), JSON.stringify(manifest));
  await writeFile(path.join(folder, 'extension.cjs'), source);
  return folder;
}

async function waitFor(predicate: () => boolean) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (predicate()) return;
    await setTimeout(10);
  }
  assert.ok(predicate(), 'Expected condition to become true');
}

async function grokExecutable(context: TestContext) {
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-grok-')));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const executable = path.join(directory, 'grok-fixture.mjs');
  await copyFile(path.resolve('test/fixtures/grok-acp.mjs'), executable);
  await chmod(executable, 0o700);
  return { directory, executable };
}

test('Grok Build lists named models from the handshake, needs a sign-in and stops on cancellation', async (context) => {
  const { directory, executable } = await grokExecutable(context);
  const signal = new AbortController().signal;
  const preview = await previewGrok(executable, signal);
  assert.deepEqual(preview.options, [
    { id: 'standard', name: 'Standard' }, { id: 'fast', name: 'Fast' },
    { id: 'catalog-only', name: 'Catalog only' }, { id: 'configurable', name: 'Configurable' },
  ]);
  assert.equal(preview.current, 'standard');
  assert.deepEqual([preview.planMode, preview.asksAt], [false, undefined]);
  const levels = [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }];
  assert.deepEqual(modelSettingsFromCatalog(preview, 'configurable')?.effort, { current: 'low', options: levels });
  assert.equal(modelSettingsFromCatalog(preview, 'fast')?.effort, undefined);
  assert.deepEqual((await previewGrok(executable, signal, 'configurable')).effort, { current: 'low', options: levels });
  const controller = new AbortController();
  const cancelled = previewGrok(executable, controller.signal);
  controller.abort();
  await assert.rejects(cancelled, { code: 'CANCELLED' });
  await writeFile(path.join(directory, '.signed-out'), '');
  await assert.rejects(previewGrok(executable, signal), { code: 'FORBIDDEN', message: /Sign in with the Grok Build CLI/ });
});

test('Grok Build signs in with the cached token and applies the chosen model and effort', async (context) => {
  const { directory, executable } = await grokExecutable(context);
  const run = async () => {
    const thread = grokAgent(executable, directory, [], () => {}, 'configurable', undefined, { effort: 'high' });
    context.after(() => thread.close());
    let text = '';
    await thread.run({ prompt: 'model', scenario: 'reply' }, {
      signal: new AbortController().signal, emitText: (chunk) => { text += chunk; }, requestApproval: async () => 'denied',
    });
    return text;
  };
  assert.equal(await run(), 'Grok turn 1. Model: configurable. Effort: high');
  await writeFile(path.join(directory, '.signed-out'), '');
  await assert.rejects(run(), { code: 'FORBIDDEN', message: /Sign in with the Grok Build CLI/ });
});

test('saved Cursor threads and settings stay Cursor’s', async (context) => {
  const id = randomUUID();
  const [restored] = parseStoredThreads([{
    id, title: 'Original thread', provider: 'cursor', model: { id: 'gpt-5', name: 'GPT-5' },
    resume: { sessionId: 'cursor-session', roots: [tmpdir()] },
    turns: [{ id: randomUUID(), provider: 'cursor', model: { id: 'gpt-5', name: 'GPT-5' }, prompt: 'Keep', response: 'Kept', status: 'completed' }],
  }]);
  assert.deepEqual([restored!.provider, restored!.model?.id, restored!.resume?.sessionId, restored!.turns[0]!.provider],
    ['cursor', 'gpt-5', 'cursor-session', 'cursor']);

  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-settings-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'settings.json');
  await writeFile(filename, JSON.stringify({
    version: 1, external: { cursor: '/opt/bin/cursor-agent' }, externalEnabled: { cursor: false }, local: {},
  }));
  const settings = new SettingsStore(filename, {});
  const { external } = await settings.load();
  assert.equal(settings.snapshot().loadError, undefined);
  assert.deepEqual([external.cursor.enabled, external.cursor.custom, external.cursor.path], [false, true, '/opt/bin/cursor-agent']);
  assert.equal(external.grok.enabled, true);
});

test('a model\u2019s settings come from the catalog entry that offers them', () => {
  const effort = { current: 'low', options: [{ id: 'low', name: 'Low' }] };
  const catalog = { current: 'a', options: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], effort,
    modelEfforts: [{ modelId: 'b', options: [{ id: 'high', name: 'High' }], recommended: 'high' }, { modelId: 'd', options: effort.options }],
    modelContexts: [{ modelId: 'b', current: '1m', options: [{ id: '1m', name: '1M' }] }] };
  assert.deepEqual(modelSettingsFromCatalog(catalog, 'a')?.effort, effort);
  assert.deepEqual(modelSettingsFromCatalog(catalog)?.effort, effort);
  assert.deepEqual(modelSettingsFromCatalog(catalog, 'b'), {
    effort: { current: 'high', options: [{ id: 'high', name: 'High' }] },
    contextLength: { current: '1m', options: [{ id: '1m', name: '1M' }] },
  });
  assert.deepEqual(modelSettingsFromCatalog(catalog, 'd'), { effort: { options: effort.options } });
  assert.equal(modelSettingsFromCatalog(catalog, 'c'), null);
});

test('an agent lists every command it offers before any prompt', async (context) => {
  const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-commands-')));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  await writeFile(path.join(workspace, '.many-commands'), '');
  const fixture = path.resolve('test/fixtures/grok-acp.mjs');
  const adapter = acpThread({ provider: 'grok', authMethods: grokAcp.authMethods, workspace,
    launch: () => spawn(process.execPath, [fixture], { cwd: workspace, stdio: ['pipe', 'pipe', 'ignore'] }) });
  context.after(() => adapter.close());

  const names = (await adapter.discoverCommands!()).map(({ name }) => name);
  assert.equal(names.length, 203);
  assert.deepEqual(names.slice(0, 3), ['compact', 'review', 'plugin:' + 'long-skill-name-'.repeat(6)]);
});

test('a Codex search without its words shows the command it ran', () => {
  const titles: string[] = [];
  const events = codexEvents({ signal: new AbortController().signal, requestApproval: async () => 'denied', emitText: () => {},
    emitTool: ({ title }) => { titles.push(title ?? ''); } } satisfies TurnContext, new CodexWork());
  for (const query of ['alpha', null]) {
    events.notify('item/started', { item: { type: 'commandExecution', id: String(query), command: 'rg --files', status: 'inProgress',
      commandActions: [{ type: 'search', path: null, query }] } }, 'main', 'main');
  }
  assert.deepEqual(titles, ["Search for 'alpha'", 'rg --files']);
});

test('Codex scopes background output and stop requests to known sessions and live commands', async () => {
  const work = new CodexWork();
  let rows: AgentWork[] = [];
  work.watch((next) => { rows = next; });
  const task = { processId: 'job', itemId: 'cmd', command: 'server' };
  assert.equal(terminal.safeParse({ ...task, processId: 1 }).success, false);
  work.terminals('root', 'unknown', [task]);
  assert.equal(rows.length, 0);
  work.terminals('root', 'root', [task]);
  work.startChild('root', 'child', 'Reader', 'Look around');
  const child = work.activeChild('child')!;
  work.terminals('root', 'child', [task]);
  work.commandOutput('child', 'cmd', 'listening', true);
  work.commandOutput('root', 'cmd', 'x'.repeat(5000) + 'done');
  assert.equal(rows[0]?.output?.length, agentActivityLimits.workText);
  assert.ok(rows[0]?.output?.endsWith('done'));
  assert.equal(rows[2]?.output, 'listening');
  work.progress('child', 'Working');
  assert.equal(rows[1]?.progress, 'Working');
  work.finishChild('child', 'completed');
  assert.ok(child.signal.aborted);
  assert.equal(work.activeChild('child'), undefined);
  const id = rows[2]!.id;
  await assert.rejects(work.stop(id, async () => ({ terminated: false })), { code: 'INTERNAL' });
  assert.ok(rows[2]?.canStop);
  await work.stop(id, async (session, remote) => {
    assert.deepEqual([session, remote], ['child', 'job']);
    return { terminated: true };
  });
  await assert.rejects(work.stop(id, async () => assert.fail()), { code: 'NOT_FOUND' });
  assert.equal(rows[2]?.status, 'stopped');
  assert.equal(rows[0]?.status, 'running');
  work.disconnect();
  assert.equal(rows[0]?.status, 'disconnected');
  assert.equal(rows[0]?.canStop, false);
  assert.equal(rows[2]?.status, 'stopped');
});

async function codexFixture(context: TestContext) {
  const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-codex-')));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  const executable = path.join(workspace, 'codex.mjs');
  await copyFile('test/fixtures/codex-server.mjs', executable);
  await chmod(executable, 0o700);
  const adapter = codexAgent(executable, workspace, [], () => {});
  context.after(() => adapter.close());
  return { adapter, executable, workspace };
}

for (const [prompt, task] of [['delegate', undefined], ['delegate by thread', 'Check the docs']] as const) {
  test(`Codex lists a subagent and asks for its approval: ${prompt}`, async (context) => {
    const { adapter } = await codexFixture(context);
    let rows: AgentWork[] = [];
    let asked = '';
    adapter.watchWork!((next) => { rows = next; });
    await adapter.run({ scenario: 'reply', prompt }, {
      signal: new AbortController().signal, emitText() {},
      requestApproval: async (description) => { asked = description; return 'denied'; },
    });
    assert.match(asked, /^Subagent Explorer · /);
    const agents = rows.filter(({ kind }) => kind === 'subagent');
    assert.deepEqual(agents.map(({ name, status, task: shown, output }) => ({ name, status, task: shown, output })),
      [{ name: 'Explorer', status: 'completed', task, output: 'Reading notes\n\nChild result deny' }]);
  });
}

test('Codex lists a reused subagent, and one that outlives the reply, but not one only sent a message', async (context) => {
  const { adapter } = await codexFixture(context);
  let rows: AgentWork[] = [];
  let changed = () => {};
  adapter.watchWork!((next) => { rows = next; changed(); });
  const run = (prompt: string) => adapter.run({ scenario: 'reply', prompt },
    { signal: new AbortController().signal, emitText() {}, requestApproval: async () => 'denied' });
  const shown = () => rows.filter(({ kind }) => kind === 'subagent').map(({ name, status, output }) => [name, status, output]);
  const done = ['Explorer', 'completed', 'Later result'];
  await run('message child');
  assert.deepEqual(shown(), []);
  await run('reuse child');
  assert.deepEqual(shown(), [done]);
  await run('reuse child');
  assert.deepEqual(shown(), [done, done]);
  assert.equal(new Set(rows.map(({ id }) => id)).size, rows.length);

  const { adapter: other } = await codexFixture(context);
  const settled = new Promise<void>((resolve) => { changed = () => { if (rows[0]?.status === 'completed') resolve(); }; });
  rows = [];
  other.watchWork!((next) => { rows = next; changed(); });
  await other.run({ scenario: 'reply', prompt: 'leave child' },
    { signal: new AbortController().signal, emitText() {}, requestApproval: async () => 'denied' });
  assert.deepEqual(shown(), [['Explorer', 'running', undefined]]);
  await settled;
  assert.deepEqual(shown(), [done]);
});

test('Codex loads project settings only for folders Yokai says are trusted', async (context) => {
  const { executable, workspace } = await codexFixture(context);
  await writeFile(path.join(workspace, '.trusted'), '');
  const adapter = codexAgent(executable, workspace, [], () => {}, undefined, undefined, undefined, false, true);
  context.after(() => adapter.close());
  let text = '';
  // The fake server refuses a thread whose settings do not match its marker.
  await adapter.run({ scenario: 'reply', prompt: 'show mode' }, {
    signal: new AbortController().signal, emitText(chunk) { text += chunk; }, requestApproval: async () => 'denied',
  });
  assert.match(text, /Active mode is/);
});

test('Codex is told what each access level means, and asks where managed settings rule one out', async (context) => {
  const signal = new AbortController().signal;
  const show = async (adapter: AgentThread, access?: AccessLevel) => {
    let text = '';
    await adapter.run({ scenario: 'reply', prompt: 'show mode', ...(access && { access }) }, {
      signal, emitText(chunk) { text += chunk; }, requestApproval: async () => 'denied',
    });
    return text.split('Active mode is ')[1]!;
  };
  const open = await codexFixture(context);
  assert.equal((await previewCodex(open.executable, open.workspace, signal)).asksAt, undefined);
  assert.deepEqual([await show(open.adapter), await show(open.adapter, 'ask'), await show(open.adapter, 'edit'),
    await show(open.adapter, 'auto'), await show(open.adapter, 'full'), await show(open.adapter, 'ask')],
  ['workspace-write', 'workspace-write', 'workspace-write', 'auto-review', 'danger-full-access', 'workspace-write']);

  const restricted = await codexFixture(context);
  await writeFile(path.join(restricted.workspace, '.restricted'), '');
  assert.deepEqual((await previewCodex(restricted.executable, restricted.workspace, signal)).asksAt, ['full']);
  // Only `on-request` is allowed here, so Codex asks from a read-only sandbox.
  assert.deepEqual([await show(restricted.adapter, 'full'), await show(restricted.adapter), await show(restricted.adapter, 'auto')],
    ['read-only', 'read-only', 'auto-review']);
});

test('Codex negotiates planning, replaces the streamed draft and exits plan mode for implementation', async (context) => {
  const { adapter, executable, workspace } = await codexFixture(context);
  const signal = new AbortController().signal;
  assert.equal((await previewCodex(executable, workspace, signal)).supportsPlanMode, true);
  const proposals: unknown[] = [];
  let output = '';
  await adapter.run({ scenario: 'reply', prompt: 'design', planMode: true }, {
    signal, emitText: assert.fail, emitProposedPlan: (plan) => proposals.push(plan), requestApproval: async () => 'denied',
  });
  assert.deepEqual(proposals, [
    { text: 'Draft', complete: false }, { text: 'Draft preview', complete: false },
    { text: 'Review the **schema** first.', complete: true },
  ]);
  await adapter.setModel!('fast', { effort: 'medium' });
  await adapter.run({ scenario: 'reply', prompt: 'Implement the plan.' }, {
    signal, emitText: (text) => { output += text; }, requestApproval: async () => 'denied',
  });
  assert.equal(output, 'Implementation using workspace-write');
});

test('Codex planning routes clarification answers and bounds long final proposals', async (context) => {
  const { adapter } = await codexFixture(context);
  let received = false;
  await adapter.run({ scenario: 'reply', prompt: 'clarify', planMode: true }, {
    signal: new AbortController().signal, emitText: assert.fail, requestApproval: async () => 'denied',
    async requestAnswers(questions) {
      assert.equal(questions[0]?.prompt, 'Which component?');
      return [{ picks: ['Storage'] }];
    },
    emitProposedPlan(plan) {
      assert.equal(plan.text.length, agentLimits.proposedPlan);
      assert.ok(plan.complete && plan.truncated);
      received = true;
    },
  });
  assert.ok(received);
});

test('Codex without collaboration presets accepts normal turns and never runs a plan as a normal prompt', async (context) => {
  const { adapter, workspace, executable } = await codexFixture(context);
  await writeFile(path.join(workspace, '.no-plans'), '');
  const signal = new AbortController().signal;
  assert.equal((await previewCodex(executable, workspace, signal)).supportsPlanMode, undefined);
  const callbacks = { signal, emitText() {}, requestApproval: async () => 'denied' as const };
  await adapter.run({ scenario: 'reply', prompt: 'hello' }, callbacks);
  await assert.rejects(adapter.run({ scenario: 'reply', prompt: 'design', planMode: true }, callbacks), { code: 'INVALID_INPUT' });
});

test('Codex fork points survive SQLite privately and are invalidated on provider changes', async (context) => {
  const { workspace, executable } = await codexFixture(context);
  const db = await openWorkbenchDatabase(context, workspace);
  function controller() {
    const sessions = new AgentSessions(mockAgent, (s) => { agentSnapshotSchema.parse(s); }, {
      codex: (cwd, roots, changed) => codexAgent(executable, cwd, roots, changed),
    });
    context.after(() => sessions.stopAll());
    return sessions;
  }
  const original = controller();
  const sessionId = original.create('codex', [workspace]);
  for (const prompt of ['first', 'second']) {
    original.send({ sessionId, prompt, scenario: 'reply' });
    await waitFor(() => original.snapshot().sessions[0]?.turns.at(-1)?.status === 'completed');
  }
  const turnId = original.snapshot().sessions[0]!.turns[0]!.id;
  original.setAccess({ sessionId, access: 'full' });
  assert.equal(original.snapshot().sessions[0]!.access, 'full');
  assert.doesNotMatch(JSON.stringify(original.snapshot()), /server-thread|turnIds/);
  db.saveThreads(original.savedSessions());
  await original.stopAll();
  const sessions = controller();
  sessions.restore(db.loadThreads().map((s) => ({ ...s, historyOnly: true })));
  const validate = async (roots: readonly string[]) => { assert.deepEqual(roots, [workspace]); };
  const signal = new AbortController().signal;
  await sessions.resume(sessionId, validate);
  // Full access does not outlive the run it was chosen in.
  assert.equal(sessions.snapshot().sessions[0]!.access, undefined);
  sessions.setAccess({ sessionId, access: 'full' });
  await assert.rejects(sessions.fork(sessionId, randomUUID(), validate, signal), { code: 'FORBIDDEN' });
  const fork = await sessions.fork(sessionId, turnId, validate, signal);
  const branch = sessions.snapshot().sessions.find((s) => s.id === fork)!;
  assert.equal(branch.access, undefined);
  assert.equal(sessions.snapshot().sessions[0]!.access, 'full');
  assert.deepEqual(branch.turns.map((t) => t.prompt), ['first']);
  assert.equal(sessions.workspace(fork).standaloneRoot, workspace);
  assert.deepEqual(branch.forkableTurnIds, [turnId]);
  assert.equal(sessions.snapshot().sessions[0]!.turns.length, 2);
  assert.doesNotMatch(JSON.stringify(sessions.snapshot()), /server-thread|fork-thread/);
  db.saveThreads(sessions.savedSessions());
  assert.deepEqual(db.loadThreads().find((s) => s.id === fork)?.resume,
    { sessionId: 'fork-thread', roots: [workspace], turnIds: { [turnId]: '1' } });
  await sessions.switchAgent({ sessionId, provider: 'mock' }, async () => ({ roots: [] }));
  await assert.rejects(sessions.fork(sessionId, turnId, validate, signal), { code: 'FORBIDDEN' });
  assert.equal(sessions.snapshot().sessions[0]!.forkableTurnIds, undefined);
});

test('Codex recovers old fork points only for matching stored exchanges', async (context) => {
  const { adapter } = await codexFixture(context);
  await adapter.resume!('server-thread');
  const turns = ['first', 'second'].map((prompt, i) => ({ provider: 'codex' as const, id: randomUUID(), prompt,
    status: 'completed' as const, response: 'Answer ' + (i + 1) }));
  assert.deepEqual(await adapter.recoverForkPoints!(turns), { [turns[0]!.id]: '1', [turns[1]!.id]: '2' });
  turns[0]!.response = 'Different text';
  assert.deepEqual(await adapter.recoverForkPoints!(turns), { [turns[1]!.id]: '2' });
  assert.deepEqual(await adapter.recoverForkPoints!(turns.slice(1)), {});
});

test('Codex fork rejects concurrent work and cleans up if the project changes during setup', async () => {
  const sessionId = randomUUID();
  const turnId = randomUUID();
  const projectId = randomUUID();
  let closed = 0;
  const sessions = new AgentSessions(mockAgent, () => {}, { codex: () => ({
    async run() {}, close() { closed++; },
    async fork() { return { sessionId: 'new', models: { current: 'm', options: [{ id: 'm', name: 'Model' }] } }; },
  }) });
  sessions.restore([{ id: sessionId, title: 'History', provider: 'codex', projectId, forkableTurnIds: [turnId],
    turns: [{ id: turnId, prompt: 'hello', status: 'completed', response: 'world', provider: 'codex' }],
    resume: { sessionId: 'original', turnIds: { [turnId]: 'turn' }, roots: [tmpdir()] } }]);
  const signal = new AbortController().signal;
  let checks = 0;
  const pending = sessions.fork(sessionId, turnId, async () => {
    if (++checks === 2) sessions.detachProject(projectId);
  }, signal);
  await assert.rejects(sessions.fork(sessionId, turnId, async () => {}, signal), { code: 'BUSY' });
  await assert.rejects(pending, { code: 'CANCELLED' });
  assert.equal(closed, 1);
  assert.equal(sessions.snapshot().sessions.length, 1);
});

test('Codex validates native model pages, scopes approvals and streams usage, plans and edits', async (context) => {
  const { adapter, workspace, executable } = await codexFixture(context);
  const signal = new AbortController().signal;
  const catalog = await previewCodex(executable, workspace, signal);
  assert.deepEqual(catalog.options.map((m) => m.id), ['standard', 'fast']);
  let text = '';
  let approvals = 0;
  let usage, plan, edits;
  let limits: PlanLimits | undefined;
  const snapshots: (string | null)[] = [];
  adapter.watchUsage?.((report) => { usage = report; });
  adapter.watchLimits?.((report) => { limits = { ...limits, ...report }; });
  await adapter.run({ scenario: 'reply', prompt: 'inspect', attachments: [
    { kind: 'text', name: 'example.txt', text: 'hello' },
    { kind: 'image', name: 'example.png', mimeType: 'image/png', data: 'YQ==' },
  ] }, {
    signal, emitText(chunk) { text += chunk; }, emitPlan(steps) { plan = steps; },
    emitTurnDiff(diff) { snapshots.push(diff); },
    emitTool(call) { edits = call.diffs; },
    async requestApproval(label, details) {
      approvals++;
      assert.equal(label, 'Edit files');
      assert.match(details ?? '', /before.*after/);
      return 'approved';
    },
  });
  assert.equal(approvals, 1);
  assert.equal(text, 'Codex turn 1. Permission outcome: allow');
  assert.deepEqual(usage, { used: 80, size: 200,
    parts: [{ part: 'cached_input', tokens: 50 }, { part: 'new_input', tokens: 20 }, { part: 'output', tokens: 10 }] });
  // The turn's update left the window's length, its reset and the other window out.
  assert.deepEqual(limits, { session: { used: 7, resetsAt: 1_900_000_000_000 }, week: { used: 22, resetsAt: 1_900_500_000_000 } });
  assert.deepEqual(plan, [{ content: 'Look around', status: 'in_progress' }]);
  assert.equal(snapshots.length, 4);
  assert.equal(snapshots[0], null);
  assert.equal(snapshots[2], '');
  assert.match(snapshots[3] ?? '', /final version/);
  assert.deepEqual(edits, [{ path: 'file', before: 'before\n', after: 'after\n' }]);
  await assert.rejects(adapter.setModel!('fast', { effort: 'high' }), { code: 'INVALID_INPUT' });
  await assert.rejects(adapter.run({ prompt: 'disconnect', scenario: 'reply' }, {
    signal, emitText() {}, requestApproval: async () => 'denied',
  }), { code: 'HOST_EXITED' });
});

test('Codex tool calls keep their output, short names and separate rows', async (context) => {
  const { adapter } = await codexFixture(context);
  const calls = new Map<string, Record<string, unknown>>();
  await adapter.run({ prompt: 'codex tools', scenario: 'reply' }, {
    signal: new AbortController().signal,
    emitText: () => {},
    requestApproval: async () => 'denied',
    emitTool: (update) => {
      const defined = Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined));
      calls.set(update.id, { ...calls.get(update.id), ...defined });
    },
  });

  assert.equal(calls.get('codex-pnpm-test')?.terminalOutput, 'line 1 of pnpm test\nline 2 of pnpm test\n');
  assert.equal(calls.get('codex-search-alpha')?.terminalOutput, 'src/a.ts:1:alpha\n');
  assert.equal(calls.get('codex-pnpm-test')?.name, 'exec_command');
  // Every Codex command shares one tool name, which must not join unrelated calls or label them.
  assert.equal(calls.get('codex-search-alpha')?.name, undefined);
  assert.equal(calls.get('codex-list')?.name, undefined);
  assert.equal(calls.get('codex-list')?.kind, undefined);
  assert.equal(calls.get('codex-list')?.title, 'List files in src');
  assert.equal(calls.get('codex-read')?.title, 'Read sample.txt');
  assert.equal(calls.get('codex-read')?.kind, 'read');
});

test('Grok ACP negotiates, reuses the remote session, scopes approvals, cancels and handles disconnect', async (context) => {
  const launches: Promise<unknown>[] = [];
  const workspace = process.cwd();
  const adapter = acpThread({ provider: 'grok', authMethods: grokAcp.authMethods, workspace, launch: () => {
    const child = spawn(process.execPath, [path.join(workspace, 'test/fixtures/grok-acp.mjs')], {
      cwd: workspace, stdio: ['pipe', 'pipe', 'ignore'],
    });
    launches.push(once(child, 'close'));
    return child;
  } });
  context.after(async () => {
    adapter.close();
    await Promise.all(launches);
  });

  let commands: unknown;
  adapter.watchCommands?.((next) => { commands = next; });
  let response = '';
  let thought = '';
  let requestCount = 0;
  const controller = new AbortController();
  const run = (prompt: string, signal = new AbortController().signal, decision: 'approved' | 'denied' = 'approved') =>
    adapter.run({ prompt, scenario: 'reply' }, {
      signal,
      emitText: (chunk) => { response += chunk; },
      emitThought: (chunk) => { thought += chunk; },
      requestApproval: async (title, details) => {
        requestCount++;
        assert.equal(title, 'Preview the sample');
        assert.match(details ?? '', /sample\.txt/);
        return decision;
      },
    });

  await run('hello');
  assert.equal(response, 'Grok turn 1. Reply received.');
  assert.deepEqual(commands, [{ name: 'compact', description: 'Summarize older messages' }]);
  await run('approve');
  assert.match(response, /Grok turn 2. Permission outcome: allow-once/);
  assert.equal(thought, 'Fixture private reasoning');
  await run('approve', undefined, 'denied');
  assert.match(response, /Grok turn 3. Permission outcome: reject-once/);
  await run('missing details');
  assert.match(response, /Grok turn 4. Permission outcome: reject-once/);
  assert.equal(requestCount, 2);

  const stopped = run('stop', controller.signal);
  await waitFor(() => response.includes('Grok turn 5.'));
  controller.abort();
  await assert.rejects(stopped, { code: 'CANCELLED' });
  await run('hello');
  assert.match(response, /Grok turn 6. Reply received./);
  await assert.rejects(run('disconnect'), { code: 'HOST_EXITED' });
  await assert.rejects(run('try again'), { code: 'HOST_EXITED' });
  assert.equal(launches.length, 1);
});

function fixtureThread(context: TestContext, options: Partial<Parameters<typeof acpThread>[0]> = {}, args: string[] = []) {
  const workspace = process.cwd();
  const thread = acpThread({ provider: 'grok', authMethods: grokAcp.authMethods, workspace, ...options, launch: () => spawn(process.execPath,
    [path.join(workspace, 'test/fixtures/grok-acp.mjs'), ...args], { cwd: workspace, stdio: ['pipe', 'pipe', 'ignore'] }) });
  context.after(() => thread.close());
  return thread;
}

test('ACP approvals show large writes and plans, and report what is too large', async (context) => {
  const thread = fixtureThread(context);
  const approvals: { details: string; subject?: ApprovalSubject }[] = [];
  const notices: string[] = [];
  let response = '';
  const run = (prompt: string) => thread.run({ prompt, scenario: 'reply' }, {
    signal: new AbortController().signal,
    emitText: (chunk) => { response += chunk; },
    emitNotice: (text) => { notices.push(text); },
    requestApproval: async (_, details, __, subject) => { approvals.push({ details: details ?? '', subject }); return 'approved'; },
  });
  await run('approve write');
  assert.equal(approvals.length, 1);
  assert.ok(approvals[0]!.details.length < 4096);
  assert.match(approvals[0]!.details, /line\nline\n/);
  assert.notEqual(approvals[0]!.subject, 'plan');
  await run('approve plan');
  assert.deepEqual([approvals[1]!.subject, approvals[1]!.details], ['plan', '1. First\n2. Second']);
  assert.match(response, /Permission outcome: exit-plan-default/);
  await run('approve huge');
  assert.equal(approvals.length, 2);
  assert.match(response, /Permission outcome: reject-once/);
  assert.match(notices[0] ?? '', /“Write sample” \(\d+ KB\).*up to 64 KB.*Nothing was run\./);
  await run('hello');
});

test('a turn keeps agent notices and saves them without approval details', async (context) => {
  const sessions = new AgentSessions(() => ({
    async run(_, { emitNotice }) { emitNotice?.('Too large'); },
    close() {},
  }), (snapshot) => { agentSnapshotSchema.parse(snapshot); });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  sessions.send({ sessionId, prompt: 'Check', scenario: 'reply' });
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[0]?.status === 'completed');
  const session = sessions.snapshot().sessions[0]!;
  assert.deepEqual(session.turns[0]?.notices, ['Too large']);
  assert.deepEqual(storedThread(session).turns[0]?.notices, ['Too large']);
});

test('an open approval does not count against the prompt deadline', { timeout: 15_000 }, async (context) => {
  const thread = fixtureThread(context, { promptMs: 1000 });
  const run = (prompt: string) => thread.run({ prompt, scenario: 'reply' }, {
    signal: new AbortController().signal, emitText: () => {},
    requestApproval: async () => { await setTimeout(1500); return 'approved'; },
  });
  await run('approve');
  await run('hello');
});

test('a second approval request leaves the deadline stopped while the first is open', { timeout: 15_000 }, async (context) => {
  const thread = fixtureThread(context, { promptMs: 1000 });
  let asked = 0;
  await thread.run({ prompt: 'approve twice', scenario: 'reply' }, {
    signal: new AbortController().signal, emitText: () => {},
    requestApproval: async () => {
      if (++asked > 1) throw new YokaiError('BUSY', 'An approval is already pending.');
      await setTimeout(1500);
      return 'approved';
    },
  });
  assert.equal(asked, 2);
});

test('approval details keep a diff whose file the input does not name', () => {
  const content = [{ type: 'diff' as const, path: '/elsewhere/secret.txt', oldText: null, newText: 'new text' }];
  const details = (rawInput: unknown) => approvalDetails({ toolCallId: 'call', title: 'Write', rawInput, content }).details;
  assert.match(details({ content: 'new text' }), /elsewhere\/secret\.txt/);
  assert.doesNotMatch(details({ file_path: '/elsewhere/secret.txt', content: 'new text' }), /"diff"/);
});

test('stopping during a plan approval leaves the agent connected', { timeout: 15_000 }, async (context) => {
  const thread = fixtureThread(context, { promptMs: 1000 });
  const controller = new AbortController();
  await assert.rejects(thread.run({ prompt: 'approve plan', scenario: 'reply' }, {
    signal: controller.signal, emitText: () => {},
    requestApproval: async () => { controller.abort(); throw new YokaiError('CANCELLED', 'Approval was cancelled.'); },
  }), { code: 'CANCELLED' });
  await setTimeout(1500);
  await thread.run({ prompt: 'hello', scenario: 'reply' }, {
    signal: new AbortController().signal, emitText: () => {}, requestApproval: async () => 'denied',
  });
});

test('a pending approval expires after ten minutes', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let settle: () => void = () => {};
  const settled = new Promise<void>((resolve) => { settle = resolve; });
  const sessions = new AgentSessions(() => ({
    async run(_, { requestApproval }) { await requestApproval('Simulated check'); settle(); },
    close() {},
  }), () => {});
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  sessions.send({ sessionId, prompt: 'Check', scenario: 'approval' });
  const status = () => sessions.snapshot().sessions[0]?.turns[0]?.approval?.status;
  context.mock.timers.tick(599_999);
  assert.equal(status(), 'pending');
  context.mock.timers.tick(1);
  await settled;
  assert.equal(status(), 'expired');
});

test('steering rejects stale or overlapping requests and keeps only confirmed instructions', async (context) => {
  let accept!: () => void;
  const pending = new Promise<void>((resolve) => { accept = resolve; });
  const sessions = new AgentSessions(mockAgent, (snapshot) => { agentSnapshotSchema.parse(snapshot); }, {
    codex: () => ({
      async run(_, turn) {
        turn.enableSteering?.(() => pending);
        await pending;
      },
      close() { accept(); },
    }),
  });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create('codex', [tmpdir()]);
  sessions.send({ sessionId, prompt: 'Start', scenario: 'reply' });
  const session = () => sessions.snapshot().sessions[0]!;
  const turn = () => session().turns[0]!;
  const request = { sessionId, turnId: turn().id, prompt: 'Use TypeScript' };
  await assert.rejects(sessions.steer({ ...request, turnId: randomUUID() }), { code: 'CANCELLED' });
  const sent = sessions.steer(request);
  await assert.rejects(sessions.steer(request), { code: 'BUSY' });
  assert.equal(turn().steers, undefined);
  assert.equal(storedThread(session()).turns[0]?.canSteer, undefined);
  accept();
  await sent;
  await waitFor(() => turn().status === 'completed');
  assert.equal(turn().canSteer, undefined);
  assert.deepEqual(storedThread(session()).turns[0]?.steers, [request.prompt]);
  assert.match(promptWithTranscript(session().turns, 'Continue'), /Use TypeScript/);
  await assert.rejects(sessions.steer(request), { code: 'CANCELLED' });
});

test('an ACP agent\u2019s usage reports reach the thread watcher', { timeout: 15_000 }, async (context) => {
  const thread = fixtureThread(context);
  const reports: unknown[] = [];
  thread.watchUsage!((usage) => reports.push(usage));
  await thread.run({ prompt: 'usage', scenario: 'reply' }, {
    signal: new AbortController().signal, emitText: () => {}, requestApproval: async () => 'denied',
  });
  assert.deepEqual(reports, [
    { used: 68_000, size: 200_000, cost: { amount: 0.4213, currency: 'USD' } },
    { used: 70_000, size: 200_000 },
  ]);
});

test('a thread keeps its last usage and cost, saves them, and drops them with its agent', async (context) => {
  let report: (usage: AgentUsage) => void = () => {};
  const fake = () => ({ watchUsage(listener: typeof report) { report = listener; }, async run() {}, close() {} });
  const sessions = new AgentSessions(fake, (snapshot) => { agentSnapshotSchema.parse(snapshot); }, { claude: fake, codex: fake });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create('claude', [tmpdir()]);
  sessions.send({ sessionId, prompt: 'Count', scenario: 'reply' });
  const usage = () => sessions.snapshot().sessions[0]!.usage;
  report({ used: 10, size: 100, cost: { amount: 0.5, currency: 'USD' } });
  report({ used: 20, size: 100 });
  assert.deepEqual(usage(), { used: 20, size: 100, cost: { amount: 0.5, currency: 'USD' } });
  const saved = storedThread(sessions.snapshot().sessions[0]!);
  assert.deepEqual(parseStoredThreads([saved])[0]!.usage, usage());
  await waitFor(() => sessions.snapshot().sessions[0]!.turns[0]!.status === 'completed');
  await sessions.switchAgent({ sessionId, provider: 'codex' }, async () => ({ roots: [tmpdir()] }));
  assert.equal(usage(), undefined);
});

test('threads of one agent share its plan limits, which merge by window and are not saved', async (context) => {
  const reports: ((limits: PlanLimits) => void)[] = [];
  const fake = () => ({ watchLimits(listener: (limits: PlanLimits) => void) { reports.push(listener); }, async run() {}, close() {} });
  let pushes = 0;
  const sessions = new AgentSessions(fake, (snapshot) => { pushes++; agentSnapshotSchema.parse(snapshot); }, { claude: fake, codex: fake });
  context.after(() => sessions.stopAll());
  const first = sessions.create('claude', [tmpdir()]);
  sessions.create('claude', [tmpdir()]);
  sessions.create('codex', [tmpdir()]);
  reports[0]!({ session: { used: 20 }, week: { used: 5 } });
  reports[1]!({ session: { used: 30 } });
  reports[2]!({ week: { used: 9 } });
  assert.deepEqual(sessions.snapshot().limits, { claude: { session: { used: 30 }, week: { used: 5 } }, codex: { week: { used: 9 } } });
  const before = pushes;
  reports[0]!({ session: { used: 30 } });
  assert.equal(pushes, before);
  // An API key has none.
  reports[0]!({ session: undefined, week: undefined });
  assert.deepEqual(sessions.snapshot().limits?.claude, { session: undefined, week: undefined });
  assert.ok(!('limits' in storedThread(sessions.snapshot().sessions.find(({ id }) => id === first)!)));
});

const pixel = { kind: 'image', name: 'shot.png', mimeType: 'image/png', data: 'aGVsbG8=' } as const;
const notes = { kind: 'text', name: 'my notes.md', text: '# Notes' } as const;

test('attachments go to an ACP agent in the blocks it accepts', { timeout: 15_000 }, async (context) => {
  const send = async (attachments: AgentAttachment[], args: string[] = []) => {
    const thread = fixtureThread(context, {}, args);
    let text = '';
    await thread.run({ prompt: 'Look', scenario: 'reply', attachments }, {
      signal: new AbortController().signal, emitText: (chunk) => { text += chunk; }, requestApproval: async () => 'denied',
    });
    return JSON.parse(text.slice(text.indexOf('Blocks: ') + 8)) as unknown;
  };
  assert.deepEqual(await send([notes], ['plain']), [
    { type: 'text', text: 'Look' }, { type: 'text', text: 'Attached file my notes.md:\n\n# Notes' },
  ]);
  assert.deepEqual(await send([pixel, notes]), [
    { type: 'text', text: 'Look' },
    { type: 'image', mimeType: 'image/png', data: 'aGVsbG8=' },
    { type: 'resource', uri: 'attachment:///my%20notes.md', text: '# Notes' },
  ]);
  await assert.rejects(send([pixel], ['plain']), /does not take images/);
});

test('a thread keeps what was attached, not the files', async (context) => {
  const inputs: { prompt: string; attachments?: AgentAttachment[] }[] = [];
  const fake = () => ({ async run(input: { prompt: string; attachments?: AgentAttachment[] }) { inputs.push(input); }, close() {} });
  const sessions = new AgentSessions(fake, (snapshot) => { agentSnapshotSchema.parse(snapshot); }, { claude: fake });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create('claude', [tmpdir()]);
  const thumbnail = 'data:image/jpeg;base64,aGVsbG8=';
  sessions.send({ sessionId, prompt: '', scenario: 'reply', attachments: [{ ...pixel, thumbnail }, notes] });
  const session = () => sessions.snapshot().sessions[0]!;
  assert.equal(session().title, 'shot.png');
  assert.deepEqual(session().turns[0]!.attachments, [
    { kind: 'image', name: 'shot.png', size: 5, thumbnail }, { kind: 'text', name: 'my notes.md', size: 7 },
  ]);
  await waitFor(() => session().turns[0]!.status === 'completed');
  assert.deepEqual(inputs[0]!.attachments, [pixel, notes]);
  const [saved] = parseStoredThreads([storedThread(session())]);
  assert.deepEqual(saved!.turns[0]!.attachments, [
    { kind: 'image', name: 'shot.png', size: 5 }, { kind: 'text', name: 'my notes.md', size: 7 },
  ]);
  assert.match(promptWithTranscript(saved!.turns, 'Again'), /\[Attached: shot\.png, my notes\.md\]/);
  const mock = sessions.create();
  assert.throws(() => sessions.send({ sessionId: mock, prompt: 'No', scenario: 'reply', attachments: [notes] }), { code: 'INVALID_INPUT' });
});

test('a saved thread keeps its tool call bodies and subagent log, and nothing it saved is still running', () => {
  const id = randomUUID();
  const call = { id: 'c1', title: 'Run ls', status: 'in_progress' as const, input: '{"cmd":"ls"}', output: 'a.txt', terminalOutput: 'a.txt\n', responseOffset: 0, precedingPages: 0 };
  const work = [
    { id: randomUUID(), kind: 'subagent' as const, name: 'Explorer', status: 'running' as const, canStop: true, task: 'Look', output: 'Found it' },
    { id: randomUUID(), kind: 'subagent' as const, name: 'Done', status: 'completed' as const, canStop: false, output: 'ok' },
  ];
  const session = { id, title: 'T', provider: 'mock' as const, work,
    turns: [{ id: randomUUID(), prompt: 'p', response: 'r', status: 'completed' as const, toolCalls: [call] }] };
  const [saved] = parseStoredThreads([storedThread(session as never)]);
  assert.equal(saved!.turns[0]!.toolCalls![0]!.output, 'a.txt');
  assert.equal(saved!.turns[0]!.toolCalls![0]!.status, 'unconfirmed');
  assert.deepEqual(saved!.work!.map(({ status, canStop }) => [status, canStop]), [['disconnected', false], ['completed', false]]);
  assert.equal(saved!.work![0]!.output, 'Found it');
});

test('a fresh agent session starts without the old reading', async (context) => {
  const fake = () => ({ async run() {}, close() {} });
  const sessions = new AgentSessions(fake, () => {}, { claude: fake });
  context.after(() => sessions.stopAll());
  const id = randomUUID();
  sessions.restore([{ id, title: 'Old', provider: 'claude', historyOnly: true, usage: { used: 10, size: 100 },
    turns: [{ id: randomUUID(), prompt: 'Hi', response: 'Hello', status: 'completed' }] }]);
  const usage = () => sessions.snapshot().sessions.find((session) => session.id === id)!.usage;
  assert.deepEqual(usage(), { used: 10, size: 100 });
  await sessions.continueFromTranscript({ sessionId: id, prompt: 'Again', scenario: 'reply' }, async () => [tmpdir()]);
  assert.equal(usage(), undefined);
});

test('a form that cannot be shown in full, or names a choice twice, is not turned into questions', () => {
  const form = (values: string[]) => questionsFromForm({ mode: 'form', sessionId: 'session', message: 'Pick',
    requestedSchema: { type: 'object', properties: { size: { type: 'string', enum: values } } } });
  assert.ok(form(['s', 'm']));
  assert.equal(form(Array.from({ length: 17 }, (_, index) => String(index))), undefined);
  assert.equal(form(['x'.repeat(257)]), undefined);
  assert.equal(form(['s', 's']), undefined);
});

test('a second card is refused while a question is open', async (context) => {
  let refused: Promise<unknown> | undefined;
  const sessions = new AgentSessions(() => ({
    async run(_, { requestAnswers, requestApproval }) {
      const first = requestAnswers!([{ key: 'name', prompt: 'Name?' }]);
      refused = Promise.all([
        assert.rejects(requestApproval('Run it'), { code: 'BUSY' }),
        assert.rejects(requestAnswers!([{ key: 'other', prompt: 'Other?' }]), { code: 'BUSY' }),
      ]);
      await first;
    },
    close() {},
  }), () => {});
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  sessions.send({ sessionId, prompt: 'Ask', scenario: 'reply' });
  await waitFor(() => Boolean(sessions.snapshot().sessions[0]?.turns[0]?.questions));
  await refused;
  const turn = sessions.snapshot().sessions[0]!.turns[0]!;
  assert.equal(turn.questions?.length, 1);
  const target = { sessionId, turnId: turn.id, questionId: turn.questions![0]!.id };
  sessions.stop({ sessionId, turnId: turn.id });
  assert.throws(() => sessions.answerQuestion({ ...target, answers: null }), { code: 'NOT_FOUND' });
});

test('a question waits for its answer, checks it, and is saved with the thread', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const questions: AgentQuestion[] = [{ key: 'size', prompt: 'Which size?', required: true, options: [{ value: 's', label: 'Small' }] }];
  let settled: (value: unknown) => void = () => {};
  let outcome = new Promise((resolve) => { settled = resolve; });
  const sessions = new AgentSessions(() => ({
    async run(_, { requestAnswers }) { settled(await requestAnswers!(questions, 'Intro')); },
    close() {},
  }), (snapshot) => { agentSnapshotSchema.parse(snapshot); });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  const ask = () => { outcome = new Promise((resolve) => { settled = resolve; });
    sessions.send({ sessionId, prompt: 'Ask', scenario: 'reply' }); };
  const turn = () => sessions.snapshot().sessions[0]!.turns.at(-1)!;
  const target = () => ({ sessionId, turnId: turn().id, questionId: turn().questions![0]!.id });
  const idle = async () => { while (turn().status === 'running') await new Promise((resolve) => setImmediate(resolve)); };

  ask();
  assert.equal(turn().questions![0]!.status, 'pending');
  assert.throws(() => sessions.answerQuestion({ ...target(), answers: [{ picks: [] }] }), { code: 'INVALID_INPUT' });
  assert.throws(() => sessions.answerQuestion({ ...target(), answers: [{ picks: ['xl'] }] }), { code: 'INVALID_INPUT' });
  // This question has nowhere to send typed text, so text does not answer it.
  assert.throws(() => sessions.answerQuestion({ ...target(), answers: [{ picks: [], text: 'medium' }] }), { code: 'INVALID_INPUT' });
  const first = target();
  sessions.answerQuestion({ ...first, answers: [{ picks: ['s'] }] });
  assert.deepEqual(await outcome, [{ picks: ['s'] }]);
  assert.throws(() => sessions.answerQuestion({ ...first, answers: null }), { code: 'NOT_FOUND' });
  await idle();
  assert.deepEqual(storedThread(sessions.snapshot().sessions[0]!).turns[0]!.questions, turn().questions);
  assert.equal(turn().questions![0]!.status, 'answered');

  ask();
  sessions.answerQuestion({ ...target(), answers: null });
  assert.equal(await outcome, 'skipped');
  await idle();

  ask();
  context.mock.timers.tick(600_000);
  assert.equal(await outcome, 'cancelled');
  assert.equal(turn().questions![0]!.status, 'expired');
  await idle();

  ask();
  sessions.stop({ sessionId, turnId: turn().id });
  assert.equal(await outcome, 'cancelled');
  assert.equal(turn().questions![0]!.status, 'cancelled');
});

test('Grok ACP retires a child that ignores cancellation', { timeout: 10_000 }, async (context) => {
  const workspace = process.cwd();
  const adapter = acpThread({ provider: 'grok', authMethods: grokAcp.authMethods, workspace, launch: () => spawn(process.execPath, [path.join(workspace, 'test/fixtures/grok-acp.mjs')], {
    cwd: workspace, stdio: ['pipe', 'pipe', 'ignore'],
  }) });
  context.after(() => adapter.close());
  const controller = new AbortController();
  const input = { prompt: 'ignore stop', scenario: 'reply' } as const;
  const turn = adapter.run(input, {
    signal: controller.signal,
    emitText: () => controller.abort(),
    requestApproval: async () => 'denied',
  });
  await assert.rejects(turn, { code: 'HOST_EXITED' });
  await assert.rejects(adapter.run(input, {
    signal: new AbortController().signal,
    emitText: () => {},
    requestApproval: async () => 'denied',
  }), { code: 'HOST_EXITED' });
});

test('a trusted command uses its own Keychain scope through the worker and broker', { timeout: 10_000 }, async (context) => {
  const tokens = new Map<string, string>();
  const endpoint = 'https://fixture.example.invalid/identity';
  const token = 'fixture-test-token';
  const other = 'example.hello.other';
  let requests = 0;
  let mode: 'normal' | 'reflect' | 'oversized' | 'wait' = 'normal';
  let inFlight: AbortSignal | undefined;
  const broker = new CredentialBroker({
    async read(account) { return tokens.get(account) ?? null; },
    async save(account, secret) { tokens.set(account, secret); },
    async remove(account) { tokens.delete(account); },
  }, async (url, init) => {
    assert.equal(url, endpoint);
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.credentials, 'omit');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + token);
    requests++;
    if (mode === 'wait') {
      inFlight = init?.signal ?? undefined;
      await setTimeout(5_000, undefined, { signal: inFlight });
    }
    if (mode === 'reflect') return Response.json({ leaked: token });
    if (mode === 'oversized') return Response.json({ value: 'a'.repeat(17_000) });
    return Response.json({ user: 'fixture-account' });
  });
  const { manager } = harness(context, broker);
  const root = await fixture(context, `
    exports.activate = ({ commands }) => {
      commands.register('${IDs.command}', async ({ getAuthenticatedJson }) => {
        const result = await getAuthenticatedJson();
        try { await getAuthenticatedJson(); } catch (error) {
          if (error.code !== 'FORBIDDEN') throw error;
          return { message: result.user };
        }
        throw new Error('A second authenticated call must fail.');
      });
      commands.register('${other}', async ({ getAuthenticatedJson }) => {
        await getAuthenticatedJson();
        return { message: 'unexpected' };
      });
    };
  `, (manifest) => {
    manifest.credential = { endpoint, command: IDs.command };
    manifest.contributes.commands.push({ id: other, title: 'Wrong command' });
    manifest.contributes.views = [];
    manifest.contributes.tools = [];
  });

  manager.installTrusted(await discover(root));
  const scope = manager.credentialScope(IDs.extension);
  assert.equal(manager.snapshot().extensions[0]?.credentialEndpoint, endpoint);
  await assert.rejects(manager.command(IDs.command), { code: 'NOT_FOUND' });
  await assert.rejects(broker.update(scope, token + '\n'), { code: 'INVALID_INPUT' });
  await broker.update(scope, token);
  await assert.rejects(manager.command(other), { code: 'FORBIDDEN' });
  for (const change of [
    { endpoint: endpoint + '/other' }, { root: scope.root + '-copy' },
    { command: other }, { extensionId: 'different.extension' },
  ]) await assert.rejects(broker.get({ ...scope, ...change }, new AbortController().signal), { code: 'NOT_FOUND' });
  assert.equal(requests, 0);

  assert.deepEqual(await manager.command(IDs.command), { message: 'fixture-account' });
  assert.equal(requests, 1);
  assert.ok(!JSON.stringify(manager.snapshot()).includes(token));
  mode = 'reflect';
  await assert.rejects(manager.command(IDs.command), { code: 'INVALID_OUTPUT' });
  mode = 'oversized';
  await assert.rejects(manager.command(IDs.command), { code: 'INVALID_OUTPUT' });

  mode = 'wait';
  const first = manager.command(IDs.command);
  const cancelled = assert.rejects(first, { code: 'CANCELLED' });
  await waitFor(() => Boolean(inFlight));
  await broker.update(scope, null);
  await cancelled;
  assert.equal(inFlight?.aborted, true);
  await assert.rejects(manager.command(IDs.command), { code: 'NOT_FOUND' });

  await broker.update(scope, token);
  inFlight = undefined;
  const second = manager.command(IDs.command);
  const disabled = assert.rejects(second, { code: 'CANCELLED' });
  await waitFor(() => Boolean(inFlight));
  await manager.setEnabled(IDs.extension, false);
  await disabled;
  await waitFor(() => Boolean(inFlight?.aborted));
  await assert.rejects(manager.command(IDs.command), { code: 'NOT_FOUND' });
});

test('credential declarations require a fixed HTTPS endpoint and an owned command', async (context) => {
  for (const endpoint of ['http://example.invalid', 'https://a:b@example.invalid/', 'https://example.invalid/?q=1',
    'https://example.invalid/#fragment', 'https://example.invalid/a b']) {
    const root = await fixture(context, '', (manifest) => {
      manifest.credential = { command: IDs.command, endpoint };
    });
    await assert.rejects(discover(root), { code: 'INVALID_MANIFEST' });
  }
  const root = await fixture(context, '', (manifest) => {
    manifest.credential = { command: 'foreign.extension.command', endpoint: 'https://example.invalid/' };
  });
  await assert.rejects(discover(root), { code: 'INVALID_MANIFEST' });
});

test('the GitHub extension reads one PR and verifies its refs with the scoped credential broker', async (context) => {
  const tokens = new Map<string, string>();
  const token = 'fixture-github-token';
  const input = { owner: 'yokai', repo: 'fixture', number: 7 };
  const id = 'yokai.github.pull-request';
  const head = 'a'.repeat(40);
  const base = 'b'.repeat(40);
  const diff = 'diff --git a/sample.txt b/sample.txt\n--- a/sample.txt\n+++ b/sample.txt\n@@ -1 +1 @@\n-old\n+new\n';
  const calls: string[] = [];
  let behavior: 'normal' | 'changed' | 'missing' | 'oversized' = 'normal';
  const broker = new CredentialBroker({
    async read(account) { return tokens.get(account) ?? null; },
    async save(account, value) { tokens.set(account, value); },
    async remove(account) { tokens.delete(account); },
  }, async (url, request) => {
    assert.equal(url, 'https://api.github.com/repos/yokai/fixture/pulls/7');
    assert.equal(request?.method, 'GET');
    assert.equal(request?.redirect, 'error');
    assert.equal(request?.credentials, 'omit');
    const headers = new Headers(request?.headers);
    assert.equal(headers.get('authorization'), 'Bearer ' + token);
    assert.equal(headers.get('user-agent'), 'Yokai');
    const accept = headers.get('accept') ?? '';
    calls.push(accept);
    if (behavior === 'missing') return new Response(null, { status: 404 });
    if (accept === 'application/vnd.github.v3.diff') {
      return new Response(behavior === 'oversized' ? diff.repeat(2000) : diff, {
        headers: { 'Content-Type': 'application/vnd.github.v3.diff; charset=utf-8' },
      });
    }
    assert.equal(accept, 'application/vnd.github+json');
    return Response.json({
      number: 7, title: 'Update sample', head: { sha: head },
      base: { sha: behavior === 'changed' && calls.length === 3 ? 'c'.repeat(40) : base,
        repo: { full_name: 'yokai/fixture' } },
    });
  });

  const { manager } = harness(context, broker);
  manager.installTrusted(await discover(path.resolve('../../test-fixtures/github')));
  const scope = manager.credentialScope('yokai.github');
  const invoke = () => manager.tool(id, input, undefined, 'workbench');
  await assert.rejects(invoke(), { code: 'NOT_FOUND', message: /Set a token/ });
  await broker.update(scope, token);
  assert.equal(manager.snapshot().tools[0]?.credentialRead, true);
  await assert.rejects(manager.tool(id, input), { code: 'FORBIDDEN' });
  await assert.rejects(manager.tool(id, { ...input, number: '7' }, undefined, 'workbench'), { code: 'INVALID_INPUT' });
  for (const repo of ['..', 'other/repo', '%2f', 'repo?query=1', 'repo#part']) {
    await assert.rejects(broker.get(scope, new AbortController().signal, 'json', { ...input, repo }), { code: 'INVALID_INPUT' });
  }
  assert.deepEqual(calls, []);

  assert.deepEqual(await invoke(), { repository: 'yokai/fixture', number: 7, title: 'Update sample', headSha: head, diff });
  assert.deepEqual(calls, ['application/vnd.github+json', 'application/vnd.github.v3.diff', 'application/vnd.github+json']);

  calls.length = 0;
  behavior = 'changed';
  await assert.rejects(invoke(), { code: 'BUSY', message: /pull request changed/ });
  assert.equal(calls.length, 3);
  behavior = 'missing';
  await assert.rejects(invoke(), { code: 'NOT_FOUND', message: /requested resource/ });
  behavior = 'oversized';
  await assert.rejects(invoke(), { code: 'INVALID_OUTPUT', message: /size limit/ });
});

test('the Jira extension reads one issue with a fixed field selection and formats its description', async (context) => {
  const tokens = new Map<string, string>();
  const token = 'fixture-jira-token';
  const input = { cloudId: '12345678-1234-1234-1234-123456789abc', issueKey: 'old-42' };
  const id = 'yokai.jira.issue';
  const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const adf = {
    type: 'doc', version: 1, content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Acceptance criteria' }] },
      { type: 'orderedList', attrs: { order: 2 }, content: [
        { type: 'listItem', content: [paragraph('Keep the draft'), {
          type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('After reopening')] }],
        }] },
        { type: 'listItem', content: [{ type: 'paragraph', content: [
          { type: 'text', text: 'Show status' }, { type: 'hardBreak' }, { type: 'text', text: 'Use exact wording' },
        ] }] },
      ] },
      { type: 'table', content: [{ type: 'tableRow', content: [
        { type: 'tableHeader', content: [paragraph('Area')] }, { type: 'tableCell', content: [paragraph('Draft')] },
      ] }] },
      { type: 'codeBlock', content: [{ type: 'text', text: '  example <literal>\n' }] },
    ],
  };
  let mode: 'normal' | 'missing' | 'empty' | 'invalid' | 'slow' = 'normal';
  let requests = 0;
  let active: AbortSignal | null | undefined;
  const broker = new CredentialBroker({
    async read(account) { return tokens.get(account) ?? null; },
    async save(account, value) { tokens.set(account, value); },
    async remove(account) { tokens.delete(account); },
  }, async (url, request) => {
    assert.equal(url, `https://api.atlassian.com/ex/jira/${input.cloudId}/rest/api/3/issue/old-42?fields=summary,status,description&updateHistory=false`);
    assert.equal(request?.method, 'GET');
    assert.equal(request?.redirect, 'error');
    const headers = new Headers(request?.headers);
    assert.equal(headers.get('authorization'), 'Bearer ' + token);
    assert.equal(headers.get('accept'), 'application/json');
    requests++;
    if (mode === 'missing') return new Response(null, { status: 404 });
    if (mode === 'slow') {
      active = request?.signal;
      await setTimeout(9_000, undefined, { signal: active ?? undefined });
    }
    return Response.json({
      key: 'NEW-42', fields: {
        summary: 'Keep the draft on restart', status: { name: 'In Progress' },
        description: mode === 'empty' ? null : mode === 'invalid' ? { ...adf, version: 2 } : adf,
      },
    });
  });
  const { manager } = harness(context, broker);
  manager.installTrusted(await discover(path.resolve('../../test-fixtures/jira')));
  const scope = manager.credentialScope('yokai.jira');
  await broker.update(scope, token);
  const invoke = (signal?: AbortSignal) => manager.tool(id, input, signal, 'workbench');

  await assert.rejects(manager.tool(id, input), { code: 'FORBIDDEN' });
  await assert.rejects(manager.tool(id, { ...input, fields: 'assignee' }, undefined, 'workbench'), { code: 'INVALID_INPUT' });
  await assert.rejects(broker.get(scope, new AbortController().signal, 'json', { ...input, issueKey: 'old-42?fields=*all' }),
    { code: 'INVALID_INPUT' });
  await assert.rejects(broker.get(scope, new AbortController().signal, 'text', input), { code: 'FORBIDDEN' });
  await assert.rejects(broker.get({ ...scope, endpoint: scope.endpoint.replace('description', 'assignee') },
    new AbortController().signal, 'json', input), { code: 'NOT_FOUND' });
  assert.equal(requests, 0);

  const issue = await invoke();
  assert.deepEqual(issue, {
    key: 'NEW-42', summary: 'Keep the draft on restart', status: 'In Progress',
    description: 'Acceptance criteria\n\n2. Keep the draft\n   - After reopening\n3. Show status\n   Use exact wording\n\n' +
      'Area | Draft\n\n  example <literal>\n',
  });
  assert.equal(requests, 1);
  mode = 'empty';
  assert.deepEqual(await invoke(), {
    key: 'NEW-42', summary: 'Keep the draft on restart', status: 'In Progress', description: '',
  });
  mode = 'invalid';
  await assert.rejects(invoke(), { code: 'INVALID_OUTPUT', message: /invalid issue description/ });
  mode = 'missing';
  await assert.rejects(invoke(), { code: 'NOT_FOUND' });

  mode = 'slow';
  const controller = new AbortController();
  const cancelled = assert.rejects(invoke(controller.signal), { code: 'CANCELLED' });
  await waitFor(() => Boolean(active));
  controller.abort();
  await cancelled;
  await waitFor(() => Boolean(active?.aborted));
});

test('credential templates reject authority, partial-segment, and query placeholders', async (context) => {
  for (const endpoint of ['https://{owner}.example.invalid/repos/{repo}',
    'https://example.invalid/repos/item-{repo}', 'https://example.invalid/repos/{repo}?x={field}',
    'https://example.invalid/repos/{repo}?x=a%26b', 'https://example.invalid/repos/{repo}?x=a?y=b',
    'https://example.invalid/repos/../{repo}']) {
    const root = await fixture(context, '', (manifest) => {
      manifest.contributes.tools[0]!.sideEffects = 'read';
      manifest.credential = { tool: IDs.tool, endpoint, accept: { json: 'application/json', text: 'text/plain' } };
    });
    await assert.rejects(discover(root), { code: 'INVALID_MANIFEST' });
  }
});

test('discovery rejects incompatible versions and non-namespaced or duplicate IDs', async (context) => {
  const old = await fixture(context);
  const file = path.join(old, 'yokai.json');
  const manifest = JSON.parse(await readFile(file, 'utf8')) as ExtensionManifest;
  await writeFile(file, JSON.stringify({ ...manifest, sdkVersion: 99 }));
  await assert.rejects(discover(old), { code: 'INVALID_MANIFEST' });

  const duplicate = await fixture(context, '', (manifest) => {
    manifest.contributes.views[0]!.id = IDs.command;
  });
  await assert.rejects(discover(duplicate), { code: 'INVALID_MANIFEST' });
  const foreign = await fixture(context, '', (manifest) => {
    manifest.contributes.commands[0]!.id = 'foreign.extension.command';
  });
  await assert.rejects(discover(foreign), { code: 'INVALID_MANIFEST' });
});

test('discovery rejects traversal and entry symlinks outside the selected folder', async (context) => {
  const traversal = await fixture(context, '', (manifest) => { manifest.main = '../extension.cjs'; });
  await assert.rejects(discover(traversal), { code: 'INVALID_MANIFEST' });
  const outside = await fixture(context);
  const linked = await fixture(context);
  await rm(path.join(linked, 'extension.cjs'));
  await symlink(path.join(outside, 'extension.cjs'), path.join(linked, 'extension.cjs'));
  await assert.rejects(discover(linked), { code: 'INVALID_MANIFEST' });
});

test('discovery and trust are lazy, and duplicate extension IDs are rejected', async (context) => {
  const { manager, children } = harness(context);
  const candidate = await discover(sampleFolder);
  assert.deepEqual(manager.snapshot().commands, []);
  manager.installTrusted(candidate);
  assert.equal(manager.snapshot().views[0]?.id, IDs.view);
  assert.equal(children.length, 0);
  assert.throws(() => manager.installTrusted(candidate), { code: 'DUPLICATE_ID' });
});

test('sample view, command and echo share one worker and validate tool input', async (context) => {
  const { manager, children } = harness(context);
  manager.installTrusted(await discover(sampleFolder));
  const [view, echo] = await Promise.all([manager.view(IDs.view), manager.tool(IDs.tool, { text: 'hello' })]);
  assert.deepEqual(echo, { echo: 'hello' });
  assert.deepEqual(view.blocks[0], { type: 'text', text: 'Greetings sent: 0' });
  assert.equal(children.length, 1);
  assert.notEqual(children[0]?.pid, process.pid);
  assert.deepEqual(await manager.command(IDs.command), { message: 'Hello from Yokai! Greeting 1.' });
  assert.deepEqual((await manager.view(IDs.view)).blocks[0], { type: 'text', text: 'Greetings sent: 1' });
  await assert.rejects(manager.tool(IDs.tool, { text: 1 }), { code: 'INVALID_INPUT' });
  await assert.rejects(manager.tool(IDs.tool, { text: 'hello', extra: true }), { code: 'INVALID_INPUT' });
  assert.match(manager.snapshot().extensions[0]?.logs[0] ?? '', /activated/);
});

test('tool output is schema-checked and undeclared view actions are rejected', async (context) => {
  const { manager } = harness(context);
  const folder = await fixture(context, `
    exports.activate = ({commands, tools, views}) => {
      commands.register('${IDs.command}', () => ({message: 'ready'}));
      tools.register('${IDs.tool}', () => ({echo: false}));
      views.register('${IDs.view}', () => ({blocks: [{type: 'command', commandId: 'other.extension.run', label: 'Run'}]}));
    };
  `);
  manager.installTrusted(await discover(folder));
  await assert.rejects(manager.tool(IDs.tool, { text: 'hello' }), { code: 'INVALID_OUTPUT' });
  await assert.rejects(manager.view(IDs.view), { code: 'INVALID_OUTPUT' });
  assert.equal(manager.snapshot().extensions[0]?.status, 'active');
});

test('unsupported asynchronous schemas fail activation before module execution', async (context) => {
  const { manager } = harness(context);
  const folder = await fixture(context, "throw new Error('Extension must not execute')", (manifest) => {
    manifest.contributes.tools[0]!.inputSchema = { $async: true, type: 'object' };
  });
  manager.installTrusted(await discover(folder));
  await assert.rejects(manager.tool(IDs.tool, {}), { code: 'INVALID_MANIFEST' });
  assert.equal(manager.snapshot().extensions[0]?.status, 'failed');
  assert.deepEqual(manager.snapshot().tools, []);
});

test('disabling during entry verification prevents activation', async (context) => {
  const { manager, children } = harness(context);
  manager.installTrusted(await discover(sampleFolder));
  const command = assert.rejects(manager.command(IDs.command), { code: 'CANCELLED' });
  const disable = manager.setEnabled(IDs.extension, false);
  await Promise.all([command, disable]);
  assert.equal(children.length, 0);
  assert.equal(manager.snapshot().extensions[0]?.status, 'disabled');
});

test('disable withdraws contributions immediately, cancels work, and deactivates and disposes', async (context) => {
  const { manager } = harness(context);
  const folder = await fixture(context, `
    let log;
    exports.activate = (ctx) => {
      log = ctx.log;
      ctx.commands.register('${IDs.command}', ({signal}) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {once: true});
        log('started');
      }));
      ctx.subscriptions.push({dispose: () => log('disposed')});
    };
    exports.deactivate = () => log('deactivated');
  `, (manifest) => { manifest.contributes.views = []; manifest.contributes.tools = []; });
  manager.installTrusted(await discover(folder));
  const inFlight = assert.rejects(manager.command(IDs.command), { code: 'CANCELLED' });
  await waitFor(() => manager.snapshot().extensions[0]?.logs.includes('started') === true);
  const stopping = manager.setEnabled(IDs.extension, false);
  assert.deepEqual(manager.snapshot().commands, []);
  await assert.rejects(manager.command(IDs.command), { code: 'NOT_FOUND' });
  await Promise.all([inFlight, stopping]);
  assert.deepEqual(manager.snapshot().extensions[0]?.logs, ['started', 'deactivated', 'disposed']);
  assert.equal(manager.snapshot().extensions[0]?.status, 'disabled');
  await manager.setEnabled(IDs.extension, true);
  assert.equal(manager.snapshot().commands[0]?.id, IDs.command);
});

test('an invocation can be cancelled without disabling the host', async (context) => {
  const { manager } = harness(context);
  const folder = await fixture(context, `
    exports.activate = ({commands, log}) => {
      commands.register('${IDs.command}', ({signal}) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => { log('aborted'); reject(signal.reason); }, {once: true});
        log('started');
      }));
    };
  `, (manifest) => { manifest.contributes.views = []; manifest.contributes.tools = []; });
  manager.installTrusted(await discover(folder));
  const controller = new AbortController();
  const result = assert.rejects(manager.command(IDs.command, controller.signal), { code: 'CANCELLED' });
  await waitFor(() => manager.snapshot().extensions[0]?.logs.includes('started') === true);
  controller.abort();
  await result;
  await waitFor(() => manager.snapshot().extensions[0]?.logs.includes('aborted') === true);
  assert.equal(manager.snapshot().extensions[0]?.status, 'active');
});

test('a worker crash removes all its contributions and can be recovered by enabling it', async (context) => {
  const { manager, children } = harness(context);
  manager.installTrusted(await discover(sampleFolder));
  await manager.command(IDs.command);
  assert.ok(children[0]?.kill());
  await waitFor(() => manager.snapshot().extensions[0]?.status === 'failed');
  const snapshot = manager.snapshot();
  assert.deepEqual([snapshot.commands, snapshot.views, snapshot.tools], [[], [], []]);
  assert.equal(snapshot.extensions[0]?.error?.code, 'HOST_EXITED');
  await assert.rejects(manager.command(IDs.command), { code: 'NOT_FOUND' });
  await manager.setEnabled(IDs.extension, true);
  assert.deepEqual(await manager.command(IDs.command), { message: 'Hello from Yokai! Greeting 1.' });
  assert.equal(children.length, 2);
});

test('malformed RPC and stalled workers are retired and reject pending operations', async () => {
  for (const expected of ['PROTOCOL', 'TIMEOUT']) {
    let receive: (value: unknown) => void = () => {};
    let killed = false;
    let failure: string | undefined;
    const host = new Supervisor({
      send: () => {},
      kill: () => { killed = true; },
      onExit: () => {},
      onMessage: (callback) => { receive = callback; },
    }, (error) => { failure = error.code; }, () => {});
    const command = assert.rejects(host.call({ op: 'command', contribution: IDs.command }, undefined, 25), { code: expected });
    if (expected === 'PROTOCOL') receive({ v: 99, id: 1, kind: 'result', value: null });
    await command;
    assert.equal(failure, expected);
    assert.equal(killed, true);
  }
});

function replyingThread(reply = 'Credential rotation verified') {
  return { run: async (_input: unknown, turn: { emitText(chunk: string): void }) => turn.emitText(reply), close: async () => {} };
}

test('deleting a thread removes it from memory, search and disk', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-delete-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const database = await openWorkbenchDatabase(context, directory);
  const history = new AgentHistory(database, () => {});
  history.load();
  const agents: AgentSessions = new AgentSessions(() => replyingThread(), () => history.checkpoint(agents.savedSessions()));
  const ids = Array.from({ length: 20 }, () => agents.create());
  const [first] = ids;
  assert.ok(first);
  agents.send({ sessionId: first, prompt: 'Check permissions', scenario: 'reply' });
  await setTimeout(10);
  history.flush();
  assert.equal(database.searchConversations('rotation')[0]?.id, first);

  await agents.delete(first, () => history.remove(first));
  history.flush();

  assert.deepEqual(agents.snapshot().sessions.map(({ id }) => id), ids.slice(1));
  assert.deepEqual(database.searchConversations('rotation'), []);
  const reopened = await openWorkbenchDatabase(context, directory);
  assert.deepEqual(reopened.loadThreads().map(({ id }) => id), ids.slice(1));
});

test('deleting many threads publishes once and keeps those after a failed disk delete', async () => {
  let published = 0;
  const agents = new AgentSessions(() => replyingThread(), () => { published++; });
  const ids = Array.from({ length: 4 }, () => agents.create());
  published = 0;
  await assert.rejects(agents.deleteMany(ids, (id) => { if (id === ids[2]) throw new Error('disk full'); }), /disk full/);
  assert.equal(published, 1);
  assert.deepEqual(agents.snapshot().sessions.map(({ id }) => id), ids.slice(2));
});

test('only a changed thread is saved again, and a failed save is retried', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-changed-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const database = await openWorkbenchDatabase(context, directory);
  const agents = new AgentSessions(() => replyingThread(), () => {});
  const first = agents.create();
  const second = agents.create();
  const before = agents.savedSessions();
  database.saveThreads(before);
  agents.organize({ sessionId: second, title: 'Renamed' });
  const after = agents.savedSessions();
  assert.equal(after[0], before[0]);
  assert.notEqual(after[1], before[1]);

  // A thread removed behind the database's back shows whether it is written again.
  database.deleteThread(first);
  database.deleteThread(second);
  database.saveThreads(after);
  assert.deepEqual(database.loadThreads().map(({ id }) => id), [second]);

  agents.organize({ sessionId: first, title: 'Not yet saved' });
  const pending = agents.savedSessions();
  database.close();
  assert.throws(() => database.saveThreads(pending));
  await database.initialize();
  database.saveThreads(pending);
  assert.deepEqual(database.loadThreads().map(({ title }) => title).sort(), ['Not yet saved', 'Renamed']);
});

test('an update carries only the changed threads and rebuilds the snapshot', async () => {
  const agents = new AgentSessions(() => replyingThread(), () => {});
  const [first, second, third] = Array.from({ length: 3 }, () => agents.create());
  assert.ok(first && second && third);
  const before = agents.snapshot();
  agents.organize({ sessionId: second, title: 'Renamed' });
  await agents.delete(third, () => {});
  const fourth = agents.create();
  const update = diffAgentSnapshot(before, agents.snapshot());
  assert.deepEqual(update.changed.map(({ session }) => session.id), [second, fourth]);
  assert.deepEqual(update.removed, [third]);
  const applied = applyAgentUpdate(before, update);
  assert.deepEqual(applied, agents.snapshot());
  assert.equal(applied?.sessions[0], before.sessions[0]);
  assert.equal(applyAgentUpdate(agents.snapshot(), update), undefined);
});

test('a known thread sends only its changed turns, and the feed batches them', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const turn = (response: string) => ({ id: randomUUID(), prompt: 'Hello', response, status: 'completed' as const });
  const [first, second] = [turn('One'), turn('Two')];
  const session = { id: randomUUID(), title: 'Thread', provider: 'mock' as const, turns: [first, second] };
  const snapshot = (revision: number, turns: AgentTurn[]) => agentSnapshotSchema.parse({
    revision, grokAvailable: false, codexAvailable: false, claudeAvailable: false, cursorAvailable: false,
    sessions: [{ ...session, turns }],
  });
  const updates: AgentUpdate[] = [];
  const feed = createAgentFeed((update) => updates.push(update), 50);

  const start = snapshot(1, [first, second]);
  feed.push(start);
  feed.flush();
  let held = applyAgentUpdate({ ...start, revision: 0, sessions: [] }, updates[0]!)!;
  assert.deepEqual(held, start);

  // Parsing made copies, so build on the parsed turns as sessions do.
  const [kept, streaming] = start.sessions[0]!.turns as [AgentTurn, AgentTurn];
  const change = (revision: number, turns: AgentTurn[]) => ({ ...start, revision, sessions: [{ ...start.sessions[0]!, turns }] });
  feed.push(change(2, [kept, { ...streaming, response: 'Two more' }]));
  const added = turn('Three');
  const latest = change(3, [kept, { ...streaming, response: 'Two more words' }, added]);
  feed.push(latest);
  assert.equal(updates.length, 1);
  context.mock.timers.tick(50);
  assert.equal(updates.length, 2);
  assert.deepEqual(updates[1]!.changed[0]!.session.turns.map(({ id }) => id), [streaming.id, added.id]);
  const applied = applyAgentUpdate(held, agentUpdateSchema.parse(updates[1]))!;
  assert.deepEqual(applied, latest);
  assert.equal(applied.sessions[0]!.turns[0], held.sessions[0]!.turns[0]);
  // A window that lacks a turn the update relies on asks for everything.
  held = { ...held, sessions: [{ ...held.sessions[0]!, turns: [] }] };
  assert.equal(applyAgentUpdate(held, updates[1]!), undefined);
  feed.flush();
  assert.equal(updates.length, 2);
});

test('idle agent sessions past the limit are closed and reconnect on demand', async (context) => {
  let created = 0;
  const closed: string[] = [];
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {
    grok: () => {
      const remote = `remote-${++created}`;
      return { ...replyingThread(), resume: async () => {}, resumableSession: () => remote, close: async () => { closed.push(remote); } };
    },
  }, {}, () => ({ ...defaultPreferences, threadTitles: 'prompt' }));
  context.after(() => sessions.stopAll());
  const ids: string[] = [];
  for (let index = 0; index < liveThreadLimit + 2; index++) {
    const sessionId = sessions.create('grok', [tmpdir()]);
    ids.push(sessionId);
    sessions.send({ sessionId, prompt: 'Hello', scenario: 'reply' });
    await waitFor(() => sessions.snapshot().sessions[index]?.turns[0]?.status === 'completed');
  }
  await waitFor(() => closed.length === 2);
  assert.deepEqual(closed, ['remote-1', 'remote-2']);
  assert.deepEqual(sessions.snapshot().sessions.filter(({ historyOnly }) => historyOnly).map(({ id }) => id), ids.slice(0, 2));
  assert.equal(sessions.snapshot().sessions[0]?.canResume, true);
  await sessions.resume(ids[0]!, async () => {});
  assert.equal(sessions.snapshot().sessions[0]?.historyOnly, undefined);
  await waitFor(() => closed.length === 3);
  assert.equal(closed[2], 'remote-3');
});

test('reading tools again closes idle agent sessions now and a busy one when its turn ends', async (context) => {
  let created = 0;
  let finish = () => {};
  const closed: string[] = [];
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {
    grok: () => {
      const remote = `remote-${++created}`;
      const thread = replyingThread();
      return { ...thread, resume: async () => {}, resumableSession: () => remote, close: async () => { closed.push(remote); },
        run: remote === 'remote-2' ? async (...args: Parameters<typeof thread.run>) => {
          await new Promise<void>((resolve) => { finish = resolve; });
          return thread.run(...args);
        } : thread.run };
    },
  }, {}, () => ({ ...defaultPreferences, threadTitles: 'prompt' }));
  context.after(() => sessions.stopAll());
  const idle = sessions.create('grok', [tmpdir()]);
  sessions.send({ sessionId: idle, prompt: 'Hello', scenario: 'reply' });
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[0]?.status === 'completed');
  const busy = sessions.create('grok', [tmpdir()]);
  sessions.send({ sessionId: busy, prompt: 'Hello', scenario: 'reply' });
  sessions.reloadTools();
  await waitFor(() => closed.length === 1);
  assert.deepEqual(closed, ['remote-1']);
  assert.equal(sessions.snapshot().sessions.find(({ id }) => id === idle)?.canResume, true);
  finish();
  await waitFor(() => closed.length === 2);
  assert.equal(sessions.snapshot().sessions.find(({ id }) => id === busy)?.historyOnly, true);
});

test('a thread with a running response or a failed disk delete is kept', async () => {
  let finish = () => {};
  const agents = new AgentSessions(() => ({
    run: () => new Promise<void>((resolve) => { finish = resolve; }), close: async () => {},
  }), () => {});
  const sessionId = agents.create();
  await assert.rejects(agents.delete(randomUUID(), () => assert.fail('Unexpected disk delete')), { code: 'NOT_FOUND' });
  agents.send({ sessionId, prompt: 'Keep working', scenario: 'reply' });
  await assert.rejects(agents.delete(sessionId, () => assert.fail('Unexpected disk delete')), { code: 'BUSY' });
  finish();
  await setTimeout(10);
  await assert.rejects(agents.delete(sessionId, () => { throw new Error('disk full'); }), /disk full/);
  assert.equal(agents.snapshot().sessions[0]?.id, sessionId);
});

test('deleting a thread while it switches agents starts no new agent process', async () => {
  let created = 0;
  const agents = new AgentSessions(() => replyingThread(), () => {}, {
    codex: () => { created++; return replyingThread(); },
  });
  const sessionId = agents.create();
  let choose: (setup: { roots: string[] }) => void = () => {};
  const switching = agents.switchAgent({ sessionId, provider: 'codex' }, () => new Promise((resolve) => { choose = resolve; }));
  await agents.delete(sessionId, () => {});
  choose({ roots: [tmpdir()] });
  await assert.rejects(switching, { code: 'CANCELLED' });
  assert.equal(created, 0);
});

test('deleting a thread while it reconnects closes the agent and leaves it deleted', async () => {
  let closed = 0;
  let connect = () => {};
  const agents = new AgentSessions(() => replyingThread(), () => {}, {
    codex: () => ({
      ...replyingThread(), close: async () => { closed++; },
      resume: () => new Promise<void>((resolve) => { connect = resolve; }),
    }),
  });
  const sessionId = randomUUID();
  agents.restore([{ id: sessionId, title: 'Saved', provider: 'codex', historyOnly: true, turns: [],
    resume: { sessionId: 'remote', roots: [tmpdir()] } }]);
  const reconnecting = agents.resume(sessionId, async () => {});
  await setTimeout(10);
  await agents.delete(sessionId, () => {});
  connect();
  await assert.rejects(reconnecting, { code: 'CANCELLED' });
  assert.ok(closed >= 1);
  assert.deepEqual(agents.snapshot().sessions, []);
});

test('reasoning is kept in order between tool calls, bounded, and kept in saved history', async (context) => {
  const sessions = new AgentSessions(() => ({
    async run(_, { emitThought, emitTool }) {
      emitThought?.('Look at ');
      emitThought?.('the test.');
      emitTool?.({ id: 'read', title: 'Read test', status: 'in_progress' });
      emitThought?.('It shares a file.');
      emitTool?.({ id: 'read', status: 'completed' });
      emitThought?.(' So isolate it.');
      emitTool?.({ id: 'edit', title: 'Edit test', status: 'completed' });
      emitThought?.('x'.repeat(agentActivityLimits.thought));
    },
    close() {},
  }), (snapshot) => { agentSnapshotSchema.parse(snapshot); });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  sessions.send({ sessionId, prompt: 'Fix it', scenario: 'reply' });
  await waitFor(() => sessions.snapshot().sessions[0]?.turns[0]?.status === 'completed');
  const thoughts = sessions.snapshot().sessions[0]!.turns[0]!.thoughts!;
  assert.deepEqual(thoughts.slice(0, 2).map(({ text, after }) => [text, after]), [
    ['Look at the test.', undefined], ['It shares a file. So isolate it.', 'read'],
  ]);
  assert.equal(thoughts[2]?.after, 'edit');
  // Reasoning between two calls keeps them from folding into one group.
  assert.equal(sessions.snapshot().sessions[0]!.turns[0]!.toolCalls![1]!.startsGroup, true);
  assert.equal(thoughts[2]?.text.length, agentActivityLimits.thought);
  assert.equal(storedThread(sessions.savedSessions()[0]!).turns[0]?.thoughts?.length, 3);
});

test('local model adapters report reasoning apart from the answer', async (context) => {
  const server = createServer((request, response) => {
    request.resume();
    if (request.url === '/api/chat') {
      response.end([
        { message: { role: 'assistant', content: '', thinking: 'Ollama thought' }, done: false },
        { message: { role: 'assistant', content: 'Answer' }, done: true, done_reason: 'stop' },
      ].map((line) => JSON.stringify(line)).join('\n'));
    } else {
      response.end([
        { choices: [{ index: 0, delta: { reasoning: 'New field. ' }, finish_reason: null }] },
        { choices: [{ index: 0, delta: { reasoning_content: 'Old field.' }, finish_reason: null }] },
        { choices: [{ index: 0, delta: { content: 'Answer' }, finish_reason: 'stop' }] },
      ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n');
    }
  }).listen(0, '127.0.0.1');
  context.after(() => { server.close(); });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  for (const [model, expected] of [[ollama('m', port), 'Ollama thought'], [lmStudio('m', port), 'New field. Old field.']] as const) {
    let thought = '';
    let text = '';
    await model.reply([{ role: 'user', text: 'Hi' }], [], {
      signal: new AbortController().signal,
      emitText: (chunk) => { text += chunk; },
      emitThought: (chunk) => { thought += chunk; },
    });
    assert.equal(thought, expected);
    assert.equal(text, 'Answer');
  }
});

test('the mock activity scenario produces reasoning, tool calls and an approval', async (context) => {
  const sessions = new AgentSessions(mockAgent, (snapshot) => { agentSnapshotSchema.parse(snapshot); });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create();
  sessions.send({ sessionId, prompt: 'Fix the test', scenario: 'activity' });
  const turn = () => sessions.snapshot().sessions[0]!.turns[0]!;
  await waitFor(() => turn().approval?.status === 'pending');
  assert.ok(turn().thoughts?.length);
  assert.deepEqual(turn().toolCalls?.map(({ kind, status }) => [kind, status]), [
    ['read', 'completed'], ['edit', 'completed'], ['execute', 'pending'],
  ]);
  sessions.answer({ sessionId, turnId: turn().id, approvalId: turn().approval!.id, approve: true });
  await waitFor(() => turn().status === 'completed');
  assert.equal(turn().toolCalls?.at(-1)?.status, 'completed');
});

test('open pane tabs come from saved tabs, or from what an older save shows', () => {
  assert.deepEqual(openPaneTabs(undefined), []);
  assert.deepEqual(openPaneTabs({}), []);
  assert.deepEqual(openPaneTabs({ tab: 'files' }), ['files']);
  assert.deepEqual(openPaneTabs({ file: { path: '/a/b.ts' } }), ['files']);
  assert.deepEqual(openPaneTabs({ tab: 'browser' }), ['browser']);
  // Saved tabs win, including none.
  assert.deepEqual(openPaneTabs({ tabs: [], tab: 'files', file: { path: '/a/b.ts' } }), []);
});

test('a closed Files tab forgets its file, unless it was the last one', () => {
  const [one, two] = [{ path: '/a/one.ts' }, { path: '/a/two.ts' }];
  const files = { files: one, 'files-2': two };
  assert.deepEqual(retainTabFiles(files, ['files', 'files-2'], ['files', 'files-2']), files);
  assert.deepEqual(retainTabFiles(files, ['files', 'files-2'], ['files-2']), { 'files-2': two });
  // With no Files tab left, the next one to open shows what the last one did.
  assert.deepEqual(retainTabFiles({ 'files-2': two }, ['browser', 'files-2'], ['browser']), { files: two });
});

test('the pane action accepts tabs and tree visibility within limits', () => {
  const { args } = actionSchemas.setWorkspaceFilesState;
  const sessionId = randomUUID();
  for (const patch of [{ tabs: [] }, { treeHidden: true }, { width: 1600 }, { tabs: ['files', 'files-2', 'files-8'] }, { tabs: ['terminal', 'terminal-4'] },
    { file: { path: '/a/b.ts' }, fileTab: 'files-2' }]) {
    assert.equal(args.safeParse({ sessionId, ...patch }).success, true, JSON.stringify(patch));
  }
  for (const patch of [{ tabs: ['files', 'files'] }, { tabs: ['shell'] }, { width: 1601 }, { tabs: ['terminal-5'] }, { tabs: ['files-9'] },
    { file: { path: '/a/b.ts' }, fileTab: 'browser' }]) {
    assert.equal(args.safeParse({ sessionId, ...patch }).success, false, JSON.stringify(patch));
  }
});

async function repository(context: TestContext) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-changes-')));
  context.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
  git('init', '--quiet');
  return { root, git, write: (name: string, content: string | Buffer) => writeFile(path.join(root, name), content) };
}

const signal = new AbortController().signal;
const summary = ({ files }: Awaited<ReturnType<typeof readWorkspaceChanges>>, root: string) =>
  files.map(({ path: file, ...rest }) => ({ name: path.relative(root, file), ...rest }));

test('uncommitted changes list what differs from the last commit', async (context) => {
  const { root, git, write } = await repository(context);
  await mkdir(path.join(root, 'src'));
  await Promise.all([write('src/edit.ts', 'one\ntwo\n'), write('gone.txt', 'bye\n'), write('same.txt', 'same\n'),
    write('staged.txt', 'before\n'), write('.gitignore', 'ignored.txt\n')]);
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  await Promise.all([write('src/edit.ts', 'one\nthree\n'), rm(path.join(root, 'gone.txt')), write('new.txt', 'hello\r\n'),
    write('staged.txt', 'after\n'), write('ignored.txt', 'no\n'), write('blob.bin', Buffer.from([0, 0xff])),
    write('big.txt', 'x'.repeat(300 * 1024)), symlink('/etc/hosts', path.join(root, 'link'))]);
  git('add', 'staged.txt');
  // Rewritten with what it already held: Git sees a new time stamp, not a change.
  await write('same.txt', 'same\n');

  const changes = await readWorkspaceChanges([root], signal);
  assert.equal(changes.repository, true);
  assert.equal(changes.limited, false);
  assert.deepEqual(summary(changes, root), [
    { name: 'big.txt', status: 'A', untracked: true, skipped: 'large' },
    { name: 'blob.bin', status: 'A', untracked: true, skipped: 'binary' },
    { name: 'gone.txt', status: 'D', before: 'bye\n' },
    { name: 'link', status: 'A', untracked: true, skipped: 'unreadable' },
    { name: 'new.txt', status: 'A', untracked: true, after: 'hello\n' },
    { name: path.join('src', 'edit.ts'), status: 'M', before: 'one\ntwo\n', after: 'one\nthree\n' },
    { name: 'staged.txt', status: 'M', before: 'before\n', after: 'after\n' },
  ]);
});

test('uncommitted changes cover only the folder asked for, and say when it is not a repository', async (context) => {
  const { root, git, write } = await repository(context);
  await mkdir(path.join(root, 'inner'));
  await Promise.all([write('outside.txt', 'a\n'), write('inner/in.txt', 'b\n')]);
  // Before the first commit everything is new.
  const inner = path.join(root, 'inner');
  assert.deepEqual(summary(await readWorkspaceChanges([inner], signal), inner), [{ name: 'in.txt', status: 'A', untracked: true, after: 'b\n' }]);
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  await write('outside.txt', 'changed\n');
  git('checkout', '--quiet', '-b', 'feature/summary');
  assert.deepEqual(await readWorkspaceChanges([inner], signal), { repository: true, limited: false, files: [], branches: [{ path: inner, branch: 'feature/summary' }] });
  // A detached head is in Git but on no branch.
  git('checkout', '--quiet', '--detach');
  assert.deepEqual((await readWorkspaceChanges([inner], signal)).branches, [{ path: inner }]);

  const plain = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-plain-')));
  context.after(() => rm(plain, { recursive: true, force: true }));
  assert.deepEqual(await readWorkspaceChanges([plain], signal), { repository: false, limited: false, files: [], branches: [] });
});

test('uncommitted changes are bounded in files', async (context) => {
  const { root, write } = await repository(context);
  await Promise.all(Array.from({ length: 105 }, (_, index) => write(`file-${index}.txt`, 'x\n')));
  const changes = await readWorkspaceChanges([root], signal);
  assert.equal(changes.files.length, 100);
  assert.equal(changes.limited, true);
});

test('reading changes runs no program the repository names', async (context) => {
  const { root, git, write } = await repository(context);
  await Promise.all([write('tracked.txt', 'one\n'), write('.gitattributes', '*.txt filter=trap diff=trap\n')]);
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  const marker = path.join(root, '.git', 'ran');
  const trap = path.join(root, '.git', 'trap.sh');
  await writeFile(trap, `#!/bin/sh\ntouch '${marker}'\ncat\n`, { mode: 0o755 });
  for (const key of ['core.fsmonitor', 'filter.trap.clean', 'filter.trap.smudge', 'filter.trap.process',
    'diff.trap.textconv', 'diff.trap.command', 'diff.external']) git('config', key, trap);
  git('config', 'core.hooksPath', path.join(root, '.git'));
  // A filter name may hold `=`.
  await write('.gitattributes', '*.txt filter=trap diff=trap\n*.md filter=a=b\n');
  git('config', 'filter.a=b.clean', trap);
  // A repository inside this one brings its own config.
  const inner = path.join(root, 'inner');
  await mkdir(inner);
  const nested = (...args: string[]) => execFileSync('git', ['-C', inner, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
  nested('init', '--quiet');
  await write('inner/file.txt', 'one\n');
  nested('add', '.');
  nested('commit', '--quiet', '-m', 'first');
  execFileSync('git', ['-C', root, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'filter.trap.clean=', '-c', 'filter.trap.process=', 'add', 'inner'], { stdio: 'ignore' });
  nested('config', 'core.fsmonitor', trap);
  await Promise.all([write('inner/file.txt', 'two\n'), write('note.md', 'note\n')]);
  await rm(marker, { force: true });
  await write('tracked.txt', 'two\n');
  const changes = await readWorkspaceChanges([root], signal);
  assert.ok(changes.files.some((file) => file.path === path.join(root, 'tracked.txt') && file.after === 'two\n'));
  await assert.rejects(readFile(marker), { code: 'ENOENT' });
});

test('a thread keeps what its Changes tab shows, and forgets the oldest read marks', (context) => {
  const sessions = new AgentSessions(mockAgent, () => {});
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create('mock', [tmpdir()]);
  const saved = () => sessions.snapshot().sessions.find(({ id }) => id === sessionId)!.filesPane!.changes!;
  sessions.setWorkspaceFilesState({ sessionId, changes: { source: 'uncommitted', viewed: [{ path: 'a.ts', mark: 'one' }] } });
  sessions.setWorkspaceFilesState({ sessionId, changes: { viewed: [{ path: 'b.ts', mark: 'two' }] } });
  sessions.setWorkspaceFilesState({ sessionId, changes: { viewed: [{ path: 'a.ts', mark: 'three' }] } });
  assert.deepEqual(saved(), { source: 'uncommitted',
    viewed: [{ path: 'b.ts', mark: 'two' }, { path: 'a.ts', mark: 'three' }] });
  sessions.setWorkspaceFilesState({ sessionId, changes: { viewed: [{ path: 'b.ts', mark: null }] } });
  assert.deepEqual(saved().viewed, [{ path: 'a.ts', mark: 'three' }]);
  sessions.setWorkspaceFilesState({ sessionId, changes: { viewed: Array.from({ length: 200 }, (_, index) => ({ path: `${index}.ts`, mark: 'x' })) } });
  assert.equal(saved().viewed!.length, 200);
  assert.equal(saved().viewed![0]!.path, '0.ts');

  const { args } = actionSchemas.setWorkspaceFilesState;
  for (const patch of [{ tabs: ['changes'], tab: 'changes' }, { changes: { source: 'turn' } }]) {
    assert.equal(args.safeParse({ sessionId, ...patch }).success, true, JSON.stringify(patch));
  }
  for (const patch of [{ changes: { source: 'branch' } }, { changes: { listHidden: true } },
    { changes: { viewed: [{ path: 'a', mark: 'x'.repeat(33) }] } }]) {
    assert.equal(args.safeParse({ sessionId, ...patch }).success, false, JSON.stringify(patch));
  }
  assert.equal(actionSchemas.readWorkspaceChanges.args.safeParse({ scope: { kind: 'thread', sessionId }, requestId: randomUUID() }).success, true);
  assert.equal(actionSchemas.readWorkspaceChanges.args.safeParse({ scope: { kind: 'thread', sessionId }, requestId: randomUUID(), folder: '/' }).success, false);
});

test('file search matches names and paths below the workspace folders', async (context) => {
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-search-')));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const [root, other] = [path.join(directory, 'root'), path.join(directory, 'other')];
  await Promise.all(['root/src/deep', 'root/node_modules/pkg', 'root/.git', 'other'].map((name) => mkdir(path.join(directory, name), { recursive: true })));
  await Promise.all(['root/src/deep/Notes.ts', 'root/notes.md', 'root/src/other.ts', 'root/node_modules/pkg/notes.js',
    'root/.git/notes', 'other/my-notes.txt', 'private-notes'].map((name) => writeFile(path.join(directory, name), '')));
  await symlink(path.join(directory, 'private-notes'), path.join(root, 'notes-link'));
  const search = async (query: string, roots = [root, other]) => {
    const result = await searchWorkspaceFiles(roots, query, signal);
    return { limited: result.limited, names: result.entries.map((entry) => path.relative(directory, entry.path)) };
  };
  // Names that start with the query come first, then other names, then paths that hold it.
  assert.deepEqual(await search('NOTES'), { limited: false, names: ['root/notes.md', 'root/src/deep/Notes.ts', 'other/my-notes.txt'].map(path.normalize) });
  assert.deepEqual((await search('src/deep')).names, [path.normalize('root/src/deep/Notes.ts')]);
  assert.deepEqual((await search('root')).names, [], 'the folder\'s own path does not match');
  await Promise.all(Array.from({ length: 120 }, (_, index) => writeFile(path.join(other, `many-${index}.txt`), '')));
  const many = await search('many');
  assert.deepEqual([many.names.length, many.limited], [100, true]);
  await assert.rejects(searchWorkspaceFiles([root], 'x', AbortSignal.abort()), { name: 'AbortError' });
});

test('Accept edits approves edits inside the project only, and never the files that steer an agent', async (context) => {
  const base = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-access-')));
  context.after(() => rm(base, { recursive: true, force: true }));
  const [root, extra, outside] = ['root', 'extra', 'outside'].map((name) => path.join(base, name)) as [string, string, string];
  for (const folder of [root, extra, outside, path.join(root, '.config')]) await mkdir(folder);
  await writeFile(path.join(root, 'here.ts'), '');
  await symlink(outside, path.join(root, 'link'));
  await symlink(path.join(outside, 'missing'), path.join(root, 'dangling'));
  await symlink(path.join(root, '.config'), path.join(root, '.claude'));
  const edits = (...files: string[]) => approvesWithoutAsking('edit', { edits: files }, [root, extra]);
  for (const file of ['here.ts', 'new/deeper.ts', path.join(extra, 'b.ts')]) assert.ok(edits(file), file);
  for (const file of ['', '.', path.join(outside, 'a.ts'), '../outside/a.ts', 'link/a.ts', 'dangling', '.git/config', 'src/.Git/hooks',
    '.claude/settings.json', '.codex/config.toml', '.grok/config.toml', '.MCP.json']) assert.equal(edits(file), false, file);
  assert.equal(edits('here.ts', path.join(outside, 'a.ts')), false);
  assert.equal(edits(), false);
  assert.equal(approvesWithoutAsking('edit', undefined, [root]), false);
  assert.equal(approvesWithoutAsking('edit', { edits: ['here.ts'] }, []), false);

  for (const access of ['ask', 'auto'] as const) {
    assert.equal(approvesWithoutAsking(access, { edits: ['here.ts'] }, [root]), false);
    assert.equal(approvesWithoutAsking(access, undefined, [root]), false);
  }
  assert.ok(approvesWithoutAsking('full', undefined, [root]));
  assert.ok(approvesWithoutAsking('full', { edits: [path.join(outside, 'a.ts')] }, [root]));
  for (const subject of ['plan', 'tool'] as const) assert.equal(approvesWithoutAsking('full', subject, [root]), false);
});

test('a thread is answered for only as far as its access level goes', async (context) => {
  const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-levels-')));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  let models: { planMode?: boolean; asksAt?: AccessLevel[] } = {};
  const outcomes: string[] = [];
  const sessions = new AgentSessions(mockAgent, (s) => { agentSnapshotSchema.parse(s); }, {
    claude: (_cwd, _roots, changed) => ({
      close() {},
      async run(_input, turn) {
        changed({ current: 'm', options: [{ id: 'm', name: 'Model' }], ...models });
        for (const subject of [{ edits: [path.join(workspace, 'a.ts')] }, undefined]) {
          outcomes.push(await turn.requestApproval('Do it', 'details', undefined, subject));
        }
      },
    }),
  });
  context.after(() => sessions.stopAll());
  const sessionId = sessions.create('claude', [workspace]);
  const session = () => sessions.snapshot().sessions[0]!;
  /** An edit and then a command, refusing whatever reaches a card. */
  const at = async (access: AccessLevel) => {
    sessions.setAccess({ sessionId, access });
    outcomes.length = 0;
    sessions.send({ sessionId, prompt: 'go', scenario: 'reply' });
    assert.throws(() => sessions.setAccess({ sessionId, access: 'full' }), { code: 'BUSY' });
    await waitFor(() => {
      const turn = session().turns.at(-1)!;
      if (turn.approval?.status === 'pending') {
        sessions.answer({ sessionId, turnId: turn.id, approvalId: turn.approval.id, approve: false });
      }
      return turn.status === 'completed';
    });
    return outcomes.join(' ');
  };
  assert.equal(await at('ask'), 'denied denied');
  assert.equal(await at('edit'), 'approved denied');
  assert.equal(storedThread(sessions.savedSessions()[0]!).access, 'edit');
  assert.equal(await at('auto'), 'denied denied');
  assert.equal(await at('full'), 'approved approved');
  assert.equal(session().access, 'full');
  assert.equal(storedThread(sessions.savedSessions()[0]!).access, undefined);
  models = { planMode: true };
  assert.equal(await at('full'), 'denied denied');
  models = { asksAt: ['full'] };
  assert.equal(await at('full'), 'denied denied');
  assert.throws(() => sessions.setAccess({ sessionId: sessions.create('mock'), access: 'full' }), { code: 'INVALID_INPUT' });
});

test('a reply picture comes only from a public https address', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const asked: string[] = [];
  const request = (responses: Response[]) => (async (url: URL) => { asked.push(url.href); return responses.shift()!; }) as unknown as typeof fetch;
  const resolve = async (host: string) => [{ address: host === 'inside.example' ? '192.168.1.4' : '93.184.215.14', family: 4 }];
  const get = (url: string, ...responses: Response[]) => fetchWebImage(url, new AbortController().signal, request(responses), resolve);

  assert.match((await get('https://example.com/a.png', new Response(png))).dataUrl, /^data:image\/png;base64,/);
  for (const url of ['http://example.com/a.png', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://inside.example/a', 'https://a:b@example.com/a']) {
    await assert.rejects(get(url), { code: 'FORBIDDEN' }, url);
  }
  await assert.rejects(get('https://example.com/a', new Response(null, { status: 302, headers: { location: 'https://inside.example/b' } })), { code: 'FORBIDDEN' });
  await assert.rejects(get('https://example.com/a', new Response('<svg/>')), { code: 'INVALID_OUTPUT' });
  assert.ok(!asked.some((url) => url.includes('inside') || url.includes('127.')));
});

const everyBlock = [
  { type: 'text', text: 'Hello' },
  { type: 'heading', title: 'Reviews', description: 'Open requests' },
  { type: 'status', text: 'Signed in', state: 'on' },
  { type: 'notice', tone: 'caution', title: 'Careful', text: 'Read first', actions: [{ id: 'ok', label: 'OK' }] },
  { type: 'loading', text: 'Loading requests' },
  { type: 'empty', title: 'Nothing yet' },
  { type: 'list', id: 'prs', label: 'Requests', selectable: true, searchable: true,
    rows: [{ id: '44', title: 'Add review', meta: 'Now', status: { text: 'Draft', state: 'attention' }, selected: true,
      actions: [{ id: 'open', label: 'Open', args: { number: 44 } }] }] },
  { type: 'field', id: 'title', label: 'Title', kind: 'text', value: '' },
  { type: 'diff', file: 'a.ts', line: 3, text: '@@ -1 +1 @@\n-a\n+b' },
  { type: 'actions', actions: [{ id: 'save', label: 'Save', style: 'danger',
    confirm: { title: 'Save this?', details: ['main'], button: 'Save' } }] },
  { type: 'columns', main: [{ type: 'text', text: 'Main' }], side: [{ type: 'text', text: 'Side' }] },
  { type: 'command', commandId: 'example.hello.greet', label: 'Say hello' },
  { type: 'row', gap: 8, padding: 12, margin: 4, blocks: [{ type: 'column', blocks: [{ type: 'row', blocks: [{ type: 'text', text: 'Deep' }] }] }] },
];

test('view content accepts every block', () => {
  const parsed = viewContent.safeParse({ blocks: everyBlock });
  assert.ok(parsed.success, parsed.error?.message);
});

test('view content refuses nesting, duplicates and oversize content', () => {
  const text = { type: 'text', text: 'x' };
  const field = { type: 'field', id: 'a', label: 'A', kind: 'text', value: '' };
  const action = { id: 'a', label: 'A' };
  const row = (id: number) => ({ id: String(id), title: 'Row' });
  const cases: Record<string, unknown[]> = {
    unknown: [{ type: 'html', html: '<b>' }],
    nested: [{ type: 'columns', main: [{ type: 'columns', main: [], side: [] }], side: [] }],
    blocks: Array.from({ length: 101 }, () => text),
    counted: [{ type: 'columns', main: Array.from({ length: 50 }, () => text), side: Array.from({ length: 50 }, () => text) }],
    tooDeep: [{ type: 'row', blocks: [{ type: 'row', blocks: [{ type: 'row', blocks: [{ type: 'row', blocks: [] }] }] }] }],
    columnsInRow: [{ type: 'row', blocks: [{ type: 'columns', main: [], side: [] }] }],
    space: [{ type: 'row', padding: 10, blocks: [] }],
    nestedCount: [{ type: 'row', blocks: Array.from({ length: 100 }, () => text) }],
    nestedFields: [{ type: 'row', blocks: [field] }, { type: 'column', blocks: [field] }],
    fields: [field, field],
    rows: [{ type: 'list', id: 'l', label: 'L', rows: Array.from({ length: 201 }, (_, index) => row(index)) }],
    sameRow: [{ type: 'list', id: 'l', label: 'L', rows: [row(1), row(1)] }],
    actions: [{ type: 'actions', actions: Array.from({ length: 9 }, (_, index) => ({ ...action, id: 'a' + index })) }],
    sameAction: [{ type: 'actions', actions: [action, action] }],
    switchValue: [{ ...field, kind: 'switch', value: 'yes' }],
    option: [{ ...field, kind: 'select', value: 'z', options: [{ value: 'a', label: 'A' }] }],
    changes: [{ ...field, changes: true }],
    diff: [{ type: 'diff', file: 'a', text: 'é'.repeat(30_721) }],
    extra: [{ ...text, className: 'red' }],
  };
  for (const [name, blocks] of Object.entries(cases)) assert.equal(viewContent.safeParse({ blocks }).success, false, name);
});

const actionExtension = `
  let calls = 0, context;
  const button = { id: 'save', label: 'Save', args: { n: 1 } };
  const danger = { id: 'wipe', label: 'Wipe', style: 'danger', confirm: { title: 'Wipe it?', details: ['all'], button: 'Wipe' } };
  exports.activate = (given) => {
    context = given;
    given.commands.register('${IDs.command}', () => ({ message: 'ready' }));
    given.tools.register('${IDs.tool}', () => ({ echo: '' }));
    given.views.register('${IDs.view}', {
      render: ({ folder }) => ({ blocks: [
        { type: 'text', text: 'Calls ' + calls + ' in ' + folder },
        { type: 'actions', actions: [button, danger] },
        { type: 'field', id: 'name', label: 'Name', kind: 'text', value: '' },
        { type: 'field', id: 'tone', label: 'Tone', kind: 'select', value: 'a', options: [{ value: 'a', label: 'A' }] },
        { type: 'list', id: 'prs', label: 'Requests', selectable: true, rows: [{ id: '1', title: 'One', actions: [{ id: 'open', label: 'Open', args: 7 }] }] },
      ] }),
      action(input) {
        calls++;
        if (input.id === 'save' && input.values.name === 'refresh') {
          for (let i = 0; i < 20; i++) context.views.refresh('${IDs.view}');
          context.views.refresh('other.extension.view');
        }
        if (input.values.name === 'escape') return { open: 'other.extension.view' };
        if (input.values.name === 'dialog') return { dialog: { title: 'More', blocks: [{ type: 'actions', actions: [{ id: 'inner', label: 'Inner', args: 2 }] }] } };
        return { message: JSON.stringify(input) };
      },
    });
  };
`;

function viewRequest(revision: number, action: string, extra: Partial<ViewActionRequest> = {}): ViewActionRequest {
  return { ref: { action }, dialog: false, revision, values: {}, selected: {}, ...extra };
}

async function actionManager(context: TestContext, viewChanged?: (id: string) => void) {
  const { manager } = harness(context, undefined, viewChanged);
  manager.installTrusted(await discover(await fixture(context, actionExtension)));
  return manager;
}

const agree = () => Promise.resolve(true);

test('a view action returns the handler result and reads stored args', async (context) => {
  const manager = await actionManager(context);
  const shown = await manager.view(IDs.view, { folder: '/work' });
  assert.deepEqual(shown.blocks[0], { type: 'text', text: 'Calls 0 in /work' });
  const saved = await manager.action(IDs.view, viewRequest(shown.revision, 'save', {
    values: { name: 'Ada' }, selected: { prs: ['1'] },
  }), { confirm: agree });
  assert.deepEqual(JSON.parse(saved.message!), { id: 'save', args: { n: 1 }, values: { name: 'Ada' }, selected: { prs: ['1'] } });
  const opened = await manager.action(IDs.view, viewRequest(shown.revision, 'open', { ref: { action: 'open', row: { list: 'prs', id: '1' } } }), { confirm: agree });
  assert.equal((JSON.parse(opened.message!) as { args: number }).args, 7);
  const more = await manager.action(IDs.view, viewRequest(shown.revision, 'save', { values: { name: 'dialog' } }), { confirm: agree });
  const inner = await manager.action(IDs.view, viewRequest(more.dialog!.revision, 'inner', { dialog: true }), { confirm: agree });
  assert.equal((JSON.parse(inner.message!) as { args: number }).args, 2);
});

test('a cancelled confirmation never reaches the extension', async (context) => {
  const manager = await actionManager(context);
  const { revision } = await manager.view(IDs.view);
  const asked: unknown[] = [];
  const answer = (yes: boolean) => ({ confirm: async (confirmation: unknown) => { asked.push(confirmation); return yes; } });
  assert.deepEqual(await manager.action(IDs.view, viewRequest(revision, 'wipe'), answer(false)), {});
  assert.match(((await manager.view(IDs.view)).blocks[0] as { text: string }).text, /^Calls 0/);
  assert.ok((await manager.action(IDs.view, viewRequest(revision, 'wipe'), answer(true))).message);
  assert.deepEqual(asked[1], { title: 'Wipe it?', details: ['all'], confirm: 'Wipe', danger: true });
});

test('a stale or invented action is refused', async (context) => {
  const manager = await actionManager(context);
  const { revision } = await manager.view(IDs.view);
  await assert.rejects(manager.action(IDs.view, viewRequest(revision + 1, 'save'), { confirm: agree }), { code: 'BUSY' });
  for (const request of [
    viewRequest(revision, 'drop'),
    viewRequest(revision, 'open', { ref: { action: 'open', row: { list: 'prs', id: '2' } } }),
    viewRequest(revision, 'save', { values: { ghost: 'x' } }),
    viewRequest(revision, 'save', { values: { tone: 'z' } }),
    viewRequest(revision, 'save', { values: { name: true } }),
    viewRequest(revision, 'save', { selected: { prs: ['2'] } }),
    viewRequest(revision, 'save', { values: { name: 'x'.repeat(65_537) } }),
  ]) await assert.rejects(manager.action(IDs.view, request, { confirm: agree }), { code: 'INVALID_REQUEST' });
  assert.match(((await manager.view(IDs.view)).blocks[0] as { text: string }).text, /^Calls 0/);
});

test('function views still work and other views\' targets are refused', async (context) => {
  const manager = await actionManager(context);
  const { revision } = await manager.view(IDs.view);
  await assert.rejects(manager.action(IDs.view, viewRequest(revision, 'save', { values: { name: 'escape' } }), { confirm: agree }), { code: 'INVALID_OUTPUT' });

  const plain = harness(context).manager;
  plain.installTrusted(await discover(sampleFolder));
  const shown = await plain.view(IDs.view);
  await assert.rejects(plain.action(IDs.view, viewRequest(shown.revision, 'save'), { confirm: agree }), { code: 'INVALID_REQUEST' });

  const big = harness(context).manager;
  big.installTrusted(await discover(await fixture(context, `
    exports.activate = ({commands, tools, views}) => {
      commands.register('${IDs.command}', () => ({message: ''}));
      tools.register('${IDs.tool}', () => ({echo: ''}));
      views.register('${IDs.view}', () => ({blocks: Array.from({length: 30}, () => ({type: 'text', text: 'x'.repeat(4000)}))}));
    };
  `)));
  await assert.rejects(big.view(IDs.view), { code: 'INVALID_OUTPUT' });
  assert.equal(big.snapshot().extensions[0]?.status, 'active');
});

test('refresh is reported for own views only, at most four a second', async (context) => {
  const changed: string[] = [];
  const manager = await actionManager(context, (id) => changed.push(id));
  const { revision } = await manager.view(IDs.view);
  await manager.action(IDs.view, viewRequest(revision, 'save', { values: { name: 'refresh' } }), { confirm: agree });
  await setTimeout(150);
  assert.deepEqual(changed, [IDs.view]);
  await setTimeout(200);
  assert.deepEqual(changed, [IDs.view, IDs.view]);
});

test('a saved extension pane tab parses', () => {
  const saved = (tab: string) => actionSchemas.setWorkspaceFilesState.args.safeParse({ sessionId: randomUUID(), tab, tabs: ['files', tab] }).success;
  assert.equal(saved('view:example.hello.side'), true);
  assert.equal(saved('view:nope'), false);
});

test('too much to send is refused without stopping the extension', async (context) => {
  const { manager } = harness(context);
  manager.installTrusted(await discover(await fixture(context, `
    exports.activate = ({commands, tools, views}) => {
      commands.register('${IDs.command}', () => ({message: ''}));
      tools.register('${IDs.tool}', () => ({echo: ''}));
      views.register('${IDs.view}', { action: () => ({}), render: () => ({blocks: [
        {type: 'actions', actions: [{id: 'go', label: 'Go', args: 'a'.repeat(70000)}]},
        {type: 'field', id: 'note', label: 'Note', kind: 'textarea', value: ''},
      ]}) });
    };
  `)));
  const { revision } = await manager.view(IDs.view);
  await assert.rejects(manager.action(IDs.view, viewRequest(revision, 'go', { values: { note: 'x'.repeat(65_000) } }), { confirm: agree }),
    { code: 'INVALID_REQUEST', message: 'This is too much to send at once.' });
  assert.equal(manager.snapshot().extensions[0]?.status, 'active');
});

test('a manifest names programs, never paths', () => {
  const manifest = { sdkVersion: 1, id: 'fixture.programs', name: 'Programs', version: '1.0.0', main: 'entry.cjs',
    contributes: { commands: [], views: [], tools: [] } };
  assert.ok(manifestSchema.safeParse({ ...manifest, programs: ['glab', 'git'] }).success);
  for (const programs of [['/bin/sh'], ['a b'], ['..'], ['glab', 'glab']]) {
    assert.equal(manifestSchema.safeParse({ ...manifest, programs }).success, false, programs.join());
  }
});

test('only an extension that names programs gets an environment', async (context) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-programs-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(path.join(folder, 'glab'), '', { mode: 0o700 });
  const env = { PATH: folder, HOME: '/home/fixture', HTTPS_PROXY: 'http://proxy.invalid', GLAB_CONFIG_DIR: '/config',
    GITLAB_TOKEN: 'fixture-token', SECRET: 'no' };
  assert.deepEqual(await programEnvironment(undefined, env, ['/opt/fixture'], ['/usr/bin']), {});
  const given = await programEnvironment(['glab'], env, ['/opt/fixture'], ['/usr/bin']);
  assert.deepEqual(Object.keys(given).sort(), ['GLAB_CONFIG_DIR', 'HOME', 'HTTPS_PROXY', 'PATH']);
  assert.equal(given.PATH, [folder, '/opt/fixture', '/usr/bin'].join(path.delimiter));
});

test('a slow view gets longer than a slow activation', async (context) => {
  const folder = await fixture(context, `exports.activate = ({ views }) => views.register('${IDs.view}',
    () => new Promise((resolve) => setTimeout(() => resolve({ blocks: [] }), 5500)));`, (manifest) => {
    manifest.contributes.commands = [];
    manifest.contributes.tools = [];
  });
  const { manager } = harness(context);
  manager.installTrusted(await discover(folder));
  assert.deepEqual((await manager.view(IDs.view)).blocks, []);
});

test('discovery hashes the manifest and the entry', async (context) => {
  const folder = await fixture(context, 'exports.activate = () => {};');
  const first = (await discover(folder)).hash;
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal((await discover(folder)).hash, first);
  await writeFile(path.join(folder, 'extension.cjs'), 'exports.activate = () => {}; // changed');
  const second = (await discover(folder)).hash;
  assert.notEqual(second, first);
  const manifest = await readFile(path.join(folder, 'yokai.json'), 'utf8');
  await writeFile(path.join(folder, 'yokai.json'), manifest + '\n');
  assert.notEqual((await discover(folder)).hash, second);
});

test('saved trust round trips and a broken file reads as none', async (context) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-trust-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'trusted-extensions.json');
  const entry = { id: 'fixture.one', root: '/one', hash: 'a'.repeat(64), enabled: true };
  const store = new TrustStore(file);
  assert.deepEqual(await store.load(), []);
  await Promise.all([store.save(entry), store.save({ ...entry, id: 'fixture.two' })]);
  await store.save({ ...entry, enabled: false });
  await store.remove('fixture.two');
  assert.deepEqual(await new TrustStore(file).load(), [{ ...entry, enabled: false }]);
  await writeFile(file, '{ broken');
  assert.deepEqual(await new TrustStore(file).load(), []);
});

test('removing an extension frees its id', async (context) => {
  const folder = await fixture(context, 'exports.activate = () => {};');
  const { manager } = harness(context);
  const candidate = await discover(folder);
  manager.installTrusted(candidate);
  await manager.remove(IDs.extension);
  assert.deepEqual(manager.snapshot().extensions, []);
  manager.installTrusted(candidate);
  await assert.rejects(manager.remove('fixture.missing'), { code: 'NOT_FOUND' });
});

const newBlocks = [
  { type: 'heading', title: '!17', back: { id: 'back', args: 'to-list' }, link: 'https://gitlab.invalid/a/b/-/merge_requests/17' },
  { type: 'text', text: 'T'.repeat(255), strong: true },
  { type: 'text', text: 'glab auth login', copy: true },
  { type: 'branches', source: 'model-cache', target: 'main' },
  { type: 'field', id: 'tab', label: 'Merge request', kind: 'tabs', value: 'a', changes: true, options: [{ value: 'a', label: 'Overview', suffix: '2' }] },
  { type: 'list', id: 'files', label: 'Files', rows: [{ id: 'f', title: 'R'.repeat(255), open: { id: 'file', args: 'src/a.ts' },
    lines: { added: 2, removed: 1 }, diff: '@@ -1 +1 @@\n-a\n+b' }] },
  { type: 'comment', author: 'mira', time: '2 hours ago', file: 'src/a.ts:4', text: 'Why?' },
  { type: 'actions', actions: [{ id: 'web', label: 'Open in GitLab', link: 'https://gitlab.invalid/x' }] },
];

test('new blocks are accepted and checked', () => {
  assert.ok(viewContent.safeParse({ blocks: newBlocks }).success, viewContent.safeParse({ blocks: newBlocks }).error?.message);
  const refused = [
    { type: 'heading', title: 'x', link: 'http://gitlab.invalid' },
    { type: 'actions', actions: [{ id: 'web', label: 'Open', link: 'https://user:pw@gitlab.invalid' }] },
    { type: 'actions', actions: [{ id: 'web', label: 'Open', link: 'file:///etc/passwd' }] },
    { type: 'field', id: 'tab', label: 'Tabs', kind: 'tabs', value: 'gone', options: [{ value: 'a', label: 'A' }] },
    { type: 'list', id: 'l', label: 'L', rows: [{ id: 'r', title: 'R', open: { id: 'same' }, actions: [{ id: 'same', label: 'S' }] }] },
    { type: 'list', id: 'l', label: 'L', rows: [{ id: 'r', title: 'R', diff: 'x'.repeat(61_441) }] },
  ];
  for (const block of refused) assert.equal(viewContent.safeParse({ blocks: [block] }).success, false, JSON.stringify(block).slice(0, 80));
});

test('pressing a row or Back sends what main has, and a link is never sent', () => {
  const screens = new Screens();
  const { blocks } = viewContent.parse({ blocks: newBlocks });
  const revision = screens.store('a.b.c', 'view', blocks);
  const send = (action: string, row?: { list: string; id: string }) => screens.resolve('a.b.c',
    { ref: { action, ...(row && { row }) }, dialog: false, revision, values: {}, selected: {} });
  assert.equal(send('back').input.args, 'to-list');
  assert.equal(send('file', { list: 'files', id: 'f' }).input.args, 'src/a.ts');
  assert.equal(send('tab').input.args, undefined);
  assert.throws(() => send('web'), { code: 'INVALID_REQUEST' });
  assert.throws(() => send('other', { list: 'files', id: 'f' }), { code: 'INVALID_REQUEST' });
});

test('notes, threads, a footer and a refresh time are accepted and checked', () => {
  const footer = { type: 'footer', text: 'Needs 1 approval', actions: [{ id: 'approve', label: 'Approve' }] };
  const files = { type: 'list', id: 'files', label: '1 file', tree: 'closed', rows: [{ id: 'f0', title: 'a.ts', meta: 'src', group: 'Changed', facts: [{ text: 'Large' }],
    notes: [{ id: 'n0', title: 'Unused', facts: [{ text: 'High', state: 'failed' }], selected: true, diff: '@@ -1 +1 @@\n-a\n+b',
      field: { id: 'comment', label: 'Comment', value: 'Remove' }, actions: [{ id: 'done', label: 'Done', args: 0 }] }] }] };
  const blocks = [
    { type: 'heading', title: '!17', icon: 'folder', refresh: { id: 'refresh', at: 1, busy: false } },
    { type: 'facts', items: [{ text: 'Open', state: 'off' }, { text: 'alex', icon: 'user' }] },
    { type: 'text', text: 'Comments', label: true, id: 'comments' },
    { type: 'thread', file: 'src/a.ts', line: 4, resolved: false, diff: '@@ -1 +1 @@\n+b', comments: [{ author: 'mira', time: 'now', text: 'Why?' }] },
    { type: 'actions', actions: [{ id: 'show', label: 'Show', jump: 'comments' }] },
    { type: 'loading', text: 'Loading', bones: 'list' }, files, footer,
  ];
  const parsed = viewContent.safeParse({ blocks });
  assert.ok(parsed.success, parsed.error?.message);
  const screens = new Screens();
  const revision = screens.store('view', 'view', parsed.data.blocks);
  const send = (action: string, row?: { list: string; id: string }) => screens.resolve('view',
    { ref: { action, ...(row && { row }) }, dialog: false, revision, values: { comment: 'x' }, selected: { files: ['n0'] } }).input;
  assert.deepEqual(send('done', { list: 'files', id: 'n0' }), { id: 'done', args: 0, values: { comment: 'x' }, selected: { files: ['n0'] } });
  assert.equal(send('refresh').id, 'refresh');
  assert.equal(send('approve').id, 'approve');
  assert.throws(() => send('show'), { code: 'INVALID_REQUEST' }, 'a jump stays in the window');
  const refused = {
    footerFirst: [footer, files],
    sameNote: [{ ...files, rows: [{ ...files.rows[0], id: 'n0' }] }],
    sameField: [files, { type: 'field', id: 'comment', label: 'C', kind: 'text', value: '' }],
    jumpAndLink: [{ type: 'actions', actions: [{ id: 'a', label: 'A', jump: 'x', link: 'https://a.invalid' }] }],
    emptyThread: [{ type: 'thread', comments: [] }],
  };
  for (const [name, wrong] of Object.entries(refused)) assert.equal(viewContent.safeParse({ blocks: wrong }).success, false, name);
});

test('turning an extension off is queued at once, so quitting waits for it', async (context) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-trust-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'trusted-extensions.json');
  const store = new TrustStore(file);
  await store.save({ id: 'fixture.one', root: '/one', hash: 'a'.repeat(64), enabled: true });
  void store.setEnabled('fixture.one', false);
  void store.setEnabled('fixture.missing', false);
  await store.flush();
  assert.deepEqual((await new TrustStore(file).load()).map(({ id, enabled }) => [id, enabled]), [['fixture.one', false]]);
});

test('a line of text may carry an icon and a button of its own', () => {
  const blocks = [{ type: 'text', text: 'group/repo', icon: 'folder', actions: [{ id: 'refresh', label: 'Refresh', icon: 'refresh' }] }];
  const content = viewContent.parse({ blocks });
  const screens = new Screens();
  const revision = screens.store('view', 'view', content.blocks);
  const request = { ref: { action: 'refresh' }, dialog: false, revision, values: {}, selected: {} };
  assert.equal(screens.resolve('view', request).input.id, 'refresh');
  assert.equal(viewContent.safeParse({ blocks: [...blocks, { type: 'actions', actions: [{ id: 'refresh', label: 'Again' }] }] }).success, false);
  assert.equal(viewContent.safeParse({ blocks: [{ type: 'text', text: 'x', icon: 'unknown' }] }).success, false);
});

test('the page a row leads to can be left before it arrives', () => {
  const open = { id: 'open', args: 17, page: { title: '!17', back: 'back' } };
  const content = viewContent.parse({ blocks: [{ type: 'list', id: 'requests', label: 'Requests', rows: [{ id: 'mr17', title: 'Cache it', open }] }] });
  const screens = new Screens();
  const revision = screens.store('view', 'view', content.blocks);
  const request = (action: string) => ({ ref: { action, row: { list: 'requests', id: 'mr17' } }, dialog: false, revision, values: {}, selected: {} });
  assert.deepEqual(screens.resolve('view', request('back')).input, { id: 'back', values: {}, selected: {} });
  assert.throws(() => screens.resolve('view', request('other')));
  const same = { type: 'list', id: 'l', label: 'L', rows: [{ id: 'r', title: 't', open: { id: 'back', page: { title: 't', back: 'back' } } }] };
  assert.equal(viewContent.safeParse({ blocks: [same] }).success, false);
});

test('an extension asks for a review only when its manifest says so, for a folder it was shown', async (context) => {
  const asked: { name: string; folder: string }[] = [];
  let aborted = false;
  const { manager } = harness(context, undefined, undefined, {
    list: async () => [{ id: 'mock', label: 'Mock agent' }],
    close: async () => {},
    write: async () => assert.fail('Unexpected text request'),
    async review(name, input, signal) {
      asked.push({ name, folder: input.folder });
      signal.addEventListener('abort', () => { aborted = true; });
      return { findings: [{ level: 'low', file: 'a.ts', title: 't', comment: 'c' }], readCheckout: true };
    },
  });
  const source = reviewSource.replaceAll('${IDs.view}', IDs.view);
  const quiet = await discover(await fixture(context, source, (manifest) => { manifest.contributes.commands = []; manifest.contributes.tools = []; }));
  manager.installTrusted(quiet);
  const press = async (value: string) => {
    const { revision } = await manager.view(IDs.view, { folder: '/work' });
    return manager.action(IDs.view, { ref: { action: value }, dialog: false, revision, values: {}, selected: {} }, { folder: '/work', confirm: async () => true });
  };
  await assert.rejects(press('go'), { code: 'FORBIDDEN' });
  assert.equal(asked.length, 0);
  await manager.remove(quiet.manifest.id);

  const allowed = await discover(await fixture(context, source, (manifest) => {
    manifest.reviews = true; manifest.contributes.commands = []; manifest.contributes.tools = [];
  }));
  manager.installTrusted(allowed);
  assert.deepEqual(await press('go'), { message: 'Mock agent 1' });
  assert.deepEqual(asked, [{ name: allowed.manifest.name, folder: '/work' }]);
  await assert.rejects(press('elsewhere'), { code: 'FORBIDDEN' });
  assert.equal(asked.length, 1);
  assert.equal(aborted, false);
});
