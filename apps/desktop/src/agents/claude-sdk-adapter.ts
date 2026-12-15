import type { EffortLevel, ModelInfo, PermissionMode, Query, SDKControlInitializeResponse, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { randomUUID } from 'node:crypto';
import type { UUID } from 'node:crypto';
import { agentProviderNames, agentUsageSchema, YokaiError } from '@yokai/workbench-contract';
import type { AgentAttachment, AgentCommand, AgentModels, AgentModelSettings, AgentUsage } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import type { AgentThread, TurnContext } from './adapter';
import { agentCommands } from './agent-commands';
import { startAgentMcp } from './agent-mcp';
import type { ToolRegistry } from './agent-tools';
import { claudeEvents } from './claude-events';
import type { TurnOutcome } from './claude-events';
import { answered, claudeDefaultMode, claudeSelection, defaultEffort } from './claude-models';
import type { ClaudeChoice } from './claude-models';
import { claudePermissions } from './claude-permissions';
import { claudeOptions, loadClaudeSdk } from './claude-sdk';
import { claudePlan } from './claude-tools';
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

interface Connection {
  query: Query;
  prompts: ReturnType<typeof promptQueue>;
}

interface ActiveTurn {
  context: TurnContext;
  events: ReturnType<typeof claudeEvents>;
  /** Steers sent that no result has answered yet. */
  steers: Set<string>;
  /** Waits for the follow-up turn a late steer starts. */
  followUp?: NodeJS.Timeout;
  finish(outcome: TurnOutcome): void;
}

/** One `claude` process and one Claude session per Yokai thread. */
export function claudeAgent(executable: string, workspace: string, additionalDirectories: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry,
  initialSettings?: AgentModelSettings, ephemeral?: boolean, load: LoadClaudeSdk = loadClaudeSdk,
  promptMs: number = acpLimits.promptMs): AgentThread {
  let connection: Connection | undefined;
  let active: ActiveTurn | undefined;
  let sessionId: string | undefined;
  let closed = false;
  const lifetime = new AbortController();
  let mcp: Awaited<ReturnType<typeof startAgentMcp>>;
  const permissions = claudePermissions(() => active?.context);
  const plan = claudePlan();
  const work = claudeWork();
  const chosen: ClaudeChoice = { model: initialModel, effort: initialSettings?.effort, mode: initialSettings?.mode };
  let models: ModelInfo[] = [];
  let configuredMode = 'default';
  /** The mode the session is in, once it has said so. */
  let reportedMode: string | undefined;
  let commands: AgentCommand[] | undefined;
  let commandsChanged: ((commands: AgentCommand[]) => void) | undefined;
  let reportUsage: ((usage: AgentUsage) => void) | undefined;

  const selection = () => claudeSelection(models, chosen, configuredMode);

  function publishCommands(available: SDKControlInitializeResponse['commands']) {
    commands = agentCommands(available);
    commandsChanged?.(commands);
  }

  /** Rejects a choice the current model does not offer. */
  function check(choice: ClaudeChoice, contextLength?: string) {
    if (contextLength) throw new YokaiError('INVALID_INPUT', 'This context length is unavailable for the thread.');
    const offered = claudeSelection(models, { model: choice.model }, configuredMode);
    const unavailable = (what: string) => new YokaiError('INVALID_INPUT', `This ${what} is unavailable for the thread.`);
    if (choice.model && !offered.options.some(({ id }) => id === choice.model)) throw unavailable('model');
    if (choice.effort && !offered.effort?.options.some(({ id }) => id === choice.effort)) throw unavailable('effort');
    // The mode already in force stays valid. Any other has to be one Yokai offers, which bypass never is.
    if (choice.mode && choice.mode !== reportedMode && !offered.mode?.options.some(({ id }) => id === choice.mode)) throw unavailable('permission mode');
  }

  /** Ends the turn on its result, unless a steer arrived too late to join it and will be answered next. */
  function settle(turn: ActiveTurn, message: SDKMessage, outcome: TurnOutcome | undefined) {
    // Only the follow-up starting or a result ends the wait. Background work reports at any time.
    const started = (message.type === 'stream_event' || message.type === 'assistant') && !message.parent_tool_use_id;
    if (started || outcome) clearTimeout(turn.followUp);
    if (!outcome || message.type !== 'result') return;
    const consumed = message.user_message_uuids;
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
    reportedMode = mode;
    if (mode === (chosen.mode ?? configuredMode)) return;
    // Plan approval and the CLI itself change the mode.
    chosen.mode = mode;
    modelsChanged(selection());
  }

  async function usage(current: Connection, cost: number) {
    try {
      const { totalTokens, maxTokens } = await current.query.getContextUsage({ detail: 'summary' });
      const report = agentUsageSchema.safeParse({ used: totalTokens, size: maxTokens, cost: { amount: cost, currency: 'USD' } });
      if (report.success) reportUsage?.(report.data);
    } catch {
      // The meter keeps its last value.
    }
  }

  /** Yokai's extension tools, offered to Claude over loopback. */
  async function toolServer() {
    if (!tools) return;
    try {
      mcp ??= await startAgentMcp(tools, lifetime.signal);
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

  async function connect() {
    const sdk = await load();
    const server = ephemeral ? undefined : await toolServer();
    configuredMode = await claudeDefaultMode(sdk, workspace);
    if (closed) throw new YokaiError('CANCELLED', `${name} session closed.`);
    const prompts = promptQueue();
    const query = sdk.query({
      prompt: prompts,
      options: {
        ...claudeOptions({ executable, workspace, additionalDirectories }),
        ...permissions,
        ...server,
        ...(sessionId && { resume: sessionId }),
        // Unset leaves the person's settings in charge.
        ...(chosen.model && chosen.model !== 'default' && { model: chosen.model }),
        ...(chosen.effort && chosen.effort !== defaultEffort && { effort: chosen.effort as EffortLevel }),
        ...(chosen.mode && chosen.mode !== 'bypassPermissions' && { permissionMode: chosen.mode as PermissionMode }),
        // Titles and summaries read the thread's text only, and leave no session behind.
        ...(ephemeral && { tools: [], persistSession: false, strictMcpConfig: true }),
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
          if (message.type === 'result') void usage(opened, message.total_cost_usd);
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
      check(chosen);
      publishCommands(initial.commands);
      modelsChanged(selection());
    } catch (error) {
      disconnect(opened);
      if (error instanceof YokaiError) throw error;
      throw new YokaiError('INTERNAL', `${name} could not start. Check the CLI sign-in and retry.`);
    }
    return opened;
  }

  return {
    resumableSession: () => sessionId,
    watchWork(listener) { work.watch(listener); },
    async stopWork(workId) {
      const query = connection?.query;
      if (!query) throw new YokaiError('NOT_FOUND', 'This task is no longer available.');
      await work.stop(workId, (taskId) => answered(query.stopTask(taskId)));
    },
    watchUsage(listener) { reportUsage = listener; },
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
        model: modelId,
        // An effort chosen for another model is not carried over.
        effort: settings?.effort ?? (modelId === selection().current ? chosen.effort : undefined),
        mode: settings?.mode ?? chosen.mode,
      };
      check(next, settings?.contextLength);
      const { query } = connection;
      try {
        if (next.model !== selection().current) await answered(query.setModel(next.model === 'default' ? undefined : next.model));
        if (next.effort !== chosen.effort) {
          await answered(query.applyFlagSettings({ effortLevel: next.effort && next.effort !== defaultEffort ? next.effort as EffortLevel : null }));
        }
        if (next.mode && next.mode !== (chosen.mode ?? configuredMode)) await answered(query.setPermissionMode(next.mode as PermissionMode));
      } catch (error) {
        if (error instanceof YokaiError) throw error;
        throw new YokaiError('INTERNAL', `${name} could not change the model settings.`);
      }
      Object.assign(chosen, next);
      reportedMode = next.mode ?? reportedMode;
      modelsChanged(selection());
    },
    async run({ prompt, attachments }, context) {
      if (closed) throw new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`);
      const { signal } = context;
      signal.throwIfAborted();
      let deadline: NodeJS.Timeout | undefined;
      let grace: NodeJS.Timeout | undefined;
      let abort: (() => void) | undefined;
      let endTools: (() => void) | undefined;
      const steers = new Set<string>();
      let running: ActiveTurn | undefined;
      const userMessage = (text: ReturnType<typeof content>, uuid: UUID, priority?: 'next') =>
        ({ type: 'user' as const, uuid, parent_tool_use_id: null, ...(priority && { priority }), message: { role: 'user' as const, content: text } });
      try {
        const current = connection ?? await connect();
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
              if (!--waiting && active?.context === turn && !signal.aborted) deadline = setTimeout(expire, promptMs);
            }
          };
          const turn: TurnContext = {
            ...context,
            requestApproval: (...request) => wait(() => context.requestApproval(...request)),
            requestAnswers: context.requestAnswers && ((...request) => wait(() => context.requestAnswers!(...request))),
          };
          running = active = { context: turn, events: claudeEvents(turn, plan), steers, finish };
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
          deadline = setTimeout(expire, promptMs);
          current.prompts.push(userMessage(content(prompt, attachments), randomUUID()));
          context.enableSteering?.(async (text) => {
            if (active !== running || signal.aborted) throw new YokaiError('CANCELLED', 'This turn has ended.');
            const uuid = randomUUID();
            steers.add(uuid);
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
