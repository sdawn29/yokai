#!/usr/bin/env node
import process from 'node:process';
import path from 'node:path';
import { userInfo } from 'node:os';
import { createInterface } from 'node:readline';

if (process.argv.includes('--list-models')) {
  process.stdout.write('Available models\nstandard - Standard\nfast - Fast\ncatalog-only - Catalog only\n', () => process.exit(0));
}

// A fake ACP v1 process. The executable name selects a provider's launch contract.
const codex = path.basename(process.argv[1]) === 'codex-fixture.mjs';
const claude = path.basename(process.argv[1]) === 'claude-fixture.mjs';
const acpCatalog = codex || claude;
const supportsMcp = path.basename(process.argv[1]) === 'cursor-mcp-fixture.mjs';
const titleWorkspace = path.basename(process.cwd()).startsWith('yokai-acp-title-');
let mcp;
const provider = claude ? 'Claude Code' : codex ? 'Codex' : 'Cursor';
const lines = createInterface({ input: process.stdin });
const remote = 'server-thread';
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
const reply = (id, result) => send({ id, result });
const update = (text, sessionId = remote) => send({
  method: 'session/update',
  params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } },
});
let prompt;
let count = 0;
let resumed = false;
let model = process.argv.find((argument) => argument.startsWith('--model='))?.slice('--model='.length) ?? 'standard';
let roots = process.argv.flatMap((arg, index) => arg === '--add-dir' ? [process.argv[index + 1]] : []);
const models = () => model === 'catalog-only' ? [] : [{
  id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model,
  options: [{ value: 'standard', name: claude ? 'Sonnet' : 'Standard' }, { value: 'fast', name: claude ? 'Haiku' : 'Fast' }],
}];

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
      if (params.protocolVersion !== 1 || Object.keys(params.clientCapabilities).length) {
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
        loadSession: true, ...(supportsMcp && { mcpCapabilities: { http: true } }),
        ...(acpCatalog && { sessionCapabilities: { additionalDirectories: {}, options: {}, resume: {} } }),
      }, authMethods: [] });
      break;
    case 'session/options':
      if (!acpCatalog || params.cwd !== process.cwd() || 'mcpServers' in params ||
        params.additionalDirectories?.some((root) => !path.isAbsolute(root))) {
        send({ id, error: { code: -32602, message: 'Unexpected preview arguments' } });
        break;
      }
      reply(id, { configOptions: models() });
      break;
    case 'session/new':
      if (params.cwd !== process.cwd() || params.mcpServers.length !== Number(supportsMcp && !titleWorkspace) ||
        (titleWorkspace && (params.additionalDirectories?.length || roots.length))) {
        send({ id, error: { code: -32602, message: 'Unexpected workspace' } });
        break;
      }
      if (acpCatalog) roots = params.additionalDirectories ?? [];
      [mcp] = params.mcpServers;
      reply(id, { sessionId: remote, configOptions: models() });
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
      reply(id, { configOptions: models() });
      break;
    case 'session/set_config_option':
      if (params.sessionId !== remote || params.configId !== 'model' || !['standard', 'fast'].includes(params.value)) {
        send({ id, error: { code: -32602, message: 'Unexpected model' } });
        break;
      }
      model = params.value;
      reply(id, { configOptions: models() });
      break;
    case 'session/prompt': {
      const text = params.prompt[0].text;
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
      if (text === 'disconnect') process.exit(3);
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
      update(text === 'workspace' ? 'Workspace: ' + [process.cwd(), ...roots].map((item) => path.basename(item)).join(', ') + (acpCatalog ? '. Model: ' + model : '')
        : text === 'model' ? 'Model: ' + model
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
      if (prompt && result?.outcome) {
        update('Permission outcome: ' + (result.outcome.optionId ?? result.outcome.outcome));
        reply(prompt.id, { stopReason: 'end_turn' });
      }
  }
});
