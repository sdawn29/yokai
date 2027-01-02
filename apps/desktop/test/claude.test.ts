import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir, userInfo } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { ApprovalSubject } from '../src/agents/access';
import type { ApprovalOutcome, TurnContext } from '../src/agents/adapter';
import type { ToolRegistry } from '../src/agents/agent-tools';
import { claudeOptions } from '../src/agents/claude-sdk';
import { claudeAgent } from '../src/agents/claude-adapter';
import { ContextWindowError } from '../src/agents/context-window';
import { acpLimits } from '../src/config/constants';
import { agentActivityLimits, agentLimits, agentSnapshotSchema } from '@yokai/workbench-contract';
import type { AccessLevel, AgentCommand, AgentModels, AgentPlanStep, AgentQuestion, AgentToolCall, AgentUsage, AgentWork, PlanLimits } from '@yokai/workbench-contract';
import { claudeCatalog } from '../src/agents/claude-models';
import { mockAgent } from '../src/agents/mock-adapter';
import { AgentSessions } from '../src/agents/sessions';
import { SettingsStore } from '../src/config/settings-store';
import { assistant, delta, fakeClaudeSdk, init, messageStart, result, saved, toolResult, toolUse } from './fixtures/claude-sdk';
import type { FakeAccount } from './fixtures/claude-sdk';

const code = (expected: string) => (error: unknown) => (error as { code?: string }).code === expected;

async function until<T>(read: () => T | undefined | false): Promise<T> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const value = read();
    if (value) return value;
    await sleep(5);
  }
  throw new Error('The expected state never arrived.');
}

function setup(context: TestContext, promptMs?: number) {
  const sdk = fakeClaudeSdk();
  const thread = claudeAgent('/opt/claude', '/work', ['/other'], () => {}, undefined, undefined, undefined, false, sdk.load, promptMs);
  context.after(() => thread.close());
  return { ...sdk, thread };
}

function turn(thread: ReturnType<typeof setup>['thread'], prompt = 'Hi') {
  const controller = new AbortController();
  const text: string[] = [];
  const thoughts: string[] = [];
  const events: TurnContext = {
    signal: controller.signal,
    emitText: (chunk) => { text.push(chunk); },
    emitThought: (chunk) => { thoughts.push(chunk); },
    requestApproval: async () => 'denied',
  };
  const done = thread.run({ prompt, scenario: 'reply' }, events);
  return { done, controller, text, thoughts };
}

/** The query, once it has been sent `count` messages. */
const sent = (queries: ReturnType<typeof fakeClaudeSdk>['queries'], count = 1, index = 0) =>
  until(() => queries[index] && queries[index].prompts.length >= count && queries[index]);

test('Claude SDK launch options point at the installed claude and load the person’s settings', async () => {
  const options = await claudeOptions({ executable: '/opt/claude', workspace: '/work', additionalDirectories: ['/other'] });
  assert.equal(options.pathToClaudeCodeExecutable, '/opt/claude');
  assert.equal(options.cwd, '/work');
  assert.deepEqual(options.additionalDirectories, ['/other']);
  assert.deepEqual(options.systemPrompt, { type: 'preset', preset: 'claude_code' });
  assert.deepEqual(options.settingSources, ['user', 'project', 'local']);
  assert.equal(options.includePartialMessages, true);
  assert.equal(options.env?.USER, userInfo().username);
  const allowed = new Set<string>([...acpLimits.environment, 'USER']);
  assert.deepEqual(Object.keys(options.env ?? {}).filter((key) => !allowed.has(key)), []);
});

test('Claude SDK turns share one query and stream text and reasoning', async (context) => {
  const { thread, queries } = setup(context);
  const first = turn(thread, 'One');
  const query = await sent(queries);
  query.emit(init('session-9'));
  query.emit(messageStart('m1'));
  query.emit(delta('Hmm', null, 'thinking_delta'));
  query.emit(delta('Hello'));
  query.emit(assistant('m1', 'Hello'));
  query.emit(result());
  await first.done;
  assert.deepEqual([first.text, first.thoughts], [['Hello'], ['Hmm']]);
  assert.equal(thread.resumableSession?.(), 'session-9');

  const second = turn(thread, 'Two');
  await sent(queries, 2);
  query.emit(delta('Again'));
  query.emit(result());
  await second.done;
  assert.equal(queries.length, 1);
  assert.deepEqual(second.text, ['Again']);
  assert.deepEqual(query.prompts.map((message) => message.message.content), [
    [{ type: 'text', text: 'One' }], [{ type: 'text', text: 'Two' }],
  ]);
});

test('Claude SDK shows a reply that never streamed', async (context) => {
  const { thread, queries } = setup(context);
  const run = turn(thread, '/context');
  const query = await sent(queries);
  query.emit(assistant('local', 'Context: 10%'));
  query.emit(result());
  await run.done;
  assert.deepEqual(run.text, ['Context: 10%']);
});

test('Claude SDK keeps subagent stream events out of the reply', async (context) => {
  const { thread, queries } = setup(context);
  const run = turn(thread);
  const query = await sent(queries);
  query.emit(delta('inner', 'tool-1'));
  query.emit(delta('inner thought', 'tool-1', 'thinking_delta'));
  query.emit(assistant('sub', 'inner', { parent_tool_use_id: 'tool-1' }));
  query.emit(result());
  await run.done;
  assert.deepEqual([run.text, run.thoughts], [[], []]);
});

test('Claude SDK stop interrupts and keeps the session when Claude answers', async (context) => {
  const { thread, queries } = setup(context);
  const run = turn(thread);
  const query = await sent(queries);
  run.controller.abort();
  await until(() => query.calls.includes('interrupt'));
  query.emit(result({ subtype: 'error_during_execution', is_error: true, errors: [] }));
  await assert.rejects(run.done, code('CANCELLED'));
  const next = turn(thread);
  await sent(queries, 2);
  query.emit(result());
  await next.done;
  assert.equal(queries.length, 1);
});

test('Claude SDK stop closes a query that does not answer, and the next turn resumes', async (context) => {
  const { thread, queries } = setup(context);
  const run = turn(thread);
  const query = await sent(queries);
  query.emit(init('session-4'));
  await until(() => thread.resumableSession?.() === 'session-4');
  run.controller.abort();
  await assert.rejects(run.done, code('CANCELLED'));
  assert.deepEqual(query.calls, ['interrupt', 'close']);
  const next = turn(thread);
  const resumed = await sent(queries, 1, 1);
  assert.equal(resumed.options.resume, 'session-4');
  resumed.emit(result());
  await next.done;
});

test('Claude SDK fails the turn when the process dies', async (context) => {
  const { thread, queries } = setup(context);
  const run = turn(thread);
  (await sent(queries)).end(new Error('exit'));
  await assert.rejects(run.done, code('HOST_EXITED'));
  await assert.rejects(turn(thread).done, code('HOST_EXITED'));
});

test('Claude SDK reports being signed out', async (context) => {
  const { thread, queries } = setup(context);
  const run = turn(thread);
  const query = await sent(queries);
  query.emit(assistant('e', 'Please run /login', { error: 'authentication_failed' }));
  query.emit(result({ is_error: true, result: 'Please run /login' }));
  await assert.rejects(run.done, { code: 'FORBIDDEN', message: 'Sign in with the Claude Code CLI before starting a new thread.' });
  assert.deepEqual(run.text, []);
});

