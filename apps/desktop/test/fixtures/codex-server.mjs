#!/usr/bin/env node
import process from 'node:process';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';

assert.deepEqual(process.argv.slice(2), ['app-server']);
for (const key of ['CODEX_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'INITIAL_AGENT_MODE']) assert.ok(!(key in process.env));
const marker = (name) => existsSync(path.join(path.dirname(process.argv[1]), '.' + name));
const send = (message) => process.stdout.write(JSON.stringify(message) + '\n');
const notify = (method, params) => send({ method, params });
let threadId = 'server-thread';
let started, initialized = false, resumed = false, count = 0, mode, scope, roots, delegated;
const text = (delta, target = scope) => notify('item/agentMessage/delta', { ...target, itemId: 'answer', delta });
const finish = (target = scope, status = 'completed') =>
  notify('turn/completed', { threadId: target.threadId, turn: { id: target.turnId, status } });
const child = { threadId: 'child', turnId: 'child-turn' };
const approval = (target) => send({ id: 'permission', method: 'item/commandExecution/requestApproval',
  params: { ...target, itemId: 'cmd', command: 'cat notes', cwd: process.cwd(), kind: 'command' } });

function tools() {
  function command(id, command, action, lines = []) {
    const item = { id, command, commandActions: [action], type: 'commandExecution' };
    notify('item/started', { ...scope, item: { ...item, status: 'inProgress' } });
    for (const delta of lines) notify('item/commandExecution/outputDelta', { ...scope, itemId: id, delta });
    notify('item/completed', { ...scope, item: { ...item, status: 'completed' } });
  }
  command('codex-read', 'cat sample.txt', { type: 'read', path: path.resolve('sample.txt') });
  command('codex-list', 'ls src', { type: 'listFiles', path: path.resolve('src') });
  for (const query of ['alpha', 'beta']) command('codex-search-' + query, 'rg ' + query,
    { type: 'search', query, path: 'src' }, ['src/a.ts:1:' + query + '\n']);
  notify('item/reasoning/summaryTextDelta', { ...scope, itemId: 'reason', delta: '**Checking hidden symlinks**' });
  for (const name of ['pnpm lint', 'pnpm test']) command('codex-' + name.replace(' ', '-'), name,
    { type: 'unknown' }, ['line 1 of ' + name + '\n', 'line 2 of ' + name + '\n']);
}

/** What a test said to write for a message, in `edits.json` beside this file. The message may follow what Yokai adds. */
function edits(prompt) {
  const file = path.join(path.dirname(process.argv[1]), 'edits.json');
  const found = existsSync(file) && Object.entries(JSON.parse(readFileSync(file, 'utf8'))).find(([message]) => prompt.endsWith(message));
  if (!found) return false;
  const { files = {}, command, reply = '', hold } = found[1];
  if (command) {
    const item = { id: 'ran-' + count, command, commandActions: [{ type: 'unknown' }], type: 'commandExecution' };
    notify('item/started', { ...scope, item: { ...item, status: 'inProgress' } });
    notify('item/completed', { ...scope, item: { ...item, status: 'completed' } });
  }
  const changes = Object.entries(files).map(([name, contents]) => {
    const target = path.resolve(name);
    const old = path.join(path.dirname(process.argv[1]), 'old.txt');
    const kind = existsSync(target) ? contents === null ? 'delete' : 'update' : 'add';
    writeFileSync(old, kind === 'add' ? '' : readFileSync(target));
    mkdirSync(path.dirname(target), { recursive: true });
    if (contents === null) rmSync(target);
    else writeFileSync(target, contents);
    let diff = '';
    try { execFileSync('git', ['diff', '--no-index', '-U0', old, contents === null ? '/dev/null' : target]); } catch (error) { diff = String(error.stdout); }
    return { path: target, kind: { type: kind }, diff: kind === 'add' ? contents : diff.slice(diff.indexOf('@@')) };
  });
  if (changes.length) {
    const item = { id: 'edits-' + count, type: 'fileChange', changes };
    notify('item/started', { ...scope, item: { ...item, status: 'inProgress' } });
    notify('item/completed', { ...scope, item: { ...item, status: 'completed' } });
  }
  text(reply + (prompt.startsWith('<undone_changes>') ? ' Told of an undo.' : ''));
  if (!hold) finish();
  return true;
}

/** What a turn says of its context and the account's plan. */
function usage() {
  notify('thread/tokenUsage/updated', { ...scope, tokenUsage: { last: { totalTokens: 80, inputTokens: 70, cachedInputTokens: 50,
    cacheWriteInputTokens: 0, outputTokens: 10, reasoningOutputTokens: 4 }, modelContextWindow: 200 } });
  // Another allowance of the account, then a sparse update of the plan's.
  notify('account/rateLimits/updated', { rateLimits: { limitId: 'other', primary: { usedPercent: 99, windowDurationMins: 300, resetsAt: 1 } } });
  notify('account/rateLimits/updated', { rateLimits: { limitId: null, primary: { usedPercent: 7, windowDurationMins: null, resetsAt: null }, secondary: null } });
}

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params, result } = JSON.parse(line);
  const reply = (result) => send({ id, result });
  if (method === 'initialize') {
    assert.ok(params.capabilities.experimentalApi);
    reply({ userAgent: 'fixture' });
  } else if (method === 'initialized') initialized = true;
  else {
    assert.ok(initialized);
    if (method === 'model/list') {
      while (marker('defer-catalogs') || existsSync('.defer-model-settings')) await sleep(15);
      const entry = (model, name, efforts, isDefault = false) => ({ model, displayName: name, isDefault,
        defaultReasoningEffort: efforts[0], supportedReasoningEfforts: efforts.map(reasoningEffort => ({ reasoningEffort })),
        hidden: false, inputModalities: ['text', 'image'] });
      reply(params.cursor ? { data: [entry('fast', 'Fast', ['low', 'medium'])], nextCursor: null }
        : { data: [entry('standard', marker('updated-catalogs') ? 'Updated Standard' : 'Standard', ['low', 'medium', 'high'], true),
          { ...entry('unsupported', 'Unavailable model', ['low']), hidden: true }], nextCursor: 'next' });
    } else if (method === 'collaborationMode/list') {
      if (marker('no-plans')) send({ id, error: { code: -32601, message: 'Unknown method' } });
      else reply({ data: [{ mode: 'default' }, { mode: 'plan' }] });
    } else if (method === 'configRequirements/read') {
      assert.equal(params, undefined);
      reply({ requirements: marker('restricted') ? { allowedApprovalPolicies: ['on-request'] } : null });
    } else if (method === 'permissionProfile/list') {
      reply({ data: [{ id: 'docs', allowed: true }, { id: 'denied', allowed: false }] });
    } else if (method === 'account/rateLimits/read') {
      reply({ ordinaryUsageAllowed: true, rateLimitsByLimitId: null, rateLimits: { limitId: 'codex', planType: 'plus',
        primary: { usedPercent: 6, windowDurationMins: 300, resetsAt: 1_900_000_000 },
        secondary: { usedPercent: 22, windowDurationMins: 10_080, resetsAt: 1_900_500_000 } } });
    } else if (method === 'config/read') {
      reply({ config: { mcp_servers: { mine: { command: 'x' }, other: { url: 'y' } } } });
    } else if (method === 'thread/start' || method === 'thread/resume' || method === 'thread/fork') {
      started = params;
      resumed = method === 'thread/resume';
      assert.equal(params.sandbox, 'read-only');
      assert.equal(params.approvalPolicy, 'on-request');
      assert.equal(params.approvalsReviewer, 'user');
      assert.equal(params.cwd, process.cwd());
      // Project settings are switched on per thread, and only for folders the person trusted.
      // Yokai's own empty folders, used for titles and summaries, are never trusted.
      assert.deepEqual(params.config?.projects, marker('trusted') && !/yokai-(acp|agent-discovery|review)-/.test(process.cwd())
        ? Object.fromEntries(params.runtimeWorkspaceRoots.map((root) => [root, { trust_level: 'trusted' }])) : undefined);
      const fork = method === 'thread/fork';
      if (fork) {
        assert.equal(params.threadId, 'server-thread');
        assert.equal(params.lastTurnId, '1');
        assert.equal(params.excludeTurns, true);
        assert.equal(params.deferGoalContinuation, true);
        threadId = 'fork-thread';
        count = 1;
      }
      if (resumed) {
        assert.ok(['server-thread', 'fork-thread'].includes(params.threadId));
        threadId = params.threadId;
      }
      roots = params.runtimeWorkspaceRoots;
      assert.equal(roots[0], process.cwd());
      reply({ ...params, thread: { id: threadId, forkedFromId: fork ? params.threadId : null },
        model: resumed ? 'fast' : fork ? 'standard' : params.model,
        reasoningEffort: resumed ? 'medium' : 'low', sandbox: { type: 'readOnly' } });
    } else if (method === 'thread/turns/list') {
      assert.equal(params.threadId, threadId);
      assert.equal(params.itemsView, 'full');
      assert.equal(params.sortDirection, 'asc');
      const i = params.cursor ? 2 : 1;
      reply({ nextCursor: i === 1 ? 'next' : null, data: [{ id: String(i), status: 'completed', items: [
        { type: 'userMessage', content: [{ type: 'text', text: i === 1 ? 'first' : 'second' }] },
        { type: 'agentMessage', text: 'Answer ' + i },
      ] }] });
    } else if (method === 'turn/start') {
      assert.equal(params.threadId, threadId);
      scope = { threadId, turnId: String(++count) };
      const prompt = params.input[0].text;
      const full = params.sandboxPolicy?.type === 'dangerFullAccess';
      const auto = params.approvalsReviewer === 'auto_review';
      const writes = params.sandboxPolicy.type === 'workspaceWrite';
      // Wherever Yokai is the one deciding, it has to be asked.
      assert.equal(params.approvalPolicy, full ? 'never' : auto || !writes ? 'on-request' : 'untrusted');
      assert.equal(params.approvalsReviewer, auto ? 'auto_review' : 'user');
      assert.equal(params.permissions, undefined);
      mode = full ? 'danger-full-access' : auto ? 'auto-review' : writes ? 'workspace-write' : 'read-only';
      const turn = { id: scope.turnId };
      reply({ turn });
      notify('turn/started', { threadId, turn });
      if (prompt.startsWith('Review the change described below.')) {
        // The copy it is reading holds the change and nothing that configures an agent.
        assert.ok(existsSync('src/models/cache.ts') && !existsSync('AGENTS.md') && !existsSync('.git'));
        text(JSON.stringify([
          { level: 'high', file: 'src/models/cache.ts', line: 2, title: 'A stale list is never refreshed', comment: 'Clear the saved list when a model is deleted.' },
          { level: 'low', file: 'src/models/cache.ts', line: 1, title: 'Name the store', comment: 'A clearer name would help.' },
        ]));
        finish();
        continue;
      }
      if (prompt.startsWith('Write the title and description of a merge request')) {
        text('Cache the model list\n\nKeeps the list between launches.');
        finish();
        continue;
      }
      if (prompt === 'review launch') {
        text(JSON.stringify({ config: started.config ?? null, sandbox: params.sandboxPolicy, developer: started.developerInstructions ?? null }));
        finish();
        continue;
      }
      if (marker('no-plans')) assert.equal(params.collaborationMode, undefined);
      else assert.deepEqual(params.collaborationMode.settings, {
        model: params.model, reasoning_effort: params.effort, developer_instructions: null,
      });
      if (params.collaborationMode?.mode === 'plan') {
        assert.equal(mode, 'read-only');
        if (prompt === 'clarify') {
          send({ id: 'clarify', method: 'item/tool/requestUserInput', params: { ...scope, itemId: 'question',
            questions: [{ id: 'scope', header: 'Scope', question: 'Which component?', isSecret: false, isOther: true,
              options: [{ label: 'Storage', description: 'Update persistence' }] }] } });
          continue;
        }
        const itemId = 'proposed';
        notify('item/plan/delta', { ...scope, itemId, delta: 'Draft' });
        notify('item/plan/delta', { ...scope, itemId, delta: ' preview' });
        notify('item/plan/delta', { ...scope, turnId: 'stale', itemId, delta: 'foreign' });
        const plan = prompt === 'revise' ? 'Revised steps' : 'Review the **schema** first.';
        notify('item/completed', { ...scope, item: { type: 'plan', id: itemId, text: plan } });
        finish();
        continue;
      }
      if (edits(prompt)) continue;
      if (prompt === 'Implement the plan.') {
        assert.equal(params.collaborationMode.mode, 'default');
        text('Implementation using ' + mode);
        finish();
        continue;
      }
      if (prompt === 'turn patch' || prompt === 'inspect') {
        const update = (diff, target = scope) => notify('turn/diff/updated', { ...target, diff });
        update('x'.repeat(131073));
        update('--- a/transient\n+++ b/transient\n@@ -0,0 +1 @@\n+temporary');
        update('');
        update('diff --git a/demo.ts b/demo.ts\n--- a/demo.ts\n+++ b/demo.ts\n@@ -42 +42,2 @@\n-before\n+final version\n+another line\n');
        update('stale', { ...scope, turnId: 'stale' });
        update('foreign', { ...scope, threadId: 'foreign' });
      }
      if (prompt === 'codex tools') tools();
      if (prompt === 'inspect') {
        assert.match(params.input[1].text, /example.txt.*\nhello/);
        assert.equal(params.input[2].url, 'data:image/png;base64,YQ==');
        text('foreign', { ...scope, turnId: 'stale' });
        usage();
        notify('turn/plan/updated', { ...scope, plan: [{ step: 'Look around', status: 'inProgress' }] });
        notify('item/started', { ...scope, item: { id: 'edit', type: 'fileChange', status: 'inProgress',
          changes: [{ path: 'file', kind: { type: 'update' }, diff: '@@ -1 +1 @@\n-before\n+after' }] } });
        send({ id: 'stale', method: 'item/commandExecution/requestApproval', params: { ...scope, turnId: 'stale', command: 'ls' } });
      } else if (prompt === 'delegate' || prompt === 'delegate by thread') {
        delegated = true;
        if (prompt === 'delegate') {
          // As codex-cli 0.180.0 sends it: no `thread/started` for the subagent.
          const item = { type: 'subAgentActivity', id: 'spawn', kind: 'started', agentThreadId: child.threadId, agentPath: '/root/Explorer' };
          notify('item/started', { ...scope, item });
          notify('item/completed', { ...scope, item });
        } else notify('thread/started', { thread: { id: child.threadId, parentThreadId: threadId, agentNickname: 'Explorer', preview: 'Check the docs' } });
        notify('turn/started', { threadId: child.threadId, turn: { id: child.turnId } });
        text('Reading notes', child);
        notify('item/commandExecution/outputDelta', { ...child, itemId: 'preview', delta: 'ready on localhost' });
        approval(child);
      } else if (['message child', 'reuse child', 'leave child'].includes(prompt)) {
        // A subagent made before this server started is only ever `interacted` with. A message alone starts no turn.
        notify('item/started', { ...scope, item: { type: 'subAgentActivity', id: 'touch', kind: prompt === 'leave child' ? 'started' : 'interacted',
          agentThreadId: child.threadId, agentPath: '/root/Explorer' } });
        const work = () => {
          notify('item/completed', { ...child, item: { type: 'agentMessage', id: 'later', text: 'Later result' } });
          finish(child);
        };
        if (prompt !== 'message child') notify('turn/started', { threadId: child.threadId, turn: { id: child.turnId } });
        if (prompt === 'reuse child') work();
        text('Handed over');
        finish();
        if (prompt === 'leave child') void sleep(50).then(work);
      } else if (prompt === 'approve') approval(scope);
      else if (prompt === 'disconnect') process.exit(0);
      else {
        const model = 'Model: ' + params.model + '. Effort: ' + params.effort;
        const folders = roots.map((root) => path.basename(root));
        const body = prompt === 'identify' ? threadId + ' ' + mode : prompt === 'workspace' ? 'Workspace: ' + folders.join(', ') + '. ' + model :
          prompt === 'model' ? model : prompt === 'show mode' ? 'Active mode is ' + mode :
          resumed ? 'Resumed: true. Roots: ' + folders.slice(1).join(', ') : '';
        // A title request gets no reply, so a thread keeps the title from its first message.
        if (!path.basename(process.cwd()).startsWith('yokai-acp-title-')) text('Codex turn ' + count + '.' + (body ? ' ' + body : ''));
        if (prompt === 'usage') usage();
        if (prompt === 'pause') void sleep(3000).then(finish);
        else if (prompt !== 'stop') finish();
      }
    } else if (id === 'clarify') {
      assert.deepEqual(result, { answers: { scope: { answers: ['Storage'] } } });
      notify('item/completed', { ...scope, item: { type: 'plan', id: 'long', text: 'x'.repeat(33000) } });
      finish();
    } else if (id === 'stale') {
      assert.equal(result.decision, 'decline');
      send({ id: 'permission', method: 'item/fileChange/requestApproval', params: { ...scope, itemId: 'edit' } });
    } else if (id === 'permission') {
      const choice = result.decision === 'accept' ? 'allow' : 'deny';
      if (delegated) {
        notify('item/completed', { ...child, item: { type: 'agentMessage', id: 'result', text: 'Child result ' + choice } });
        notify('item/started', { ...scope, item: { type: 'subAgentActivity', id: 'done', kind: 'completed', agentThreadId: child.threadId, agentPath: '/root/Explorer' } });
        finish(child);
        text('Delegation done');
      } else text('Codex turn ' + count + '. Permission outcome: ' + choice);
      finish();
    } else if (method === 'turn/steer') {
      assert.equal(params.expectedTurnId, scope.turnId);
      if (params.input[0].text === 'hold') continue;
      if (params.input[0].text === 'too late') send({ id, error: { code: -32602, message: 'turn ended' } });
      else {
        reply({ turnId: scope.turnId });
        text('Adjusted in ' + mode + ' mode');
        finish();
      }
    } else if (method === 'turn/interrupt') {
      assert.deepEqual(params, scope);
      reply({});
      finish(scope, 'interrupted');
    } else if (method === 'thread/backgroundTerminals/list') {
      reply({ data: params.threadId === 'child' ? [{ itemId: 'preview', processId: 'job', command: 'preview server' }] : [] });
    } else if (method === 'thread/backgroundTerminals/terminate') {
      assert.deepEqual(params, { threadId: 'child', processId: 'job' });
      reply({ terminated: true });
    } else assert.fail(method);
  }
}
