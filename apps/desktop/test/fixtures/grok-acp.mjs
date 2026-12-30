#!/usr/bin/env node
import process from 'node:process';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { existsSync, realpathSync } from 'node:fs';
import { clearInterval, setInterval, setTimeout } from 'node:timers';
import { createInterface } from 'node:readline';

// A fake `grok agent stdio`, following xai-org/grok-build: sign-in methods, models in the handshake,
// session config options and the permission option IDs it offers an unknown ACP client.
const launch = ['--no-auto-update', 'agent', '--no-leader', 'stdio'];
// Yokai must launch exactly this. Tests that spawn the fixture directly pass nothing, or `plain` for an
// agent that takes neither pictures nor embedded files.
const args = process.argv.slice(2);
// Yokai passes `--trust` for folders the person agreed to.
const trusted = args[1] === '--trust';
if (trusted) args.splice(1, 1);
// A review adds its sandbox in the same place.
if (args[1] === '--sandbox') args.splice(1, 4);
// Other project folders are launch flags, ahead of `agent`.
const folders = [];
for (let index = 1; args[index] === '--add-dir';) folders.push(args.splice(index, 2)[1]);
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
let briefed = false;
let count = 0;
let requests = 0;
let authenticated = false;
let resumed = false;
let model = 'standard';
let effort = 'low';
let mcp;

