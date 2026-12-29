import assert from 'node:assert/strict';
import { chmod, copyFile, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import test from 'node:test';
import type { TestContext } from 'node:test';
import type { AccessLevel, AgentModels, AgentUsage, AgentWork } from '@yokai/workbench-contract';
import type { ApprovalSubject } from '../src/agents/access';
import type { AgentThread, TurnContext } from '../src/agents/adapter';
import { grokAgent } from '../src/agents/grok-adapter';

async function setup(context: TestContext, options: { roots?: string[]; planMode?: boolean } = {}) {
  const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-grok-features-')));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  const executable = path.join(workspace, 'grok-fixture.mjs');
  await copyFile(path.resolve('test/fixtures/grok-acp.mjs'), executable);
  await chmod(executable, 0o700);
  const published: (AgentModels | undefined)[] = [];
  const create = () => {
    const thread = grokAgent(executable, workspace, options.roots ?? [], (models) => published.push(models),
      undefined, undefined, options.planMode ? { planMode: true } : undefined);
    context.after(() => thread.close());
    return thread;
  };
  return { workspace, create, published };
}

async function run(thread: AgentThread, prompt: string, turn: Partial<TurnContext> = {}, access?: AccessLevel) {
  let text = '';
  await thread.run({ prompt, scenario: 'reply', ...(access && { access }) }, {
    signal: new AbortController().signal, requestApproval: async () => 'denied', ...turn,
    emitText: (chunk) => { text += chunk; },
  });
  return text;
}

async function until(predicate: () => boolean) {
  for (let attempt = 0; attempt < 200 && !predicate(); attempt++) await setTimeout(10);
  assert.ok(predicate(), 'Expected condition to become true');
}

test('Grok Build is told to trust a folder only when Yokai says it is trusted', async (context) => {
  const { create, workspace } = await setup(context);
  assert.match(await run(create(), 'folder trust'), /Folder trusted: false$/);
  const executable = path.join(workspace, 'grok-fixture.mjs');
  const trusted = grokAgent(executable, workspace, [], () => {}, undefined, undefined, undefined, true);
  context.after(() => trusted.close());
  assert.match(await run(trusted, 'folder trust'), /Folder trusted: true$/);
});

test('Grok Build turns its own Auto on only at that level and never turns approvals off', async (context) => {
  const { create, published } = await setup(context);
  const thread = create();
  const permissions = async (access?: AccessLevel) => (await run(thread, 'mode', {}, access)).replace(/^.*Permissions: /, '');
  assert.deepEqual([await permissions(), await permissions('auto'), await permissions('edit'), await permissions('full'),
    await permissions('auto')], ['ask', 'auto', 'ask', 'ask', 'auto']);
  await thread.setModel!('standard', { planMode: true });
  assert.equal(published.at(-1)?.planMode, true);
  assert.equal(await permissions('auto'), 'ask, planning');
  await thread.setModel!('standard', { planMode: false });
  assert.equal(await permissions('auto'), 'auto');
  await assert.rejects(run(thread, '/always-approve on'), { code: 'INVALID_INPUT', message: /Access control/ });
  // Commands are listed by a thread of their own, before any session.
  assert.deepEqual((await create().discoverCommands!()).map(({ name }) => name), ['compact']);
});

test('Grok Build starts planning when asked, and names the files an edit would change', async (context) => {
  const { create } = await setup(context, { planMode: true });
  assert.match(await run(create(), 'mode'), /Permissions: ask, planning$/);
  const subjects: (ApprovalSubject | undefined)[] = [];
  await run(create(), 'approve edit', { requestApproval: async (_title, _details, _signal, subject) => { subjects.push(subject); return 'denied'; } });
  assert.deepEqual(subjects, [{ edits: ['notes.txt'] }]);
});

test('Grok Build questions and plans are answered in Yokai', async (context) => {
  const { create, published } = await setup(context);
  const thread = create();
  const answered = await run(thread, 'question', {
    requestAnswers: async (questions) => {
      assert.deepEqual(questions.map(({ prompt, multiple }) => [prompt, multiple ?? false]), [['Which colour?', false], ['Which extras?', true]]);
      return [{ key: 'question_0', picks: [], text: 'Green' }, { key: 'question_1', picks: ['Tests', 'Docs'] }];
    },
  });
  assert.match(answered, /"outcome":"accepted","answers":\{"Which colour\?":\["Green"\],"Which extras\?":\["Tests","Docs"\]\}/);
  assert.match(await run(thread, 'question', { requestAnswers: async () => 'skipped' }), /"outcome":"skip_interview"/);

  const plans: string[] = [];
  const kept = await run(thread, 'exit plan', { requestApproval: async (_title, plan, _signal, kind) => {
    assert.equal(kind, 'plan');
    plans.push(plan!);
    return 'denied';
  } });
  assert.match(kept, /"outcome":"cancelled"/);
  const notes: string[] = [];
  assert.match(await run(thread, 'exit plan', { requestApproval: async () => ({ note: 'Test it first' }), followUp: (note) => { notes.push(note); } }), /"outcome":"cancelled"/);
  assert.deepEqual(notes, ['Test it first']);
  assert.equal(published.at(-1)?.planMode, true);
  assert.match(await run(thread, 'exit plan', { requestApproval: async () => 'approved' }), /"outcome":"approved"/);
  await until(() => published.at(-1)?.planMode === false);
  assert.deepEqual(plans, ['1. First\n2. Second']);

  const notices: string[] = [];
  assert.match(await run(thread, 'exit plan large', { emitNotice: (notice) => { notices.push(notice); } }), /"outcome":"cancelled"/);
  assert.match(notices.join(), /kept Grok Build planning/);
});

test('Grok Build takes instructions during a reply, reports usage and forks from a reply', async (context) => {
  const { create } = await setup(context);
  const thread = create();
  let usage: AgentUsage | undefined;
  thread.watchUsage?.((next) => { usage = next; });
  let steer: ((text: string) => Promise<void>) | undefined;
  const turns: string[] = [];
  const reply = run(thread, 'steer', { enableSteering: (send) => { steer = send; }, recordTurnId: (id) => turns.push(id) });
  await until(() => Boolean(steer));
  await steer!('and in French');
  assert.match(await reply, /Steered: and in French$/);
  // Only an ordinary reply from the fake reports usage, as the steered one above ends without it.
  await run(thread, 'model', { recordTurnId: (id) => turns.push(id) });
  assert.deepEqual(turns, ['0', '1']);
  assert.deepEqual(usage, { used: 2_000, size: 200_000, cost: { amount: 0.25, currency: 'USD' } });

  const copy = create();
  const forked = await copy.fork!('server-thread', '0');
  assert.equal(forked.sessionId, 'forked-at-0');
  assert.equal(forked.models.current, 'standard');
  assert.equal(forked.models.planMode, false);
  await assert.rejects(create().fork!('server-thread', 'remote'), { code: 'NOT_FOUND' });
});

test('Grok Build subagents and background commands are listed and can be stopped', async (context) => {
  const { create } = await setup(context);
  const thread = create();
  let rows: AgentWork[] = [];
  const progress: unknown[] = [];
  thread.watchWork?.((next) => { rows = next; progress.push(next[0]?.progress); });
  await run(thread, 'delegate');
  assert.deepEqual(rows.map(({ kind, name, status, canStop }) => [kind, name, status, canStop]), [
    ['subagent', 'Count the files', 'running', true], ['subagent', 'Read the notes', 'completed', false],
    ['shell', 'npm start', 'running', true], ['shell', 'npm test', 'failed', false],
  ]);
  assert.equal(rows[0]!.progress, '2 tool calls');
  assert.ok(progress.includes('1 tool call'));
  assert.equal(rows[3]!.output, 'One failed.');
  await thread.stopWork!(rows[0]!.id);
  await thread.stopWork!(rows[2]!.id);
  assert.deepEqual(rows.map(({ status }) => status), ['stopped', 'completed', 'stopped', 'failed']);
  await assert.rejects(thread.stopWork!(rows[1]!.id), { code: 'NOT_FOUND' });

  let asked = '';
  await run(thread, 'subagent approval', { requestApproval: async (description) => { asked = description; return 'denied'; } });
  assert.equal(asked, 'Subagent · Run child');
});

test('Grok Build shows one diff for a turn’s edits and works across project folders', async (context) => {
  const extra = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-grok-extra-')));
  context.after(() => rm(extra, { recursive: true, force: true }));
  const home = process.env.GROK_HOME;
  process.env.GROK_HOME = path.join(extra, 'grok-home');
  context.after(() => { if (home === undefined) delete process.env.GROK_HOME; else process.env.GROK_HOME = home; });
  const { create } = await setup(context, { roots: [extra] });
  const thread = create();
  let diff: string | null = '';
  await run(thread, 'edit twice', { emitTurnDiff: (next) => { diff = next; } });
  assert.equal(diff, ['diff --git "a/notes.txt" b/notes.txt', '--- "a/notes.txt"', '+++ "b/notes.txt"',
    '@@ -3,1 +3,1 @@', '-one', '+two', '@@ -3,1 +3,1 @@ edit 2', '-two', '+three'].join('\n'));
  assert.ok((await run(thread, 'mode')).includes(JSON.stringify(extra)));
});

test('Grok Build says when a usage limit stopped a reply', async (context) => {
  const { create } = await setup(context);
  const thread = create();
  await assert.rejects(run(thread, 'rate limit'), { code: 'BUSY', message: /is rate limited/ });
  await assert.rejects(run(thread, 'rate limit allowance'), { code: 'BUSY', message: /used up your Grok Build usage/ });
  assert.match(await run(thread, 'mode'), /Permissions: ask$/);
});
