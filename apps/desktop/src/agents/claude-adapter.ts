import type { EffortLevel, ModelInfo, Options, PermissionMode, Query, SDKControlInitializeResponse, SDKMessage, SDKUserMessage, SessionMessage } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { yokaiContext } from './yokai-context';
import { randomUUID } from 'node:crypto';
import type { UUID } from 'node:crypto';
import { agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AccessLevel, AgentAttachment, AgentCommand, AgentModels, AgentModelSettings, AgentUsage, PlanLimits } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import type { AgentThread, TurnContext } from './adapter';
import { agentCommands } from './agent-commands';
import { startAgentMcp } from './agent-mcp';
import type { ToolRegistry } from './agent-tools';
import { claudeEvents } from './claude-events';
import type { TurnOutcome } from './claude-events';
import { answered, askedEffort, askedModel, claudePolicy, claudeSelection, runningPolicy } from './claude-models';
import type { ClaudeChoice, ClaudePolicy } from './claude-models';
import { claudePermissions } from './claude-permissions';
import { claudeOptions, loadClaudeSdk } from './claude-sdk';
import { claudePlan } from './claude-tools';
import { claudeContext, claudeLimitEvent, claudeLimits } from './claude-usage';
import { claudeWork } from './claude-work';
import type { LoadClaudeSdk } from './claude-sdk';

const name = agentProviderNames.claude;

/** The messages a query reads. It stays open so later turns reach the same process. */
function promptQueue() {
  const waiting: SDKUserMessage[] = [];
  let wake: (() => void) | undefined;
  let done = false;
  return {
    push(message: SDKUserMessage) { waiting.push(message); wake?.(); },
    end() { done = true; wake?.(); },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (waiting.length) yield waiting.shift()!;
        if (done) return;
        await new Promise<void>((resolve) => { wake = resolve; });
      }
    },
  };
}

function content(prompt: string, attachments: AgentAttachment[] = []) {
  const blocks = prompt ? [{ type: 'text' as const, text: prompt }] : [];
  return [...blocks, ...attachments.map((file) => file.kind === 'image'
    ? { type: 'image' as const, source: { type: 'base64' as const, media_type: file.mimeType, data: file.data } }
    : { type: 'text' as const, text: `Attached file ${file.name}:\n\n${file.text}` })];
}

/** A saved session as the person's turns: what they asked, what Claude wrote back, and where the reply ends. */
function savedExchanges(messages: SessionMessage[]) {
  const exchanges: { prompt: string; reply: string; last: string }[] = [];
  for (const entry of messages) {
    if (entry.parent_tool_use_id || entry.parent_agent_id) continue;
    const { content } = entry.message as { content?: string | { type: string; text?: string }[] };
    if (entry.type === 'user') {
      const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content ?? [];
      // Tool results answer Claude; only text is the person's.
      if (blocks.some((block) => block.type === 'tool_result')) continue;
      exchanges.push({ prompt: blocks.map((block) => block.type === 'text' ? block.text ?? '' : '').join(''), reply: '', last: '' });
    } else if (entry.type === 'assistant' && exchanges.length) {
      const current = exchanges.at(-1)!;
      current.last = entry.uuid;
      for (const block of Array.isArray(content) ? content : []) if (block.type === 'text') current.reply += block.text ?? '';
    }
  }
  return exchanges;
}

interface Connection {
  query: Query;
  prompts: ReturnType<typeof promptQueue>;
}

interface ActiveTurn {
  context: TurnContext;
  events: ReturnType<typeof claudeEvents>;
  /** Steers sent that no result has answered yet. */
  steers: Set<string>;
  /** The prompt and steers of this turn. A result for any other message is not its own. */
  own: Set<string>;
  /** Waits for the follow-up turn a late steer starts. */
  followUp?: NodeJS.Timeout;
  finish(outcome: TurnOutcome): void;
}

/**
 * A review reads someone else's code, so it gets the read tools and nothing of anyone's settings. Nothing is
 * allowed ahead: Claude reads inside the folder without asking, and `dontAsk` refuses everything else.
 */
const reviewOptions = {
  tools: ['Read', 'Grep', 'Glob'],
  disallowedTools: ['Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch'],
  settingSources: [],
  settings: { disableAllHooks: true, permissions: { blockReadsOutsideWorkingDirectories: true } },
} satisfies Partial<Options>;