test('Claude SDK reports a full context window and other failures', async (context) => {
  const { thread, queries } = setup(context);
  const full = turn(thread);
  const query = await sent(queries);
  query.emit(result({ is_error: true, result: 'Prompt is too long' }));
  await assert.rejects(full.done, ContextWindowError);
  const failed = turn(thread);
  await sent(queries, 2);
  query.emit(result({ subtype: 'error_during_execution', is_error: true, errors: ['private detail'] }));
  await assert.rejects(failed.done, { code: 'INTERNAL', message: 'Claude Code could not finish the request. Check its setup and try again.' });
  const cut = turn(thread);
  await sent(queries, 3);
  query.emit(result({ stop_reason: 'max_tokens' }));
  await assert.rejects(cut.done, { message: 'Claude Code ended the response: max_tokens.' });
});

test('Claude SDK does not let a turn Claude started itself end the person’s turn', async (context) => {
  const { thread, queries } = setup(context);
  const run = turn(thread);
  const query = await sent(queries);
  query.emit(result({ origin: { kind: 'task-notification' } }));
  query.emit(delta('mine'));
  query.emit(result());
  await run.done;
  assert.deepEqual(run.text, ['mine']);
});

test('Claude SDK times out a silent turn', async (context) => {
  const { thread, queries } = setup(context, 50);
  const run = turn(thread);
  await assert.rejects(run.done, code('TIMEOUT'));
  assert.ok(queries[0]!.calls.includes('close'));
});

/** A running turn with its query, for calling what the SDK would call. */
async function asking(context: TestContext, overrides: Partial<TurnContext> = {}, promptMs?: number, tools?: ToolRegistry) {
  const sdk = fakeClaudeSdk();
  const thread = claudeAgent('/opt/claude', '/work', [], () => {}, undefined, tools, undefined, false, sdk.load, promptMs);
  context.after(() => thread.close());
  const controller = new AbortController();
  const cards: { description: string; details?: string; subject?: ApprovalSubject; signal?: AbortSignal }[] = [];
  const notices: string[] = [];
  const done = thread.run({ prompt: 'Go', scenario: 'reply' }, {
    signal: controller.signal,
    emitText: () => {},
    emitNotice: (text) => { notices.push(text); },
    requestApproval: async (description, details, signal, subject) => { cards.push({ description, details, subject, signal }); return 'approved'; },
    ...overrides,
  });
  done.catch(() => {});
  const query = await sent(sdk.queries);
  const ask = (tool: string, input: Record<string, unknown>, extra: object = {}) =>
    query.options.canUseTool!(tool, input, { signal: new AbortController().signal, toolUseID: 't', requestId: 'r', ...extra });
  const form = (request: object) => query.options.onElicitation!({ serverName: 'jira', message: 'Which one?', ...request },
    { signal: new AbortController().signal, requestId: 'r' });
  return { query, ask, form, done, controller, cards, notices };
}

test('Claude SDK asks before a tool runs and returns the answer', async (context) => {
  const outcomes: ApprovalOutcome[] = ['approved', 'denied', { note: 'Test it first' }];
  const titles: string[] = [];
  const { ask, query, done } = await asking(context, { requestApproval: async (title) => { titles.push(title); return outcomes.shift()!; } });
  const input = { command: 'ls' };
  assert.deepEqual(await ask('Bash', input, { title: 'Claude wants to run ls' }), { behavior: 'allow', updatedInput: input });
  assert.equal((await ask('Bash', input))?.behavior, 'deny');
  assert.deepEqual(await ask('ExitPlanMode', { plan: '1. Do it' }),
    { behavior: 'deny', message: 'The user wants changes to the plan before you start: Test it first' });
  assert.deepEqual(titles, ['Claude wants to run ls', 'Claude Code wants to use Bash', 'Claude Code wants to use ExitPlanMode']);
  query.emit(result());
  await done;
  assert.equal((await ask('Bash', input))?.behavior, 'deny');
});

test('Claude SDK shows the exact request, and a plan as a plan', async (context) => {
  const { ask, cards } = await asking(context);
  await ask('Write', { file_path: '/work/a.ts', content: 'one\ntwo' });
  await ask('ExitPlanMode', { plan: '# Plan\n1. Do it' });
  assert.match(cards[0]!.details!, /"tool": "Write"[\s\S]*one\ntwo/);
  assert.deepEqual(cards[0]!.subject, { edits: ['/work/a.ts'] });
  assert.deepEqual([cards[1]!.details, cards[1]!.subject], ['# Plan\n1. Do it', 'plan']);
});

test('Claude SDK lets through a request too large to show only where Yokai approves it', async (context) => {
  const { ask, cards, notices } = await asking(context, { approves: (subject) => typeof subject === 'object' });
  const input = { file_path: '/work/a.ts', content: 'x'.repeat(agentLimits.agentApprovalDetails) };
  assert.equal((await ask('Write', input))?.behavior, 'allow');
  assert.deepEqual([cards.length, notices], [1, []]);
});

test('Claude SDK denies a request too large to show', async (context) => {
  const { ask, cards, notices } = await asking(context);
  assert.equal((await ask('Write', { content: 'x'.repeat(agentLimits.agentApprovalDetails) }))?.behavior, 'deny');
  assert.equal(cards.length, 0);
  assert.match(notices[0]!, /so it denied the request\. Nothing was run\./);
});

test('Claude SDK asks about one tool at a time', async (context) => {
  let open = 0;
  let most = 0;
  const { ask } = await asking(context, {
    requestApproval: async () => { most = Math.max(most, ++open); await sleep(10); open--; return 'approved'; },
  });
  const answers = await Promise.all([ask('Bash', { command: 'a' }), ask('Bash', { command: 'b' })]);
  assert.deepEqual([answers.map((answer) => answer?.behavior), most], [['allow', 'allow'], 1]);
});

test('Claude SDK stop with a card open closes it and denies', async (context) => {
  let cardSignal: AbortSignal | undefined;
  const { ask, controller, query, done } = await asking(context, {
    requestApproval: (_title, _details, signal) => new Promise((resolve) => {
      cardSignal = signal;
      signal!.addEventListener('abort', () => resolve('expired'), { once: true });
    }),
  });
  const answer = ask('Bash', { command: 'a' });
  await until(() => cardSignal);
  controller.abort();
  assert.equal((await answer)?.behavior, 'deny');
  assert.equal(cardSignal!.aborted, true);
  query.emit(result({ subtype: 'error_during_execution', is_error: true, errors: [] }));
  await assert.rejects(done, code('CANCELLED'));
});

test('Claude SDK does not count the person’s time against the deadline', async (context) => {
  const { ask, query, done } = await asking(context, {
    requestApproval: async () => { await sleep(200); return 'approved'; },
  }, 100);
  assert.equal((await ask('Bash', { command: 'a' }))?.behavior, 'allow');
  query.emit(result());
  await done;
});

const questionInput = { questions: [
  { question: 'Which color?', header: 'Color', multiSelect: false, options: [{ label: 'Red', description: 'Warm' }, { label: 'Blue', description: 'Cool' }] },
  { question: 'Which sizes?', header: 'Size', multiSelect: true, options: [{ label: 'S', description: 'Small' }, { label: 'L', description: 'Large' }] },
] };

test('Claude SDK asks Claude’s questions and returns the answers by question', async (context) => {
  let asked: AgentQuestion[] = [];
  const { ask } = await asking(context, {
    requestAnswers: async (questions) => { asked = questions; return [{ picks: [], text: 'Green' }, { picks: ['S', 'L'] }]; },
  });
  const answer = await ask('AskUserQuestion', questionInput);
  assert.deepEqual(answer, { behavior: 'allow', updatedInput: { ...questionInput, answers: { 'Which color?': 'Green', 'Which sizes?': 'S, L' } } });
  assert.deepEqual(asked.map(({ title, prompt, multiple, otherKey }) => [title, prompt, multiple, Boolean(otherKey)]),
    [['Color', 'Which color?', undefined, true], ['Size', 'Which sizes?', true, true]]);
  assert.deepEqual(asked[0]!.options?.[0], { value: 'Red', label: 'Red', description: 'Warm' });
});

