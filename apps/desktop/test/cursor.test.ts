import assert from 'node:assert/strict';
import { access, chmod, copyFile, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import type { AgentModels, AgentModelSettings, AgentPlanStep } from '@yokai/workbench-contract';
import type { AgentThread, TurnContext } from '../src/agents/adapter';
import { cursorAgent, previewCursor } from '../src/agents/cursor-adapter';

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
  const decide = (choice: 'approved' | 'denied') => run(thread, 'plan', { requestApproval: async (_title, plan, _signal, subject) => {
    assert.equal(subject, 'plan');
    plans.push(plan!);
    return choice;
  } });
  assert.deepEqual(JSON.parse(await decide('approved')), { outcome: { outcome: 'accepted' } });
  assert.deepEqual(JSON.parse(await decide('denied')), { outcome: { outcome: 'rejected', reason: 'The user rejected the plan.' } });
  assert.deepEqual(plans, ['1. First\n2. Second', '1. First\n2. Second']);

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
  assert.deepEqual([thread.fork, thread.stopWork, thread.watchWork], [undefined, undefined, undefined]);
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
});

test('Cursor models and their settings are read without opening a session or choosing a model', async (context) => {
  const { workspace, executable } = await setup(context);
  const signal = new AbortController().signal;
  const catalog = await previewCursor(executable, workspace, signal);
  assert.deepEqual(catalog.options.map(({ id }) => id), ['standard', 'configurable']);
  // Which model Cursor would default to is unknown, so no settings are offered for it.
  assert.deepEqual([catalog.current, catalog.effort, catalog.contextLength], ['standard', undefined, undefined]);
  assert.equal(catalog.planMode, false);
  // Effort levels, not the Thinking switch that shares their category.
  assert.deepEqual(catalog.modelEfforts, [{ modelId: 'configurable', recommended: 'medium',
    options: [{ id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }] }]);
  const configurable = await previewCursor(executable, workspace, signal, 'configurable');
  assert.equal(configurable.current, 'configurable');
  assert.deepEqual(configurable.effort?.options.map(({ id }) => id), ['medium', 'high']);
  assert.deepEqual(configurable.contextLength?.options.map(({ id }) => id), ['200k', '1m']);
  await assert.rejects(access(path.join(workspace, '.session')));
  await writeFile(path.join(workspace, '.signed-out'), '');
  await assert.rejects(previewCursor(executable, workspace, signal), { code: 'FORBIDDEN', message: /Sign in with the Cursor CLI/ });
});
