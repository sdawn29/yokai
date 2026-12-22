import { z } from 'zod';
import { json, YokaiError } from '@yokai/workbench-contract';
import { nativeLimits } from '../config/constants';
import { fitsJsonBudget } from '../shared/validation';
import { localModelHttp } from './local-model-http';
import type { NativeModel, ToolCall } from './native-thread';

const models = z.object({
  models: z.array(z.object({
    type: z.string(),
    key: z.string(),
    loaded_instances: z.array(z.object({ id: z.string() })).optional(),
    capabilities: z.object({ trained_for_tool_use: z.boolean().optional() }).nullish(),
  })),
});
const toolDelta = z.object({
  index: z.number().int().min(0).max(nativeLimits.toolCalls - 1),
  id: z.string().nullish(),
  type: z.literal('function').nullish(),
  function: z.object({ name: z.string().nullish(), arguments: z.string().nullish() }).nullish(),
});
const completionDelta = z.object({
  choices: z.array(z.object({
    index: z.literal(0),
    delta: z.object({ content: z.string().nullish(), reasoning: z.string().nullish(), reasoning_content: z.string().nullish(), tool_calls: z.array(toolDelta).max(nativeLimits.toolCalls).nullish() }),
    finish_reason: z.string().nullable(),
  })).max(1),
});
const toolArguments = z.record(z.string(), json);

async function* events(lines: AsyncIterable<string>) {
  let data: string[] = [];
  for await (const line of lines) {
    if (line === '') {
      if (data.length) yield data.join('\n');
      data = [];
    } else if (line.startsWith('data:')) {
      data.push(line.slice(5).replace(/^ /, ''));
    } else if (line === 'data') {
      data.push('');
    }
  }
}

function addToolDelta(calls: Map<number, { id: string; name: string; arguments: string }>, delta: z.infer<typeof toolDelta>) {
  const current = calls.get(delta.index) ?? { id: '', name: '', arguments: '' };
  current.id += delta.id ?? '';
  current.name += delta.function?.name ?? '';
  current.arguments += delta.function?.arguments ?? '';
  if (current.id.length > 256 || current.name.length > 128 || Buffer.byteLength(current.arguments) > nativeLimits.toolSchemaBytes) {
    throw new YokaiError('INVALID_OUTPUT', 'LM Studio returned an oversized tool call.');
  }
  calls.set(delta.index, current);
}

export function lmStudio(model: string, port: number): NativeModel {
  const http = localModelHttp('LM Studio', port);
  return {
    async supportsTools(signal) {
      const catalog = models.safeParse(await http.capabilities('/api/v1/models', signal));
      if (!catalog.success) throw new YokaiError('PROTOCOL', 'LM Studio returned an invalid model catalog.');
      const selected = catalog.data.models.find((entry) => entry.type === 'llm' &&
        (entry.key === model || entry.loaded_instances?.some(({ id }) => id === model)));
      return selected?.capabilities?.trained_for_tool_use === true;
    },
    async reply(messages, tools, { signal, emitText, emitThought, maxTokens = nativeLimits.outputTokens }) {
      const body = {
        model, stream: true, max_tokens: maxTokens,
        ...(tools.length ? { tools: tools.map(({ name, description, schema }) => ({
          type: 'function', function: { name, description, parameters: schema },
        })) } : {}),
        messages: messages.map((message) => ({
          role: message.role, content: message.text,
          ...(message.role === 'tool' ? { tool_call_id: message.call.id } : {}),
          ...(message.role === 'assistant' && message.calls?.length ? {
            tool_calls: message.calls.map(({ id, name, args }) => ({
              id, type: 'function', function: { name, arguments: JSON.stringify(args) },
            })),
          } : {}),
        })),
      };
      return http.local(signal, async () => {
        const parts = new Map<number, { id: string; name: string; arguments: string }>();
        let text = '';
        let finish: string | null = null;
        const response = await http.send('/v1/chat/completions', signal, body);
        for await (const event of events(http.lines(response))) {
          if (event === '[DONE]') break;
          const value = http.parse(event);
          if (!fitsJsonBudget(value, nativeLimits.responseBytes)) throw new YokaiError('INVALID_OUTPUT', 'LM Studio returned an oversized update.');
          const update = completionDelta.safeParse(value);
          if (!update.success) throw new YokaiError('PROTOCOL', 'LM Studio returned an invalid chat update.');
          const [choice] = update.data.choices;
          if (!choice) continue;
          if (finish !== null) throw new YokaiError('PROTOCOL', 'LM Studio returned a chat update after finishing the response.');
          // LM Studio 0.3.23+ sends `reasoning`; older opt-in builds send `reasoning_content`.
          const reasoning = choice.delta.reasoning ?? choice.delta.reasoning_content;
          if (reasoning) emitThought?.(reasoning);
          if (choice.delta.content) {
            text += choice.delta.content;
            emitText(choice.delta.content);
          }
          for (const delta of choice.delta.tool_calls ?? []) addToolDelta(parts, delta);
          finish = choice.finish_reason;
        }
        if (finish !== 'stop' && finish !== 'tool_calls') throw new YokaiError('INVALID_OUTPUT', 'LM Studio did not finish the response.');
        if ((finish === 'tool_calls') !== Boolean(parts.size)) {
          throw new YokaiError('PROTOCOL', 'LM Studio ended the response with an incomplete tool call.');
        }
        const calls: ToolCall[] = [];
        const ids = new Set<string>();
        for (const [index, part] of [...parts].sort(([first], [second]) => first - second)) {
          const value = http.parse(part.arguments);
          const args = fitsJsonBudget(value, nativeLimits.toolSchemaBytes) && toolArguments.safeParse(value);
          if (index !== calls.length || !part.id.trim() || !part.name.trim() || ids.has(part.id) || !args || !args.success) {
            throw new YokaiError('PROTOCOL', 'LM Studio returned an invalid tool call.');
          }
          ids.add(part.id);
          calls.push({ id: part.id, name: part.name, args: args.data });
        }
        if (!text.trim() && calls.length === 0) throw new YokaiError('INVALID_OUTPUT', 'LM Studio returned no answer.');
        return { role: 'assistant', text, calls };
      });
    },
  };
}
