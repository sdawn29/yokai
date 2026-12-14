#!/usr/bin/env node
import process from 'node:process';
import path from 'node:path';
import { userInfo } from 'node:os';
import { existsSync } from 'node:fs';
import { setTimeout } from 'node:timers';
import { createInterface } from 'node:readline';

const solVariants = [
  { value: 'gpt-5.6-sol-low', name: 'GPT-5.6 Sol 272K Low' },
  { value: 'gpt-5.6-sol-high-272k', name: 'GPT-5.6 Sol High (272K Context)' },
  { value: 'gpt-5.6-sol-high', name: 'GPT-5.6 Sol 1M High' },
  { value: 'gpt-5.6-sol-high-fast', name: 'GPT-5.6 Sol 1M High Fast' },
];
const fixtureDirectory = path.dirname(process.argv[1]);
// The shapes @agentclientprotocol/codex-acp 2.13.0 sends to a client that declares no terminal capability.
function codexTools() {
  const call = (toolCallId, kind, title, extra = {}) =>
    notify({ sessionUpdate: 'tool_call', toolCallId, kind, title, name: 'exec_command', status: 'in_progress', ...extra });
  const output = (toolCallId, data) => notify({ sessionUpdate: 'tool_call_update', toolCallId,
    _meta: { terminal_output_delta: { data, terminal_id: toolCallId } } });
  const done = (toolCallId, extra = {}) =>
    notify({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed', ...extra });
  const file = path.join(process.cwd(), 'sample.txt');
  const folder = path.join(process.cwd(), 'src');
  call('codex-read', 'read', `Read file '${file}'`, { locations: [{ path: file }] });
  done('codex-read');
  call('codex-list', 'read', `List files in '${folder}'`, { locations: [{ path: folder }] });
  done('codex-list');
  for (const word of ['alpha', 'beta']) {
    call('codex-search-' + word, 'search', `Search for '${word}' in src`);
    output('codex-search-' + word, `src/a.ts:1:${word}\n`);
    done('codex-search-' + word, { rawOutput: { exit_code: 0 } });
  }
  notify({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '**Checking hidden symlinks**' } });
  for (const command of ['pnpm lint', 'pnpm test']) {
    const toolCallId = 'codex-' + command.replace(' ', '-');
    call(toolCallId, 'execute', command, { rawInput: { command, cwd: process.cwd() },
      content: [{ type: 'terminal', terminalId: toolCallId }] });
    output(toolCallId, 'line 1 of ' + command + '\n');
    output(toolCallId, 'line 2 of ' + command + '\n');
    done(toolCallId, { _meta: { terminal_exit: { exit_code: 0, signal: null, terminal_id: toolCallId } } });
  }
}

function afterFixtureGate(name, action) {
  if (existsSync(path.join(fixtureDirectory, name))) setTimeout(() => afterFixtureGate(name, action), 20);
  else action();
}

const standardName = () => existsSync(path.join(fixtureDirectory, '.updated-catalogs')) ? 'Updated Standard' : 'Standard';
if (process.argv.includes('--list-models')) {
  const lines = solVariants.map(({ value, name }) => value + ' - ' + name).join('\n');
  afterFixtureGate('.defer-catalogs', () => process.stdout.write(
    `Available models\nstandard - ${standardName()}\nfast - Fast\ncatalog-only - Catalog only\nconfigurable - Configurable\n${lines}\n`, () => process.exit(0),
  ));
}

// A fake ACP v1 process. The executable name selects a provider's launch contract.
const codex = path.basename(process.argv[1]) === 'codex-fixture.mjs';
const claude = path.basename(process.argv[1]) === 'claude-fixture.mjs';
const acpCatalog = codex || claude;
const supportsMcp = path.basename(process.argv[1]) === 'cursor-mcp-fixture.mjs';
const titleWorkspace = path.basename(process.cwd()).startsWith('yokai-acp-title-');
const summaryWorkspace = path.basename(process.cwd()).startsWith('yokai-acp-summary-');
const settingsWorkspace = path.basename(process.cwd()).startsWith('yokai-model-settings-');
let mcp;
const provider = claude ? 'Claude Code' : codex ? 'Codex' : 'Cursor';
const lines = createInterface({ input: process.stdin });
const remote = existsSync(path.join(process.cwd(), '.forget-session')) ? 'replacement-thread' : 'server-thread';
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
const reply = (id, result) => send({ id, result });
const notify = (update, sessionId = remote) => send({ method: 'session/update', params: { sessionId, update } });
const update = (text, sessionId = remote) =>
  notify({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } }, sessionId);
