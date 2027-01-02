import { randomUUID } from 'node:crypto';
import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020';
import { agentLimits, json } from '@yokai/workbench-contract';
import type { Json, McpApp } from '@yokai/workbench-contract';
import { agentToolLimits } from '../config/constants';
import { fitsJsonBudget } from '../shared/validation';
import { outputPreview } from './adapter';
import type { TurnContext } from './adapter';
import { toolApprovalView } from './approval-view';
import { aboutTool } from './tool-about';

/** A tool an agent may be given. `none` changes nothing and `write` may. */
export interface AgentTool {
  id: string; title: string; description: string; sideEffects: 'none' | 'write';
  inputSchema: boolean | Record<string, Json>;
}

export type ToolDefinition = { name: string; description: string; schema: AgentTool['inputSchema'] };

/** A failure whose message the agent may read, such as the server's own reason. */
export class ToolError extends Error {}

export type AppPage = { title: string; html: string; app: McpApp };

export interface ToolRegistry {
  prepare?(lifetime: AbortSignal): Promise<void>;
  managedMcp?: boolean;
  cancellation?(id: string): AbortSignal | undefined;
  list(): AgentTool[];
  /** `show` takes the page a tool brings with its result, to be drawn in the reply. */
  invoke(id: string, input: Json, signal: AbortSignal, show?: (page: AppPage) => void): Promise<unknown>;
  /** Whether there is a window to browse in. */
  browser?(): boolean;
  /** Whether the thread has a project, whose dev server it may use. */
  devServer?(): boolean;
  /** Whether the thread has a project, whose other threads it may ask to read. */
  threads?(): boolean;
}

const search = 'yokai.tools.search';
const invoke = 'yokai.tools.invoke';
const deferred: AgentTool[] = [
  { id: search, title: 'Search MCP tools', description: 'Find tools by keyword. Returns IDs and schemas for Call MCP tool.',
    sideEffects: 'none', inputSchema: { type: 'object', properties: { query: { type: 'string', maxLength: 128 },
      offset: { type: 'integer', minimum: 0 } }, required: ['query'], additionalProperties: false } },
  { id: invoke, title: 'Call MCP tool', description: 'Call a tool by ID returned by Search MCP tools.',
    sideEffects: 'write', inputSchema: { type: 'object', properties: { id: { type: 'string' }, input: { type: 'object' } },
      required: ['id', 'input'], additionalProperties: false } },
];

export function exposed(registry: ToolRegistry) {
  const all = registry.list();
  return registry.managedMcp && (all.length > agentToolLimits.tools || JSON.stringify(all).length > 48000) ? deferred : all;
}

export function toolOptions(registry: ToolRegistry, tools = exposed(registry)) {
  const options = { strict: !registry.managedMcp, ownProperties: true, addUsedSchema: false };
  const draft7 = new Ajv(options);
  // Current MCP servers write their schemas in 2020-12, which the draft-07 validator refuses to compile.
  const draft2020 = new Ajv2020(options);
  return tools.filter(({ sideEffects, inputSchema }) => (registry.managedMcp || sideEffects === 'none') &&
    typeof inputSchema === 'object' && inputSchema.type === 'object' && fitsJsonBudget(inputSchema, agentToolLimits.toolSchemaBytes))
    .slice(0, agentToolLimits.tools).flatMap((tool, index) => {
      const { inputSchema } = tool;
      if (typeof inputSchema !== 'object') return [];
      try {
        const dialect = typeof inputSchema.$schema === 'string' && inputSchema.$schema.includes('2020-12') ? draft2020 : draft7;
        const validate = dialect.compile(inputSchema);
        if ('$async' in validate && validate.$async) return [];
        return [{
          tool, validate,
          definition: { name: registry.managedMcp ? `mcp_${tool.id.split('.').at(-1)}` : `yokai_tool_${index + 1}`, description: `${tool.title}: ${tool.description}`, schema: { ...inputSchema, type: 'object' as const } },
        }];
      } catch {
        return [];
      }
    });
}

