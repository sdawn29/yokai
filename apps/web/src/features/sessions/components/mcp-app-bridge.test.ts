import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerApp, appPolicy, type AppHost } from './mcp-app-bridge.ts';

test('an app is given its call once it is ready, and can do no more than a page the agent drew', () => {
  const app = { server: '0123456789abcdef', csp: {}, input: '{"at":1}', result: '{"content":[]}' };
  const sent: { id?: number; method?: string; params?: unknown; error?: { code: number } }[] = [];
  const seen: unknown[] = [];
  const host: AppHost = { send: (message) => sent.push(message), width: () => 600, maxHeight: 480,
    resize: (height) => seen.push(height), openLink: (url) => seen.push(url), message: (text) => seen.push(text) };
  const say = (method: string, params?: object, id?: number) => answerApp({ jsonrpc: '2.0', method, params, id }, app, host);

  say('ui/notifications/initialized');
  assert.deepEqual(sent.map(({ method, params }) => [method, params]), [
    ['ui/notifications/tool-input', { arguments: { at: 1 } }], ['ui/notifications/tool-result', { content: [] }]]);
  say('ui/notifications/size-changed', { height: 400 });
  say('ui/notifications/size-changed', { height: 'tall' });
  say('ui/open-link', { url: 'https://example.org' }, 1);
  say('ui/message', { role: 'user', content: { type: 'text', text: 'Zoom in' } }, 2);
  assert.deepEqual(seen, [400, 'https://example.org', 'Zoom in']);
  sent.length = 0;
  say('tools/call', { name: 'delete' }, 3);
  say('resources/read', { uri: 'ui://x' }, 4);
  assert.deepEqual(sent.map(({ id, error }) => [id, error?.code]), [[3, -32601], [4, -32601]]);
  answerApp('not a message', app, host);
  answerApp({ method: 'ui/open-link', params: { url: 'https://example.org' } }, app, host);
  assert.equal(sent.length, 2);
});

test('an app reaches the domains its server declared and no others', () => {
  const none = appPolicy({});
  assert.ok(none.includes("default-src 'none'") && !none.includes('https:'));
  const some = appPolicy({ resourceDomains: ['https://cdn.example.org'], connectDomains: ['https://api.example.org'] });
  assert.match(some, /script-src [^;]*https:\/\/cdn\.example\.org/);
  assert.match(some, /worker-src blob: https:\/\/cdn\.example\.org/);
  assert.match(some, /connect-src data: blob: https:\/\/api\.example\.org;/);
});