test('Claude SDK denies questions that are skipped or cannot be shown', async (context) => {
  const { ask, notices } = await asking(context, { requestAnswers: async () => 'skipped' });
  assert.equal((await ask('AskUserQuestion', questionInput))?.behavior, 'deny');
  assert.equal((await ask('AskUserQuestion', { questions: 'no' }))?.behavior, 'deny');
  assert.equal(notices.length, 1);
});

test('Claude SDK shows a server’s form and declines one it cannot show', async (context) => {
  const { form, notices } = await asking(context, { requestAnswers: async () => [{ picks: ['a'] }] });
  const schema = { type: 'object', properties: { pick: { type: 'string', enum: ['a', 'b'] } } };
  assert.deepEqual(await form({ mode: 'form', requestedSchema: schema }), { action: 'accept', content: { pick: 'a' } });
  assert.deepEqual(await form({ mode: 'form', requestedSchema: { type: 'object', properties: { on: { type: 'boolean' } } } }), { action: 'decline' });
  assert.deepEqual(await form({ mode: 'url', url: 'https://example.com' }), { action: 'decline' });
  assert.equal(notices.length, 2);
});

test('a Claude Code too old for a tool server still starts, without one', async (context) => {
  const sdk = fakeClaudeSdk({ refusesTools: true });
  const thread = claudeAgent('/opt/claude', '/work', [], () => {}, undefined, { list: () => [], invoke: async () => ({}) }, undefined, false, sdk.load);
  context.after(() => thread.close());
  const done = thread.run({ prompt: 'Go', scenario: 'reply' },
    { signal: new AbortController().signal, emitText: () => {}, requestApproval: async () => 'approved' });
  while (!sdk.queries[1]?.prompts.length) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(sdk.queries[0]!.options.mcpServers);
  assert.equal(sdk.queries[1]!.options.mcpServers, undefined);
  sdk.queries[1]!.emit(result());
  await done;
});

test('Claude SDK offers Yokai’s tools without asking twice', async (context) => {
  const registry: ToolRegistry = {
    list: () => [{ id: 'test.echo', title: 'Echo', sideEffects: 'none', inputSchema: { type: 'object', properties: {} } }] as never,
    invoke: async () => ({}) as never,
  };
  const { query } = await asking(context, {}, undefined, registry);
  assert.deepEqual(query.options.allowedTools, ['mcp__yokai']);
  const server = query.options.mcpServers?.yokai as { type: string; url: string; headers: Record<string, string> };
  assert.equal(server.type, 'http');
  assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
  assert.match(server.headers.Authorization!, /^Bearer /);
  const told = query.options.systemPrompt as { preset: string; append: string };
  assert.equal(told.preset, 'claude_code');
  assert.match(told.append, /running in Yokai.*through Claude Code/);
  assert.match(told.append, /show_html/);
});

type ToolUpdate = Pick<AgentToolCall, 'id'> & Partial<AgentToolCall>;

/** Runs one turn over `messages` and returns each tool row as it ends up, plus the plans shown. */
async function activity(context: TestContext, messages: object[]) {
  const rows = new Map<string, ToolUpdate>();
  const statuses: (string | undefined)[] = [];
  const plans: AgentPlanStep[][] = [];
  const { query, done } = await asking(context, {
    emitTool: (update) => {
      statuses.push(update.status);
      const defined = Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined));
      rows.set(update.id, { ...rows.get(update.id), ...defined } as ToolUpdate);
    },
    emitPlan: (steps) => { plans.push(steps); },
  });
  for (const message of messages) query.emit(message);
  query.emit(result());
  await done;
  return { rows: [...rows.values()], statuses, plans };
}

test('Claude SDK shows a command, how it went and what it printed', async (context) => {
  const { rows, statuses } = await activity(context, [
    toolUse('a', 'Bash', { command: 'pnpm test' }), toolResult('a', [{ type: 'text', text: 'ok' }]),
    toolUse('b', 'Bash', { command: 'false' }), toolResult('b', 'x'.repeat(agentActivityLimits.toolOutput) + 'failed here', { is_error: true }),
  ]);
  const [ok, failed] = rows;
  assert.deepEqual([ok!.kind, ok!.title, ok!.command, ok!.terminalOutput, ok!.status], ['execute', 'pnpm test', 'pnpm test', 'ok', 'completed']);
  assert.equal(failed!.status, 'failed');
  assert.ok(failed!.terminalOutput!.startsWith('…') && failed!.terminalOutput!.endsWith('failed here'));
  assert.deepEqual(statuses, ['in_progress', 'completed', 'in_progress', 'failed']);
});

test('Claude SDK shows reads, edits and new and replaced files', async (context) => {
  const long = 'y'.repeat(agentActivityLimits.toolDetails + 1);
  const { rows } = await activity(context, [
    toolUse('r', 'Read', { file_path: '/work/src/a.ts' }),
    toolUse('e', 'Edit', { file_path: '/work/a.ts', old_string: 'one', new_string: long }),
    toolUse('n', 'Write', { file_path: '/work/new.ts', content: 'fresh' }),
    toolResult('n', 'created', { output: { type: 'create', originalFile: null } }),
    toolUse('w', 'Write', { file_path: '/work/old.ts', content: 'after' }),
    toolResult('w', 'updated', { output: { type: 'update', originalFile: 'before' } }),
    toolUse('m', 'mcp__jira__search', { q: 'x' }),
  ]);
  const [read, edit, created, replaced, other] = rows;
  assert.deepEqual([read!.kind, read!.title, read!.paths], ['read', 'Read a.ts', [{ path: '/work/src/a.ts' }]]);
  assert.equal(edit!.kind, 'edit');
  assert.deepEqual([edit!.diffs![0]!.before, edit!.diffs![0]!.truncated], ['one', true]);
  assert.ok(edit!.diffs![0]!.after.length <= agentActivityLimits.toolDetails);
  assert.deepEqual(created!.diffs, [{ path: '/work/new.ts', before: null, after: 'fresh' }]);
  assert.deepEqual(replaced!.diffs, [{ path: '/work/old.ts', before: 'before', after: 'after' }]);
  assert.equal(other!.title, 'jira · search');
});

test('Claude SDK says what each of its own tools did', async (context) => {
  const { rows } = await activity(context, [
    toolUse('g', 'Grep', { pattern: 'shared', path: '/work/src' }), toolResult('g', 'a', { output: { mode: 'files_with_matches', numFiles: 2, filenames: [] } }),
    toolUse('f', 'Glob', { pattern: '**/*.ts' }), toolResult('f', 'a', { output: { numFiles: 100, truncated: true, filenames: [] } }),
    toolUse('u', 'WebFetch', { url: 'https://user:pass@www.example.com/docs/?key=1', prompt: 'x' }),
    toolUse('w', 'WebSearch', { query: 'node mkdtemp' }),
    toolUse('t', 'Agent', { description: 'Check the suites', subagent_type: 'Explore', prompt: 'x' }),
    toolUse('m', 'mcp__jira__get_issue', { apiKey: 'hidden', key: 'DESK-214' }),
    toolUse('b', 'Bash', { command: 'pnpm test', description: 'Run the tests' }),
    toolUse('o', 'KillShell', { shell_id: '1' }),
  ]);
  assert.deepEqual(rows.map(({ about }) => about), [
    { action: 'search', subject: 'shared', place: '/work/src' }, { action: 'find', subject: '**/*.ts' },
    { action: 'fetch', subject: 'example.com/docs' }, { action: 'web', subject: 'node mkdtemp' },
    { action: 'agent', subject: 'Check the suites', place: 'Explore' }, { action: 'tool', subject: 'Get issue', place: 'Jira', argument: 'DESK-214' },
    { action: 'run', subject: 'pnpm test', purpose: 'Run the tests' }, undefined,
  ]);
  // A search that stopped early has no true count.
  assert.deepEqual(rows.slice(0, 2).map(({ result }) => result), ['2 files', undefined]);
});

