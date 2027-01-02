import assert from 'node:assert/strict';
import { access, chmod, copyFile, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import type { AgentModels, AgentModelSettings, AgentPlanStep, AgentToolCall, AgentWork } from '@yokai/workbench-contract';
import type { AgentThread, ApprovalOutcome, TurnContext } from '../src/agents/adapter';
import { cursorAgent, previewCursor } from '../src/agents/cursor-adapter';
import { CursorWork } from '../src/agents/cursor-work';
import { lineChanges } from '../src/agents/line-diff';
import { readImageFile } from '../src/projects/activity-file';

async function setup(context: TestContext, options: { roots?: string[]; model?: string; settings?: AgentModelSettings } = {}) {
  const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-cursor-')));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  const executable = path.join(workspace, 'cursor-fixture.mjs');
  await copyFile(path.resolve('test/fixtures/cursor-acp.mjs'), executable);
  await chmod(executable, 0o700);
  const published: (AgentModels | undefined)[] = [];
  const create = () => {
    const thread = cursorAgent(executable, workspace, options.roots ?? [], (models) => published.push(models),
      options.model, undefined, options.settings);
    context.after(() => thread.close());
    return thread;
  };
  return { workspace, executable, create, published };
}

async function run(thread: AgentThread, prompt: string, turn: Partial<TurnContext> = {}) {
  let text = '';
  await thread.run({ prompt, scenario: 'reply' }, {
    signal: new AbortController().signal, requestApproval: async () => 'denied', ...turn,
    emitText: (chunk) => { text += chunk; },
  });
  return text;
}

test('a Cursor thread applies its model, effort, context length, Plan mode and project folders', async (context) => {
  const extra = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-cursor-extra-')));
  context.after(() => rm(extra, { recursive: true, force: true }));
  const { create, published } = await setup(context, {
    roots: [extra], model: 'configurable', settings: { effort: 'high', contextLength: '1m', planMode: true },
  });
  const thread = create();
  assert.equal(await run(thread, 'state'),
    `Model: configurable. Effort: high. Context: 1m. Mode: plan. Roots: ${path.basename(extra)}`);
  assert.equal(published.at(-1)?.planMode, true);
  // Cursor has no Auto level over ACP.
  assert.deepEqual(published.at(-1)?.asksAt, ['auto']);
  await thread.setModel!('configurable', { planMode: false });
  assert.match(await run(thread, 'state'), /Mode: agent\./);
  await assert.rejects(run(thread, '/yolo'), { code: 'INVALID_INPUT', message: /Access control/ });
  assert.deepEqual((await create().discoverCommands!()).map(({ name }) => name), ['compact']);
});

test('Cursor questions are answered with option IDs, or in the person’s own words', async (context) => {
  const thread = (await setup(context)).create();
  const answered = await run(thread, 'question', {
    requestAnswers: async (questions) => {
      assert.deepEqual(questions.map(({ prompt, multiple }) => [prompt, multiple ?? false]), [['Which colour?', false], ['Which extras?', true]]);
      return [{ key: 'question_0', picks: ['Blue'] }, { key: 'question_1', picks: ['Tests', 'Docs'] }];
    },
  });
  assert.deepEqual(JSON.parse(answered), { outcome: { outcome: 'answered', answers: [
    { questionId: 'colour', selectedOptionIds: ['b'] }, { questionId: 'extras', selectedOptionIds: ['t', 'd'] },
  ] } });
  const typed = await run(thread, 'question', {
    requestAnswers: async () => [{ key: 'question_0', picks: [], text: 'Green' }, { key: 'question_1', picks: ['Docs'] }],
  });
  assert.deepEqual(JSON.parse(typed), { outcome: {
    outcome: 'skipped', reason: 'The user answered in their own words. Which colour?: Green; Which extras?: Docs',
  } });
  assert.match(await run(thread, 'question', { requestAnswers: async () => 'skipped' }), /"outcome":"skipped"/);
  assert.match(await run(thread, 'question', { requestAnswers: async () => 'cancelled' }), /"outcome":"cancelled"/);
});

test('Cursor plans and checklists are shown, and no request is left unanswered', async (context) => {
  const thread = (await setup(context)).create();
  const plans: string[] = [];
  const decide = (choice: ApprovalOutcome) => run(thread, 'plan', { requestApproval: async (_title, plan, _signal, subject) => {
    assert.equal(subject, 'plan');
    plans.push(plan!);
    return choice;
  } });
  assert.deepEqual(JSON.parse(await decide('approved')), { outcome: { outcome: 'accepted' } });
  assert.deepEqual(JSON.parse(await decide('denied')), { outcome: { outcome: 'rejected', reason: 'The user rejected the plan.' } });
  assert.deepEqual(JSON.parse(await decide({ note: 'Test it first' })),
    { outcome: { outcome: 'rejected', reason: 'The user wants changes to the plan: Test it first' } });
  assert.deepEqual(plans, Array(3).fill('1. First\n2. Second'));

  let steps: AgentPlanStep[] = [];
  const todos = await run(thread, 'todos', { emitPlan: (next) => { steps = next; } });
  assert.deepEqual(steps, [{ content: 'Write it', status: 'completed' }, { content: 'Test it', status: 'pending' }]);
  assert.equal(JSON.parse(todos).outcome.outcome, 'accepted');
  assert.equal(await run(thread, 'todos notice', { emitPlan: (next) => { steps = next; } }), 'Listed.');
  assert.deepEqual(steps, [{ content: 'Noted', status: 'pending' }]);

  assert.deepEqual(JSON.parse(await run(thread, 'task')), [
    { outcome: { outcome: 'completed', agentId: 'agent-1', durationMs: 5 } },
    { outcome: { outcome: 'generated', filePath: '/tmp/cat.png' } },
  ]);
  assert.equal(JSON.parse(await run(thread, 'extension')).code, -32601);
});

test('Cursor approvals show what will run, even when the request names only a title', async (context) => {
  const thread = (await setup(context)).create();
  const cards: [string, string | undefined][] = [];
  const approve: TurnContext['requestApproval'] = async (title, details) => { cards.push([title, details]); return 'approved'; };
  const chosen = { outcome: { outcome: 'selected', optionId: 'allow-once' } };
  assert.deepEqual(JSON.parse(await run(thread, 'fetch', { requestApproval: approve })), chosen);
  assert.deepEqual(JSON.parse(await run(thread, 'command', { requestApproval: approve })), chosen);
  assert.equal(cards[0]![0], 'Fetch https://example.com');
  // The command came with the tool call, not with the request to run it.
  assert.match(cards[1]![1]!, /"command": "npm test"/);
  // A request that names nothing is refused without a card.
  assert.deepEqual(JSON.parse(await run(thread, 'bare approval', { requestApproval: approve })),
    { outcome: { outcome: 'selected', optionId: 'reject-once' } });
  assert.equal(cards.length, 2);
});

test('a Cursor delete asks even under Accept edits, and text around a tool call stays apart', async (context) => {
  const thread = (await setup(context)).create();
  const subjects: unknown[] = [];
  const approve: TurnContext['requestApproval'] = async (_title, _details, _signal, subject) => { subjects.push(subject); return 'approved'; };
  await run(thread, 'edit', { requestApproval: approve });
  await run(thread, 'delete', { requestApproval: approve });
  // Only the edit counts as one.
  assert.deepEqual(subjects.map(Boolean), [true, false]);
  assert.equal(await run(thread, 'segments'), 'Running it.\n\nDone.');
  assert.equal(await run(thread, 'segments'), 'Running it.\n\nDone.');
});

test('Cursor tool calls are shown as text, with failures marked and long edits cut to the change', async (context) => {
  const thread = (await setup(context)).create();
  const calls = new Map<string, Partial<AgentToolCall>>();
  await run(thread, 'tools', { emitTool: (update) => {
    const defined = Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined));
    calls.set(update.id, { ...calls.get(update.id), ...defined });
  } });
  const call = (id: string) => calls.get(id)!;

  assert.equal(call('t-shell').title, 'npm test');
  assert.equal(call('t-shell').status, 'failed');
  assert.equal(call('t-shell').terminalOutput, 'ran\nfailed\nExit code 1');
  assert.equal(call('t-shell').input, undefined);
  assert.equal(call('t-quiet').terminalOutput, 'No output');
  assert.equal(call('t-grep').title, 'Search for "needle"');
  assert.equal(call('t-grep').input, 'Pattern: needle\nPath: src');
  assert.equal(call('t-grep').output, '2 results');
  assert.deepEqual(call('t-grep').about, { action: 'search', subject: 'needle', place: 'src' });
  assert.equal(call('t-grep').result, '2 matches');
  assert.deepEqual(call('t-mcp').about, { action: 'tool', subject: 'Find', place: 'Docs', argument: 'setup' });
  assert.deepEqual(call('t-web').about, { action: 'fetch', subject: 'example.com' });
  assert.equal(call('t-read').output, 'one\ntwo\n');
  assert.equal(call('t-mcp').input, 'Topic: setup');
  assert.equal(call('t-mcp').output, undefined);
  assert.equal(call('t-web').output, 'Not found');
  assert.equal(call('t-web').status, 'failed');
  const [diff] = call('t-edit').diffs!;
  assert.equal(diff!.startLine, 147);
  assert.equal(diff!.before, 'line 147\nline 148\nline 149\nline 150\nline 151\nline 152\nline 153\n');
  assert.equal(diff!.after, diff!.before!.replace('line 150', 'changed'));
  assert.equal(diff!.truncated, undefined);
});