let prompt;
let count = 0;
let forms = false;
let resumed = false;
const previewModel = codex && process.env.CODEX_CONFIG ? JSON.parse(process.env.CODEX_CONFIG).model : undefined;
let model = previewModel ?? process.argv.find((argument) => argument.startsWith('--model='))?.slice('--model='.length) ?? 'standard';
let roots = process.argv.flatMap((arg, index) => arg === '--add-dir' ? [process.argv[index + 1]] : []);
let previewEfforts = false;
let cursorParameters = false;
let effort = 'low';
let contextLength = '200k';
const modes = process.argv.includes('--modes') || existsSync(path.join(fixtureDirectory, '.modes'));
let mode = process.argv.includes('--bypass') ? 'bypassPermissions' : 'default';
const modeOption = () => ({ id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: mode, options: [
  { value: 'default', name: 'Manual' }, { value: 'acceptEdits', name: 'Accept edits' }, { value: 'plan', name: 'Plan' },
  ...(model === 'fast' ? [] : [{ value: 'auto', name: 'Auto' }]), { value: 'bypassPermissions', name: 'Bypass permissions' },
] });
const effortOptions = () => model === 'fast' ? [{ value: 'low', name: 'Low' }, { value: 'medium', name: 'Medium' }]
  : [{ value: 'low', name: 'Low' }, { value: 'high', name: model === 'configurable' ? 'Extended' : 'High' }];
