import Ajv from 'ajv';
import { agentLimits, json } from '@yokai/workbench-contract';
import type { Workbench } from '@yokai/workbench-contract';
import type { Json } from '@yokai/sdk';
import { agentToolLimits } from '../config/constants';
import { fitsJsonBudget } from '../shared/validation';
import type { TurnContext } from './adapter';

export type ToolDefinition = { name: string; description: string; schema: Workbench['tools'][number]['inputSchema'] };

export interface ToolRegistry {
  list(): Workbench['tools'];
  invoke(id: string, input: Json, signal: AbortSignal): Promise<unknown>;
}

export function toolOptions(registry: ToolRegistry) {
  const ajv = new Ajv({ strict: true, ownProperties: true, addUsedSchema: false });
  return registry.list().filter(({ sideEffects, inputSchema }) => sideEffects === 'none' &&
    typeof inputSchema === 'object' && inputSchema.type === 'object' && fitsJsonBudget(inputSchema, agentToolLimits.toolSchemaBytes))
    .slice(0, agentToolLimits.tools).flatMap((tool, index) => {
      const { inputSchema } = tool;
      if (typeof inputSchema !== 'object') return [];
      try {
        const validate = ajv.compile(inputSchema);
        if ('$async' in validate && validate.$async) return [];
        return [{
          tool, validate,
          definition: { name: `yokai_tool_${index + 1}`, description: `${tool.title}: ${tool.description}`, schema: { ...inputSchema, type: 'object' as const } },
        }];
      } catch {
        return [];
      }
    });
}

type ToolOption = ReturnType<typeof toolOptions>[number];

export async function callAgentTool(target: ToolOption | undefined, args: unknown, registry: ToolRegistry,
  context: TurnContext, signal: AbortSignal) {
  if (!target || !registry.list().some(({ id, sideEffects }) => id === target.tool.id && sideEffects === 'none')) return { error: 'Tool unavailable.' };
  if (!fitsJsonBudget(args, agentLimits.approvalDetails) || !target.validate(args)) return { error: 'Invalid tool arguments.' };
  const input = json.safeParse(args);
  if (!input.success) return { error: 'Invalid tool arguments.' };
  const details = JSON.stringify({ tool: target.tool.id, input: input.data }, null, 2);
  if (details.length > agentLimits.approvalDetails) return { error: 'Tool arguments exceed the approval display limit.' };
  signal.throwIfAborted();
  const decision = await context.requestApproval(`Run ${target.tool.title}`.slice(0, 256), details, signal);
  signal.throwIfAborted();
  if (decision !== 'approved') return { error: decision === 'expired' ? 'Tool approval expired.' : 'Tool call denied.' };
  try {
    const result = await registry.invoke(target.tool.id, input.data, signal);
    signal.throwIfAborted();
    return fitsJsonBudget(result, agentToolLimits.toolResultBytes)
      ? { text: JSON.stringify(result) }
      : { error: 'Tool result exceeded its size limit.' };
  } catch {
    signal.throwIfAborted();
    return { error: 'Tool execution failed or the tool is no longer available.' };
  }
}