const fastName = 'Fast';
const catalog = () => [
  { modelId: 'standard', name: fixtureFile('.updated-catalogs') ? 'Updated Standard' : 'Standard',
    _meta: { totalContextTokens: 200_000 } },
  { modelId: 'fast', name: fastName },
  { modelId: 'catalog-only', name: 'Catalog only' },
  { modelId: 'configurable', name: 'Configurable', _meta: { reasoningEffort: 'low', reasoningEfforts: [
    { value: 'low', label: 'Low' }, { value: 'high', label: 'High' }] } },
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
const ask = (method, params) => send({ method, id: 500 + ++requests, params: { sessionId: remote, ...params } });
const session = (event, method = '_x.ai/session_notification', sessionId = remote) =>
  send({ method, params: { sessionId, update: event } });
let planMode = false;
let permissions = 'unset';
let rules = '';
let prompts = 0;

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
    case 'session/set_mode':
      planMode = params.modeId === 'plan';
      reply(id, {});
      break;
    case '_x.ai/yolo_mode_changed':
      // Yokai must never turn every approval off.
      if (params.yolo_mode !== false) process.exit(4);
      permissions = params.auto_mode ? 'auto' : 'ask';
      break;
    case '_x.ai/interject':
      if (params.sessionId !== remote || !prompt?.steerable) { reject(id, 'Nothing to steer'); break; }
      reply(id, { result: { status: 'queued' } });
      update(' Steered: ' + params.text);
      reply(prompt.id, { stopReason: 'end_turn' });
      prompt = undefined;
      break;
    case '_x.ai/rewind/points':
      reply(id, { rewind_points: Array.from({ length: prompts }, (_, prompt_index) => ({ prompt_index, prompt_preview: '' })) });
      break;
    case '_x.ai/session/fork':
      if (!authenticated || params.sourceSessionId !== remote || params.sourceCwd !== process.cwd() || params.newCwd !== process.cwd()) {
        reject(id, 'Unexpected fork');
        break;
      }
      reply(id, { newSessionId: 'forked-at-' + params.targetPromptIndex });
      break;
    case '_x.ai/subagent/cancel':
      reply(id, { result: { subagentId: params.subagentId, cancelled: params.subagentId === 'sub-1' } });
      break;
    case '_x.ai/task/kill':
      reply(id, { result: { taskId: params.taskId, outcome: params.sessionId === remote ? 'killed' : 'not_found' } });
      break;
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
      if (params._meta?.yoloMode !== false || (folders.length > 0) !== Boolean(params._meta?.rules) ||
        folders.some((folder) => !params._meta.rules.includes(JSON.stringify(folder)))) {
        reject(id, 'Unexpected session settings');
        break;
      }
      permissions = params._meta.autoMode ? 'auto' : 'ask';
      rules = params._meta.rules ?? '';
      [mcp] = params.mcpServers;
      reply(id, { sessionId: remote, configOptions: configOptions() });
      notify({ sessionUpdate: 'available_commands_update', availableCommands: [
        { name: 'compact', description: 'Summarize older messages' },
        { name: 'always-approve', description: 'Turn approvals off' },
        { name: 'two words', description: 'Cannot be typed as a command' },
        ...(existsSync(path.join(process.cwd(), '.many-commands')) ? [
          { name: '/review', description: 'Sent with its slash' },
          { name: 'plugin:' + 'long-skill-name-'.repeat(6), description: 'A plugin skill' },
          ...Array.from({ length: 200 }, (_, index) => ({ name: 'skill-' + index, description: 'A skill' })),
        ] : []),
      ] }, remote);
      break;
    case 'session/resume': {
      const fork = /^forked-at-\d+$/.test(params.sessionId);
      if (!authenticated || (params.sessionId !== remote && !fork) || params.cwd !== process.cwd() ||
        params.mcpServers?.length !== Number(supportsMcp) || params._meta?.yoloMode !== false) {
        reject(id, 'Unexpected resume arguments');
        break;
      }
      [mcp] = params.mcpServers;
      resumed = true;
      permissions = params._meta.autoMode ? 'auto' : 'ask';
      // A session saved while planning reports so until it is told otherwise.
      afterFixtureGate('.defer-resume', () => reply(id, { configOptions: configOptions() }));
      break;
    }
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
      // Yokai leads a session's first prompt with what it is running in.
      if (params.prompt.at(-1)?.text === 'context check') {
        update(JSON.stringify(params.prompt));
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (params.prompt[0]?.text?.startsWith('<yokai_context>')) {
        if (briefed) { reject(id, 'Briefed twice'); break; }
        briefed = true;
        params.prompt.shift();
      }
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
      prompts++;
      update('Foreign content', 'another-session');
      update('Grok turn ' + ++count + '. ');
      if (text === 'stop' || text === 'ignore stop') {
        prompt.ignore = text === 'ignore stop';
        break;
      }
      if (text.startsWith('rate limit')) {
        send({ id, error: { code: -32003, message: 'Rate limited', data: {
          message: 'API error (status 429 Too Many Requests): ' + (text.endsWith('allowance') ? 'subscription:free-usage-exhausted' : 'slow down') } } });
        break;
      }
      if (text === 'steer') {
        prompt.steerable = true;
        break;
      }
      if (text === 'mode') {
        update(`Permissions: ${permissions}${planMode ? ', planning' : ''}${rules && '. ' + rules}`);
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (text === 'question') {
        prompt.answer = true;
        ask('_x.ai/ask_user_question', { toolCallId: 'ask-' + count, mode: 'default', questions: [
          { question: 'Which colour?', multiSelect: null, options: [{ label: 'Red', description: 'Warm' }, { label: 'Blue', description: 'Cool' }] },
          { question: 'Which extras?', multiSelect: true, options: [{ label: 'Tests' }, { label: 'Docs' }] },
        ] });
        break;
      }
      if (text.startsWith('exit plan')) {
        prompt.answer = true;
        notify({ sessionUpdate: 'current_mode_update', currentModeId: 'plan' });
        planMode = true;
        ask('_x.ai/exit_plan_mode', { toolCallId: 'plan-' + count, planContent: text.endsWith('large') ? 'x'.repeat(200_000) : '1. First\n2. Second' });
        break;
      }
      if (text === 'delegate') {
        session({ sessionUpdate: 'subagent_spawned', subagent_id: 'other', subagent_type: 'explore', description: 'Elsewhere' }, undefined, 'another-session');
        session({ sessionUpdate: 'subagent_spawned', subagent_id: 'sub-1', subagent_type: 'explore', description: 'Count the files' });
        for (const count of [1, 2]) session({ sessionUpdate: 'subagent_progress', subagent_id: 'sub-1', tool_call_count: count });
        session({ sessionUpdate: 'subagent_spawned', subagent_id: 'sub-2', subagent_type: 'explore', description: 'Read the notes' });
        session({ sessionUpdate: 'subagent_finished', subagent_id: 'sub-2', status: 'completed', output: 'Read them.' });
        session({ sessionUpdate: 'task_backgrounded', task_id: 'task-1', command: 'npm start' }, '_x.ai/task_backgrounded');
        session({ sessionUpdate: 'task_backgrounded', task_id: 'task-2', command: 'npm test' }, '_x.ai/task_backgrounded');
        session({ sessionUpdate: 'task_completed', task_snapshot: { task_id: 'task-2', exit_code: 1, output: 'One failed.' } }, '_x.ai/task_completed');
        update('Delegated.');
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (text === 'subagent approval') {
        askPermission({ toolCallId: 'child-' + count, title: 'Run child', rawInput: { command: 'ls' },
          _meta: { 'x.ai/requestingSessionId': 'child-session' } });
        break;
      }
      if (text === 'edit twice') {
        const file = path.join(process.cwd(), 'notes.txt');
        const edit = (toolCallId, oldText, newText, line, file_) => notify({ sessionUpdate: 'tool_call', toolCallId, title: 'Edit', kind: 'edit',
          status: 'completed', content: [{ type: 'diff', path: file_ ?? file, oldText, newText, _meta: { old_line: line, new_line: line } }] });
        edit('first-' + count, 'one', 'two', 3);
        edit('second-' + count, 'two', 'three', 3);
        edit('plan-file-' + count, '', 'private plan', 1, path.join(process.env.GROK_HOME ?? '/nowhere', 'sessions', 'plan.md'));
        update('Edited.');
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (text.startsWith('Say ')) {
        update('\n\n' + text.slice('Say '.length));
        reply(id, { stopReason: 'end_turn' });
        break;
      }
      if (text.startsWith('Browse ')) {
        // Each step is a tool and its input. A ref of `name:Apply` is looked up in what was last read.
        void (async () => {
          let page = '';
          for (const [name, input = {}] of JSON.parse(text.slice('Browse '.length))) {
            const wanted = /^name:(.*)$/.exec(input.ref ?? '')?.[1];
            const args = wanted ? { ...input, ref: page.split('\n').find((line) => line.includes('"' + wanted + '"'))?.match(/\[(e\d+)\]/)?.[1] ?? 'e999999' } : input;
            // The agent reports its own call too, which Yokai leaves out.
            const toolCallId = 'browse-' + ++requests;
            notify({ sessionUpdate: 'tool_call', toolCallId, title: 'yokai__' + name, kind: 'other', status: 'in_progress', rawInput: args });
            const result = await callMcp('tools/call', { name, arguments: args });
            if (prompt?.id !== id || prompt.cancelled) return;
            const said = result.content.map((item) => item.type === 'image' ? item.mimeType + ' ' + item.data.length : item.text).join('\n');
            if (name === 'browser_read' && !result.isError) page = said;
            notify({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed' });
            update('\n\n' + (result.isError ? 'refused: ' : 'ok: ') + said.replace(/[[\]<>#]/g, '').replace(/\s+/g, ' ').slice(0, 900));
          }
          update('\n\nBrowsing over.');
          reply(id, { stopReason: 'end_turn' });
        })().catch((error) => {
          if (prompt?.id === id && !prompt.cancelled) reject(id, 'Fixture browsing failed: ' + error.message, -32603);
        });
        break;
      }
      if (text.startsWith('Run Echo')) {
        void (async () => {
          const { tools } = await callMcp('tools/list', {});
          const echo = tools.find(({ title }) => title === 'Echo' || title === 'fixture / Echo');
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
      if (text === 'work in order') {
        const did = (toolCallId, kind, title, more) => notify({ sessionUpdate: 'tool_call', toolCallId, title, kind, status: 'completed', ...more });
        update('I’ll look first.\n\n');
        did('order-read', 'read', 'Read note', { locations: [{ path: 'note.txt' }] });
        update('Now I’ll change it.\n\n');
        for (const name of ['one', 'two', 'three']) did('order-' + name, 'edit', 'Edit ' + name, { content: [{ type: 'diff', path: name + '.txt', oldText: 'a', newText: 'b' }] });
        did('order-list', 'read', 'Read list', { locations: [{ path: 'list.txt' }] });
        update('Last, the check.\n\n');
        notify({ sessionUpdate: 'tool_call', toolCallId: 'order-run', title: 'Run check', kind: 'execute', status: 'in_progress', rawInput: { command: 'echo ok' } });
        // The test looks at the running call before it lets it end.
        const timer = setInterval(() => {
          if (!existsSync(path.join(process.cwd(), '.finish'))) return;
          clearInterval(timer);
          notify({ sessionUpdate: 'tool_call_update', toolCallId: 'order-run', status: 'completed' });
          update('All in order.');
          reply(id, { stopReason: 'end_turn' });
        }, 50);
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
      if (text === 'approve edit') {
        askPermission({ toolCallId: 'edit-' + count, title: 'Edit notes', kind: 'edit', rawInput: { file_path: 'notes.txt' },
          locations: [{ path: 'notes.txt' }], content: [{ type: 'diff', path: 'notes.txt', oldText: 'one', newText: 'two' }] }, options.edit);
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
                : text === 'folder trust' ? 'Folder trusted: ' + trusted
                : text === 'argv' ? JSON.stringify(process.argv.slice(2))
                : 'Reply received.');
      reply(id, { stopReason: 'end_turn', _meta: { totalTokens: 1_000 * prompts, usage: { costUsdTicks: 2_500_000_000 } } });
      break;
    }
    case 'session/cancel':
      if (prompt && params.sessionId === remote && !prompt.ignore) {
        prompt.cancelled = true;
        reply(prompt.id, { stopReason: 'cancelled' });
      }
      break;
    default:
      if (prompt?.answer && !prompt.cancelled && result) {
        update('Answer: ' + JSON.stringify(result));
        if (result.outcome === 'approved') {
          planMode = false;
          notify({ sessionUpdate: 'current_mode_update', currentModeId: 'default' });
        }
        reply(prompt.id, { stopReason: 'end_turn' });
        break;
      }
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