test('an approved plan takes a Cursor thread out of Plan mode, and a rejected one does not', async (context) => {
  const { create, published } = await setup(context, { settings: { planMode: true } });
  const thread = create();
  await run(thread, 'plan', { requestApproval: async () => 'denied' });
  assert.equal(published.at(-1)?.planMode, true);
  await run(thread, 'plan', { requestApproval: async () => 'approved' });
  assert.equal(published.at(-1)?.planMode, false);
  assert.match(await run(thread, 'state'), /Mode: agent\./);
});

test('Cursor offers no steering, forking or task stopping, and resumes out of Plan mode', async (context) => {
  const { create, published } = await setup(context);
  const thread = create();
  assert.deepEqual([thread.fork, thread.stopWork], [undefined, undefined]);
  await run(thread, 'hello', {
    enableSteering: () => assert.fail('Cursor cannot be steered'),
    recordTurnId: () => assert.fail('Cursor cannot fork'),
  });
  assert.equal(thread.resumableSession!(), 'cursor-session');

  const resumed = create();
  await resumed.resume!('cursor-session');
  // Replayed history stays out of the transcript, and the session leaves the mode it was saved in.
  assert.match(await run(resumed, 'state'), /^Model: standard\..*Mode: agent\./);
  await resumed.setModel!('standard');
  assert.equal(published.at(-1)?.planMode ?? false, false);

  // A reconnected thread still offers every model, even when no mode has to change.
  const same = await setup(context, { settings: { planMode: true } });
  await same.create().resume!('cursor-session');
  assert.deepEqual(same.published.at(-1)?.options.map(({ id }) => id), ['standard', 'configurable']);

  // A thread set to Q&A is still in it after its session is loaded again.
  const asking = (await setup(context, { settings: { askMode: true } })).create();
  await asking.resume!('cursor-session');
  assert.match(await run(asking, 'state'), /Mode: ask\./);
});

