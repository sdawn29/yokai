import path from 'node:path';
import { z } from 'zod';
import { agentActivityLimits as limits, agentLimits, agentQuestionsSchema } from '@yokai/workbench-contract';
import type { AgentUsage } from '@yokai/workbench-contract';
import { codexContext } from './codex-usage';
import { toolPreview } from './adapter';
import type { TurnContext } from './adapter';
import type { CodexWork } from './codex-work';
import { about, aboutPath, aboutTool } from './tool-about';
import { codexChangesView, codexCommandView } from './approval-view';

const id = z.string().min(1).max(limits.label);
const file = z.object({ path: z.string().min(1).max(limits.toolDetails).regex(/^[^\0]+$/),
  kind: z.object({ type: z.enum(['add', 'delete', 'update']), move_path: z.string().nullish() }), diff: z.string() });
const changes = z.array(file).min(1);
const activity = z.discriminatedUnion('type', [
  z.object({ type: z.literal('plan'), id, text: z.string() }),
  z.object({ type: z.literal('agentMessage'), id, text: z.string() }),
  z.object({ type: z.literal('commandExecution'), id, command: z.string(), aggregatedOutput: z.string().nullish(),
    status: z.string(), commandActions: z.array(z.object({ type: z.string(), path: z.string().nullish(), query: z.string().nullish() })) }),
  z.object({ type: z.literal('fileChange'), id, changes, status: z.string() }),
  z.object({ type: z.literal('mcpToolCall'), id, server: id, tool: id, status: z.string(), arguments: z.unknown() }),
  z.object({ type: z.literal('webSearch'), id, query: z.string() }),
]);

// App Server sends patch hunks for updates and the full contents for adds/deletes.
function diff({ path, kind, diff }: z.infer<typeof file>) {
  let before = kind.type === 'delete' ? diff : '';
  let after = kind.type === 'add' ? diff : '';
  if (kind.type === 'update') {
    for (const line of diff.split('\n')) {
      if (line.startsWith('-') || line.startsWith(' ')) before += line.slice(1) + '\n';
      if (line.startsWith('+') || line.startsWith(' ')) after += line.slice(1) + '\n';
    }
  }
  return { path, before: kind.type === 'add' ? null : toolPreview(before), after: toolPreview(after),
    ...(Math.max(before.length, after.length) > limits.toolDetails && { truncated: true as const }) };
}

type Action = { type: string; path?: string | null; query?: string | null };

/** What a command only looked at, when Codex says that is all it did. */
function looked(actions: Action[]) {
  const reads = actions.filter(({ type, path: file }) => type === 'read' && file);
  if (!actions.length || !actions.every(({ type }) => type === 'read' || type === 'search' || type === 'listFiles')) return undefined;
  if (reads[0]) return aboutPath('read', reads[0].path);
  const search = actions.find(({ type, query }) => type === 'search' && query);
  return search ? about('search', search.query, { place: search.path }) : aboutPath('list', actions.find(({ type }) => type === 'listFiles')?.path ?? '.');
}

/** Every file such a command read, so a row and its group count them all. */
const readFiles = (actions: Action[]) => [...new Set(actions.flatMap(({ type, path: file }) =>
  type === 'read' && file && !file.includes('\0') && file.length <= limits.toolDetails ? [file] : []))].slice(0, limits.files).map((file) => ({ path: file }));

const questions = z.array(z.object({ id, header: z.string(), question: z.string(), isSecret: z.literal(false),
  isOther: z.boolean(), options: z.array(z.object({ label: id, description: z.string() })).nullable() }));