test('Claude SDK shows to-do and task calls as the plan, not as tool rows', async (context) => {
  const { rows, plans } = await activity(context, [
    toolUse('t', 'TodoWrite', { todos: [{ content: 'Read', status: 'completed' }, { content: 'Fix', status: 'in_progress' }] }),
    toolResult('t', 'ok'),
    toolUse('c', 'TaskCreate', { subject: 'Test', description: 'd' }),
    toolResult('c', 'ok', { output: { task: { id: '1', subject: 'Test' } } }),
    toolUse('u', 'TaskUpdate', { taskId: '1', status: 'completed' }),
    toolResult('u', 'ok'),
  ]);
  assert.deepEqual(rows, []);
  assert.deepEqual(plans[0], [{ content: 'Read', status: 'completed' }, { content: 'Fix', status: 'in_progress' }]);
  assert.deepEqual(plans.at(-1), [{ content: 'Test', status: 'completed' }]);
});

test('Claude SDK leaves subagent tool calls and unknown results off the turn', async (context) => {
  const { rows } = await activity(context, [
    toolUse('s', 'Bash', { command: 'inner' }, 'agent-1'), toolResult('s', 'out', { parent: 'agent-1' }),
    toolResult('earlier', 'from another turn'),
  ]);
  assert.deepEqual(rows, []);
});

test('Claude SDK shows a page’s call as soon as Claude starts writing it', async (context) => {
  const sdk = fakeClaudeSdk();
  const factory = () => {
    const thread = claudeAgent('/opt/claude', '/work', [], () => {}, undefined, undefined, undefined, false, sdk.load);
    context.after(() => thread.close());
    return thread;
  };
  const sessions = new AgentSessions(factory, () => {}, { claude: factory });
  const id = sessions.create('claude', ['/work']);
  sessions.send({ sessionId: id, prompt: 'Draw', scenario: 'reply' });
  const query = await sent(sdk.queries);
  query.emit({ type: 'stream_event', parent_tool_use_id: null,
    event: { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'page', name: 'mcp__yokai__show_html', input: {} } } });
  const turnOf = () => sessions.snapshot().sessions[0]!.turns[0]!;
  const calls = await until(() => turnOf().toolCalls);
  assert.deepEqual(calls.map(({ title, status }) => [title, status]), [['yokai · show_html', 'in_progress']]);
  // The whole block that follows is the same call.
  query.emit(toolUse('page', 'mcp__yokai__show_html', { title: 'Chart', html: '<p>Chart</p>' }));
  query.emit(toolResult('page', 'Shown'));
  query.emit(result());
  await until(() => turnOf().status === 'completed');
  assert.deepEqual(turnOf().toolCalls!.map(({ status }) => status), ['completed']);
});

test('Claude SDK keeps odd and oversized tool input within the thread’s limits', async (context) => {
  const sdk = fakeClaudeSdk();
  const factory = () => {
    const thread = claudeAgent('/opt/claude', '/work', [], () => {}, undefined, undefined, undefined, false, sdk.load);
    context.after(() => thread.close());
    return thread;
  };
  const sessions = new AgentSessions(factory, (snapshot) => { agentSnapshotSchema.parse(snapshot); }, { claude: factory });
  const id = sessions.create('claude', ['/work']);
  sessions.send({ sessionId: id, prompt: 'Go', scenario: 'reply' });
  const query = await sent(sdk.queries);
  query.emit(toolUse('big', 'n'.repeat(1000), { blob: 'z'.repeat(200 * 1024) }));
  query.emit(toolUse('nul', 'Read', { file_path: '/work/\0bad' }));
  query.emit(toolUse('long', 'Bash', { command: 'c'.repeat(5000) }));
  query.emit(toolResult('long', 'o'.repeat(100_000)));
  query.emit(toolUse('id'.repeat(400), 'Bash', { command: 'skipped' }));
  query.emit(result());
  const turnOf = () => sessions.snapshot().sessions[0]!.turns[0]!;
  await until(() => turnOf().status === 'completed');
  agentSnapshotSchema.parse(sessions.snapshot());
  assert.equal(turnOf().toolCalls!.length, 3);
});

const account: FakeAccount = {
  models: [
    { value: 'default', displayName: 'Default', description: '' },
    { value: 'opus', displayName: 'Opus', description: '', supportsEffort: true, supportedEffortLevels: ['low', 'high'], supportsAutoMode: true },
  ],
  commands: [{ name: '/review', description: ' Review it ', argumentHint: '' }, { name: 'two words', description: '', argumentHint: '' }],
  usage: { totalTokens: 1200, maxTokens: 200_000 },
};

function configured(context: TestContext, options: { fake?: FakeAccount; model?: string; settings?: object; ephemeral?: boolean; tools?: ToolRegistry } = {}) {
  const sdk = fakeClaudeSdk(options.fake ?? account);
  const published: (AgentModels | undefined)[] = [];
  const thread = claudeAgent('/opt/claude', '/work', [], (models) => { published.push(models); }, options.model, options.tools,
    options.settings, options.ephemeral, sdk.load);
  context.after(() => thread.close());
  return { ...sdk, thread, published, latest: () => published.at(-1)! };
}

async function complete(setup: ReturnType<typeof configured>, extra: object = {}) {
  const run = turn(setup.thread);
  const query = await sent(setup.queries);
  query.emit(result(extra));
  await run.done;
  return query;
}

test('Claude SDK lists models, effort and where Auto is missing without sending a prompt', async () => {
  const sdk = fakeClaudeSdk(account);
  const catalog = await claudeCatalog(sdk.load, '/opt/claude', '/work', [], new AbortController().signal);
  assert.equal(catalog.current, 'default');
  assert.deepEqual(catalog.options.map(({ id }) => id), ['default', 'opus']);
  assert.equal(catalog.effort, undefined);
  assert.deepEqual([catalog.planMode, catalog.asksAt, catalog.modelsWithoutAuto], [false, ['auto'], ['default']]);
  assert.deepEqual(catalog.modelEfforts, [{ modelId: 'opus', options: [
    { id: 'low', name: 'Low' }, { id: 'high', name: 'High' },
  ] }]);
  assert.deepEqual([sdk.queries[0]!.prompts.length, sdk.queries[0]!.calls], [0, ['close']]);
  const opus = await claudeCatalog(sdk.load, '/opt/claude', '/work', [], new AbortController().signal, 'opus');
  assert.deepEqual([opus.current, opus.effort && 'current' in opus.effort, opus.asksAt], ['opus', false, undefined]);
  const managed = fakeClaudeSdk({ ...account, settings: { disableAutoMode: 'disable', permissions: { disableBypassPermissionsMode: 'disable' } } });
  const limited = await claudeCatalog(managed.load, '/opt/claude', '/work', [], new AbortController().signal, 'opus');
  assert.deepEqual([limited.asksAt, limited.modelsWithoutAuto], [['auto', 'full'], ['default', 'opus']]);
});