test('Cursor models and their settings are read without opening a session or choosing a model', async (context) => {
  const { workspace, executable } = await setup(context);
  const signal = new AbortController().signal;
  const catalog = await previewCursor(executable, workspace, signal);
  assert.deepEqual(catalog.options.map(({ id }) => id), ['standard', 'configurable']);
  // Which model Cursor would default to is unknown, so no settings are offered for it.
  assert.deepEqual([catalog.current, catalog.defaultUnknown, catalog.effort, catalog.contextLength], ['standard', true, undefined, undefined]);
  assert.equal(catalog.planMode, false);
  // Effort levels, not the Thinking switch that shares their category.
  assert.deepEqual(catalog.modelEfforts, [{ modelId: 'configurable', recommended: 'medium',
    options: [{ id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }] }]);
  assert.deepEqual(catalog.modelContexts?.map(({ modelId, options }) => [modelId, options.map(({ id }) => id)]), [['configurable', ['200k', '1m']]]);
  const configurable = await previewCursor(executable, workspace, signal, 'configurable');
  assert.deepEqual([configurable.current, configurable.defaultUnknown], ['configurable', undefined]);
  assert.deepEqual(configurable.effort?.options.map(({ id }) => id), ['medium', 'high']);
  assert.deepEqual(configurable.contextLength?.options.map(({ id }) => id), ['200k', '1m']);
  await assert.rejects(access(path.join(workspace, '.session')));
  await writeFile(path.join(workspace, '.signed-out'), '');
  await assert.rejects(previewCursor(executable, workspace, signal), { code: 'FORBIDDEN', message: /Sign in with the Cursor CLI/ });
});

