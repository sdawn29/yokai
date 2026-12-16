#!/usr/bin/env node
/* A fake `cursor-agent acp`, following the capabilities, settings and `cursor/` methods of release 2026.12.15. */
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline';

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

const prompts = {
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
      if (params.clientCapabilities._meta?.parameterizedModelPicker !== true || process.argv.at(-1) !== 'acp') {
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
      const text = params.prompt[0]?.text ?? '';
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
