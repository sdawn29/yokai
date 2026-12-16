#!/usr/bin/env node
import process from 'node:process';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { existsSync, realpathSync } from 'node:fs';
import { setTimeout } from 'node:timers';
import { createInterface } from 'node:readline';

// A fake `grok agent stdio`, following xai-org/grok-build: sign-in methods, models in the handshake,
// session config options and the permission option IDs it offers an unknown ACP client.
const launch = ['--no-auto-update', 'agent', '--no-leader', 'stdio'];
// Yokai must launch exactly this. Tests that spawn the fixture directly pass nothing, or `plain` for an
// agent that takes neither pictures nor embedded files.
const args = process.argv.slice(2);
if (args.length && args[0] !== 'plain' && args.join(' ') !== launch.join(' ')) process.exit(2);

const fixtureDirectory = path.dirname(process.argv[1]);
const fixtureFile = (name) => existsSync(path.join(fixtureDirectory, name));
function afterFixtureGate(name, action) {
  if (fixtureFile(name)) setTimeout(() => afterFixtureGate(name, action), 20);
  else action();
}

// Model discovery runs in the temporary directory; sessions never do.
const discovering = process.cwd() === realpathSync(tmpdir());
const supportsMcp = path.basename(process.argv[1]) === 'grok-mcp-fixture.mjs';
const titleWorkspace = path.basename(process.cwd()).startsWith('yokai-acp-title-');
const summaryWorkspace = path.basename(process.cwd()).startsWith('yokai-acp-summary-');
const lines = createInterface({ input: process.stdin });
const remote = existsSync(path.join(process.cwd(), '.forget-session')) ? 'replacement-thread' : 'server-thread';
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
const reply = (id, result) => send({ id, result });
const reject = (id, message, code = -32602) => send({ id, error: { code, message } });
const notify = (update, sessionId = remote) => send({ method: 'session/update', params: { sessionId, update } });
const update = (text, sessionId = remote) =>
  notify({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } }, sessionId);
let prompt;
let count = 0;
let requests = 0;
let authenticated = false;
let resumed = false;
let model = 'standard';
let effort = 'low';
let mcp;

const fastName = 'Fast';
const catalog = () => [
  { modelId: 'standard', name: fixtureFile('.updated-catalogs') ? 'Updated Standard' : 'Standard' },
  { modelId: 'fast', name: fastName },
  { modelId: 'catalog-only', name: 'Catalog only' },
  { modelId: 'configurable', name: 'Configurable' },
];
const configOptions = () => [{
  id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model,
  options: catalog().map(({ modelId, name }) => ({ value: modelId, name })),
}, ...(model === 'configurable' ? [{
  id: 'reasoning_effort', name: 'Reasoning Effort', category: 'thought_level', type: 'select', currentValue: effort,
  options: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }],
}] : [])];

const options = {
  command: [
    { optionId: 'always-allow', name: "Yes, and don't ask again for bash commands", kind: 'allow_always' },
    { optionId: 'allow-once', name: 'Yes, proceed', kind: 'allow_once' },
    { optionId: 'reject-once', name: 'No', kind: 'reject_once' },
    { optionId: 'reject-always', name: "No, and don't ask again for this command", kind: 'reject_always' },
  ],
  edit: [
    { optionId: 'allow-edits-session', name: 'Yes, allow all edits during this session', kind: 'allow_always' },
    { optionId: 'allow-once', name: 'Yes', kind: 'allow_once' },
    { optionId: 'reject-once', name: 'No', kind: 'reject_once' },
  ],
};
const askPermission = (toolCall, choices = options.command) =>
  send({ method: 'session/request_permission', id: 500 + ++requests, params: { sessionId: remote, toolCall, options: choices } });