test('Q&A mode is a session mode of its own, and never on with Plan', async (context) => {
  const { create, published } = await setup(context, { settings: { askMode: true } });
  const thread = create();
  assert.match(await run(thread, 'state'), /Mode: ask\./);
  assert.deepEqual([published.at(-1)?.askMode, published.at(-1)?.planMode], [true, false]);
  for (const [settings, mode] of [
    [{ askMode: false }, 'agent'], [{ planMode: true }, 'plan'], [{ askMode: true, planMode: false }, 'ask'],
    [{ planMode: true, askMode: false }, 'plan'], [{ planMode: false }, 'agent'],
  ] as const) {
    await thread.setModel!('standard', settings);
    assert.match(await run(thread, 'state'), new RegExp(`Mode: ${mode}\\.`));
  }
});

test('a Cursor subagent is listed while it works, and can ask for approval', async (context) => {
  const thread = (await setup(context)).create();
  const seen: AgentWork[] = [];
  let rows: AgentWork[] = [];
  thread.watchWork!((work) => { rows = work; seen.push(...work); });
  let asked = '';
  let diff = '';
  assert.equal(await run(thread, 'delegate', {
    requestApproval: async (description) => { asked = description; return 'approved'; },
    emitTurnDiff: (next) => { diff = next ?? ''; },
  }), 'Delegated. allow-once');
  assert.equal(asked, 'Subagent · Allow web fetch?');
  assert.deepEqual(rows.map(({ kind, name, owner, task, status, canStop, output }) => ({ kind, name, owner, task, status, canStop, output })), [{
    kind: 'subagent', name: 'Find the settings', owner: undefined, task: 'Look in every file for the settings.',
    status: 'completed', canStop: false, output: 'Found it.',
  }]);
  assert.ok(seen.some(({ status, progress }) => status === 'running' && progress === '2 tool calls'));
  // Its words, thoughts and calls are its steps, with each call settled by its update.
  assert.deepEqual(rows[0]!.steps, [
    { kind: 'message', text: 'Looking. ' },
    { kind: 'tool', title: 'Read File', tool: 'read', status: 'completed' },
    { kind: 'tool', title: 'Edit File', tool: 'edit', status: 'completed' },
    { kind: 'message', text: 'Found it.' },
  ]);
  // What the subagent changed is part of the reply's changes.
  assert.match(diff, /\+\+\+ "b\/sub\.txt"\n@@ -0,0 \+1,1 @@\n\+from the subagent/);
});