/** One `claude` process and one Claude session per Yokai thread. */
export function claudeAgent(executable: string, workspace: string, additionalDirectories: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry,
  initialSettings?: AgentModelSettings, ephemeral?: boolean | 'review' | 'write', load: LoadClaudeSdk = loadClaudeSdk,
  promptMs: number = acpLimits.promptMs): AgentThread {
  const turnMs = ephemeral === 'review' ? acpLimits.reviewMs : promptMs;
  let connection: Connection | undefined;
  let active: ActiveTurn | undefined;
  let sessionId: string | undefined;
  let closed = false;
  const lifetime = new AbortController();
  let mcp: Awaited<ReturnType<typeof startAgentMcp>>;
  let toolsRefused = false;
  const permissions = claudePermissions(() => active?.context);
  const plan = claudePlan();
  const work = claudeWork();
  const chosen: ClaudeChoice = { model: askedModel(initialModel), effort: askedEffort(initialSettings?.effort), planMode: initialSettings?.planMode };
  let models: ModelInfo[] = [];
  let policy: ClaudePolicy = {};
  let access: AccessLevel = 'ask';
  /** The permission mode the session is in, as far as it has been told or has said. */
  let sessionMode: PermissionMode = 'default';
  let commands: AgentCommand[] | undefined;
  let commandsChanged: ((commands: AgentCommand[]) => void) | undefined;
  let reportUsage: ((usage: AgentUsage) => void) | undefined;
  let reportLimits: ((limits: PlanLimits) => void) | undefined;

  const selection = () => claudeSelection(models, chosen, policy);

  /** Yokai names the mode itself, so the person's `defaultMode` never decides. Only Auto and Plan differ from asking. */
  function wantedMode(choice: ClaudeChoice = chosen): PermissionMode {
    // A review has nobody to ask.
    if (ephemeral === 'review') return 'dontAsk';
    if (choice.planMode) return 'plan';
    return access === 'auto' && models.length && !claudeSelection(models, choice, policy).asksAt?.includes('auto') ? 'auto' : 'default';
  }

  async function applyMode(query: Query, mode = wantedMode()) {
    if (mode === sessionMode) return;
    await answered(query.setPermissionMode(mode));
    sessionMode = mode;
  }

  function publishCommands(available: SDKControlInitializeResponse['commands']) {
    commands = agentCommands(available);
    commandsChanged?.(commands);
  }

  /** Rejects a choice the current model does not offer. */
  function check(choice: ClaudeChoice, contextLength?: string) {
    if (contextLength) throw new YokaiError('INVALID_INPUT', 'This context length is unavailable for the thread.');
    const offered = claudeSelection(models, { model: choice.model }, policy);
    const unavailable = (what: string) => new YokaiError('INVALID_INPUT', `This ${what} is unavailable for the thread.`);
    if (choice.model && !offered.options.some(({ id }) => id === choice.model)) throw unavailable('model');
    if (choice.effort && !offered.effort?.options.some(({ id }) => id === choice.effort)) throw unavailable('effort');
  }

  /** Ends the turn on its result, unless a steer arrived too late to join it and will be answered next. */
  function settle(turn: ActiveTurn, message: SDKMessage, outcome: TurnOutcome | undefined) {
    // Only the follow-up starting or a result ends the wait. Background work reports at any time.
    const started = (message.type === 'stream_event' || message.type === 'assistant') && !message.parent_tool_use_id;
    if (started || outcome) clearTimeout(turn.followUp);
    if (!outcome || message.type !== 'result') return;
    const consumed = message.user_message_uuids ?? (message.user_message_uuid ? [message.user_message_uuid] : undefined);
    // Claude can answer on its own, or still be answering a steer from an earlier turn.
    if (consumed && !consumed.some((id) => turn.own.has(id))) return;
    for (const id of consumed ?? []) turn.steers.delete(id);
    const unanswered = consumed ? turn.steers.size > 0 : Boolean(message.queued_turn_count && turn.steers.size);
    if (outcome.error || !unanswered) turn.finish(outcome);
    else turn.followUp = setTimeout(() => turn.finish(outcome), acpLimits.commandsMs);
  }

  /** What Claude reports about the session itself, in or out of a turn. */
  function session(message: SDKMessage) {
    if (message.type !== 'system') return;
    if (message.subtype === 'init') sessionId = message.session_id;
    if (message.subtype === 'commands_changed') publishCommands(message.commands);
    const mode = message.subtype === 'init' || message.subtype === 'status' ? message.permissionMode : undefined;
    if (!mode) return;
    const planned = sessionMode === 'plan';
    sessionMode = mode;
    // Plan approval and Claude itself move in and out of planning.
    if (Boolean(chosen.planMode) !== (mode === 'plan')) {
      chosen.planMode = mode === 'plan';
      modelsChanged(selection());
    }
    // Leaving a plan goes back to the thread's level.
    const query = connection?.query;
    if (planned && mode !== 'plan' && query) void applyMode(query).catch(() => {});
  }

  async function usage(current: Connection, cost: number) {
    try {
      const report = claudeContext(await current.query.getContextUsage({ detail: 'summary' }), cost);
      if (report) reportUsage?.(report);
    } catch {
      // The meter keeps its last value.
    }
  }

  /** Asks no model. The call is marked experimental, so without it the limits come from what replies report. */
  async function limits(current: Connection) {
    if (!reportLimits) return;
    try {
      const report = claudeLimits(await current.query.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }));
      if (report && connection === current) reportLimits(report);
    } catch {
      // The last reading stands until its window resets.
    }
  }

  /** Yokai's own and MCP tools, offered to Claude over loopback. */
  async function toolServer() {
    if (!tools) return;
    try {
      mcp ??= await startAgentMcp(tools, lifetime.signal, name);
    } catch {
      lifetime.signal.throwIfAborted();
      throw new YokaiError('INTERNAL', 'Could not open the Yokai tool bridge.');
    }
    const server = mcp?.configuration;
    if (server?.type !== 'http') return;
    return {
      mcpServers: { yokai: { type: 'http' as const, url: server.url, headers: Object.fromEntries(server.headers.map(({ name, value }) => [name, value])) } },
      // The registry asks for approval on every call, so Claude must not ask a second time.
      allowedTools: ['mcp__yokai'],
    };
  }

  function disconnect(current: Connection) {
    if (connection !== current) return;
    connection = undefined;
    current.prompts.end();
    current.query.close();
    work.disconnect();
    if (models.length) modelsChanged();
  }

  async function connect(): Promise<Connection> {
    const sdk = await load();
    const server = ephemeral || toolsRefused ? undefined : await toolServer();
    policy = await claudePolicy(sdk, workspace);
    const options = await claudeOptions({ executable, workspace, additionalDirectories });
    if (closed) throw new YokaiError('CANCELLED', `${name} session closed.`);
    const prompts = promptQueue();
    const query = sdk.query({
      prompt: prompts,
      options: {
        ...options,
        ...(!ephemeral && { systemPrompt: { type: 'preset' as const, preset: 'claude_code' as const,
          append: yokaiContext({ agent: name, visuals: Boolean(server), browser: Boolean(server && tools?.browser?.()), devServer: Boolean(server && tools?.devServer?.()), threads: Boolean(server && tools?.threads?.()), folders: [workspace, ...additionalDirectories] }) } }),
        ...permissions,
        ...server,
        ...(sessionId && { resume: sessionId }),
        // Unset leaves the person's settings in charge.
        ...(chosen.model && { model: chosen.model }),
        ...(chosen.effort && { effort: chosen.effort as EffortLevel }),
        permissionMode: (sessionMode = wantedMode()),
        // Titles and summaries read the thread's text only, and leave no session behind.
        ...(ephemeral && { tools: [], persistSession: false, strictMcpConfig: true }),
        ...(ephemeral === 'review' && reviewOptions),
        // Text from a pull request meets no settings of the person's and no hooks.
        ...(ephemeral === 'write' && { settingSources: [], settings: { disableAllHooks: true } }),
      },
    });
    const opened: Connection = { query, prompts };
    connection = opened;
    void (async () => {
      try {
        for await (const message of query) {
          if (connection !== opened) return;
          session(message);
          work.message(message);
          if (message.type === 'result') {
            void usage(opened, message.total_cost_usd);
            void limits(opened);
          }
          const reported = message.type === 'rate_limit_event' && claudeLimitEvent(message.rate_limit_info);
          if (reported) reportLimits?.(reported);
          if (active) settle(active, message, active.events.message(message));
        }
      } catch {
        // The stream ending at all is the failure. Its error can hold private text.
      }
      // Only a process that ended on its own gets here still connected.
      if (connection !== opened) return;
      closed = true;
      disconnect(opened);
      active?.finish({ error: new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`) });
    })();
    try {
      const initial = await answered(query.initializationResult(), lifetime.signal);
      models = initial.models;
      // A model or effort saved earlier may no longer be offered. Start with the defaults rather than lock the thread.
      const offered = claudeSelection(models, {}, policy);
      const staleModel = Boolean(chosen.model && !offered.options.some(({ id }) => id === chosen.model));
      if (staleModel) chosen.model = undefined;
      const staleEffort = Boolean(chosen.effort &&
        !claudeSelection(models, { model: chosen.model }, policy).effort?.options.some(({ id }) => id === chosen.effort));
      if (staleEffort) chosen.effort = undefined;
      // The process started with what was asked for, so put it back on the defaults.
      if (staleModel) await answered(query.setModel(undefined), lifetime.signal);
      if (staleEffort) await answered(query.applyFlagSettings({ effortLevel: null }), lifetime.signal);
      check(chosen);
      policy = await runningPolicy(query, models, chosen, policy, lifetime.signal);
      publishCommands(initial.commands);
      modelsChanged(selection());
      void limits(opened);
    } catch (error) {
      disconnect(opened);
      // A Claude Code older than the SDK cannot be given a tool server. The thread works without one.
      if (server && !toolsRefused && error instanceof Error && error.message.includes('too old to read MCP servers')) {
        toolsRefused = true;
        return connect();
      }
      if (error instanceof YokaiError) throw error;
      throw new YokaiError('INTERNAL', `${name} could not start. Check the CLI sign-in and retry.`);
    }
    return opened;
  }

  return {
    resumableSession: () => sessionId,
    async resume(id) {
      if (connection || closed) throw new YokaiError('BUSY', `${name} is already connected.`);
      const sdk = await load();
      // Claude starts a fresh session when the saved one is gone, so look first.
      const saved = await sdk.getSessionMessages(id, { dir: workspace, limit: 1 }).catch(() => []);
      if (!saved.length) throw new YokaiError('NOT_FOUND', `${name} no longer has this conversation.`);
      sessionId = id;
      await connect();
    },
    async fork(id, lastTurnId) {
      if (connection || closed) throw new YokaiError('BUSY', `${name} is already connected.`);
      const sdk = await load();
      let copy: string;
      try {
        ({ sessionId: copy } = await sdk.forkSession(id, { upToMessageId: lastTurnId, dir: workspace }));
      } catch {
        throw new YokaiError('INTERNAL', `${name} could not fork this conversation.`);
      }
      sessionId = copy;
      await connect();
      return { sessionId: copy, models: selection() };
    },
    async recoverForkPoints(turns) {
      // Match saved text to what Yokai shows. Never infer a fork point by position alone.
      if (!sessionId || !turns.length || turns.some((turn) => turn.provider !== 'claude')) return {};
      const sdk = await load();
      const exchanges = savedExchanges(await sdk.getSessionMessages(sessionId, { dir: workspace }));
      if (exchanges.length !== turns.length) return {};
      return Object.fromEntries(turns.flatMap((turn, index) => {
        const { prompt, reply, last } = exchanges[index]!;
        const matches = turn.status === 'completed' && !turn.attachments && !turn.steers?.length && !turn.responseTruncated &&
          Boolean(turn.response) && turn.prompt === prompt && turn.response === reply;
        return matches ? [[turn.id, last]] : [];
      }));
    },
    watchWork(listener) { work.watch(listener); },
    async stopWork(workId) {
      const query = connection?.query;
      if (!query) throw new YokaiError('NOT_FOUND', 'This task is no longer available.');
      await work.stop(workId, (taskId) => answered(query.stopTask(taskId)));
    },
    watchUsage(listener) { reportUsage = listener; },
    watchLimits(listener) { reportLimits = listener; },
    watchCommands(listener) {
      commandsChanged = listener;
      if (commands) listener(commands);
    },
    /** Starts a session only to hear which commands Claude offers. The caller closes the thread. */
    async discoverCommands() {
      if (!connection) await connect();
      return commands ?? [];
    },
    async setModel(modelId, settings) {
      if (closed || !connection) throw new YokaiError('BUSY', `Send a message to reconnect ${name} before changing models.`);
      const next: ClaudeChoice = {
        model: askedModel(modelId),
        // An effort chosen for another model is not carried over.
        effort: askedEffort(settings?.effort) ?? (modelId === selection().current ? chosen.effort : undefined),
        planMode: settings?.planMode ?? chosen.planMode,
      };
      check(next, settings?.contextLength);
      const { query } = connection;
      try {
        if (modelId !== selection().current) await answered(query.setModel(next.model));
        if (next.effort !== chosen.effort) {
          await answered(query.applyFlagSettings({ effortLevel: next.effort ? next.effort as EffortLevel : null }));
        }
        await applyMode(query, wantedMode(next));
      } catch (error) {
        if (error instanceof YokaiError) throw error;
        throw new YokaiError('INTERNAL', `${name} could not change the model settings.`);
      }
      Object.assign(chosen, next);
      policy = await runningPolicy(query, models, chosen, policy);
      modelsChanged(selection());
    },
    async run({ prompt, attachments, access: level }, context) {
      if (closed) throw new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`);
      const { signal } = context;
      signal.throwIfAborted();
      let deadline: NodeJS.Timeout | undefined;
      let grace: NodeJS.Timeout | undefined;
      let abort: (() => void) | undefined;
      let endTools: (() => void) | undefined;
      const steers = new Set<string>();
      const own = new Set<string>();
      let running: ActiveTurn | undefined;
      const userMessage = (text: ReturnType<typeof content>, uuid: UUID, priority?: 'next') =>
        ({ type: 'user' as const, uuid, parent_tool_use_id: null, ...(priority && { priority }), message: { role: 'user' as const, content: text } });
      try {
        access = level ?? 'ask';
        const current = connection ?? await connect();
        signal.throwIfAborted();
        // The model list may only now say whether Auto exists, and the level may have changed since the last turn.
        await applyMode(current.query).catch(() => {
          throw new YokaiError('INTERNAL', `${name} could not set the access level. No prompt was sent.`);
        });
        signal.throwIfAborted();
        const outcome = await new Promise<TurnOutcome>((finish) => {
          const stop = (error: YokaiError) => {
            disconnect(current);
            finish({ error });
          };
          const expire = () => stop(new YokaiError('TIMEOUT', `${name} did not respond in time. Start a new thread.`));
          // A person answering a question or approval is outside the agent's response deadline.
          let waiting = 0;
          const wait = async <T>(ask: () => Promise<T>) => {
            waiting++;
            clearTimeout(deadline);
            try {
              return await ask();
            } finally {
              if (!--waiting && active?.context === turn && !signal.aborted) deadline = setTimeout(expire, turnMs);
            }
          };
          const turn: TurnContext = {
            ...context,
            requestApproval: (...request) => wait(() => context.requestApproval(...request)),
            requestAnswers: context.requestAnswers && ((...request) => wait(() => context.requestAnswers!(...request))),
          };
          running = active = { context: turn, events: claudeEvents(turn, plan), steers, own, finish };
          endTools = mcp?.beginTurn(turn);
          abort = () => {
            clearTimeout(deadline);
            const stopped = new YokaiError('CANCELLED', `${name} cancelled the response.`);
            // An interrupt leaves a queued steer to run afterwards, so end the process instead.
            if (steers.size) return stop(stopped);
            grace = setTimeout(() => stop(stopped), acpLimits.cancelGraceMs);
            void current.query.interrupt().catch(() => stop(stopped));
          };
          signal.addEventListener('abort', abort, { once: true });
          deadline = setTimeout(expire, turnMs);
          const promptId = randomUUID();
          own.add(promptId);
          current.prompts.push(userMessage(content(prompt, attachments), promptId));
          context.enableSteering?.(async (text) => {
            if (active !== running || signal.aborted) throw new YokaiError('CANCELLED', 'This turn has ended.');
            const uuid = randomUUID();
            steers.add(uuid);
            own.add(uuid);
            // `next` adds the message between tool calls; it does not interrupt.
            current.prompts.push(userMessage(content(text), uuid, 'next'));
          });
        });
        if (outcome.error) throw outcome.error;
      } finally {
        clearTimeout(deadline);
        clearTimeout(grace);
        clearTimeout(running?.followUp);
        if (abort) signal.removeEventListener('abort', abort);
        endTools?.();
        active = undefined;
      }
    },
    close() {
      closed = true;
      lifetime.abort();
      if (connection) disconnect(connection);
      active?.finish({ error: new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`) });
    },
  };
}