const models = () => model === 'catalog-only' ? [] : [...(modes ? [modeOption()] : []), {
  id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model,
  options: [
    { value: 'standard', name: claude ? 'Sonnet' : standardName() },
    ...(!acpCatalog && cursorParameters ? [{ value: 'configurable', name: 'Configurable' }, ...solVariants] : []),
    { value: 'fast', name: claude ? 'Haiku' : 'Fast', ...(acpCatalog && previewEfforts && {
      _meta: { jetbrains: { air: { version: 1, reasoningEfforts: { values: ['low', 'medium'], recommended: 'medium' } } } },
    }) },
  ],
}, ...(codex || claude && model === 'fast' || cursorParameters && model === 'configurable' ? [{
  id: 'reasoning_effort', name: 'Reasoning effort', category: 'thought_level', type: 'select',
  currentValue: effort, options: effortOptions(),
}, ...(model === 'standard' || model === 'configurable' ? [{
  id: cursorParameters ? 'context' : 'context_size', name: 'Context size', category: 'model_config', type: 'select', currentValue: contextLength,
  options: [{ value: '200k', name: '200K' }, { value: '1m', name: '1M' }],
}] : [])] : [])];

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
    case 'initialize':
      forms = Boolean(params.clientCapabilities.elicitation?.form);
      previewEfforts = params.clientCapabilities._meta?.jetbrains?.air?.version === 1 &&
        params.clientCapabilities._meta.jetbrains.air.capabilities?.length === 0;
      cursorParameters = !acpCatalog && params.clientCapabilities._meta?.parameterizedModelPicker === true;
      if (params.protocolVersion !== 1 || (Object.keys(params.clientCapabilities).length && !previewEfforts && !cursorParameters && JSON.stringify(params.clientCapabilities) !== '{"elicitation":{"form":{}}}')) {
        send({ id, error: { code: -32602, message: 'Unexpected capabilities' } });
        break;
      }
      if (codex && (process.env.INITIAL_AGENT_MODE !== 'read-only' || 'CODEX_API_KEY' in process.env ||
        'OPENAI_API_KEY' in process.env || process.argv.length !== 2)) {
        send({ id, error: { code: -32602, message: 'Unexpected Codex launch configuration' } });
        break;
      }
      if (claude && (process.env.CLAUDE_AGENT_ACP_PROTOCOL !== 'v1' || process.env.USER !== userInfo().username ||
        'ANTHROPIC_API_KEY' in process.env ||
        process.argv.length !== 2)) {
        send({ id, error: { code: -32602, message: 'Unexpected Claude ACP launch configuration' } });
        break;
      }
      reply(id, { protocolVersion: 1, agentCapabilities: {
        loadSession: true, ...((claude || process.argv[2] === 'images') && { promptCapabilities: { image: true, embeddedContext: true } }), ...(supportsMcp && { mcpCapabilities: { http: true } }),
        ...(acpCatalog && { sessionCapabilities: { additionalDirectories: {}, options: {}, resume: {} } }),
        ...(!acpCatalog && cursorParameters && model === 'configurable' && { sessionCapabilities: { options: {} } }),
      }, authMethods: [] });
      break;
    case 'session/options':
      if (!previewEfforts || (!acpCatalog && !cursorParameters) || params.cwd !== process.cwd() || 'mcpServers' in params ||
        params.additionalDirectories?.some((root) => !path.isAbsolute(root))) {
        send({ id, error: { code: -32602, message: 'Unexpected preview arguments' } });
        break;
      }
      {
        const replyWithOptions = () => {
          if (previewModel && existsSync(path.join(process.cwd(), '.defer-model-settings'))) {
            setTimeout(replyWithOptions, 20);
          } else {
            afterFixtureGate('.defer-catalogs', () => reply(id, { configOptions: models() }));
          }
        };
        replyWithOptions();
      }
      break;
    case 'session/new':
      if (previewEfforts || settingsWorkspace || params.cwd !== process.cwd() || params.mcpServers.length > Number(supportsMcp && !titleWorkspace) ||
        ((titleWorkspace || summaryWorkspace) && (params.mcpServers.length || params.additionalDirectories?.length || roots.length))) {
        send({ id, error: { code: -32602, message: 'Unexpected workspace' } });
        break;
      }
      if (acpCatalog) roots = params.additionalDirectories ?? [];
      [mcp] = params.mcpServers;
      reply(id, { sessionId: remote, configOptions: models() });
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
    case 'session/load':
    case 'session/resume':
      if (method !== (acpCatalog ? 'session/resume' : 'session/load') ||
        params.sessionId !== remote || params.cwd !== process.cwd() || params.mcpServers?.length !== Number(supportsMcp)) {
        send({ id, error: { code: -32602, message: 'Unexpected resume arguments' } });
        break;
      }
      if (acpCatalog) roots = params.additionalDirectories ?? [];
      [mcp] = params.mcpServers;
      resumed = true;
      if (method === 'session/load') update('Provider replay must stay out of the saved transcript.');
      afterFixtureGate('.defer-resume', () => reply(id, { configOptions: models() }));
      break;
    case 'session/set_config_option': {
      const { configId, value } = params;
      const config = models().find(({ id }) => id === configId);
      if (params.sessionId !== remote || !config?.options.some((option) => option.value === value)) {
        send({ id, error: { code: -32602, message: 'Unexpected config option' } });
        break;
      }
      if (configId === 'model') {
        model = value;
        effort = 'low';
        contextLength = '200k';
      }
      if (configId === 'reasoning_effort') effort = value;
      if (configId === 'context_size' || configId === 'context') contextLength = value;
      if (configId === 'mode') mode = value;
      reply(id, { configOptions: models() });
      break;
    }
    case 'session/prompt': {
      if (settingsWorkspace) process.exit(4);
      const text = params.prompt[0].text ?? '';
      if (params.sessionId !== remote) {
        send({ id, error: { code: -32602, message: 'Unexpected session' } });
        break;
      }
      if (titleWorkspace) {
        if (!text.startsWith('Generate a short thread title') || count || mcp) {
          send({ id, error: { code: -32602, message: 'Unexpected title request' } });
          break;
        }
        if (claude && model === 'fast' && text.includes('"firstMessage":"workspace"') &&
          text.includes('Workspace: workspace, shared')) update('Multi-folder Workspace Setup');
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (summaryWorkspace) {
        if (!text.startsWith('Summarize the older conversation messages.') || !text.includes('Remember the violet key') ||
          text.includes('Continue with a shorter context') || count || mcp) {
          send({ id, error: { code: -32602, message: 'Unexpected summary request' } });
          break;
        }
        update('The user asked the agent to remember a violet key.');
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (text === 'disconnect') process.exit(3);
      if (text === 'fill context window') {
        send({ id, error: { code: -32603, message: 'The context window was exceeded' } });
        break;
      }
      prompt = { id };
      update('Foreign content', 'another-session');
      update(provider + ' turn ' + ++count + '. ');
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
          if (prompt?.id === id && !prompt.cancelled) send({ id, error: { code: -32603, message: 'Fixture MCP failed' } });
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
        send({ method: 'session/request_permission', id: 500 + count, params: {
          sessionId: remote,
          toolCall: { toolCallId: 'tool-' + count, title: 'Preview the sample', ...(text === 'approve' && { rawInput: { path: 'sample.txt' } }) },
          options: [
            { optionId: 'once', name: 'Allow once', kind: 'allow_once' },
            { optionId: 'always', name: 'Always allow', kind: 'allow_always' },
            { optionId: 'deny', name: 'Deny', kind: 'reject_once' },
          ],
        } });
        break;
      }
      const large = { 'approve write': 'line\n'.repeat(600), 'approve huge': 'x'.repeat(200_000) }[text];
      if (large) {
        send({ method: 'session/request_permission', id: 500 + ++count, params: {
          sessionId: remote,
          toolCall: { toolCallId: 'write-' + count, title: 'Write sample', rawInput: { file_path: 'sample.txt', content: large },
            content: [{ type: 'diff', path: 'sample.txt', oldText: null, newText: large }] },
          options: [
            { optionId: 'once', name: 'Allow once', kind: 'allow_once' },
            { optionId: 'deny', name: 'Deny', kind: 'reject_once' },
          ],
        } });
        break;
      }
      if (text === 'approve twice') {
        prompt.pending = 2;
        for (const command of ['first', 'second']) {
          send({ method: 'session/request_permission', id: 500 + ++count, params: {
            sessionId: remote,
            toolCall: { toolCallId: 'twice-' + count, title: 'Run ' + command, rawInput: { command } },
            options: [
              { optionId: 'once', name: 'Allow once', kind: 'allow_once' },
              { optionId: 'deny', name: 'Deny', kind: 'reject_once' },
            ],
          } });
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
      if (text.startsWith('ask')) {
        if (!forms) { update('Forms are not offered.'); reply(id, { stopReason: 'end_turn' }); break; }
        const choice = (title, description, values) => ({ type: 'string', title, description,
          oneOf: values.map((value) => ({ const: value, title: value, description: value + ' explained' })) });
        const custom = { type: 'string', title: 'Other' };
        const form = text === 'ask number'
          ? { message: 'How many?', properties: { count: { type: 'integer' } } }
          : text === 'ask server'
            ? { message: 'File a ticket', required: ['summary'], properties: {
              project: { type: 'string', title: 'Project', enum: ['Workbench', 'Extensions'] },
              summary: { type: 'string', title: 'Summary' } } }
            : { message: 'Please answer the following questions.', properties: {
              question_0: choice('Storage', 'Which storage?', ['In memory', 'SQLite']), question_0_custom: custom,
              question_1: { type: 'array', title: 'Scope', description: 'What should be cached?',
                items: { anyOf: [{ const: 'Models', title: 'Models' }, { const: 'Commands', title: 'Commands' }] } },
              question_1_custom: custom } };
        send({ method: 'elicitation/create', id: 700 + ++count, params: {
          mode: 'form', sessionId: remote, message: form.message,
          requestedSchema: { type: 'object', properties: form.properties, required: form.required },
        } });
        break;
      }
      if (text === 'approve plan') {
        send({ method: 'session/request_permission', id: 500 + ++count, params: {
          sessionId: remote,
          toolCall: { toolCallId: 'plan-' + count, title: 'Ready to code?', kind: 'switch_mode', rawInput: { plan: '1. First\n2. Second' } },
          options: [
            { optionId: 'exit-plan-auto', name: 'Yes, and use auto mode', kind: 'allow_always' },
            { optionId: 'exit-plan-default', name: 'Yes, manually approve edits', kind: 'allow_once' },
            { optionId: 'reject', name: 'No, keep planning', kind: 'reject_once' },
          ],
        } });
        break;
      }
      if (text === 'codex tools') {
        codexTools();
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      update(text.includes('Summary of older messages:\n"The user asked the agent to remember a violet key."') &&
        !text.includes('Remember the violet key') &&
        text.endsWith('Current user message:\nContinue with a shorter context') && !resumed
        ? 'Recovered the violet key from the shorter context.'
        : text.startsWith('This is a fresh agent session continuing a saved conversation.') &&
        text.includes('"user":"Remember the violet key"') && text.includes('"assistant":"Cursor turn 1. Reply received."') &&
        text.endsWith('Current user message:\nWhat should you remember?') && !resumed
        ? 'I remember the violet key from the transcript.'
        : text === 'workspace' ? 'Workspace: ' + [process.cwd(), ...roots].map((item) => path.basename(item)).join(', ') + (acpCatalog ? '. Model: ' + model : '') + (codex || model === 'configurable' ? '. Effort: ' + effort + '. Context: ' + contextLength : claude && effort !== 'low' ? '. Effort: ' + effort : '')
        : text === 'model' ? 'Model: ' + model + (codex || model === 'configurable' ? '. Effort: ' + effort + '. Context: ' + contextLength : claude && effort !== 'low' ? '. Effort: ' + effort : '')
          : text === 'check resumed context' ? 'Resumed: ' + resumed + '. Roots: ' + roots.map((item) => path.basename(item)).join(', ')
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
      if (prompt && !prompt.cancelled && result?.action) {
        update('Form answer: ' + JSON.stringify(result));
        reply(prompt.id, { stopReason: 'end_turn' });
        prompt = undefined;
        break;
      }
      if (prompt && !prompt.cancelled && result?.outcome) {
        if (prompt.pending && --prompt.pending) break;
        if (prompt.toolCallId && result.outcome.optionId === 'once') {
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
        if (result.outcome.optionId === 'exit-plan-default') {
          mode = 'default';
          notify({ sessionUpdate: 'config_option_update', configOptions: models() });
        }
        update('Permission outcome: ' + (result.outcome.optionId ?? result.outcome.outcome));
        reply(prompt.id, { stopReason: 'end_turn' });
      }
  }
});
