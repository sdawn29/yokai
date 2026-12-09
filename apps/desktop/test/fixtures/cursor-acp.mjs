#!/usr/bin/env node
import process from 'node:process';
import path from 'node:path';
import { createInterface } from 'node:readline';

// A fake Cursor process speaking ACP v1 over stdio. It has no model or workspace access.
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

lines.on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line);
  switch (method) {
    case 'initialize':
      if (params.protocolVersion !== 1 || Object.keys(params.clientCapabilities).length) {
        send({ id, error: { code: -32602, message: 'Unexpected capabilities' } });
        break;
      }
      reply(id, { protocolVersion: 1, agentCapabilities: { loadSession: true }, authMethods: [] });
      break;
    case 'session/new':
      if (params.cwd !== process.cwd() || params.mcpServers.length) {
        send({ id, error: { code: -32602, message: 'Unexpected workspace' } });
        break;
      }
      reply(id, { sessionId: remote });
      break;
    case 'session/prompt': {
      const text = params.prompt[0].text;
      if (params.sessionId !== remote) {
        send({ id, error: { code: -32602, message: 'Unexpected session' } });
        break;
      }
      if (text === 'disconnect') process.exit(3);
      prompt = { id };
      update('Foreign content', 'another-session');
      update('Cursor turn ' + ++count + '. ');
      if (text === 'stop' || text === 'ignore stop') {
        prompt.ignore = text === 'ignore stop';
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
      update(text === 'workspace' ? 'Workspace: ' + path.basename(process.cwd()) : 'Reply received.');
      reply(id, { stopReason: 'end_turn' });
      break;
    }
    case 'session/cancel':
      if (prompt && params.sessionId === remote && !prompt.ignore) reply(prompt.id, { stopReason: 'cancelled' });
      break;
    default:
      if (prompt && result?.outcome) {
        update('Permission outcome: ' + (result.outcome.optionId ?? result.outcome.outcome));
        reply(prompt.id, { stopReason: 'end_turn' });
      }
  }
});
