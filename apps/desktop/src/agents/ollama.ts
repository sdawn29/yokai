import { z } from 'zod';
import { json, YokaiError } from '@yokai/workbench-contract';
import { nativeLimits } from '../config/constants';
import { fitsJsonBudget } from '../shared/validation';
import { localModelHttp } from './local-model-http';
import type { NativeModel } from './native-thread';

const capabilities = z.object({ capabilities: z.array(z.string()).default([]) });
const chunk = z.object({
  done: z.boolean(),
  done_reason: z.string().optional(),
  message: z.object({
    role: z.literal('assistant'),
    content: z.string(),
    thinking: z.string().optional(),
    tool_calls: z.array(z.object({
      function: z.object({
        name: z.string().min(1).max(128),
        index: z.number().int().nonnegative().optional(),
        arguments: z.record(z.string(), json),
      }),
    })).max(nativeLimits.toolCalls).optional(),
  }).optional(),
});

export function ollama(model: string, port: number): NativeModel {
  const http = localModelHttp('Ollama', port);
  return {
    async supportsTools(signal) {
      const result = capabilities.safeParse(await http.capabilities('/api/show', signal, { model }));
      if (!result.success) throw new YokaiError('PROTOCOL', 'Ollama returned invalid model capabilities.');
      return result.data.capabilities.includes('tools');
    },
    async reply(messages, tools, { signal, emitText, emitThought, maxTokens = nativeLimits.outputTokens }) {
      const requestBody = {
        model, stream: true,
        options: { num_predict: maxTokens },
        tools: tools.map(({ name, description, schema }) => ({ type: 'function', function: { name, description, parameters: schema } })),
        messages: messages.map((message) => ({
          role: message.role, content: message.text,
          ...(message.role === 'tool' ? { tool_name: message.call.name } : {}),
          ...(message.role === 'assistant' ? {
            ...(message.thinking ? { thinking: message.thinking } : {}),
            ...(message.calls?.length ? { tool_calls: message.calls.map(({ name, args, index }) => ({
              type: 'function', function: { name, arguments: args, index },
            })) } : {}),
          } : {}),
        })),
      };
      return http.local(signal, async () => {
        const calls: NonNullable<Awaited<ReturnType<NativeModel['reply']>>['calls']> = [];
        let text = '';
        let thinking = '';
        for await (const line of http.lines(await http.send('/api/chat', signal, requestBody))) {
          if (!line.trim()) continue;
          const value = http.parse(line);
          if (!fitsJsonBudget(value, nativeLimits.responseBytes)) throw new YokaiError('INVALID_OUTPUT', 'Ollama returned an oversized update.');
          const update = chunk.safeParse(value);
          if (!update.success || (!update.data.message && !update.data.done)) throw new YokaiError('PROTOCOL', 'Ollama returned an invalid chat update.');
          const message = update.data.message;
          if (message?.thinking) {
            thinking += message.thinking;
            emitThought?.(message.thinking);
          }
          if (message?.content) {
            text += message.content;
            emitText(message.content);
          }
          for (const call of message?.tool_calls ?? []) {
            calls.push({ name: call.function.name, args: call.function.arguments, index: call.function.index });
          }
          if (calls.length > nativeLimits.toolCalls) throw new YokaiError('FORBIDDEN', 'The model reached its tool-call limit.');
          if (update.data.done) {
            if (update.data.done_reason && update.data.done_reason !== 'stop') {
              throw new YokaiError('INVALID_OUTPUT', 'Ollama ended the response before completing the turn.');
            }
            if (!text.trim() && calls.length === 0) throw new YokaiError('INVALID_OUTPUT', 'Ollama returned no answer.');
            return { role: 'assistant', text, thinking, calls };
          }
        }
        throw new YokaiError('PROTOCOL', 'The Ollama stream closed before the turn finished.');
      });
    },
  };
}