test('Claude SDK lists its default under the name of the model it stands for', async (context) => {
  const opus = account.models![1]!;
  const fake: FakeAccount = { ...account, models: [
    { ...opus, value: 'default', displayName: 'Default (recommended)', resolvedModel: 'claude-opus' },
    { ...opus, resolvedModel: 'claude-opus' }, { value: 'haiku', resolvedModel: 'claude-haiku', displayName: 'Haiku', description: '' },
  ] };
  const list = (models = fake.models) => claudeCatalog(fakeClaudeSdk({ ...fake, models }).load, '/opt/claude', '/work', [], new AbortController().signal);
  const catalog = await list();
  assert.deepEqual([catalog.current, catalog.options.map(({ name }) => name)], ['opus', ['Opus', 'Haiku']]);
  assert.deepEqual([catalog.modelEfforts.map(({ modelId }) => modelId), catalog.modelsWithoutAuto], [['opus'], ['haiku']]);
  // A configured model that is not listed keeps its row, under its own name.
  const other = await list([{ ...fake.models![0]!, resolvedModel: 'claude-other' }, ...fake.models!.slice(1)]);
  assert.deepEqual([other.current, other.options[0]], ['default', { id: 'default', name: 'claude-other' }]);

  // The settings decide over the row Claude Code recommends, by alias or by full name.
  for (const model of ['haiku', 'claude-haiku']) {
    const set = await claudeCatalog(fakeClaudeSdk({ ...fake, settings: { model } }).load, '/opt/claude', '/work', [], new AbortController().signal);
    assert.deepEqual([set.current, set.options.map(({ name }) => name)], ['haiku', ['Opus', 'Haiku']]);
  }
  const unlisted = await claudeCatalog(fakeClaudeSdk({ ...fake, settings: { model: 'opusplan' } }).load, '/opt/claude', '/work', [], new AbortController().signal);
  assert.deepEqual([unlisted.current, unlisted.options.map(({ name }) => name)], ['default', ['opusplan', 'Opus', 'Haiku']]);
  const onHaiku = configured(context, { fake: { ...fake, settings: { model: 'haiku' } } });
  const running = await complete(onHaiku);
  assert.deepEqual([running.options.model, onHaiku.latest().current], [undefined, 'haiku']);
  await onHaiku.thread.setModel!('opus');
  assert.deepEqual(running.calls.filter((call) => call.startsWith('setModel')), ['setModel:opus']);

  // A thread saved with the default still leaves the choice to Claude Code.
  const saved = configured(context, { fake, model: 'default' });
  const query = await complete(saved);
  assert.deepEqual([query.options.model, saved.latest().current], [undefined, 'opus']);
  assert.equal(query.calls.some((call) => call.startsWith('setModel')), false);
  await saved.thread.setModel!('haiku');
  await saved.thread.setModel!('opus');
  assert.deepEqual(query.calls.filter((call) => call.startsWith('setModel')), ['setModel:haiku', 'setModel:opus']);
});