test('losing Cursor leaves no step of a subagent running', () => {
  const work = new CursorWork();
  let rows: AgentWork[] = [];
  work.watch((next) => { rows = next; });
  work.apply({ sessionId: 'main', update: { sessionUpdate: 'subagent_spawned', subagentSessionId: 'sub', name: 'explore', task: 'Look' } }, () => undefined);
  work.observe('sub', { sessionUpdate: 'tool_call', toolCallId: 'a', title: 'Read File' });
  work.observe('sub', { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Hm' } });
  work.disconnect();
  assert.equal(rows[0]!.status, 'disconnected');
  assert.deepEqual(rows[0]!.steps, [{ kind: 'tool', title: 'Read File', status: 'failed' }, { kind: 'thought', text: 'Hm' }]);
});

test('a Cursor reply carries one diff of the files it changed, from before the turn to after it', async (context) => {
  const thread = (await setup(context)).create();
  let diff = '';
  await run(thread, 'changes', { emitTurnDiff: (next) => { diff = next ?? ''; } });
  assert.equal(diff, [
    'diff --git "a/a.txt" b/a.txt', '--- "a/a.txt"', '+++ "b/a.txt"', '@@ -1,3 +1,4 @@', ' one', '-two', '+2', ' three', '+four',
    'diff --git "a/new.txt" b/new.txt', '--- /dev/null', '+++ "b/new.txt"', '@@ -0,0 +1,1 @@', '+hello',
    'diff --git "a/gone.txt" b/gone.txt', '--- "a/gone.txt"', '+++ /dev/null', '@@ -1,1 +0,0 @@', '-bye',
  ].join('\n'));
});

test('the line changes turn any file into its new version', () => {
  let seed = 7;
  const random = (limit: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % limit;
  const file = () => Array.from({ length: random(30) }, () => 'abcd'[random(4)]!);
  for (let round = 0; round < 500; round++) {
    const before = file(), after = file();
    const rebuilt: string[] = [];
    let from = 0;
    for (const change of lineChanges(before, after)) {
      rebuilt.push(...before.slice(from, change.before), ...after.slice(change.after, change.after + change.added));
      from = change.before + change.removed;
    }
    rebuilt.push(...before.slice(from));
    assert.deepEqual(rebuilt, after, `${before.join('')} to ${after.join('')}`);
  }
  // Files with nothing in common are replaced whole.
  const many = (mark: string) => Array.from({ length: 3000 }, (_, index) => mark + index);
  assert.deepEqual(lineChanges(many('a'), many('b')), [{ before: 0, after: 0, removed: 3000, added: 3000 }]);
});

test('a picture Cursor made is read only from allowed folders, and only if it is a picture', async (context) => {
  const { create, workspace } = await setup(context);
  const images: string[] = [];
  await run(create(), 'picture', { emitImage: (image) => { images.push(image); } });
  assert.deepEqual(images, [path.join(workspace, 'square.png')]);
  const signal = new AbortController().signal;
  assert.match((await readImageFile([workspace], images[0]!, signal)).dataUrl, /^data:image\/png;base64,/);
  await writeFile(path.join(workspace, 'secret.png'), 'not a picture');
  await assert.rejects(readImageFile([workspace], path.join(workspace, 'secret.png'), signal), { code: 'INVALID_OUTPUT' });
  await symlink(images[0]!, path.join(workspace, 'link.png'));
  await assert.rejects(readImageFile([workspace], path.join(workspace, 'link.png'), signal), { code: 'FORBIDDEN' });
  await assert.rejects(readImageFile([path.join(workspace, 'inner')], images[0]!, signal), { code: 'FORBIDDEN' });
});
