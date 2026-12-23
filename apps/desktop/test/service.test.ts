import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachHost, withDialog } from '../src/service/host';
import type { Host } from '../src/service/host';

const question = { title: 'Delete?', details: [], confirm: 'Delete', danger: true };

/** A host whose questions stay open until the test answers them. */
function fakeHost() {
  const answers: ((value: unknown) => void)[] = [];
  const ask = () => new Promise<never>((resolve) => { answers.push(resolve as (value: unknown) => void); });
  const host: Host = {
    confirm: ask, chooseFolders: ask, chooseFile: ask,
    copyText: async () => {}, openLink: async () => {}, openFolder: async () => true,
    showInFolder: async () => {}, trash: async () => {}, notify: async () => true, appIcon: async () => undefined,
  };
  return { host, answers };
}

test('one dialog is open at a time', async (context) => {
  const { host, answers } = fakeHost();
  context.after(attachHost(host));
  const first = withDialog((open) => open.confirm(question));
  await assert.rejects(withDialog(async () => {}), { code: 'BUSY' });
  answers[0]!(true);
  assert.equal(await first, true);
  assert.equal(await withDialog(async () => 'next'), 'next');
});

test('no dialog opens without a host', async () => {
  await assert.rejects(withDialog(async () => {}), { code: 'FORBIDDEN' });
  attachHost(fakeHost().host)();
  await assert.rejects(withDialog(async () => {}), { code: 'FORBIDDEN' });
});

test('closing the window answers no', async () => {
  for (const [ask, no] of [
    [(host: Host) => host.confirm(question), false],
    [(host: Host) => host.chooseFolders({ title: 'Folders' }), undefined],
    [(host: Host) => host.chooseFile({ title: 'File', buttonLabel: 'Use' }), undefined],
  ] as const) {
    const { host, answers } = fakeHost();
    const detach = attachHost(host);
    let signal: AbortSignal | undefined;
    const answer = withDialog((open, closed) => {
      signal = closed;
      return ask(open) as Promise<unknown>;
    });
    detach();
    answers[0]!(true);
    assert.equal(await answer, no);
    assert.equal(signal?.aborted, true);
  }
});