test('Claude SDK names the effort a model runs at, from its settings and then from the session', async (context) => {
  const levels = { supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'], description: '' };
  const fake: FakeAccount = { ...account, models: [
    { ...levels, value: 'default', displayName: 'Default (recommended)', resolvedModel: 'claude-opus' },
    { ...levels, value: 'opus', displayName: 'Opus', resolvedModel: 'claude-opus' }, { ...levels, value: 'haiku', displayName: 'Haiku', resolvedModel: 'claude-haiku' },
  ] };
  const efforts = async (extra: FakeAccount) => {
    const catalog = await claudeCatalog(fakeClaudeSdk({ ...fake, ...extra }).load, '/opt/claude', '/work', [], new AbortController().signal);
    return [catalog.current, ...catalog.modelEfforts.map(({ recommended }) => recommended)];
  };
  assert.deepEqual(await efforts({}), ['opus', undefined, undefined]);
  const settings = { effortLevel: 'medium', modelSettings: { 'claude-haiku': { effortLevel: 'low' }, 'claude-opus': {} } };
  assert.deepEqual(await efforts({ settings }), ['opus', 'medium', 'low']);
  // What the session says it runs with, such as a level set in the environment, comes before the files.
  assert.deepEqual(await efforts({ settings, applied: { model: 'claude-haiku', effort: 'high' } }), ['haiku', 'medium', 'high']);
  assert.deepEqual(await efforts({ settings, applied: { unexpected: true } }), ['opus', 'medium', 'low']);

  // A thread saved with the old Default asks for no level.
  const saved = configured(context, { fake: { ...fake, settings, applied: { model: 'claude-opus', effort: 'high' } }, settings: { effort: 'default' } });
  const query = await complete(saved);
  assert.deepEqual([query.options.effort, saved.latest().effort?.current], [undefined, 'high']);
  await saved.thread.setModel!('opus', { effort: 'low' });
  assert.equal(saved.latest().effort?.current, 'low');
});

/** One turn at an access level, answered at once. Returns the calls it made to change the permission mode. */
async function at(setup: ReturnType<typeof configured>, access?: AccessLevel) {
  const { queries } = setup;
  const before = queries[0]?.calls.length ?? 0;
  const prompts = queries[0]?.prompts.length ?? 0;
  const done = setup.thread.run({ prompt: 'Hi', scenario: 'reply', ...(access && { access }) },
    { signal: new AbortController().signal, emitText: () => {}, requestApproval: async () => 'denied' });
  await until(() => (queries[0]?.prompts.length ?? 0) > prompts);
  queries[0]!.emit(result());
  await done;
  return queries[0]!.calls.slice(before).filter((call) => call.startsWith('mode:'));
}

test('Claude SDK names the permission mode itself and uses Auto only for the Auto level', async (context) => {
  // The person's own default mode never decides.
  const thread = configured(context, { fake: { ...account, settings: { permissions: { defaultMode: 'acceptEdits' } } }, model: 'opus' });
  assert.deepEqual(await at(thread), []);
  assert.equal(thread.queries[0]!.options.permissionMode, 'default');
  assert.deepEqual([await at(thread, 'auto'), await at(thread, 'full'), await at(thread, 'edit')], [['mode:auto'], ['mode:default'], []]);
  // A mode Claude reports on its own is taken back.
  thread.queries[0]!.emit({ type: 'system', subtype: 'status', status: null, permissionMode: 'bypassPermissions' });
  await sleep(20);
  assert.deepEqual(await at(thread, 'full'), ['mode:default']);

  const without = configured(context);
  assert.deepEqual(await at(without, 'auto'), []);
  assert.equal(without.latest()?.asksAt?.includes('auto') ?? true, true);
});

test('Claude SDK plans when asked and goes back to the level when the plan is approved', async (context) => {
  const thread = configured(context, { model: 'opus', settings: { planMode: true, effort: 'high' } });
  assert.deepEqual(await at(thread, 'auto'), []);
  const [query] = thread.queries;
  assert.deepEqual([query!.options.model, query!.options.permissionMode, query!.options.effort], ['opus', 'plan', 'high']);
  query!.emit({ type: 'system', subtype: 'status', status: null, permissionMode: 'default' });
  await until(() => query!.calls.includes('mode:auto'));
  assert.equal(thread.latest().planMode, false);
});

test('Claude SDK changes model, effort and planning in the running session', async (context) => {
  const thread = configured(context);
  const query = await complete(thread);
  await thread.thread.setModel!('opus', { effort: 'high', planMode: true });
  assert.deepEqual(query.calls.filter((call) => !call.startsWith('usage')), ['setModel:opus', 'flags:{"effortLevel":"high"}', 'mode:plan']);
  assert.deepEqual([thread.latest().current, thread.latest().effort?.current, thread.latest().planMode], ['opus', 'high', true]);
  await assert.rejects(thread.thread.setModel!('nope'), code('INVALID_INPUT'));
  await assert.rejects(thread.thread.setModel!('opus', { effort: 'max' }), code('INVALID_INPUT'));
  await assert.rejects(thread.thread.setModel!('opus', { contextLength: '1m' }), code('INVALID_INPUT'));
});

test('Claude SDK publishes slash commands and their changes', async (context) => {
  const thread = configured(context);
  const lists: AgentCommand[][] = [];
  thread.thread.watchCommands!((commands) => { lists.push(commands); });
  assert.deepEqual(await thread.thread.discoverCommands!(), [{ name: 'review', description: 'Review it' }]);
  const run = turn(thread.thread);
  const query = await sent(thread.queries);
  query.emit({ type: 'system', subtype: 'commands_changed', commands: [{ name: 'ship', description: 'Ship', argumentHint: '' }] });
  query.emit(result());
  await run.done;
  assert.deepEqual(lists.at(-1), [{ name: 'ship', description: 'Ship' }]);
});

test('Claude SDK reports context use and cost after a turn', async (context) => {
  const thread = configured(context);
  const reports: AgentUsage[] = [];
  thread.thread.watchUsage!((usage) => { reports.push(usage); });
  const query = await complete(thread, { total_cost_usd: 0.25 });
  await until(() => reports.length);
  assert.ok(query.calls.includes('usage:summary'));
  assert.deepEqual(reports, [{ used: 1200, size: 200_000, cost: { amount: 0.25, currency: 'USD' } }]);
});

test('Claude SDK reports what fills the context, with parts that add up to it', async (context) => {
  const report = async (categories: object[]) => {
    const thread = configured(context, { fake: { ...account, usage: { totalTokens: 1_000, maxTokens: 200_000, categories } } });
    const reports: AgentUsage[] = [];
    thread.thread.watchUsage!((usage) => { reports.push(usage); });
    await complete(thread);
    await until(() => reports.length);
    return reports[0]!;
  };
  const row = (id: string | undefined, tokens: number, kind = 'used') => ({ id, name: 'Any name', tokens, kind });
  const { parts, reserved } = await report([row('system_prompt', 100), row('messages', 600), row('custom_agents', 50), row(undefined, 25),
    row('mcp_tools_deferred', 9_000, 'deferred'), row('autocompact_buffer', 33_000, 'buffer'), row('free_space', 166_000, 'free')]);
  // What has no name of its own and what the rows leave out are both Other.
  assert.deepEqual(parts, [{ part: 'messages', tokens: 600 }, { part: 'system_prompt', tokens: 100 }, { part: 'other', tokens: 300 }]);
  assert.equal(reserved, 33_000);
  assert.equal((await report([row('messages', 5_000)])).parts, undefined);
});

test('Claude SDK reports plan limits from the account, then from replies, and has none for an API key', async (context) => {
  const watch = (limits?: object) => {
    const thread = configured(context, { fake: { ...account, limits } });
    const reports: PlanLimits[] = [];
    thread.thread.watchLimits!((report) => { reports.push(report); });
    return { thread, reports };
  };
  const resets_at = '2030-01-01T12:00:00.000Z';
  const resetsAt = Date.parse(resets_at);
  const plan = watch({ rate_limits_available: true, rate_limits: { five_hour: { utilization: 25, resets_at }, seven_day: { utilization: null, resets_at } } });
  await complete(plan.thread);
  await until(() => plan.reports.length === 2);
  assert.deepEqual(plan.reports[0], { session: { used: 25, resetsAt }, week: undefined });

  const key = watch({ rate_limits_available: false, rate_limits: null });
  await complete(key.thread);
  await until(() => key.reports.length);
  assert.deepEqual(key.reports[0], { session: undefined, week: undefined });

  // A reply counts in fractions and seconds, and names one window.
  const replies = watch();
  const run = turn(replies.thread.thread);
  const query = await sent(replies.thread.queries);
  const event = (rate_limit_info: object) => query.emit({ type: 'rate_limit_event', rate_limit_info });
  event({ status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.87, resetsAt: resetsAt / 1000 });
  event({ status: 'allowed', rateLimitType: 'seven_day' });
  event({ status: 'rejected', rateLimitType: 'seven_day', resetsAt: resetsAt / 1000 });
  event({ status: 'rejected', rateLimitType: 'seven_day_opus' });
  query.emit(result());
  await run.done;
  assert.deepEqual(replies.reports, [{ session: { used: 87, resetsAt } }, { week: { used: 100, resetsAt } }]);
});

test('Claude SDK sends images and text files as content blocks', async (context) => {
  const thread = configured(context);
  const done = thread.thread.run({ prompt: '', scenario: 'reply', attachments: [
    { kind: 'image', name: 'a.png', mimeType: 'image/png', data: 'aGVsbG8=' },
    { kind: 'text', name: 'n.txt', text: 'note' },
  ] }, { signal: new AbortController().signal, emitText: () => {}, requestApproval: async () => 'denied' });
  const query = await sent(thread.queries);
  assert.deepEqual(query.prompts[0]!.message.content, [
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aGVsbG8=' } },
    { type: 'text', text: 'Attached file n.txt:\n\nnote' },
  ]);
  query.emit(result());
  await done;
});

test('Claude SDK writes titles and summaries without tools, servers or a saved session', async (context) => {
  const registry: ToolRegistry = {
    list: () => [{ id: 'test.echo', title: 'Echo', sideEffects: 'none', inputSchema: { type: 'object', properties: {} } }] as never,
    invoke: async () => ({}) as never,
  };
  const thread = configured(context, { ephemeral: true, tools: registry });
  const query = await complete(thread);
  assert.deepEqual([query.options.tools, query.options.persistSession, query.options.strictMcpConfig, query.options.mcpServers],
    [[], false, true, undefined]);
});

async function steerable(context: TestContext) {
  const steers: ((prompt: string) => Promise<void>)[] = [];
  const asked = await asking(context, { enableSteering: (steer) => { steers.push(steer); } });
  await until(() => steers.length);
  let settled = false;
  asked.done.then(() => { settled = true; }, () => { settled = true; });
  const uuids = () => asked.query.prompts.map((message) => message.uuid!);
  return { ...asked, steers, uuids, settled: () => settled };
}

test('Claude SDK steers a running turn without interrupting it', async (context) => {
  const { steers, query, uuids, done } = await steerable(context);
  await steers[0]!('Also this');
  await until(() => query.prompts.length === 2);
  assert.equal(steers.length, 1);
  assert.deepEqual([query.prompts[1]!.priority, query.prompts[1]!.message.content], ['next', [{ type: 'text', text: 'Also this' }]]);
  query.emit(result({ user_message_uuids: uuids(), queued_turn_count: 0 }));
  await done;
  assert.equal(query.calls.includes('interrupt'), false);
  await assert.rejects(steers[0]!('Late'), { code: 'CANCELLED', message: 'This turn has ended.' });
});

test('Claude SDK stays in the turn until a late steer is answered', async (context) => {
  const { steers, query, uuids, settled, done } = await steerable(context);
  await steers[0]!('Also this');
  await until(() => query.prompts.length === 2);
  query.emit(result({ user_message_uuids: [uuids()[0]], queued_turn_count: 1 }));
  await sleep(20);
  assert.equal(settled(), false);
  query.emit(delta('And that too'));
  query.emit(result({ user_message_uuids: [uuids()[1]], queued_turn_count: 0 }));
  await done;
});

test('Claude SDK completes the turn if the follow-up for a steer never starts', async (context) => {
  const { steers, query, uuids, done } = await steerable(context);
  await steers[0]!('Also this');
  await until(() => query.prompts.length === 2);
  query.emit(result({ user_message_uuids: [uuids()[0]] }));
  await done;
});

test('Claude SDK stop with an unanswered steer closes the query so it cannot run later', async (context) => {
  const { steers, query, controller, done } = await steerable(context);
  await steers[0]!('Also this');
  controller.abort();
  await assert.rejects(done, code('CANCELLED'));
  assert.ok(query.calls.includes('close'));
});

const task = (subtype: string, taskId: string, extra: object = {}) => ({ type: 'system', subtype, task_id: taskId, ...extra });
const shell = task('task_started', 'sh1', { task_type: 'local_bash', description: 'Run the server', is_backgrounded: true });
const agent = task('task_started', 'ag1', {
  task_type: 'local_agent', description: 'Review', subagent_type: 'reviewer', prompt: 'Review the diff', is_backgrounded: true,
});

/** A turn whose background work is being watched. */
async function working(context: TestContext, fake: FakeAccount = {}) {
  const thread = configured(context, { fake });
  let rows: AgentWork[] = [];
  thread.thread.watchWork!((work) => { rows = work; });
  const run = turn(thread.thread);
  // Closing the thread after a test rejects a turn the test left running.
  run.done.catch(() => {});
  const query = await sent(thread.queries);
  const emit = async (...messages: object[]) => {
    for (const message of messages) query.emit(message);
    await sleep(10);
    return rows;
  };
  const end = async () => { query.emit(result()); await run.done; };
  return { ...thread, run, query, emit, end, rows: () => rows };
}

test('Claude SDK lists background shells and subagents and follows them after the turn', async (context) => {
  const { emit, end, run } = await working(context);
  let rows = await emit(shell, agent);
  assert.deepEqual(rows.map(({ kind, name, status, canStop, task }) => [kind, name, status, canStop, task]), [
    ['shell', 'Run the server', 'running', true, 'Run the server'],
    ['subagent', 'reviewer', 'running', true, 'Review the diff'],
  ]);
  const ids = rows.map(({ id }) => id);
  await end();
  rows = await emit(
    task('task_progress', 'ag1', { description: 'Review', last_tool_name: 'Read' }),
    task('task_updated', 'sh1', { patch: { status: 'completed' } }),
    task('task_notification', 'sh1', { status: 'completed', summary: 'Server stopped' }),
    delta('Claude reporting on its own'),
  );
  assert.deepEqual(rows.map(({ id }) => id), ids);
  assert.deepEqual(rows.map(({ status, canStop, output, progress }) => [status, canStop, output, progress]), [
    ['completed', false, 'Server stopped', undefined], ['running', true, undefined, 'Read'],
  ]);
  assert.deepEqual(run.text, []);
});

test('Claude SDK leaves foreground and housekeeping tasks out of background work', async (context) => {
  const { emit, rows } = await working(context);
  await emit(
    task('task_started', 'fg', { task_type: 'local_bash', description: 'pnpm test', is_backgrounded: false }),
    task('task_started', 'amb', { task_type: 'local_bash', description: 'watcher', is_backgrounded: true, ambient: true }),
    task('task_notification', 'fg', { status: 'completed', summary: '' }),
  );
  assert.deepEqual(rows(), []);
});

test('Claude SDK lists a task once it moves to the background, with its owner', async (context) => {
  const { emit } = await working(context);
  let rows = await emit(agent,
    task('task_started', 'slow', { task_type: 'local_bash', description: 'Long build', is_backgrounded: false, parent_task_id: 'ag1' }),
    task('task_updated', 'slow', { patch: { is_backgrounded: true } }));
  assert.deepEqual(rows.map(({ name, owner }) => [name, owner]), [['reviewer', undefined], ['Long build', 'reviewer']]);
  rows = await emit({ type: 'system', subtype: 'background_tasks_changed', tasks: [
    { task_id: 'ag1', task_type: 'local_agent', description: 'Review' },
    { task_id: 'late', task_type: 'local_bash', description: 'Found in the list' },
  ] });
  assert.deepEqual(rows.map(({ name, status }) => [name, status]),
    [['reviewer', 'running'], ['Long build', 'completed'], ['Found in the list', 'running']]);
});

test('Claude SDK stops a background task and waits for Claude to confirm it', async (context) => {
  const { emit, thread, query, rows } = await working(context);
  const [row] = await emit(shell);
  await thread.stopWork!(row!.id);
  assert.ok(query.calls.includes('stopTask:sh1'));
  assert.deepEqual([rows()[0]!.status, rows()[0]!.canStop], ['stopping', false]);
  await emit(task('task_notification', 'sh1', { status: 'stopped', summary: '' }));
  assert.equal(rows()[0]!.status, 'stopped');
  await assert.rejects(thread.stopWork!(row!.id), code('NOT_FOUND'));
});

test('Claude SDK keeps a task running when the stop fails, and marks it disconnected with the process', async (context) => {
  const { emit, thread, query, rows, run } = await working(context, { stopFails: true });
  const [row] = await emit(shell);
  await assert.rejects(thread.stopWork!(row!.id), code('INTERNAL'));
  assert.deepEqual([rows()[0]!.status, rows()[0]!.canStop], ['running', true]);
  query.end(new Error('exit'));
  await assert.rejects(run.done, code('HOST_EXITED'));
  assert.deepEqual([rows()[0]!.status, rows()[0]!.canStop], ['disconnected', false]);
});

test('Claude SDK keeps a bounded number of tasks, dropping finished ones first', async (context) => {
  const { emit } = await working(context);
  const many = Array.from({ length: agentActivityLimits.work }, (_, index) =>
    task('task_started', `t${index}`, { task_type: 'local_bash', description: `job ${index} ${'x'.repeat(500)}`, is_backgrounded: true }));
  await emit(...many, task('task_notification', 't0', { status: 'completed', summary: '' }));
  const rows = await emit(task('task_started', 'new', { task_type: 'local_bash', description: 'newest', is_backgrounded: true }));
  assert.equal(rows.length, agentActivityLimits.work);
  assert.equal(rows.at(-1)!.name, 'newest');
  assert.equal(rows.some(({ name }) => name.startsWith('job 0 ')), false);
  assert.ok(rows.every(({ name }) => name.length <= agentActivityLimits.label));
});

test('Claude SDK keeps the late-steer fallback while background work reports', async (context) => {
  const { steers, query, uuids, done } = await steerable(context);
  await steers[0]!('Also this');
  await until(() => query.prompts.length === 2);
  query.emit(result({ user_message_uuids: [uuids()[0]] }));
  await sleep(20);
  query.emit(task('task_progress', 'ag1', { description: 'Review' }));
  await done;
});

test('Claude SDK resumes a saved session, and says so when it is gone', async (context) => {
  const thread = configured(context);
  await thread.thread.resume!('saved-1');
  assert.equal(thread.queries[0]!.options.resume, 'saved-1');
  assert.equal(thread.thread.resumableSession!(), 'saved-1');
  const gone = configured(context, { fake: { ...account, transcript: [] } });
  await assert.rejects(gone.thread.resume!('saved-2'), code('NOT_FOUND'));
  assert.equal(gone.queries.length, 0);
});

test('Claude SDK forks a session at a reply and continues in the copy', async (context) => {
  const thread = configured(context);
  const fork = await thread.thread.fork!('source', 'uuid-a1');
  assert.deepEqual(thread.forks, [{ id: 'source', options: { upToMessageId: 'uuid-a1', dir: '/work' } }]);
  assert.equal(fork.sessionId, 'fork-of-source');
  assert.equal(thread.queries[0]!.options.resume, 'fork-of-source');
  assert.equal(thread.thread.resumableSession!(), 'fork-of-source');
  assert.equal(fork.models.options.length > 0, true);
});

test('Claude SDK gives the last reply of a turn as its fork point, subagents aside', async (context) => {
  const ids: string[] = [];
  const asked = await asking(context, { recordTurnId: (id) => { ids.push(id); } });
  asked.query.emit(assistant('a1', 'one'));
  asked.query.emit(assistant('a2', 'inside', { parent_tool_use_id: 'sub' }));
  asked.query.emit(assistant('a3', 'two'));
  asked.query.emit(assistant('a4', 'inside again', { parent_tool_use_id: 'sub' }));
  asked.query.emit(result());
  await asked.done;
  assert.deepEqual(ids, ['uuid-a1', 'uuid-a3']);
});

const exchange = (prompt: string, ...replies: string[]) => ({ provider: 'claude' as const, id: `turn-${prompt}`, prompt,
  status: 'completed' as const, response: replies.join('') });

test('Claude SDK recovers fork points only for exchanges it can match exactly', async (context) => {
  const transcript = [
    saved('user', 'u1', 'first'), saved('assistant', 'a1', 'Ans'),
    saved('user', 'tool', [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }]),
    saved('assistant', 'a2', 'wer'), saved('assistant', 'sub', 'ignored', 'task'),
    saved('user', 'u2', [{ type: 'text', text: 'second' }]), saved('assistant', 'a3', 'Reply'),
  ];
  const thread = configured(context, { fake: { ...account, transcript } });
  await thread.thread.resume!('saved-1');
  const turns = [exchange('first', 'Answer'), exchange('second', 'Reply')];
  assert.deepEqual(await thread.thread.recoverForkPoints!(turns), { 'turn-first': 'a2', 'turn-second': 'a3' });
  assert.deepEqual(await thread.thread.recoverForkPoints!([{ ...turns[0]!, response: 'Changed' }, turns[1]!]), { 'turn-second': 'a3' });
  assert.deepEqual(await thread.thread.recoverForkPoints!([turns[0]!, { ...turns[1]!, steers: ['more'] }]), { 'turn-first': 'a2' });
  assert.deepEqual(await thread.thread.recoverForkPoints!([turns[1]!]), {});
  assert.deepEqual(await thread.thread.recoverForkPoints!([{ ...turns[0]!, provider: 'codex' as never }, turns[1]!]), {});
});

