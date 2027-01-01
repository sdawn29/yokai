import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { defaultPreferences, isBranchPrefix, readPreferences } from '@yokai/workbench-contract';
import type { AgentSession, Preferences } from '@yokai/workbench-contract';
import { AgentSessions } from '../src/agents/sessions';
import { needingAnswer, notices } from '../src/agents/attention';
import { PreferencesStore } from '../src/config/preferences-store';
import { editorCommand } from '../src/service/editor';
import { FolderTrust } from '../src/projects/folder-trust';
import { exportThreads } from '../src/storage/thread-export';

async function folder(context: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'yokai-preferences-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function waitFor(done: () => boolean) {
  for (let attempt = 0; attempt < 200 && !done(); attempt++) await delay(5);
  assert.ok(done(), 'Timed out');
}

/** A Grok stand-in whose turns end when the test says so. */
function controlled(preferences: Partial<Preferences> = {}) {
  const inputs: string[] = [];
  const finishers: (() => void)[] = [];
  let closed = 0;
  const current = { ...defaultPreferences, ...preferences };
  const sessions = new AgentSessions(() => assert.fail('Unexpected mock thread'), () => {}, {
    grok: () => ({
      async run({ prompt }) {
        inputs.push(prompt);
        await new Promise<void>((resolve) => { finishers.push(resolve); });
      },
      close() { closed++; finishers.forEach((finish) => finish()); },
    }),
  }, {}, () => current);
  return { sessions, inputs, finishers, current, closed: () => closed };
}

test('saved preferences keep what is valid and survive a restart', async (context) => {
  assert.deepEqual(readPreferences({ theme: 'light', access: 'full', terminalFontSize: 99, unknown: 1 }),
    { ...defaultPreferences, theme: 'light' });
  const filename = path.join(await folder(context), 'preferences.json');
  await writeFile(filename, 'not json');
  const store = new PreferencesStore(filename);
  assert.deepEqual(await store.load(), defaultPreferences);
  assert.equal(await readFile(filename, 'utf8'), 'not json');
  await Promise.all([store.set({ theme: 'system' }), store.set({ keepAwake: false })]);
  const next = new PreferencesStore(filename);
  assert.deepEqual(await next.load(), { ...defaultPreferences, theme: 'system', keepAwake: false });
  await assert.rejects(next.set({ access: 'full' as never }));
  assert.equal(next.get().access, 'ask');
  assert.deepEqual(await next.reset(), defaultPreferences);
});

test('a queued message is sent when the turn completes and kept when it is stopped', async (context) => {
  const { sessions, inputs, finishers } = controlled();
  context.after(() => sessions.stopAll());
  const id = sessions.create('grok', [tmpdir()]);
  const thread = () => sessions.snapshot().sessions[0]!;
  assert.throws(() => sessions.queue({ sessionId: id, prompt: 'Too early' }), /already ended/);
  sessions.send({ sessionId: id, prompt: 'First', scenario: 'reply' });
  sessions.queue({ sessionId: id, prompt: 'Second' });
  finishers[0]!();
  await waitFor(() => inputs.length === 2);
  assert.equal(inputs[1], 'Second');
  assert.equal(thread().queued, undefined);
  sessions.queue({ sessionId: id, prompt: 'Third' });
  sessions.stop({ sessionId: id, turnId: thread().turns[1]!.id });
  finishers[1]!();
  await waitFor(() => thread().turns[1]!.status === 'stopped');
  assert.equal(thread().queued, 'Third');
  sessions.queue({ sessionId: id, prompt: null });
  assert.equal(thread().queued, undefined);
});

test('instructions reach an agent session once and again only when they change', async (context) => {
  const { sessions, inputs, finishers, current } = controlled({ instructions: 'Use British spelling.' });
  context.after(() => sessions.stopAll());
  const id = sessions.create('grok', [tmpdir()]);
  const send = async (prompt: string) => {
    const count = inputs.length;
    sessions.send({ sessionId: id, prompt, scenario: 'reply' });
    await waitFor(() => inputs.length > count);
    finishers.at(-1)!();
    await waitFor(() => sessions.snapshot().sessions[0]!.turns.at(-1)!.status === 'completed');
    return inputs.at(-1)!;
  };
  // Titles come from the same stand-in, so only the turns themselves are wanted here.
  current.threadTitles = 'prompt';
  assert.match(await send('One'), /Use British spelling\.[\s\S]*<\/user_instructions>\n\nOne$/);
  assert.equal(await send('Two'), 'Two');
  current.replyStyle = 'concise';
  assert.match(await send('Three'), /short and direct[\s\S]*Three$/);
  current.instructions = 'Different.';
  assert.equal(await send('/compact'), '/compact');
  assert.equal(sessions.snapshot().sessions[0]!.turns[0]!.prompt, 'One');
});