async function callMcp(method, params) {
  const response = await globalThis.fetch(mcp.url, {
    method: 'POST',
    headers: {
      ...Object.fromEntries(mcp.headers.map(({ name, value }) => [name, value])),
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!response.ok) throw new Error('MCP HTTP error ' + response.status);
  const message = await response.json();
  if (!message.result) throw new Error('MCP tool request failed');
  return message.result;
}

lines.on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line);
  switch (method) {
    case 'initialize': {
      if (params.protocolVersion !== 1 || Object.keys(params.clientCapabilities).some((key) => key === '_meta')) {
        reject(id, 'Unexpected capabilities');
        break;
      }
      const respond = () => reply(id, {
        protocolVersion: 1,
        agentCapabilities: {
          loadSession: true,
          sessionCapabilities: { resume: {} },
          promptCapabilities: args[0] === 'plain' ? {} : { image: true, embeddedContext: true },
          ...(supportsMcp && { mcpCapabilities: { http: true } }),
        },
        authMethods: [
          ...(fixtureFile('.signed-out') ? [] : [{ id: 'cached_token', name: 'cached_token' }]),
          { id: 'grok.com', name: 'Grok' },
        ],
        _meta: { modelState: { currentModelId: 'standard', availableModels: catalog() } },
      });
      if (discovering) afterFixtureGate('.defer-catalogs', respond);
      else respond();
      break;
    }
    case 'authenticate':
      // Yokai must never start a sign-in that needs a person.
      if (params.methodId !== 'cached_token' || params._meta?.headless !== true) {
        reject(id, 'Unexpected sign-in');
        break;
      }
      authenticated = true;
      reply(id, {});
      break;
    case 'session/new':
      if (!authenticated) { reject(id, 'Authentication required', -32000); break; }
      if (discovering || params.cwd !== process.cwd() || params.mcpServers.length > Number(supportsMcp && !titleWorkspace) ||
        params.additionalDirectories?.length || ((titleWorkspace || summaryWorkspace) && params.mcpServers.length)) {
        reject(id, 'Unexpected workspace');
        break;
      }
      [mcp] = params.mcpServers;
      reply(id, { sessionId: remote, configOptions: configOptions() });
      notify({ sessionUpdate: 'available_commands_update', availableCommands: [
        { name: 'compact', description: 'Summarize older messages' },
        { name: 'two words', description: 'Cannot be typed as a command' },
        ...(existsSync(path.join(process.cwd(), '.many-commands')) ? [
          { name: '/review', description: 'Sent with its slash' },
          { name: 'plugin:' + 'long-skill-name-'.repeat(6), description: 'A plugin skill' },
          ...Array.from({ length: 200 }, (_, index) => ({ name: 'skill-' + index, description: 'A skill' })),
        ] : []),
      ] }, remote);
      break;
    case 'session/resume':
      if (!authenticated || params.sessionId !== remote || params.cwd !== process.cwd() ||
        params.mcpServers?.length !== Number(supportsMcp)) {
        reject(id, 'Unexpected resume arguments');
        break;
      }
      [mcp] = params.mcpServers;
      resumed = true;
      afterFixtureGate('.defer-resume', () => reply(id, { configOptions: configOptions() }));
      break;
    case 'session/set_config_option': {
      const { configId, value } = params;
      const config = configOptions().find(({ id }) => id === configId);
      if (params.sessionId !== remote || !config?.options.some((option) => option.value === value)) {
        reject(id, 'Unexpected config option');
        break;
      }
      if (configId === 'model') {
        model = value;
        effort = 'low';
      } else effort = value;
      reply(id, { configOptions: configOptions() });
      break;
    }
    case 'session/prompt': {
      const text = params.prompt[0].text ?? '';
      if (params.sessionId !== remote) {
        reject(id, 'Unexpected session');
        break;
      }
      if (titleWorkspace) {
        if (!text.startsWith('Generate a short thread title') || count || mcp) reject(id, 'Unexpected title request');
        else reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (summaryWorkspace) {
        if (!text.startsWith('Summarize the older conversation messages.') || !text.includes('Remember the violet key') ||
          text.includes('Continue with a shorter context') || count || mcp) {
          reject(id, 'Unexpected summary request');
          break;
        }
        update('The user asked the agent to remember a violet key.');
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (text === 'disconnect') process.exit(3);
      if (text === 'fill context window') {
        reject(id, 'The context window was exceeded', -32603);
        break;
      }
      prompt = { id };
      update('Foreign content', 'another-session');
      update('Grok turn ' + ++count + '. ');
      if (text === 'stop' || text === 'ignore stop') {
        prompt.ignore = text === 'ignore stop';
        break;
      }
      if (text.startsWith('Run Echo')) {
        void (async () => {
          const { tools } = await callMcp('tools/list', {});
          const echo = tools.find(({ title }) => title === 'Echo');
          if (!echo) throw new Error('Echo missing from tool catalog');
          const result = await callMcp('tools/call', { name: echo.name, arguments: { text } });
          if (prompt?.id !== id || prompt.cancelled) return;
          update(result.content[0].text);
          reply(id, { stopReason: 'end_turn' });
        })().catch(() => {
          if (prompt?.id === id && !prompt.cancelled) reject(id, 'Fixture MCP failed', -32603);
        });
        break;
      }
      if (text === 'approve' || text === 'missing details') {
        if (text === 'approve') {
          prompt.toolCallId = 'read-' + count;
          notify({ sessionUpdate: 'plan', entries: [{ content: 'Inspect the sample', priority: 'high', status: 'in_progress' }] });
          notify({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Fixture private reasoning' } });
          notify({ sessionUpdate: 'tool_call', toolCallId: prompt.toolCallId, title: 'Read sample', name: 'read_file', kind: 'read',
            status: 'pending', rawInput: { path: 'sample.txt' } });
        }
        askPermission({ toolCallId: 'tool-' + count, title: 'Preview the sample', ...(text === 'approve' && { rawInput: { path: 'sample.txt' } }) });
        break;
      }
      const large = { 'approve write': 'line\n'.repeat(600), 'approve huge': 'x'.repeat(200_000) }[text];
      if (large) {
        askPermission({ toolCallId: 'write-' + count, title: 'Write sample', rawInput: { file_path: 'sample.txt', content: large },
          content: [{ type: 'diff', path: 'sample.txt', oldText: null, newText: large }] }, options.edit);
        break;
      }
      if (text === 'approve twice') {
        prompt.pending = 2;
        for (const command of ['first', 'second']) {
          askPermission({ toolCallId: 'twice-' + count, title: 'Run ' + command, rawInput: { command } });
        }
        break;
      }
      if (params.prompt.length > 1 || text === '') {
        update('Blocks: ' + JSON.stringify(params.prompt.map(({ type, mimeType, data, resource, text: words }) =>
          ({ type, mimeType, data, uri: resource?.uri, text: words ?? resource?.text }))));
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (text === 'usage') {
        const report = (used, size, cost) => notify({ sessionUpdate: 'usage_update', used, size, ...(cost && { cost }) });
        report(68_000, 200_000, { amount: 0.4213, currency: 'USD' });
        report(-1, 0);
        report(70_000, 200_000);
        update('Counted.');
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (text === 'approve plan') {
        askPermission({ toolCallId: 'plan-' + count, title: 'Ready to code?', kind: 'switch_mode', rawInput: { plan: '1. First\n2. Second' } }, [
          { optionId: 'exit-plan-auto', name: 'Yes, and use auto mode', kind: 'allow_always' },
          { optionId: 'exit-plan-default', name: 'Yes, manually approve edits', kind: 'allow_once' },
          { optionId: 'reject', name: 'No, keep planning', kind: 'reject_once' },
        ]);
        break;
      }
      const settings = model === 'configurable' ? '. Effort: ' + effort : '';
      update(text.includes('Summary of older messages:\n"The user asked the agent to remember a violet key."') &&
        !text.includes('Remember the violet key') &&
        text.endsWith('Current user message:\nContinue with a shorter context') && !resumed
        ? 'Recovered the violet key from the shorter context.'
        : text.startsWith('This is a fresh agent session continuing a saved conversation.') &&
        text.includes('"user":"Remember the violet key"') && text.includes('"assistant":"Grok turn 1. Reply received."') &&
        text.endsWith('Current user message:\nWhat should you remember?') && !resumed
          ? 'I remember the violet key from the transcript.'
          : text === 'workspace' ? 'Workspace: ' + path.basename(process.cwd()) + settings
            : text === 'model' ? 'Model: ' + model + settings
              : text === 'check resumed context' ? 'Resumed: ' + resumed
                : 'Reply received.');
      reply(id, { stopReason: 'end_turn' });
      break;
    }
    case 'session/cancel':
      if (prompt && params.sessionId === remote && !prompt.ignore) {
        prompt.cancelled = true;
        reply(prompt.id, { stopReason: 'cancelled' });
      }
      break;
    default:
      if (prompt && !prompt.cancelled && result?.outcome) {
        if (prompt.pending && --prompt.pending) break;
        if (prompt.toolCallId && result.outcome.optionId === 'allow-once') {
          notify({ sessionUpdate: 'tool_call_update', toolCallId: prompt.toolCallId, status: 'completed',
            content: [{ type: 'content', content: { type: 'text', text: 'Contents read' } }] });
          notify({ sessionUpdate: 'tool_call', toolCallId: 'read-extra-' + count, title: 'Read notes', name: 'read_file',
            kind: 'read', status: 'failed', rawInput: { path: 'notes.txt' }, rawOutput: 'Not found' });
          const editId = 'edit-' + count;
          const prefix = Array.from({ length: 8 }, (_, index) => `prefix ${index + 1}\n`).join('');
          const contextLines = Array.from({ length: 16 }, (_, index) => `context ${index + 1}\n`).join('');
          const sampleDiff = { type: 'diff', path: path.join(process.cwd(), 'sample.txt'),
            oldText: `${prefix}old\nshared\nold tail\n${contextLines}keep\nremove final\n`,
            newText: `${prefix}new\nshared\nnew tail\n${contextLines}keep\n` };
          notify({ sessionUpdate: 'tool_call', toolCallId: editId, title: 'Edit sample', kind: 'edit' });
          notify({ sessionUpdate: 'tool_call_update', toolCallId: editId, status: 'completed',
            locations: [{ path: path.join(process.cwd(), 'sample.txt'), line: 10 }],
            content: [sampleDiff] });
          notify({ sessionUpdate: 'tool_call', toolCallId: 'edit-again-' + count, title: 'Edit sample again',
            kind: 'edit', status: 'completed', content: [sampleDiff] });
          const commandId = 'command-' + count;
          notify({ sessionUpdate: 'tool_call', toolCallId: commandId, title: 'Run check',
            kind: 'execute', rawInput: { command: 'echo Check complete' } });
          notify({ sessionUpdate: 'tool_call_update', toolCallId: commandId, status: 'completed',
            rawOutput: { stdout: 'Check complete\n', exitCode: 0 } });
          notify({ sessionUpdate: 'tool_call', toolCallId: 'read-final-' + count, title: 'Read result', name: 'read_file',
            kind: 'read', status: 'completed', locations: [
              { path: path.join(process.cwd(), 'src', 'nested', 'result.ts'), line: 60 },
              { path: path.join(process.cwd(), '..', 'outside.txt') },
            ] });
          notify({ sessionUpdate: 'plan', entries: [{ content: 'Inspect the sample', priority: 'high', status: 'completed' }] });
        }
        update('Permission outcome: ' + (result.outcome.optionId ?? result.outcome.outcome));
        reply(prompt.id, { stopReason: 'end_turn' });
      }
  }
});
