import path from 'node:path';
import { agentActivityLimits as limits } from '@yokai/workbench-contract';
import type { AgentPlanStep, AgentToolCall } from '@yokai/workbench-contract';
import { outputPreview, toolPreview } from './adapter';
import type { TurnContext } from './adapter';
import { outputTail } from './tool-output';
import { about, aboutPage, aboutPath, aboutTool, counted } from './tool-about';

type Fields = Record<string, unknown>;
const record = (value: unknown): Fields => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
const string = (value: unknown) => typeof value === 'string' ? value : undefined;
const validPath = (value: unknown): value is string =>
  typeof value === 'string' && Boolean(value.trim()) && value.length <= limits.toolDetails && !value.includes('\0');
const status = (value: unknown) => value === 'pending' || value === 'in_progress' || value === 'completed' ? value : undefined;
type ToolRow = Pick<AgentToolCall, 'id'> & Partial<AgentToolCall>;

function diffs(file: string, before: string | null, after: string) {
  const truncated = Math.max(before?.length ?? 0, after.length) > limits.toolDetails;
  return [{ path: file, before: before === null ? null : toolPreview(before), after: toolPreview(after), ...(truncated && { truncated: true as const }) }];
}

/** What a call's row shows while it runs. */
function started(tool: string, input: Fields): Omit<ToolRow, 'id'> {
  const file = validPath(input.file_path) ? input.file_path : undefined;
  const paths = file ? [{ path: file }] : undefined;
  const base = file && path.basename(file);
  if (tool === 'Bash') {
    const command = string(input.command);
    return { kind: 'execute', title: command, command: command ? toolPreview(command) : undefined,
      about: about('run', command, { purpose: input.description }) };
  }
  if (tool === 'Read') return { kind: 'read', title: base && `Read ${base}`, paths };
  if (tool === 'Edit' || tool === 'Write') {
    const after = string(tool === 'Edit' ? input.new_string : input.content);
    const before = tool === 'Edit' ? string(input.old_string) ?? null : null;
    return { kind: 'edit', title: base && `${tool} ${base}`, paths, diffs: file && after !== undefined ? diffs(file, before, after) : undefined };
  }
  const server = tool.match(/^mcp__(.+?)__(.+)$/s);
  if (server) return { title: `${server[1]} · ${server[2]}`, about: aboutTool(server[1], server[2]!, input) };
  const query = string(input.pattern ?? input.query ?? input.url);
  return { title: query ? `${tool} ${query}` : tool, about: built(tool, input) };
}

/** Claude's other tools by what they do. */
function built(tool: string, input: Fields) {
  switch (tool) {
    case 'Grep': return about('search', input.pattern, { place: input.path });
    case 'Glob': return about('find', input.pattern, { place: input.path });
    case 'LS': return aboutPath('list', input.path);
    case 'NotebookEdit': return aboutPath('edit', input.notebook_path);
    case 'WebFetch': return aboutPage(input.url);
    case 'WebSearch': return about('web', input.query);
    case 'Agent': case 'Task': return about('agent', input.description, { place: input.subagent_type });
    case 'Skill': return about('tool', string(input.skill) && `${string(input.skill)} skill`);
    default: return undefined;
  }
}

/** The count a finished call reports. A search that stopped at a limit has no true one. */
function counts(tool: string, output: Fields) {
  if (output.timedOut === true || output.truncated === true || output.appliedLimit !== undefined) return undefined;
  if (tool === 'Read' && output.type === 'text') return counted(record(output.file).numLines, 'line');
  if (tool === 'Glob') return counted(output.numFiles, 'file');
  if (tool !== 'Grep') return undefined;
  return output.mode === 'content' ? counted(output.numLines, 'line') : counted(output.numMatches, 'match', 'matches') ?? counted(output.numFiles, 'file');
}

/** The plan Claude keeps through its to-do or task tools, which spans turns. */
export function claudePlan() {
  const tasks = new Map<string, AgentPlanStep>();
  // A long session keeps adding tasks. The newest are the ones in play.
  const steps = () => [...tasks.values()].slice(-limits.planSteps);
  const set = (id: string, content: unknown, state: unknown) => {
    const label = string(content)?.trim().slice(0, limits.label) ?? tasks.get(id)?.content;
    if (!label) return;
    tasks.set(id, { content: label, status: status(state) ?? tasks.get(id)?.status ?? 'pending' });
    if (tasks.size > 256) tasks.delete(tasks.keys().next().value!);
  };
  return {
    /** The plan after a successful call, when the call changed it. */
    apply(tool: string, input: Fields, output: unknown) {
      if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
        tasks.clear();
        input.todos.map(record).forEach((todo, index) => set(`todo:${index}`, todo.content, todo.status));
      } else if (tool === 'TaskCreate') {
        const id = string(record(record(output).task).id);
        if (!id) return;
        // A session uses to-dos or tasks, not both. The newer list replaces the older.
        for (const key of tasks.keys()) if (key.startsWith('todo:')) tasks.delete(key);
        set(id, input.subject, 'pending');
      } else if (tool === 'TaskUpdate') {
        const id = string(input.taskId);
        if (!id) return;
        if (input.status === 'deleted') tasks.delete(id);
        else if (tasks.has(id)) set(id, input.subject, input.status);
      } else return;
      return steps();
    },
  };
}

const planTools = new Set(['TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet']);

/** One turn's tool calls, from the blocks that start and finish them. */
export function claudeTools(context: TurnContext, plan: ReturnType<typeof claudePlan>) {
  const calls = new Map<string, { tool: string; input: Fields }>();
  return {
    use(block: { id: string; name: string; input: unknown }) {
      if (!block.id || block.id.length > limits.label) return;
      const input = record(block.input);
      const tool = block.name;
      calls.set(block.id, { tool, input });
      if (planTools.has(tool)) return;
      const row = started(tool, input);
      context.emitTool?.({
        ...row, id: block.id, status: 'in_progress',
        title: row.title?.trim().slice(0, limits.label) || 'Tool call',
        name: tool.trim().slice(0, limits.label) || undefined,
        input: outputPreview(JSON.stringify(input, null, 2)),
      });
    },
    result(block: { tool_use_id: string; content?: unknown; is_error?: boolean }, output: unknown) {
      const call = calls.get(block.tool_use_id);
      // A call from an earlier turn has no row here.
      if (!call) return;
      const failed = block.is_error === true;
      if (planTools.has(call.tool)) {
        const steps = failed ? undefined : plan.apply(call.tool, call.input, output);
        if (steps) context.emitPlan?.(steps);
        return;
      }
      const text = string(block.content) ?? (Array.isArray(block.content)
        ? block.content.map((part) => string(record(part).text) ?? '').join('\n') : '');
      // Only the result says whether a write replaced a file, and with what.
      const written = record(output);
      const file = call.input.file_path;
      const replaced = !failed && call.tool === 'Write' && written.type === 'update' && typeof written.originalFile === 'string' &&
        validPath(file) && typeof call.input.content === 'string' ? diffs(file, written.originalFile, call.input.content) : undefined;
      context.emitTool?.({
        id: block.tool_use_id,
        status: failed ? 'failed' : 'completed',
        output: text ? outputPreview(text) : undefined,
        terminalOutput: call.tool === 'Bash' && text ? outputTail(text) : undefined,
        diffs: replaced,
        result: failed ? undefined : counts(call.tool, written),
      });
    },
  };
}