export function codexEvents(context: TurnContext, work: CodexWork, usage?: (usage: AgentUsage) => void) {
  let proposalId: string | undefined;
  let proposalText = '';
  function proposal(itemId: string, text: string, complete: boolean) {
    if (!complete && itemId === proposalId) text = proposalText + text;
    proposalId = itemId;
    proposalText = text.slice(0, agentLimits.proposedPlan + 1);
    context.emitProposedPlan?.({ text: proposalText.slice(0, agentLimits.proposedPlan), complete,
      ...(proposalText.length > agentLimits.proposedPlan && { truncated: true }) });
  }
  const messages = new Set<string>();
  const output = new Map<string, string>();
  const patches = new Map<string, z.infer<typeof changes>>();
  function notify(method: string, params: Record<string, unknown>, root: string, thread: string) {
    const main = thread === root;
    const { itemId, delta } = params;
    if (typeof itemId === 'string' && typeof delta === 'string') {
      if (main && method === 'item/plan/delta' && id.safeParse(itemId).success) proposal(itemId, delta, false);
      if (method === 'item/agentMessage/delta') {
        messages.add(itemId);
        if (main) context.emitText(delta);
        else work.message(thread, itemId, delta);
      }
      if (method === 'item/reasoning/summaryTextDelta' && main) context.emitThought?.(delta);
      if (method === 'item/commandExecution/outputDelta' && id.safeParse(itemId).success) {
        work.commandOutput(thread, itemId, delta);
        if (!main) return;
        const terminalOutput = ((output.get(itemId) ?? '') + delta).slice(-limits.toolOutput);
        output.set(itemId, terminalOutput);
        context.emitTool?.({ id: itemId, terminalOutput });
      }
    }
    if (method === 'thread/tokenUsage/updated' && main) {
      const value = codexContext(params.tokenUsage);
      if (value) usage?.(value);
    }
    if (method === 'turn/diff/updated' && main && typeof params.diff === 'string') {
      context.emitTurnDiff?.(params.diff.length <= limits.turnDiff ? params.diff : null);
    }
    if (method === 'turn/plan/updated') {
      const steps = z.array(z.object({ step: z.string(), status: z.enum(['pending', 'inProgress', 'completed']) })).parse(params.plan);
      if (main) context.emitPlan?.(steps.slice(0, limits.planSteps).filter(({ step }) => step.trim()).map(({ step, status }) =>
        ({ content: step.slice(0, limits.label), status: status === 'inProgress' ? 'in_progress' : status })));
      else work.progress(thread, steps.find((s) => s.status === 'inProgress')?.step);
    }
    if (method !== 'item/started' && method !== 'item/completed') return;
    const item = activity.safeParse(params.item).data;
    if (!item) return;
    const done = method === 'item/completed';
    if (item.type === 'plan') {
      if (main && done) proposal(item.id, item.text, true);
      return;
    }
    if (item.type === 'agentMessage') {
      if (done && !messages.has(item.id)) {
        if (main) context.emitText(item.text);
        else work.message(thread, item.id, item.text);
      }
      return;
    }
    const status = !done ? 'in_progress' : 'status' in item && ['failed', 'declined'].includes(item.status) ? 'failed' : 'completed';
    if (item.type === 'fileChange') {
      // Keyed by thread too, so a subagent's patch can be shown when it asks, and never mistaken for another's.
      if (done) patches.delete(thread + ':' + item.id);
      else if (patches.size < limits.tools) patches.set(thread + ':' + item.id, item.changes);
      if (main) context.emitTool?.({ id: item.id, status, title: 'Edit files', kind: 'edit',
        diffs: item.changes.slice(0, limits.files).map(diff),
        about: item.changes.length === 1 && item.changes[0]!.kind.type === 'delete' ? aboutPath('delete', item.changes[0]!.path) : undefined });
    } else if (item.type === 'commandExecution') {
      const action = item.commandActions.length === 1 ? item.commandActions[0] : undefined;
      const target = action?.path && path.basename(action.path);
      const read = action?.type === 'read' && target;
      const title = read ? 'Read ' + target : action?.type === 'listFiles' ? 'List files in ' + (target || '.')
        : action?.type === 'search' && action.query ? "Search for '" + action.query + "'" : item.command;
      if (item.aggregatedOutput) work.commandOutput(thread, item.id, item.aggregatedOutput, true);
      if (!main) return work.progress(thread, title);
      const command = title === item.command;
      const seen = looked(item.commandActions);
      context.emitTool?.({ id: item.id, status, title: title.slice(0, limits.label) || 'Command',
        about: seen ?? about('run', item.command),
        ...(command ? { kind: 'execute', name: 'exec_command', command: toolPreview(item.command) } as const
          : read && action?.path && !action.path.includes('\0') && action.path.length <= limits.toolDetails
            ? { kind: 'read', paths: [{ path: action.path }] } as const : {}),
        ...(seen?.action === 'read' && command && { paths: readFiles(item.commandActions) }),
        terminalOutput: item.aggregatedOutput?.slice(-limits.toolOutput) || output.get(item.id) });
      if (done) output.delete(item.id);
    } else if (main) {
      const title = item.type === 'webSearch' ? 'Search ' + item.query : item.server + ' · ' + item.tool;
      context.emitTool?.({ id: item.id, title: title.slice(0, limits.label), status,
        about: item.type === 'webSearch' ? about('web', item.query) : aboutTool(item.server, item.tool, item.arguments) });
    }
  }

  async function request(method: string, params: Record<string, unknown>, child?: { name: string; signal: AbortSignal }) {
    if (method === 'item/tool/requestUserInput' && !child && context.requestAnswers) {
      const fields = questions.parse(params.questions);
      const form = agentQuestionsSchema.parse(fields.map((q) => ({ key: q.id, title: q.header || undefined, prompt: q.question,
        options: q.options?.map((o) => ({ value: o.label, label: o.label, description: o.description || undefined })),
        otherKey: q.isOther ? q.id + '_other' : undefined })));
      const answers = await context.requestAnswers(form);
      return { answers: Array.isArray(answers) ? Object.fromEntries(answers.map((answer, i) =>
        [fields[i]!.id, { answers: [...answer.picks, ...(answer.text ? [answer.text] : [])] }])) : {} };
    }
    // Codex asks before it calls a tool that is not read-only. Yokai's own server asks nothing this way and has its own questions.
    if (method === 'mcpServer/elicitation/request' && params.serverName === 'yokai') return { action: 'accept', content: {} };
    const command = method === 'item/commandExecution/requestApproval';
    if (!command && method !== 'item/fileChange/requestApproval') return undefined;
    const deny = { decision: 'decline' };
    const changes = typeof params.itemId === 'string' && patches.get(params.threadId + ':' + params.itemId);
    if (command ? typeof params.command !== 'string' || !params.command.trim() || params.kind === 'writeStdin'
      : !changes || params.grantRoot) return deny;
    const details = JSON.stringify(command ? { command: params.command, cwd: params.cwd, reason: params.reason,
      network: params.networkApprovalContext } : { changes }, null, 2);
    const subject = changes && !command
      ? { edits: changes.flatMap(({ path, kind }) => kind.move_path ? [path, kind.move_path] : [path]) } : undefined;
    const label = command ? 'Run command' : 'Edit files';
    if (details.length > agentLimits.agentApprovalDetails && !context.approves?.(subject)) {
      context.emitNotice?.(`Codex asked to ${label.toLowerCase()} (${Math.ceil(details.length / 1024)} KB). ` +
        `Yokai can show up to ${agentLimits.agentApprovalDetails / 1024} KB, so it denied the request. Nothing was run.`);
      return deny;
    }
    const view = command ? codexCommandView({ command: params.command, cwd: params.cwd, reason: params.reason,
      networkApprovalContext: params.networkApprovalContext }) : changes ? codexChangesView(changes) : undefined;
    const outcome = await context.requestApproval((child ? 'Subagent ' + child.name + ' · ' + label : label).slice(0, 256),
      details, child?.signal, subject, view && { ...view, requester: child && 'Subagent ' + child.name });
    return outcome === 'approved' && !context.signal.aborted && !child?.signal.aborted ? { decision: 'accept' } : deny;
  }
  return { notify, request };
}