test('revoking a folder closes its agent sessions and the folder is untrusted again', async (context) => {
  const root = await folder(context);
  const trust = new FolderTrust(path.join(root, 'trusted.json'));
  await trust.trust(['/project/b', '/project/a']);
  assert.deepEqual(trust.list(), ['/project/a', '/project/b']);
  await trust.revoke('/project/a');
  assert.deepEqual(trust.untrusted(['/project/a', '/project/b']), ['/project/a']);

  const { sessions, finishers, closed } = controlled({ threadTitles: 'prompt' });
  context.after(() => sessions.stopAll());
  const id = sessions.create('grok', ['/project/a']);
  const other = sessions.create('grok', ['/project/b']);
  sessions.send({ sessionId: id, prompt: 'Hello', scenario: 'reply' });
  await waitFor(() => finishers.length === 1);
  await sessions.releaseFolder('/project/a');
  await waitFor(() => sessions.snapshot().sessions[0]!.turns[0]!.status === 'stopped');
  assert.equal(closed(), 1);
  assert.equal(sessions.snapshot().sessions.find((entry) => entry.id === id)!.historyOnly, true);
  assert.equal(sessions.snapshot().sessions.find((entry) => entry.id === other)!.historyOnly, undefined);
});

const session = (turn: Partial<AgentSession['turns'][number]>): AgentSession => ({
  id: '5f0c8c86-3b57-4a43-9d0f-0a6c1f0d9a11', title: 'Fix: the/build?', provider: 'grok',
  turns: [{ id: '0c0f3a44-9c3e-4bb1-9d57-2c1f6f3f1b22', prompt: 'Fix it', response: 'Done', status: 'running', ...turn }],
});

test('notices cover finished, failed and waiting turns once', () => {
  const working = session({});
  const asking = session({ approval: { id: 'a', description: 'Run', status: 'pending' } });
  const done = session({ status: 'completed' });
  assert.deepEqual(notices([], [done]), []);
  assert.deepEqual(notices([working], [asking]).map(({ kind }) => kind), ['ask']);
  assert.deepEqual(notices([asking], [{ ...asking }]), []);
  assert.equal(needingAnswer([asking, done]), 1);
  assert.deepEqual(notices([working], [done]).map(({ kind }) => kind), ['done']);
  assert.deepEqual(notices([working], [session({ status: 'failed' })]).map(({ kind }) => kind), ['failed']);
  assert.deepEqual(notices([working], [session({ status: 'stopped' })]), []);
});

test('threads export to new files without replacing any', async (context) => {
  const root = await folder(context);
  const now = new Date('2026-01-02T03:04:05Z');
  const written = await exportThreads(root, [session({ status: 'completed' })], now);
  assert.deepEqual(await readdir(written), ['Fix the build 5f0c8c86.md']);
  assert.match(await readFile(path.join(written, 'Fix the build 5f0c8c86.md'), 'utf8'), /## You\n\nFix it\n\n## Grok Build\n\nDone/);
  await assert.rejects(exportThreads(root, [], now));
});

test('a file opens in an editor, never however the system would open it', () => {
  assert.deepEqual(editorCommand('system', ['/p/run.command'], 'darwin'), { file: '/usr/bin/open', args: ['-t', '/p/run.command'] });
  assert.deepEqual(editorCommand('zed', ['/p/a.ts'], 'darwin'), { file: '/usr/bin/open', args: ['-a', 'Zed', '/p/a.ts'] });
  assert.deepEqual(editorCommand('sublime', ['/p/a.ts'], 'darwin'), { file: '/usr/bin/open', args: ['-a', 'Sublime Text', '/p/a.ts'] });
  assert.equal(editorCommand('system', ['/p/run.sh'], 'linux'), undefined);
  assert.deepEqual(editorCommand('vscode', ['/p/a.ts'], 'linux'), { file: 'code', args: ['/p/a.ts'] });
  // Folders of one project open together.
  assert.deepEqual(editorCommand('zed', ['/p', '/q'], 'darwin'), { file: '/usr/bin/open', args: ['-a', 'Zed', '/p', '/q'] });
});

test('a branch prefix is only what Git takes at the start of a name', () => {
  for (const good of ['', 'yokai/', 'me/feature-', 'team/me/', 'x.y-', 'jp/機能-']) assert.equal(isBranchPrefix(good), true, good);
  for (const bad of ['a b', '/a', '-a', '.a', 'a/.b', 'a//', 'a..b', 'a~', 'a^', 'a:', 'a?', 'a*', 'a[', 'a\\', 'a@{', 'x.lock/', 'a\n', 'a'.repeat(41)]) {
    assert.equal(isBranchPrefix(bad), false, bad);
  }
  const { branchPrefix, uiFont, codeFont } = readPreferences({ branchPrefix: '-x', uiFont: 'Inter"; }', codeFont: 'Menlo' });
  assert.deepEqual({ branchPrefix, uiFont, codeFont }, { branchPrefix: 'yokai/', uiFont: '', codeFont: 'Menlo' });
});
