import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { startAgentMcp } from '../src/agents/agent-mcp';
import type { ExtensionManifest } from '@yokai/sdk';
import { agentSnapshotSchema, projectSkillLimits } from '@yokai/workbench-contract';
import { acpThread } from '../src/agents/acp-thread';
import { AgentHistory, readLegacyThreads } from '../src/agents/history';
import { AgentSessions } from '../src/agents/sessions';
import { ollamaConfig } from '../src/config/constants';
import { SettingsStore } from '../src/config/settings-store';
import { nativeThread } from '../src/agents/native-thread';
import { CredentialBroker } from '../src/extension/credential-broker';
import { discover } from '../src/extension/discovery';
import { ExtensionManager } from '../src/extension/manager';
import { Supervisor } from '../src/extension/supervisor';
import { listProjectSkills, readProjectSkill } from '../src/projects/project-skills';
import { ProjectStore } from '../src/projects/project-store';
import { WorkbenchDatabase } from '../src/storage/workbench-database';

const sampleFolder = path.resolve('../../extensions/example');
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
  await Promise.all([
    settings.setLocal({ provider: 'ollama', model: 'local-test' }),
    settings.setLocal({ provider: 'ollama', port: 21434 }),
  ]);
  assert.equal(settings.snapshot().restartRequired, true);
  const overridden = new SettingsStore(filename, { [ollamaConfig.modelEnv]: 'from-env' });
  await overridden.load();
  assert.equal(overridden.snapshot().local.ollama.model, 'from-env');
  assert.equal(overridden.snapshot().local.ollama.port, 21434);
  assert.equal(overridden.snapshot().restartRequired, false);
  await assert.rejects(overridden.setLocal({ provider: 'ollama', model: '' }), /launch environment/);
  await overridden.setLocal({ provider: 'ollama', port: 21435 });
  const restored = new SettingsStore(filename, {});
  await restored.load();
  assert.equal(restored.snapshot().local.ollama.model, 'local-test');
  assert.equal(restored.snapshot().local.ollama.port, 21435);
  await writeFile(filename, 'corrupt settings');
  const invalid = new SettingsStore(filename, {});
  await invalid.load();
  await assert.rejects(invalid.setLocal({ provider: 'lmstudio', model: 'local-test' }), /unavailable for editing/);
  assert.equal(await readFile(filename, 'utf8'), 'corrupt settings');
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
      if (rounds <= 2) assert.deepEqual(tools.map(({ name }) => name), ['yokai_tool_1']);
      if (rounds === 2) {
        assert.deepEqual(messages.slice(-3).map(({ text }) => text), ['Invalid tool arguments.', 'Tool unavailable.', '{"ok":true}']);
      }
      if (rounds === 3) assert.deepEqual(tools, []);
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
  assert.equal(executions.length, 2);
  assert.ok(executions.every((id) => id === echo.id));
  assert.match(approvals[0] ?? '', /"text": "approve"/);
  assert.match(approvals[1] ?? '', /"text": "again"/);
  assert.equal(rounds, 3);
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
  }, lifetime.signal);
  assert.ok(mcp && 'url' in mcp.configuration && mcp.configuration.type === 'http');
  const { url, headers } = mcp.configuration;
  const requestHeaders = Object.fromEntries(headers.map(({ name, value }) => [name, value]));
  assert.equal((await fetch(url)).status, 403);
  assert.equal((await fetch(url, { headers: { ...requestHeaders, Origin: 'https://example.test' } })).status, 403);
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  context.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: requestHeaders } }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ title }) => title), ['Echo']);
  const call = (text: string | number) => client.callTool({ name: tools[0]!.name, arguments: { text } });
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
  assert.deepEqual((await client.listTools()).tools, []);
  assert.equal((await call('disabled')).isError, true);
  enabled = true;
  assert.equal((await call('over budget')).isError, true);
  end();
  assert.equal((await call('idle again')).isError, true);
  assert.deepEqual(calls, [{ text: 'first' }, { text: 'second' }]);
  assert.deepEqual(approvals, [
    { tool: IDs.tool, input: { text: 'first' } },
    { tool: IDs.tool, input: { text: 'second' } },
  ]);
  lifetime.abort();
  await assert.rejects(fetch(url, { headers: requestHeaders }));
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
    id: randomUUID(), title: 'Cursor session 1', provider: 'cursor' as const, projectId,
    model: { id: 'fast', name: 'Fast' },
    turns: [{ id: randomUUID(), prompt: 'Check the file', response: 'Partial reply', status: 'running' as const,
      approval: { id: randomUUID(), description: 'Read the file', details: 'private operation details', status: 'pending' as const } }],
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
  assert.deepEqual(saved?.resume, resume);
  const restored = new AgentSessions(() => assert.fail('Restore must not start an agent'), () => {});
  restored.restore(saved ? [saved] : []);
  assert.equal(Object.hasOwn(restored.snapshot().sessions[0]!, 'resume'), false);
  assert.equal(reopened.loadThreads()[0]?.turns[0]?.approval?.details, undefined);
  assert.equal(reopened.loadThreads()[0]?.historyOnly, undefined);
  assert.equal(reopened.searchConversations('partial rep')[0]?.id, session.id);
  assert.deepEqual(reopened.searchConversations('private operation details'), []);
  assert.deepEqual(reopened.searchConversations('partial " OR * injection'), []);
  reopened.removeProject(projectId);
  assert.equal(reopened.loadThreads()[0]?.projectId, undefined);
  assert.equal(reopened.loadThreads()[0]?.resume, undefined);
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
    id: randomUUID(), title: 'First Release', provider: 'cursor' as const, projectId: id,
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