test('a Claude thread that can fork is forked as a Claude thread, and one that cannot is refused', async () => {
  const sessionId = randomUUID();
  const turnId = randomUUID();
  const stub = (fork: boolean) => ({
    async run() {}, close() {},
    ...(fork && { async fork() { return { sessionId: 'copy', models: { current: 'm', options: [{ id: 'm', name: 'Model' }] } }; } }),
  });
  const restored = () => [{ id: sessionId, title: 'History', provider: 'claude' as const, forkableTurnIds: [turnId],
    turns: [{ id: turnId, prompt: 'hello', status: 'completed' as const, response: 'world', provider: 'claude' as const }],
    resume: { sessionId: 'original', turnIds: { [turnId]: 'a1' }, roots: [tmpdir()] } }];
  const signal = new AbortController().signal;
  const forking = new AgentSessions(mockAgent, () => {}, { claude: () => stub(true) });
  forking.restore(restored());
  const id = await forking.fork(sessionId, turnId, async () => {}, signal);
  assert.equal(forking.snapshot().sessions.find((session) => session.id === id)?.provider, 'claude');
  const refusing = new AgentSessions(mockAgent, () => {}, { claude: () => stub(false) });
  refusing.restore(restored());
  await assert.rejects(refusing.fork(sessionId, turnId, async () => {}, signal),
    { code: 'FORBIDDEN', message: 'This provider cannot fork a conversation.' });
});