/** The call already ran, so a long result is cut rather than reported as a failure, which would invite a second one. */
function resultText(result: unknown, limit: number) {
  if (fitsJsonBudget(result, limit)) return JSON.stringify(result);
  const start = Buffer.from(JSON.stringify(result)).subarray(0, limit).toString('utf8').replace(/\uFFFD$/, '');
  return 'The call succeeded. Its result was too long, so only the start is shown. Do not repeat a call that changes something.\n' + start;
}

type ToolOption = ReturnType<typeof toolOptions>[number];

export async function callAgentTool(target: ToolOption | undefined, args: unknown, registry: ToolRegistry,
  context: TurnContext, signal: AbortSignal, resultBytes: number = agentToolLimits.toolResultBytes) {
  if (registry.managedMcp && target && (target.tool.id === search || target.tool.id === invoke)) {
    if (!fitsJsonBudget(args, agentLimits.approvalDetails) || !target.validate(args)) return { error: 'Invalid tool arguments.' };
    const all = registry.list();
    if (target.tool.id === search) {
      const { query, offset = 0 } = args as { query: string; offset?: number };
      const matches = all.filter(t => (t.title + ' ' + t.description).toLowerCase().includes(query.toLowerCase()));
      const page = matches.slice(offset, offset + 8);
      while (page.length > 1 && !fitsJsonBudget(page, 30000)) page.pop();
      return { text: JSON.stringify({ tools: page, total: matches.length, offset }) };
    }
    const call = args as { id: string; input: unknown };
    target = toolOptions(registry, all.filter(t => t.id === call.id))[0];
    args = call.input;
  }
  if (!target || !registry.list().some(({ id, sideEffects }) => id === target.tool.id && (registry.managedMcp || sideEffects === 'none'))) return { error: 'Tool unavailable.' };
  if (!fitsJsonBudget(args, agentLimits.approvalDetails) || !target.validate(args)) return { error: 'Invalid tool arguments.' };
  const input = json.safeParse(args);
  if (!input.success) return { error: 'Invalid tool arguments.' };
  const revoked = registry.cancellation?.(target.tool.id);
  if (revoked) signal = AbortSignal.any([signal, revoked]);
  const label = registry.managedMcp ? target.tool.title : target.tool.id;
  const details = JSON.stringify({ tool: label, input: input.data }, null, 2);
  if (details.length > agentLimits.approvalDetails) return { error: 'Tool arguments exceed the approval display limit.' };
  signal.throwIfAborted();
  const decision = await context.requestApproval(`Run ${target.tool.title}`.slice(0, 256), details, signal, 'tool',
    toolApprovalView(label, input.data));
  signal.throwIfAborted();
  if (decision !== 'approved') return { error: decision === 'expired' ? 'Tool approval expired.' : 'Tool call denied.' };
  const id = randomUUID();
  // A connected server's tools are titled `server / tool`.
  const [, server, tool = target.tool.title] = target.tool.title.match(/^(.+?) \/ (.+)$/s) ?? [];
  context.emitTool?.({ id, name: target.tool.id, title: target.tool.title, status: 'in_progress', about: aboutTool(server, tool, input.data),
    input: outputPreview(JSON.stringify(input.data, null, 2)) });
  try {
    const result = await registry.invoke(target.tool.id, input.data, signal, (page) => context.emitVisual?.(page));
    signal.throwIfAborted();
    const text = resultText(result, resultBytes);
    context.emitTool?.({ id, status: 'completed', output: outputPreview(text) });
    return { text };
  } catch (failure) {
    signal.throwIfAborted();
    const error = failure instanceof ToolError ? failure.message.slice(0, agentToolLimits.toolErrorChars)
      : 'Tool execution failed or the tool is no longer available.';
    context.emitTool?.({ id, status: 'failed', output: error });
    return { error };
  }
}