test('agent decisions bind to one turn, and stopping clears the pending approval', async (context) => {
  const sessions = new AgentSessions(() => ({
    async run(_, { requestApproval, emitText }) {
      emitText(await requestApproval('Simulated check'));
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
  await waitFor(() => latest()?.status === 'completed');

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

function harness(context: TestContext, credentials?: CredentialBroker) {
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
  }, undefined, credentials);
  context.after(async () => {
    await manager.shutdown();
    for (const child of children) child.kill();
  });
  return { manager, children };
}

async function fixture(context: TestContext, source = '', edit?: (manifest: ExtensionManifest) => void) {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-test-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const manifest = JSON.parse(await readFile(path.join(sampleFolder, 'yokai.json'), 'utf8')) as ExtensionManifest;
  manifest.main = 'extension.cjs';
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

test('Cursor ACP negotiates, reuses the remote session, scopes approvals, cancels and handles disconnect', async (context) => {
  const launches: Promise<unknown>[] = [];
  const workspace = process.cwd();
  const adapter = acpThread({ provider: 'cursor', workspace, launch: () => {
    const child = spawn(process.execPath, [path.join(workspace, 'test/fixtures/cursor-acp.mjs')], {
      cwd: workspace, stdio: ['pipe', 'pipe', 'ignore'],
    });
    launches.push(once(child, 'close'));
    return child;
  } });
  context.after(async () => {
    adapter.close();
    await Promise.all(launches);
  });

  let response = '';
  let requestCount = 0;
  const controller = new AbortController();
  const run = (prompt: string, signal = new AbortController().signal, decision: 'approved' | 'denied' = 'approved') =>
    adapter.run({ prompt, scenario: 'reply' }, {
      signal,
      emitText: (chunk) => { response += chunk; },
      requestApproval: async (title, details) => {
        requestCount++;
        assert.equal(title, 'Preview the sample');
        assert.match(details ?? '', /sample\.txt/);
        return decision;
      },
    });

  await run('hello');
  assert.equal(response, 'Cursor turn 1. Reply received.');
  await run('approve');
  assert.match(response, /Cursor turn 2. Permission outcome: once/);
  await run('approve', undefined, 'denied');
  assert.match(response, /Cursor turn 3. Permission outcome: deny/);
  await run('missing details');
  assert.match(response, /Cursor turn 4. Permission outcome: deny/);
  assert.equal(requestCount, 2);

  const stopped = run('stop', controller.signal);
  await waitFor(() => response.includes('Cursor turn 5.'));
  controller.abort();
  await assert.rejects(stopped, { code: 'CANCELLED' });
  await run('hello');
  assert.match(response, /Cursor turn 6. Reply received./);
  await assert.rejects(run('disconnect'), { code: 'HOST_EXITED' });
  await assert.rejects(run('try again'), { code: 'HOST_EXITED' });
  assert.equal(launches.length, 1);
});

test('Cursor ACP retires a child that ignores cancellation', { timeout: 10_000 }, async (context) => {
  const workspace = process.cwd();
  const adapter = acpThread({ provider: 'cursor', workspace, launch: () => spawn(process.execPath, [path.join(workspace, 'test/fixtures/cursor-acp.mjs')], {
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

test('ACP rejects multi-folder setup when the agent does not advertise support', async (context) => {
  const workspace = process.cwd();
  const adapter = acpThread({ provider: 'codex', workspace, additionalDirectories: [path.dirname(workspace)],
    launch: () => spawn(process.execPath, [path.join(workspace, 'test/fixtures/cursor-acp.mjs')], {
      cwd: workspace, stdio: ['pipe', 'pipe', 'ignore'],
    }) });
  context.after(() => adapter.close());
  let streamed = false;
  await assert.rejects(adapter.run({ prompt: 'workspace', scenario: 'reply' }, {
    signal: new AbortController().signal,
    emitText: () => { streamed = true; },
    requestApproval: async () => 'denied',
  }), { code: 'FORBIDDEN', message: /does not support every folder/ });
  assert.equal(streamed, false);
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
  manager.installTrusted(await discover(path.resolve('../../extensions/github')));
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
  manager.installTrusted(await discover(path.resolve('../../extensions/jira')));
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
