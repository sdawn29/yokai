import type { Options, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import type { LoadClaudeSdk, ClaudeSdk } from '../../src/agents/claude-sdk';

export interface FakeQuery {
  options: Options;
  /** What the adapter has sent so far. */
  prompts: SDKUserMessage[];
  calls: string[];
  emit(message: object): void;
  /** Ends the message stream, with an error when one is given. */
  end(error?: Error): void;
}

export interface FakeAccount {
  models?: object[];
  commands?: object[];
  /** What `resolveSettings` reports as in force. */
  settings?: object;
  /** What the running session says it uses. Without it the call fails, as on a Claude Code that lacks it. */
  applied?: object;
  stopFails?: boolean;
  /** A Claude Code too old to be given a tool server. */
  refusesTools?: boolean;
  /** What the saved session holds. Empty when the session is gone. */
  transcript?: object[];
  usage?: { totalTokens: number; maxTokens: number; categories?: object[] };
  /** What the plan usage call answers. Without it the call fails, as on a Claude Code that lacks it. */
  limits?: object;
}

/** Stands in for the Agent SDK. No process is started and nothing is sent. */
export function fakeClaudeSdk(account: FakeAccount = {}) {
  const models = account.models ?? [{ value: 'default', displayName: 'Default', description: '' }];
  const queries: FakeQuery[] = [];
  const forks: { id: string; options: object }[] = [];
  const query = ({ prompt, options }: { prompt: AsyncIterable<SDKUserMessage>; options: Options }) => {
    const messages: object[] = [];
    let wake: (() => void) | undefined;
    let ended: { error?: Error } | undefined;
    const end = (error?: Error) => { ended ??= { error }; wake?.(); };
    const record: FakeQuery = {
      options, prompts: [], calls: [], end,
      emit(message) { messages.push(message); wake?.(); },
    };
    void (async () => { for await (const message of prompt) record.prompts.push(message); })();
    queries.push(record);
    return {
      async *[Symbol.asyncIterator]() {
        for (;;) {
          while (messages.length) yield messages.shift();
          if (ended?.error) throw ended.error;
          if (ended) return;
          await new Promise<void>((resolve) => { wake = resolve; });
        }
      },
      async interrupt() { record.calls.push('interrupt'); },
      async stopTask(taskId: string) {
        record.calls.push(`stopTask:${taskId}`);
        if (account.stopFails) throw new Error('no');
      },
      async initializationResult() {
        if (account.refusesTools && options.mcpServers) throw new Error('This Claude Code is too old to read MCP servers over stdin.');
        return { models, commands: account.commands ?? [] };
      },
      async getSettings() {
        if (!account.applied) throw new Error('unsupported');
        return { effective: {}, applied: account.applied };
      },
      async setModel(model?: string) { record.calls.push(`setModel:${model}`); },
      async applyFlagSettings(settings: object) { record.calls.push(`flags:${JSON.stringify(settings)}`); },
      async setPermissionMode(mode: string) { record.calls.push(`mode:${mode}`); },
      async getContextUsage(options: { detail?: string }) {
        record.calls.push(`usage:${options.detail}`);
        return account.usage ?? { totalTokens: 0, maxTokens: 200_000 };
      },
      async usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET(options: { skipBehaviors?: boolean }) {
        if (!account.limits) throw new Error('unsupported');
        if (!options.skipBehaviors) throw new Error('This would scan the saved sessions.');
        return account.limits;
      },
      close() { record.calls.push('close'); end(); },
    };
  };
  const resolveSettings = async () => ({ effective: account.settings ?? {} });
  const getSessionMessages = async () => account.transcript ?? [saved('user', 'user-1', 'hi')];
  const forkSession = async (id: string, options: object) => {
    forks.push({ id, options });
    return { sessionId: `fork-of-${id}` };
  };
  const load: LoadClaudeSdk = async () => ({ query, resolveSettings, getSessionMessages, forkSession } as unknown as ClaudeSdk);
  return { load, queries, forks };
}

export const init = (sessionId = 'session-1') => ({ type: 'system', subtype: 'init', session_id: sessionId });
export const delta = (text: string, parent: string | null = null, type: 'text_delta' | 'thinking_delta' = 'text_delta') => ({
  type: 'stream_event', parent_tool_use_id: parent,
  event: { type: 'content_block_delta', delta: type === 'text_delta' ? { type, text } : { type, thinking: text } },
});
export const messageStart = (id: string) => ({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start', message: { id } } });
export const assistant = (id: string, text: string, extra: object = {}) => ({
  type: 'assistant', parent_tool_use_id: null, uuid: `uuid-${id}`, message: { id, content: [{ type: 'text', text }] }, ...extra,
});
export const result = (extra: object = {}) => ({
  type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: '', total_cost_usd: 0, ...extra,
});
export const toolUse = (id: string, name: string, input: object, parent: string | null = null) => ({
  type: 'assistant', parent_tool_use_id: parent, uuid: `uuid-${id}`, message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] },
});
export const toolResult = (id: string, content: unknown, extra: { is_error?: boolean; output?: object; parent?: string } = {}) => ({
  type: 'user', parent_tool_use_id: extra.parent ?? null, tool_use_result: extra.output,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: extra.is_error }] },
});

/** A message as the saved session holds it. */
export const saved = (type: 'user' | 'assistant', uuid: string, content: string | object[], parent: string | null = null) => ({
  type, uuid, session_id: 'saved', parent_tool_use_id: parent, parent_agent_id: null,
  message: { role: type, content: typeof content === 'string' && type === 'assistant' ? [{ type: 'text', text: content }] : content },
});
