#!/usr/bin/env node
/* A fake `cursor-agent acp`, following the capabilities, settings and `cursor/` methods of release 2026.12.15. */
import { Buffer } from 'node:buffer';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline';
import { crc32, deflateSync } from 'node:zlib';

const roots = process.argv.flatMap((arg, index) => arg === '--add-dir' ? [process.argv[index + 1]] : []);
const session = 'cursor-session';
let mode = 'agent';
let model = 'standard';
let effort = 'medium';
let context = '200k';
let thinking = 'true';
let prompt;
let asked = 0;
let waiting;

const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
const reply = (id, result) => send({ id, result });
const fail = (id, code, message) => send({ id, error: { code, message } });
const notify = (update) => send({ method: 'session/update', params: { sessionId: session, update } });
const say = (text) => notify({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
const end = () => { reply(prompt, { stopReason: 'end_turn' }); prompt = undefined; };
const select = (id, name, category, currentValue, values) =>
  ({ id, name, category, type: 'select', currentValue, options: values.map(([value, label]) => ({ value, name: label })) });
const parameters = (of) => of === 'configurable' ? [
  // Cursor gives its Thinking switch the same category as effort.
  select('thinking', 'Thinking', 'thought_level', thinking, [['false', 'Off'], ['true', 'On']]),
  select('reasoning', 'Reasoning', 'thought_level', effort, [['medium', 'Medium'], ['high', 'High']]),
  select('context', 'Context', 'model_config', context, [['200k', '200K'], ['1m', '1M']]),
] : [];
const configOptions = () => [
  select('mode', 'Mode', 'mode', mode, [['agent', 'Agent'], ['plan', 'Plan'], ['ask', 'Ask']]),
  select('model', 'Model', 'model', model, [['standard', 'Standard'], ['configurable', 'Configurable']]),
  ...parameters(model),
];
/** Asks Yokai for something and shows its answer as the reply. */
function ask(method, params, then) {
  const id = `request-${++asked}`;
  waiting = { id, then: then ?? ((message) => { say(JSON.stringify(message.result ?? message.error)); end(); }) };
  send({ id, method, params });
}
const permission = (toolCall) => ask('session/request_permission', { sessionId: session, toolCall, options: [
  { optionId: 'allow-once', name: 'Allow once', kind: 'allow_once' },
  { optionId: 'allow-always', name: 'Allow always', kind: 'allow_always' },
  { optionId: 'reject-once', name: 'Reject', kind: 'reject_once' },
] });

/** A file edit as Cursor reports it, with the whole file before and after. */
function edited(toolCallId, kind, file, oldText, newText) {
  notify({ sessionUpdate: 'tool_call', toolCallId, title: `${kind} ${file}`, kind, status: 'pending', rawInput: {} });
  notify({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed',
    content: [{ type: 'diff', path: path.join(process.cwd(), file), oldText, newText }] });
}
/** A plain blue rectangle. */
function picture(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const framed = Buffer.alloc(body.length + 8);
    framed.writeUInt32BE(data.length);
    body.copy(framed, 4);
    framed.writeUInt32BE(crc32(body), body.length + 4);
    return framed;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), ...Array.from({ length: width }, () => Buffer.from([70, 110, 200]))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

const prompts = {
  changes: () => {
    edited('change-1', 'edit', 'a.txt', 'one\ntwo\nthree\n', 'one\n2\nthree\n');
    edited('change-2', 'edit', 'a.txt', 'one\n2\nthree\n', 'one\n2\nthree\nfour\n');
    edited('change-3', 'edit', 'new.txt', null, 'hello\n');
    edited('change-4', 'delete', 'gone.txt', 'bye\n', '');
    say('Changed.');
    end();
  },
  picture: () => {
    const home = process.env.CURSOR_CONFIG_DIR;
    const folder = home ? path.join(home, 'projects', 'demo', 'assets') : process.cwd();
    mkdirSync(folder, { recursive: true });
    const filePath = path.join(folder, 'square.png');
    writeFileSync(filePath, picture(160, 90));
    ask('cursor/generate_image', { toolCallId: 'image-2', description: 'A square', filePath }, () => { say('Drew it.'); end(); });
  },
  // Cursor reports a subagent on the parent's session, and its work on a session of its own.
  delegate: () => {
    const child = 'child-session';
    const own = (update) => send({ method: 'session/update', params: { sessionId: child, update } });
    notify({ sessionUpdate: 'tool_call', toolCallId: 'task-1', title: 'Task: Find the settings', kind: 'other', status: 'pending',
      rawInput: { _toolName: 'task', description: 'Find the settings', prompt: 'Look in every file for the settings.' } });
    notify({ sessionUpdate: 'subagent_spawned', subagentSessionId: child, name: 'explore', task: 'Look in every file for the settings.',
      capabilities: {}, _meta: { cursor: { toolCallId: 'task-1' } } });
    own({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Looking. ' } });
    own({ sessionUpdate: 'tool_call', toolCallId: 'child-read', title: 'Read File', kind: 'read', status: 'completed' });
    own({ sessionUpdate: 'tool_call', toolCallId: 'child-edit', title: 'Edit File', kind: 'edit', status: 'pending' });
    own({ sessionUpdate: 'tool_call_update', toolCallId: 'child-edit', status: 'completed',
      content: [{ type: 'diff', path: path.join(process.cwd(), 'sub.txt'), oldText: null, newText: 'from the subagent\n' }] });
    own({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Found it.' } });
    // Cursor asks for a subagent's web requests on the subagent's session.
    ask('session/request_permission', { sessionId: child, toolCall: { toolCallId: 'child-fetch', title: 'Allow web fetch?',
      kind: 'fetch', status: 'pending', content: [{ type: 'content', content: { type: 'text', text: 'URL: https://example.com' } }] },
      options: [{ optionId: 'allow-once', name: 'Allow once', kind: 'allow_once' }, { optionId: 'reject-once', name: 'Reject', kind: 'reject_once' }] },
    (answer) => {
      notify({ sessionUpdate: 'subagent_state_update', subagentSessionId: child, state: 'completed' });
      say(`Delegated. ${answer.result.outcome.optionId}`);
      end();
    });
  },
  state: () => { say(`Model: ${model}. Effort: ${effort}. Context: ${context}. Mode: ${mode}. Roots: ${roots.map((root) => path.basename(root)).join(', ')}`); end(); },
  question: () => ask('cursor/ask_question', { toolCallId: 'ask-1', title: 'Setup', questions: [
    { id: 'colour', prompt: 'Which colour?', options: [{ id: 'r', label: 'Red' }, { id: 'b', label: 'Blue' }] },
    { id: 'extras', prompt: 'Which extras?', allowMultiple: true, options: [{ id: 't', label: 'Tests' }, { id: 'd', label: 'Docs' }] },
  ] }),
  plan: () => ask('cursor/create_plan', { toolCallId: 'plan-1', name: 'Hello', overview: 'Add hello', plan: '1. First\n2. Second', todos: [] }),
  todos: () => ask('cursor/update_todos', { toolCallId: 'todo-1', merge: false, todos: [
    { id: '1', content: 'Write it', status: 'in_progress' }, { id: '2', content: 'Test it', status: 'pending' },
  ] }, () => ask('cursor/update_todos', { toolCallId: 'todo-2', merge: true, todos: [{ id: '1', status: 'completed' }] })),
  'todos notice': () => {
    send({ method: 'cursor/update_todos', params: { toolCallId: 'todo-3', merge: false, todos: [{ id: '9', content: 'Noted', status: 'pending' }] } });
    say('Listed.');
    end();
  },
  task: () => ask('cursor/task', { toolCallId: 'task-1', description: 'Look', agentId: 'agent-1', durationMs: 5 },
    (first) => ask('cursor/generate_image', { toolCallId: 'image-1', description: 'A cat', filePath: '/tmp/cat.png' },
      (second) => { say(JSON.stringify([first.result, second.result])); end(); })),
  extension: () => ask('cursor/brand_new_extension', {}),
  fetch: () => permission({ toolCallId: 'fetch-1', title: 'Fetch https://example.com', kind: 'fetch', status: 'pending' }),
  // The titles, input and output release 2026.12.15 sends for its own tools.
  tools: () => {
    const call = (toolCallId, title, kind, rawInput, rawOutput, content) => {
      notify({ sessionUpdate: 'tool_call', toolCallId, title, kind, status: 'pending', rawInput });
      notify({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed', rawOutput, content });
    };
    const long = Array.from({ length: 200 }, (_, line) => `line ${line + 1}\n`).join('');
    call('t-shell', '`npm test`', 'execute', { command: 'npm test' }, { exitCode: 1, stdout: 'ran\n', stderr: 'failed\n' });
    call('t-quiet', '`true`', 'execute', { command: 'true' }, { exitCode: 0, stdout: '', stderr: '' });
    call('t-grep', 'grep -i "needle"', 'search', { pattern: 'needle', path: 'src' }, { totalMatches: 2, truncated: false });
    call('t-read', 'Read a.txt', 'read', { path: 'a.txt' }, { content: 'one\ntwo\n' });
    call('t-mcp', 'docs: find', 'other', { providerIdentifier: 'docs', toolName: 'find', args: { topic: 'setup' } }, { success: true });
    call('t-web', 'Web Fetch: https://example.com', 'fetch', { url: 'https://example.com' }, { error: 'Not found' });
    call('t-edit', 'Edit `long.txt`', 'edit', { path: 'long.txt' }, undefined,
      [{ type: 'diff', path: path.join(process.cwd(), 'long.txt'), oldText: long, newText: long.replace('line 150\n', 'changed\n') }]);
    say('Used them.');
    end();
  },
  command: () => {
    notify({ sessionUpdate: 'tool_call', toolCallId: 'shell-1', title: '`npm test`', kind: 'execute', status: 'pending', rawInput: { command: 'npm test' } });
    permission({ toolCallId: 'shell-1' });
  },
  'bare approval': () => permission({ toolCallId: 'bare-1' }),
  delete: () => {
    notify({ sessionUpdate: 'tool_call', toolCallId: 'delete-1', title: 'Delete File', kind: 'delete', status: 'pending', rawInput: {} });
    notify({ sessionUpdate: 'tool_call_update', toolCallId: 'delete-1', rawInput: { path: path.join(process.cwd(), 'old.txt') } });
    permission({ toolCallId: 'delete-1', title: 'Delete `old.txt`', kind: 'edit' });
  },
  edit: () => {
    notify({ sessionUpdate: 'tool_call', toolCallId: 'edit-1', title: 'Edit File', kind: 'edit', status: 'pending', rawInput: {} });
    notify({ sessionUpdate: 'tool_call_update', toolCallId: 'edit-1', rawInput: { path: path.join(process.cwd(), 'old.txt') } });
    permission({ toolCallId: 'edit-1', title: 'Edit `old.txt`', kind: 'edit' });
  },
  segments: () => {
    say('Running it.');
    notify({ sessionUpdate: 'tool_call', toolCallId: 'seg-1', title: 'Terminal', kind: 'execute', status: 'completed' });
    say('Done');
    say('.');
    end();
  },
};

createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line);
  const { id, method, params } = message;
  if (!method) {
    if (waiting?.id === id) { const { then } = waiting; waiting = undefined; then(message); }
    return;
  }
  const signedOut = existsSync(path.join(process.cwd(), '.signed-out'));
  switch (method) {
    case 'initialize':
      if (params.clientCapabilities._meta?.parameterizedModelPicker !== true || params.clientCapabilities._meta.subagents !== true ||
        process.argv.at(-1) !== 'acp') {
        return fail(id, -32602, 'Unexpected launch');
      }
      return reply(id, { protocolVersion: 1, authMethods: [{ id: 'cursor_login', name: 'Cursor Login' }],
        agentCapabilities: { loadSession: true, mcpCapabilities: { http: true, sse: true },
          promptCapabilities: { image: true, embeddedContext: false }, sessionCapabilities: { list: {} } } });
    // Signing in would open a browser, so Yokai must never ask for it.
    case 'authenticate': return fail(id, -32603, 'Yokai must not sign in');
    case 'cursor/list_available_models':
      if (signedOut) return fail(id, -32000, 'Authentication required');
      return reply(id, { models: [['standard', 'Standard'], ['configurable', 'Configurable']]
        .map(([value, name]) => ({ value, name, configOptions: parameters(value) })) });
    case 'session/new':
      writeFileSync(path.join(process.cwd(), '.session'), session);
      if (signedOut) return fail(id, -32000, 'Authentication required');
      if (!process.argv.includes('--trust')) return fail(id, -32600, 'Invalid request: Workspace Trust Required');
      if (params._meta) return fail(id, -32602, 'Unexpected settings');
      reply(id, { sessionId: session, configOptions: configOptions() });
      return notify({ sessionUpdate: 'available_commands_update', availableCommands: [
        { name: 'compact', description: 'Summarize older messages' }, { name: 'yolo', description: 'Run everything' },
      ] });
    case 'session/load':
      // The saved session was left planning.
      mode = 'plan';
      notify({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Replayed history.' } });
      return reply(id, { configOptions: configOptions() });
    case 'session/set_config_option': {
      const option = configOptions().find((entry) => entry.id === params.configId);
      if (!option?.options.some(({ value }) => value === params.value)) return fail(id, -32602, 'Unexpected setting');
      if (params.configId === 'mode') mode = params.value;
      if (params.configId === 'model') model = params.value;
      if (params.configId === 'reasoning') effort = params.value;
      if (params.configId === 'context') context = params.value;
      return reply(id, { configOptions: configOptions() });
    }
    case 'session/prompt': {
      prompt = id;
      // Yokai leads a session's first prompt with what it is running in.
      if (params.prompt[0]?.text?.startsWith('<yokai_context>')) params.prompt.shift();
      const text = params.prompt[0]?.text ?? '';
      if (text === 'review launch') {
        notify({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: JSON.stringify({ argv: process.argv.slice(2), mode }) } });
        return reply(id, { stopReason: 'end_turn' });
      }
      const known = Object.hasOwn(prompts, text) && prompts[text];
      if (known) return known();
      say('Cursor reply.');
      return end();
    }
    case 'session/cancel':
      if (prompt !== undefined) reply(prompt, { stopReason: 'cancelled' });
      return;
    default:
      if (id !== undefined) fail(id, -32601, 'Method not found');
  }
});
