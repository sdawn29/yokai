import assert from 'node:assert/strict';
import { test } from 'node:test';
import { terminalLimits } from '@yokai/workbench-contract';
import { inTerminalOrder } from './terminal-order.ts';

const at = { sessionId: 'thread', slot: 'terminal' };

/** Each request is held until the test lets it go. */
function held() {
  const sent: { action: string; data?: string; finish(): void; fail(): void }[] = [];
  const send = inTerminalOrder((action, args) => new Promise((resolve, reject) => {
    sent.push({ action, data: (args as { data?: string } | undefined)?.data, finish: () => resolve(null), fail: () => reject(new Error('lost')) });
  }));
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  return { sent, send, settle };
}

test('keys reach a terminal in the order they were typed, together while a request is on its way', async () => {
  const { sent, send, settle } = held();
  void send('writeTerminal', { ...at, data: 'l' });
  await settle();
  for (const data of ['s', '\r', '\x04']) void send('writeTerminal', { ...at, data });
  await settle();
  assert.deepEqual(sent.map(({ data }) => data), ['l']);
  sent[0]!.finish();
  await settle();
  assert.deepEqual(sent.map(({ data }) => data), ['l', 's\r\x04']);
});

test('a resize keeps its place between keys, and a lost request does not hold up the next', async () => {
  const { sent, send, settle } = held();
  const lost = assert.rejects(send('writeTerminal', { ...at, data: 'a' }));
  await settle();
  void send('writeTerminal', { ...at, data: 'b' });
  void send('resizeTerminal', { ...at, cols: 80, rows: 24 });
  void send('writeTerminal', { ...at, data: 'c' });
  sent[0]!.fail();
  await lost;
  for (let index = 1; index < 4; index++) { await settle(); sent[index]!.finish(); }
  assert.deepEqual(sent.map(({ action, data }) => data ?? action), ['a', 'b', 'resizeTerminal', 'c']);
});

test('one message stays within the limit, and other terminals and actions do not wait', async () => {
  const { sent, send, settle } = held();
  void send('writeTerminal', { ...at, data: 'a' });
  await settle();
  void send('writeTerminal', { ...at, data: 'x'.repeat(terminalLimits.input) });
  void send('writeTerminal', { ...at, data: 'y' });
  void send('writeTerminal', { ...at, slot: 'terminal-2', data: 'other' });
  void send('listAgentSessions', undefined);
  await settle();
  assert.deepEqual(sent.map(({ action, data }) => data ?? action).sort(), ['a', 'listAgentSessions', 'other']);
  sent[0]!.finish();
  await settle();
  assert.equal(sent.at(-1)!.data!.length, terminalLimits.input);
});
