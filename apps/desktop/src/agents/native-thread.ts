import { YokaiError } from '@yokai/workbench-contract';
import type { AgentTurn, NativeAgentProvider } from '@yokai/workbench-contract';
import type { Json } from '@yokai/sdk';
import { nativeLimits } from '../config/constants';
import type { AgentThread } from './adapter';
import { callAgentTool, toolOptions } from './agent-tools';
import type { ToolDefinition, ToolRegistry } from './agent-tools';

type ToolInput = Record<string, Json>;
export interface ToolCall {
  id?: string;
  name: string;
  args: ToolInput;
  index?: number;
}

type ConversationMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; thinking?: string; calls?: ToolCall[] }
  | { role: 'tool'; text: string; call: ToolCall };

export interface NativeModel {
  supportsTools(signal: AbortSignal): Promise<boolean>;
  reply(messages: readonly ConversationMessage[], tools: readonly ToolDefinition[], context: {
    signal: AbortSignal;
    emitText(text: string): void;
  }): Promise<Extract<ConversationMessage, { role: 'assistant' }>>;
}

function recentMessages(turns: readonly AgentTurn[], provider: NativeAgentProvider) {
  const messages: ConversationMessage[] = [];
  let remaining: number = nativeLimits.historyChars;
  for (const turn of [...turns].reverse()) {
    if (turn.provider !== provider || messages.length >= nativeLimits.historyTurns * 2) break;
    if (turn.status === 'completed') {
      const length = turn.prompt.length + turn.response.length;
      if (length > remaining) break;
      remaining -= length;
      messages.unshift({ role: 'user', text: turn.prompt }, { role: 'assistant', text: turn.response });
    }
    if (turn.startsContext) break;
  }
  return messages;
}

export function nativeThread(model: NativeModel, registry: ToolRegistry, previousTurns: () => readonly AgentTurn[], provider: NativeAgentProvider): AgentThread {
  const lifetime = new AbortController();
  return {
    close: () => lifetime.abort(),
    async run({ prompt }, context) {
      const deadline = AbortSignal.timeout(nativeLimits.turnTimeoutMs);
      const signal = AbortSignal.any([context.signal, lifetime.signal, deadline]);
      try {
        const messages = recentMessages(previousTurns(), provider);
        messages.push({ role: 'user', text: prompt });
        const available = toolOptions(registry);
        const options = available.length && await model.supportsTools(signal) ? available : [];
        const definitions = options.map(({ definition }) => definition);
        let remaining: number = nativeLimits.toolCalls;
        for (let round = 0; round < nativeLimits.rounds; round++) {
          signal.throwIfAborted();
          const tools = round + 1 < nativeLimits.rounds && remaining > 0 ? definitions : [];
          const response = await model.reply(messages, tools, { signal, emitText: context.emitText });
          if (!response.calls?.length) return;
          if (!tools.length || response.calls.length > remaining) throw new YokaiError('FORBIDDEN', 'The model reached its tool-call limit.');
          remaining -= response.calls.length;
          messages.push(response);
          for (const call of response.calls) {
            const target = options.find(({ definition }) => definition.name === call.name);
            const result = await callAgentTool(target, call.args, registry, context, signal);
            messages.push({ role: 'tool', call, text: result.text ?? result.error });
          }
        }
      } catch (error) {
        if (deadline.aborted && !context.signal.aborted && !lifetime.signal.aborted) {
          throw new YokaiError('TIMEOUT', 'The native model exceeded the turn time limit.');
        }
        if (signal.aborted) throw new YokaiError('CANCELLED', 'Native model request cancelled.');
        throw error;
      }
    },
  };
}
