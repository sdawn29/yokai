import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { TurnContext } from './adapter';
import { claudeTools } from './claude-tools';
import type { claudePlan } from './claude-tools';
import { ContextWindowError, reportsContextOverflow } from './context-window';

const name = agentProviderNames.claude;

/** How a turn ended. No `error` means it completed. */
export interface TurnOutcome {
  error?: YokaiError;
}

/** Turns one turn's SDK messages into what the thread shows. Returns the outcome on its last message. */
export function claudeEvents(context: TurnContext, plan: ReturnType<typeof claudePlan>) {
  const tools = claudeTools(context, plan);
  const streamed = new Set<string>();
  let current: string | undefined;
  let signedOut = false;

  function failure(message: Extract<SDKMessage, { type: 'result' }>) {
    if (context.signal.aborted) return new YokaiError('CANCELLED', `${name} cancelled the response.`);
    if (signedOut) return new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI before starting a new thread.`);
    if (message.is_error) {
      const details = message.subtype === 'success' ? [message.result] : message.errors;
      if (details.some(reportsContextOverflow)) return new ContextWindowError();
      return new YokaiError('INTERNAL', `${name} could not finish the request. Check its setup and try again.`);
    }
    const stopped = message.stop_reason;
    if (stopped === 'max_tokens' || stopped === 'refusal') return new YokaiError('INTERNAL', `${name} ended the response: ${stopped}.`);
    return undefined;
  }

  return {
    message(message: SDKMessage): TurnOutcome | undefined {
      if (message.type === 'result') {
        // A turn Claude started by itself, such as after a background task, is not the person's.
        if (message.origin && message.origin.kind !== 'human') return undefined;
        return { error: failure(message) };
      }
      if ((message.type !== 'stream_event' && message.type !== 'assistant' && message.type !== 'user') || message.parent_tool_use_id) return undefined;
      if (message.type === 'user') {
        const { content } = message.message;
        for (const block of Array.isArray(content) ? content : []) {
          if (block.type === 'tool_result') tools.result(block, message.tool_use_result);
        }
      } else if (message.type === 'stream_event') {
        const { event } = message;
        if (event.type === 'message_start') current = event.message.id;
        // A page takes a while to write, so its call is shown as it starts rather than once its HTML is whole.
        if (event.type === 'content_block_start' && event.content_block.type === 'tool_use' && event.content_block.name === 'mcp__yokai__show_html') {
          tools.use(event.content_block);
        }
        if (event.type !== 'content_block_delta') return undefined;
        if (event.delta.type === 'text_delta') {
          if (current) streamed.add(current);
          context.emitText(event.delta.text);
        }
        if (event.delta.type === 'thinking_delta') context.emitThought?.(event.delta.thinking);
      } else if (message.error) {
        // The text of a failed request is the CLI's, not a reply.
        if (message.error === 'authentication_failed') signedOut = true;
      } else {
        // Forking resumes from the last reply of the main thread.
        context.recordTurnId?.(message.uuid);
        for (const block of message.message.content) {
          if (block.type === 'tool_use') tools.use(block);
          // Replies the CLI writes itself, such as to `/context`, arrive only as a whole message.
          else if (block.type === 'text' && !streamed.has(message.message.id)) context.emitText(block.text);
        }
      }
      return undefined;
    },
  };
}
