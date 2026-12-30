import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failure, findReports, programName } from './shell-reports.ts';

const osc = (body: string) => `\u001b]6973;${body}\u0007`;

test('reports are found in output that arrives in any pieces', () => {
  const output = `$ pnpm test\r\n${osc('C;pnpm test')}\u001b[31mfailed\u001b[0m\r\n${osc('D;1')}$ `;
  const expected = [{ kind: 'started', command: 'pnpm test' }, { kind: 'prompted', code: 1 }];
  assert.deepEqual(findReports(output), { reports: expected, rest: '' });
  for (const size of [1, 2, 5, 13]) {
    let rest = '';
    const found = [];
    for (let at = 0; at < output.length; at += size) {
      const read = findReports(rest + output.slice(at, at + size));
      rest = read.rest;
      found.push(...read.reports);
    }
    assert.deepEqual(found, expected, `in pieces of ${size}`);
  }
});

test('a report that makes no sense or never ends is dropped', () => {
  assert.deepEqual(findReports(osc('D;x') + osc('Z;1') + osc('D;')).reports, []);
  assert.deepEqual(findReports(`\u001b]6973;C;${'x'.repeat(5000)}`).rest, '');
  assert.deepEqual(findReports(osc('C;a\u001b[31m\nb')).reports, [{ kind: 'started', command: 'a [31m b' }]);
  assert.deepEqual(findReports(osc('C;')).reports, [{ kind: 'started' }]);
});

test('a command that was stopped has not failed', () => {
  assert.deepEqual([0, 1, 127, 130, 141, 148].map(failure), [undefined, 1, 127, undefined, undefined, undefined]);
});

test('a tab is named for the program, never for what else was typed', () => {
  const names: Record<string, string | undefined> = {
    'pnpm test': 'pnpm test', 'docker compose logs -f': 'docker compose', 'sleep 30': 'sleep', '/usr/bin/top': 'top', './run.sh --token abc': 'run.sh',
    'API_KEY=secret A=b pnpm dev': 'pnpm dev', 'mysql -psecret': 'mysql', '(cd a && ls)': undefined, '"my program" x': undefined, 'A=b': undefined, '': undefined,
  };
  for (const [command, name] of Object.entries(names)) assert.equal(programName(command), name, command);
});
