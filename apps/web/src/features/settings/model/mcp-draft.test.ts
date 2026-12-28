import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildServer, commandLine, commandWords, draftOf, emptyDraft, parseServer, suggestName } from './mcp-draft.ts';

test('a command line splits as quoted and comes back the same', () => {
  const args = ['-y', 'two words', `it's`, 'say "hi"', '', '--x=1'];
  assert.deepEqual(commandWords(commandLine('npx', args)), ['npx', ...args]);
  assert.deepEqual(commandWords('run --name="a b"'), ['run', '--name=a b']);
  assert.equal(commandWords('run "open'), undefined);
});

test('a name is suggested from an address or the package a command runs', () => {
  assert.equal(suggestName('url', 'https://mcp.linear.app/mcp'), 'linear');
  assert.equal(suggestName('command', 'npx -y @example/postgres-mcp --read-only'), 'postgres');
  assert.equal(suggestName('command', 'npx @playwright/mcp@latest'), 'mcp');
  assert.equal(suggestName('url', 'not an address'), '');
});

test('a pasted literal secret is replaced by a reference, and one already written is kept', () => {
  const literal = parseServer('{"mcpServers":{"Docs":{"url":"https://example.com","headers":{"Authorization":"Bearer abc123"}}}}')!;
  const built = buildServer(literal, undefined, []).config!;
  assert.equal(built.name, 'docs');
  assert.deepEqual(built.transport, { url: 'https://example.com', headers: { Authorization: 'Bearer ${AUTHORIZATION}' } });
  assert.doesNotMatch(JSON.stringify(built), /abc123/);
  const kept = parseServer('{"command":"run","env":{"API_KEY":"${env:MY_KEY}","REGION":"eu"}}')!;
  assert.deepEqual(buildServer(kept, undefined, []).config!.transport, { command: 'run', env: { API_KEY: '${env:MY_KEY}', REGION: 'eu' } });
});

test('editing keeps what the form has no field for', () => {
  const oauth = { clientId: 'id', issuer: 'https://auth.example.com' };
  const remote = draftOf('docs', { type: 'http', url: 'https://example.com', oauth });
  assert.deepEqual(buildServer({ ...remote, url: 'https://example.com/next' }, undefined, []).config!.transport,
    { type: 'http', url: 'https://example.com/next', oauth });
  const local = draftOf('run', { command: '/opt/my tools/run', args: ['a b'], eager: true });
  assert.deepEqual(buildServer(local, undefined, []).config!.transport, { command: '/opt/my tools/run', args: ['a b'], eager: true });
});

test('what is wrong is said beside its field', () => {
  assert.deepEqual(Object.keys(buildServer(emptyDraft, undefined, []).errors).sort(), ['name', 'target']);
  const draft = { ...emptyDraft, name: 'docs', url: 'http://example.com' };
  assert.equal(buildServer(draft, undefined, ['docs']).errors.name, 'A server already has this name');
  assert.match(buildServer(draft, undefined, []).errors.target!, /https/);
  assert.match(buildServer({ ...draft, url: 'https://example.com?apiKey=abc' }, undefined, []).errors.form!, /credentials/);
  assert.equal(parseServer('{"mcpServers":{"a":{"url":"x"},"b":{"url":"y"}}}'), undefined);
});
