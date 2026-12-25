import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { agentChanged } from '@yokai/workbench-contract/channels';
import { cloneRepository, originUrl, repositoryKey, repositoryName } from '../src/projects/project-remote';
import type { IpcHandlers } from '../src/service/receive';
import { deviceEvent, relayed } from '../src/service/remote/device-view';

test('one repository matches however its address is spelled', () => {
  const same = ['git@github.com:acme/site.git', 'https://github.com/acme/site', 'ssh://git@GitHub.com/acme/site.git/'];
  assert.deepEqual(new Set(same.map(repositoryKey)), new Set(['github.com/acme/site']));
  assert.notEqual(repositoryKey('git@github.com:acme/site'), repositoryKey('git@gitlab.com:acme/site'));
  assert.equal(repositoryName('git@github.com:acme/..site.git'), 'site');
});

test('an origin is read without its secret, and cloned into a new folder only', async (context) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-clone-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const source = path.join(folder, 'site');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' });
  git('init', '--quiet', source);
  await writeFile(path.join(source, 'a.txt'), 'a\n');
  git('-C', source, 'add', '.');
  git('-C', source, 'commit', '--quiet', '-m', 'first');
  git('-C', source, 'remote', 'add', 'origin', 'https://someone:secret@example.invalid/acme/site.git');
  assert.equal(await originUrl(source), 'https://example.invalid/acme/site.git');

  const parent = path.join(folder, 'Developer');
  assert.equal(await cloneRepository(source, parent), path.join(parent, 'site'));
  await assert.rejects(cloneRepository(source, parent), /already there/);
  await assert.rejects(cloneRepository(path.join(folder, 'gone'), parent), /could not clone/);
});

test('a paired device neither sees nor drives a thread on another Mac', async () => {
  const sessions = [{ id: 'here' }, { id: 'there', machine: { id: 'm' } }];
  const view = { revision: 2, sessions, machines: [{ id: 'm' }] };
  const ran: string[] = [];
  const own = {
    agentSnapshot: async () => view,
    sendAgentPrompt: async () => { ran.push('here'); return null; },
  } as unknown as IpcHandlers;
  let device = false;
  const handlers = relayed(own, {
    route: (_action, args: { sessionId?: string } | undefined) => args?.sessionId === 'there' ? async () => { ran.push('there'); return null; } : undefined,
  }, () => device);
  const send = (sessionId: string) => handlers.sendAgentPrompt({ sessionId } as never);

  await send('there');
  assert.equal(await handlers.agentSnapshot(undefined), view);
  device = true;
  assert.throws(() => send('there'), /on your Mac/);
  await send('here');
  assert.deepEqual(ran, ['there', 'here']);
  const shown = await handlers.agentSnapshot(undefined);
  assert.deepEqual([shown.sessions.map(({ id }) => id), shown.machines], [['here'], undefined]);

  const update = { revision: 3, base: 2, removed: [], machines: view.machines, changed: sessions.map((session) => ({ session })) };
  const event = deviceEvent(agentChanged, update) as typeof update;
  assert.deepEqual([event.changed.map(({ session }) => session.id), event.machines], [['here'], undefined]);
});