test('a finished Claude turn becomes a fork point for the thread', async () => {
  const sessions = new AgentSessions(mockAgent, () => {}, { claude: () => ({
    async run(_input, context) { context.recordTurnId?.('a9'); context.emitText('done'); },
    async fork() { return { sessionId: 'copy', models: { current: 'm', options: [{ id: 'm', name: 'Model' }] } }; },
    resumableSession: () => 'remote-1',
    close() {},
  }) });
  const sessionId = sessions.create('claude', [tmpdir()]);
  sessions.send({ sessionId, prompt: 'hi', scenario: 'reply' });
  await until(() => sessions.snapshot().sessions[0]?.turns.at(-1)?.status === 'completed');
  assert.deepEqual(sessions.snapshot().sessions[0]!.forkableTurnIds, [sessions.snapshot().sessions[0]!.turns[0]!.id]);
});

test('Claude Code runs from its own CLI, which an environment variable can replace, and a saved bridge path is dropped', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-claude-settings-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'settings.json');
  const defaults = new SettingsStore(filename, {});
  await defaults.load();
  assert.equal(defaults.snapshot().external.claude.path, path.join(homedir(), '.local', 'bin', 'claude'));
  const replaced = new SettingsStore(filename, { YOKAI_CLAUDE: '/opt/claude' });
  await replaced.load();
  assert.deepEqual([replaced.snapshot().external.claude.path, replaced.snapshot().external.claude.overridden], ['/opt/claude', true]);
  await writeFile(filename, JSON.stringify({ version: 1, external: { claude: '/opt/bin/claude-agent-acp' }, local: {} }));
  const saved = new SettingsStore(filename, {});
  await saved.load();
  assert.deepEqual([saved.snapshot().external.claude.path, saved.snapshot().external.claude.custom],
    [path.join(homedir(), '.local', 'bin', 'claude'), false]);
});

test('Claude SDK ignores a result that answers some other prompt', async (context) => {
  const { query, settled, done } = await steerable(context);
  query.emit(result({ user_message_uuids: ['a-background-turn'], user_message_uuid: 'a-background-turn' }));
  await sleep(20);
  assert.equal(settled(), false);
  query.emit(result({ user_message_uuids: [query.prompts[0]!.uuid] }));
  await done;
});

test('Claude SDK shows the newest tasks once a plan outgrows its limit', async (context) => {
  const calls = Array.from({ length: agentActivityLimits.planSteps + 3 }, (_, index) => [
    toolUse(`c${index}`, 'TaskCreate', { subject: `Task ${index}`, description: 'd' }),
    toolResult(`c${index}`, 'ok', { output: { task: { id: `${index}`, subject: `Task ${index}` } } }),
  ]).flat();
  const { plans } = await activity(context, calls);
  const last = plans.at(-1)!;
  assert.equal(last.length, agentActivityLimits.planSteps);
  assert.equal(last.at(-1)!.content, `Task ${agentActivityLimits.planSteps + 2}`);
});

test('Claude SDK starts with the defaults when the model or effort it was given is no longer offered', async (context) => {
  const thread = configured(context, { model: 'retired', settings: { effort: 'max' } });
  const query = await complete(thread);
  assert.deepEqual(query.calls.filter((call) => !call.startsWith('usage')), ['setModel:undefined', 'flags:{"effortLevel":null}']);
  assert.deepEqual([thread.latest().current, thread.latest().effort], ['default', undefined]);
});
