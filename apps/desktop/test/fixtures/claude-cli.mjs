#!/usr/bin/env node
// Stands in for the `claude` CLI under the Agent SDK, for the Electron tests. It speaks the same stream-json
// protocol over stdin and stdout, makes up its replies from the prompt and never reaches a network.
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline';

const args = process.argv.slice(2);
const flag = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3)
  ?? (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const directories = args.filter((arg) => arg.startsWith('--add-dir=')).map((arg) => arg.slice(10));
let model = flag('model') ?? 'default';
let effort = flag('effort');
let mode = flag('permission-mode') ?? 'default';
const sessionId = flag('resume') ?? randomUUID();
let turns = 0;
let usage = 70_000;
/** The share of the 5-hour limit used. */
let limit = 25;

const models = [
  { value: 'default', resolvedModel: 'claude-sonnet', displayName: 'Default (recommended)', description: 'The configured model', supportsEffort: false, supportsAutoMode: true },
  { value: 'sonnet', resolvedModel: 'claude-sonnet', displayName: 'Sonnet', description: 'Everyday tasks', supportsEffort: false, supportsAutoMode: true },
  { value: 'haiku', resolvedModel: 'claude-haiku', displayName: 'Haiku', description: 'Fast', supportsEffort: true,
    supportedEffortLevels: ['low', 'medium', 'high'] },
];

const send = (message) => process.stdout.write(JSON.stringify({ session_id: sessionId, uuid: randomUUID(), ...message }) + '\n');
const respond = (request, response = {}) => send({ type: 'control_response', response: { subtype: 'success', request_id: request.request_id, response } });
const status = () => send({ type: 'system', subtype: 'status', status: null, permissionMode: mode });

const pending = new Map();
/** Asks the host whether a tool may run, as the CLI does. */
function canUseTool(toolName, input, extra = {}) {
  const requestId = randomUUID();
  return new Promise((resolve) => {
    pending.set(requestId, resolve);
    send({ type: 'control_request', request_id: requestId, request: {
      subtype: 'can_use_tool', tool_name: toolName, display_name: toolName, input, tool_use_id: `tool-${requestId}`, ...extra } });
  });
}

function say(text) {
  const id = `msg-${randomUUID()}`;
  send({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start', message: { id } } });
  send({ type: 'stream_event', parent_tool_use_id: null,
    event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } });
  send({ type: 'assistant', parent_tool_use_id: null, message: { id, role: 'assistant', content: [{ type: 'text', text }] } });
}

function toolUse(name, input) {
  const id = `toolu-${randomUUID()}`;
  send({ type: 'assistant', parent_tool_use_id: null,
    message: { id: `msg-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  return id;
}

function toolResult(id, text) {
  send({ type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] } });
}

const questions = [
  { header: 'Storage', question: 'Which storage?', multiSelect: false, options: [
    { label: 'SQLite', description: 'SQLite explained' }, { label: 'Files', description: 'Files explained' }] },
  { header: 'Scope', question: 'What should be cached?', multiSelect: true, options: [
    { label: 'Models', description: 'Models explained' }, { label: 'Commands', description: 'Commands explained' }] },
];

async function reply(text) {
  const lowered = text.toLowerCase();
  turns += 1;
  send({ type: 'system', subtype: 'init', cwd: process.cwd(), model, permissionMode: mode, tools: [], mcp_servers: [], slash_commands: [] });
  let outcome;
  if (text.includes('"firstMessage"')) {
    outcome = 'Multi-folder Workspace Setup';
  } else if (lowered === 'approve plan') {
    const id = toolUse('ExitPlanMode', { plan: '1. First\n2. Second' });
    const answer = await canUseTool('ExitPlanMode', { plan: '1. First\n2. Second' }, { requires_user_interaction: true });
    if (answer.behavior === 'allow') {
      mode = 'default';
      status();
    }
    toolResult(id, answer.behavior === 'allow' ? 'Plan approved' : 'Plan rejected');
    outcome = `Permission outcome: ${answer.behavior === 'allow' ? 'exit-plan-default' : `deny. ${answer.message}`}`;
  } else if (lowered === 'approve edit') {
    const input = { file_path: path.join(process.cwd(), 'sample.txt'), old_string: 'first\nsecond', new_string: 'first\nchanged' };
    const id = toolUse('Edit', input);
    const answer = await canUseTool('Edit', input);
    toolResult(id, answer.behavior === 'allow' ? 'Edited' : 'Denied');
    outcome = `Edit outcome: ${answer.behavior === 'allow' ? 'allow' : 'deny'}`;
  } else if (lowered === 'approve huge') {
    const input = { file_path: path.join(process.cwd(), 'sample.txt'), content: 'x'.repeat(80 * 1024) };
    const id = toolUse('Write', input);
    const answer = await canUseTool('Write', input);
    toolResult(id, answer.behavior === 'allow' ? 'Written' : 'Denied');
    outcome = `Permission outcome: ${answer.behavior === 'allow' ? 'allow' : 'deny'}`;
  } else if (lowered === 'ask twins') {
    // Two choices with one label cannot be told apart, so Yokai declines the question.
    const twins = [{ header: 'Pick', question: 'Which?', multiSelect: false, options: [{ label: 'Same' }, { label: 'Same' }] }];
    const id = toolUse('AskUserQuestion', { questions: twins });
    const answer = await canUseTool('AskUserQuestion', { questions: twins });
    toolResult(id, 'Declined');
    outcome = `Permission outcome: ${answer.behavior}`;
  } else if (lowered === 'ask') {
    const id = toolUse('AskUserQuestion', { questions });
    const answer = await canUseTool('AskUserQuestion', { questions });
    toolResult(id, answer.behavior === 'allow' ? 'Answered' : 'Skipped');
    outcome = answer.behavior === 'allow' ? `Answers: ${JSON.stringify(answer.updatedInput?.answers ?? {})}` : 'Permission outcome: deny';
  } else if (lowered === 'usage') {
    usage = 70_000;
    outcome = 'Counted.';
  } else if (lowered === 'fill context') {
    usage = 176_000;
    outcome = 'Filled.';
  } else if (lowered === 'use limit' || lowered === 'reach limit') {
    limit = lowered === 'use limit' ? 87 : 100;
    outcome = 'Used.';
  } else if (lowered === 'workspace') {
    const folders = [process.cwd(), ...directories].map((folder) => path.basename(folder)).join(', ');
    outcome = `Claude Code turn ${turns}. Workspace: ${folders}. Model: ${model}${effort ? `. Effort: ${effort}` : ''}`;
  } else {
    outcome = `Claude Code turn ${turns}. Reply received.`;
  }
  return outcome;
}

const input = createInterface({ input: process.stdin });
input.on('line', async (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.type === 'control_response') {
    pending.get(message.response?.request_id)?.(message.response?.response ?? {});
    pending.delete(message.response?.request_id);
  } else if (message.type === 'control_request') {
    const { subtype } = message.request;
    if (subtype === 'initialize') {
      respond(message, { commands: [{ name: 'review', description: 'Review changes', argumentHint: '' }], agents: [], output_style: 'default',
        available_output_styles: ['default'], models, account: {}, pid: process.pid, current_permission_mode: mode, capabilities: [],
        mcp_servers_applied: true, claude_code_version: '2.1.349' });
    } else if (subtype === 'get_context_usage') {
      respond(message, { categories: [
        { id: 'system_prompt', name: 'System prompt', tokens: 3_000, kind: 'used' }, { id: 'system_tools', name: 'System tools', tokens: 12_000, kind: 'used' },
        { id: 'messages', name: 'Messages', tokens: usage - 15_000, kind: 'used' },
        { id: 'autocompact_buffer', name: 'Autocompact buffer', tokens: 20_000, kind: 'buffer' },
        { id: 'free_space', name: 'Free space', tokens: 180_000 - usage, kind: 'free' }], totalTokens: usage, maxTokens: 200_000, rawMaxTokens: 200_000, percentage: usage / 2000,
        gridRows: [], model, memoryFiles: [], mcpTools: [], agents: [], slashCommands: 0, skills: {} });
    } else if (subtype === 'get_usage') {
      const hours = (count) => new Date(Date.now() + count * 3_600_000).toISOString();
      respond(message, { session: {}, subscription_type: 'pro', rate_limits_available: true,
        rate_limits: { five_hour: { utilization: limit, resets_at: hours(3) }, seven_day: { utilization: 12, resets_at: hours(50) } } });
    } else if (subtype === 'set_permission_mode') {
      mode = message.request.mode;
      respond(message, { mode });
      status();
    } else if (subtype === 'get_settings') {
      respond(message, { applied: { model: `claude-${model === 'default' ? 'sonnet' : model}`, effort: model === 'haiku' ? effort ?? 'low' : null } });
    } else if (subtype === 'set_model') {
      model = message.request.model ?? 'default';
      respond(message);
    } else if (subtype === 'apply_flag_settings') {
      effort = message.request.settings?.effortLevel ?? undefined;
      respond(message);
    } else {
      respond(message);
    }
  } else if (message.type === 'user') {
    const blocks = Array.isArray(message.message.content) ? message.message.content : [{ type: 'text', text: message.message.content }];
    const text = blocks.filter((block) => block.type === 'text' && !block.text.startsWith('Attached file ')).map((block) => block.text).join('');
    const files = blocks.filter((block) => block.type === 'image' || block.text?.startsWith('Attached file '));
    let outcome = await reply(text);
    if (files.length) {
      outcome = 'Blocks: ' + JSON.stringify(blocks.map((block) => block.type === 'image'
        ? { type: 'image', mimeType: block.source.media_type } : { type: 'text', text: block.text }));
    }
    say(outcome);
    send({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: '', total_cost_usd: 0.4213,
      user_message_uuid: message.uuid, user_message_uuids: [message.uuid], queued_turn_count: 0 });
  }
});
input.on('close', () => process.exit(0));
