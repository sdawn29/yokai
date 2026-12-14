import path from 'node:path';
import type { ChildProcessByStdio } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { agentActivityLimits, agentCommandLimits, agentCommandSchema, agentLimits, agentModelsSchema, agentProviderNames, agentUsageSchema, YokaiError } from '@yokai/workbench-contract';
import type { AgentAttachment, AgentCommand, AgentModels, AgentModelSettings, AgentUsage, ExternalAgentProvider } from '@yokai/workbench-contract';
import type { AvailableCommand, ClientConnection, ContentBlock, CreateElicitationRequest, CreateElicitationResponse, NewSessionRequest, RequestPermissionRequest, RequestPermissionResponse, SessionConfigOption, ToolCallUpdate } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { acpLimits } from '../config/constants';
import { toolPreview } from './adapter';
import { formContent, questionsFromForm } from './agent-questions';
import { approvalDetails } from './approval-details';
import type { AgentThread, TurnContext } from './adapter';
import { ContextWindowError, reportsContextOverflow } from './context-window';
import { startAgentMcp } from './agent-mcp';
import type { ToolRegistry } from './agent-tools';

type Acp = typeof import('@agentclientprotocol/sdk', { with: { "resolution-mode": "import" } });
type AgentProcess = ChildProcessByStdio<Writable, Readable, null>;

const selectChoices = agentModelsSchema.pick({ current: true, options: true });

function readSelect(config: SessionConfigOption | undefined) {
  if (config?.type !== 'select' || typeof config.id !== 'string' || !config.id.trim() || config.id.length > 256) return;
  const options = config.options.flatMap((item) => 'options' in item ? item.options : [item]);
  const choices = selectChoices.safeParse({
    current: config.currentValue,
    options: options.map(({ value, name }) => ({ id: value, name })),
  });
  const ids = new Set(options.map(({ value }) => value));
  if (choices.success && ids.size === options.length && ids.has(choices.data.current)) {
    return { id: config.id, choices: choices.data, entries: options };
  }
  return undefined;
}

/** Bypass is never offered. It shows only while the agent is already in it. */
function permissionModes(config: ReturnType<typeof readSelect>) {
  if (!config) return;
  const { current, options } = config.choices;
  return { ...config, choices: { current, options: options.filter(({ id }) => id !== 'bypassPermissions' || id === current) } };
}

export function modelConfiguration(configOptions: readonly SessionConfigOption[] = [], { modes = false } = {}) {
  const model = readSelect(configOptions.find((option) => option.type === 'select' && option.category === 'model'));
  if (!model) return;
  const effort = readSelect(configOptions.find((option) => option.type === 'select' &&
    (option.category === 'thought_level' || ['effort', 'reasoning', 'reasoning_effort', 'thinking_effort'].includes(option.id))));
  const contextLength = readSelect(configOptions.find((option) => option.type === 'select' &&
    (option.category == null || option.category === 'model_config') &&
    (/^(?:model[-_])?context(?:[-_](?:size|length|window(?:[-_](?:size|length))?))?$/.test(option.id) ||
      /^context (?:size|length|window(?: size| length)?)$/i.test(option.name.trim()))));
  const mode = modes ? permissionModes(readSelect(configOptions.find((option) => option.type === 'select' && option.category === 'mode'))) : undefined;
  return {
    model, effort, contextLength, mode,
    models: { ...model.choices, effort: effort?.choices, contextLength: contextLength?.choices, ...(mode && { mode: mode.choices }) },
  };
}

/** Agents describe commands freely, so anything that cannot be typed or shown is dropped. */
function agentCommands(available: readonly AvailableCommand[]) {
  const commands = new Map<string, AgentCommand>();
  for (const { name, description } of available) {
    // Some agents include the slash; the composer adds its own.
    const command = agentCommandSchema.safeParse({ name: name.replace(/^\/+/, ''), description: description.trim().slice(0, agentCommandLimits.description) });
    if (command.success) commands.set(command.data.name, command.data);
    if (commands.size === agentCommandLimits.commands) break;
  }
  return [...commands.values()];
}

export function terminateAcpProcess(process: AgentProcess) {
  if (process.exitCode !== null || process.signalCode !== null) return;
  const shutdown = new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(force);
      clearTimeout(deadline);
      process.removeListener('close', finish);
      resolve();
    };
    const force = setTimeout(() => process.kill('SIGKILL'), acpLimits.killGraceMs);
    const deadline = setTimeout(finish, acpLimits.killGraceMs * 2);
    process.once('close', finish);
  });
  process.kill();
  return shutdown;
}

async function permission(
  params: RequestPermissionRequest, active: TurnContext | undefined, sessionId: string | undefined, providerName: string,
): Promise<RequestPermissionResponse> {
  const cancelled = { outcome: { outcome: 'cancelled' } } as const;
  if (!active || active.signal.aborted || params.sessionId !== sessionId) return cancelled;

  const allow = params.options.filter(({ kind }) => kind === 'allow_once');
  const deny = params.options.find(({ kind }) => kind === 'reject_once');
  const reject = deny ? { outcome: { outcome: 'selected', optionId: deny.optionId } } as const : cancelled;
  const { title, rawInput, content } = params.toolCall;
  const hasDetails = rawInput != null || content?.some((item) => item.type === 'diff');
  const uniqueOptionIds = new Set(params.options.map(({ optionId }) => optionId)).size === params.options.length;
  if (!hasDetails || allow.length !== 1 || !deny || !uniqueOptionIds) return reject;

  const { details, kind } = approvalDetails(params.toolCall);
  if (details.length > agentLimits.agentApprovalDetails) {
    active.emitNotice?.(`${providerName} asked for “${title?.trim().slice(0, 200) || 'a tool call'}” (${Math.ceil(details.length / 1024)} KB). ` +
      `Yokai can show up to ${agentLimits.agentApprovalDetails / 1024} KB, so it denied the request. Nothing was run.`);
    return reject;
  }
  try {
    const choice = await active.requestApproval(title?.trim().slice(0, 256) || `${providerName} requests permission`, details, undefined, kind);
    if (active.signal.aborted) return cancelled;
    return choice === 'approved' ? { outcome: { outcome: 'selected', optionId: allow[0]!.optionId } } : reject;
  } catch {
    return active.signal.aborted ? cancelled : reject;
  }
}

function activityToolDetails({ rawInput, rawOutput, kind, locations, content }: ToolCallUpdate) {
  const input = rawInput && typeof rawInput === 'object' ? rawInput as Record<string, unknown> : {};
  const output = rawOutput && typeof rawOutput === 'object' ? rawOutput as Record<string, unknown> : {};
  const { files, toolDetails } = agentActivityLimits;
  const validPath = (path: unknown): path is string =>
    typeof path === 'string' && Boolean(path.trim()) && path.length <= toolDetails && !path.includes('\0');
  const fileChanges = content?.filter((item) => item.type === 'diff').filter(({ path }) => validPath(path)).slice(0, files)
    .map(({ path, oldText, newText }) => ({
      path,
      before: oldText?.slice(0, toolDetails) ?? null,
      after: newText.slice(0, toolDetails),
      truncated: Math.max(oldText?.length ?? 0, newText.length) > toolDetails ? true as const : undefined,
    }));
  const diffs = fileChanges && [...new Map(fileChanges.map((change) => [change.path, change])).values()];
  const reportedPaths = new Map<string, number | undefined>();
  for (const { path, line } of locations ?? []) {
    if (!validPath(path)) continue;
    const validLine = typeof line === 'number' && Number.isInteger(line) && line > 0 && line <= 0xffffffff;
    reportedPaths.set(path, reportedPaths.get(path) ?? (validLine ? line : undefined));
  }
  for (const path of [input.path, input.filePath, input.file_path]) {
    if (validPath(path) && !reportedPaths.has(path)) reportedPaths.set(path, undefined);
  }
  const paths = [...reportedPaths].slice(0, files).map(([path, line]) => ({ path, line }));
  const rawCommand = input.command ?? input.cmd ?? (kind === 'execute' ? rawInput : undefined);
  const command = typeof rawCommand === 'string' ? rawCommand
    : Array.isArray(rawCommand) && rawCommand.every((part) => typeof part === 'string')
      ? rawCommand.map((part: string) => JSON.stringify(part)).join(' ') : undefined;
  const streams = [output.stdout ?? output.output, output.stderr]
    .filter((stream): stream is string => typeof stream === 'string' && stream.length > 0);
  const terminalOutput = typeof rawOutput === 'string' ? rawOutput : streams.join('\n');
  return {
    paths: paths.length ? paths : undefined,
    diffs: diffs?.length ? diffs : undefined,
    command: command ? toolPreview(command) : undefined,
    terminalOutput: terminalOutput ? toolPreview(terminalOutput) : undefined,
  };
}

/** A chunk of command output in `_meta`, the form the Codex bridge uses for a client without terminals. */
function outputChunk(meta: Record<string, unknown> | null | undefined) {
  const chunk = meta?.terminal_output_delta ?? meta?.terminal_output;
  return chunk && typeof chunk === 'object' && 'data' in chunk && typeof chunk.data === 'string' ? chunk.data : undefined;
}

/** Keeps the end of long output, where a command reports how it went. */
function outputTail(text: string) {
  const limit = agentActivityLimits.toolDetails;
  return text.length > limit ? `…\n${text.slice(2 - limit)}` : text;
}

/**
 * The Codex bridge names every shell tool `exec_command` and titles reads and listings with a quoted absolute path.
 * A listing or search is not a file read, and unrelated ones must not group under that shared name.
 */
async function elicitation(
  params: CreateElicitationRequest,
  active: TurnContext | undefined,
  sessionId: string | undefined,
  providerName: string,
  signal?: AbortSignal,
): Promise<CreateElicitationResponse> {
  const cancelled = { action: 'cancel' } as const;
  if (!active?.requestAnswers || active.signal.aborted || !('sessionId' in params) || params.sessionId !== sessionId) return cancelled;
  const form = params.mode === 'form' ? questionsFromForm(params) : undefined;
  if (!form) {
    active.emitNotice?.(`${providerName} passed on a form with more than choices and text fields, or too much to show in full, ` +
      'so Yokai declined it.', 'Form declined: Yokai can’t show it');
    return { action: 'decline' };
  }
  try {
    const answers = await active.requestAnswers(form.questions, form.intro, signal);
    if (active.signal.aborted || answers === 'cancelled') return cancelled;
    return answers === 'skipped' ? { action: 'decline' } : { action: 'accept', content: formContent(form.questions, answers) };
  } catch {
    return cancelled;
  }
}

function toolIdentity({ title, name, kind }: ToolCallUpdate) {
  if (name !== 'exec_command') return { title, name, kind };
  const [, action, target] = title?.match(/^(Read file|List files in) '(.+)'$/s) ?? [];
  const listing = action === 'List files in' || title === 'List files';
  const named = !listing && (kind === 'read' || kind === 'execute');
  return {
    title: target ? `${listing ? 'List files in' : 'Read'} ${path.basename(target)}` : title,
    name: named ? name : undefined,
    kind: listing ? undefined : kind,
  };
}

/** One child and one remote session per Yokai thread. Context is lost if the child exits. */
export function acpThread({ provider, workspace, additionalDirectories = [], launch, modelsChanged = () => {}, initialModel, initialSettings, tools, promptMs = acpLimits.promptMs }: {
  provider: ExternalAgentProvider;
  workspace: string;
  additionalDirectories?: string[];
  launch: () => AgentProcess;
  modelsChanged?: (models?: AgentModels) => void;
  initialModel?: string;
  initialSettings?: AgentModelSettings;
  tools?: ToolRegistry;
  promptMs?: number;
}): AgentThread {
  const name = agentProviderNames[provider];
  const lifetime = new AbortController();
  let mcp: Awaited<ReturnType<typeof startAgentMcp>>;
  let acp: Acp | undefined;
  let connection: ClientConnection | undefined;
  let child: AgentProcess | undefined;
  let sessionId: string | undefined;
  let supportsResume = false;
  let takes: { image?: boolean; embeddedContext?: boolean } = {};

  function promptBlocks(prompt: string, attachments: AgentAttachment[] = []): ContentBlock[] {
    const blocks: ContentBlock[] = prompt ? [{ type: 'text', text: prompt }] : [];
    for (const file of attachments) {
      if (file.kind === 'image') {
        if (!takes.image) throw new YokaiError('FORBIDDEN', `${name} does not take images. Remove them and send again.`);
        blocks.push({ type: 'image', mimeType: file.mimeType, data: file.data });
      } else if (takes.embeddedContext) {
        blocks.push({ type: 'resource', resource: { uri: `attachment:///${encodeURIComponent(file.name)}`, mimeType: 'text/plain', text: file.text } });
      } else {
        blocks.push({ type: 'text', text: `Attached file ${file.name}:\n\n${file.text}` });
      }
    }
    return blocks;
  }
  let active: TurnContext | undefined;
  let contextOverflow = false;
  let closed = false;
  let shutdown: Promise<void> | undefined;
  let modelConfig: ReturnType<typeof modelConfiguration>;
  // A new session can advertise commands before its ID has been handed back, so keep them by session.
  let commandsChanged: ((commands: AgentCommand[]) => void) | undefined;
  let advertised: { sessionId: string; commands: AgentCommand[] } | undefined;

  let commandsArrived: (() => void) | undefined;
  let reportUsage: ((usage: AgentUsage) => void) | undefined;
  const streamedOutput = new Map<string, string>();

  function publishCommands() {
    if (advertised && advertised.sessionId === sessionId) commandsArrived?.();
    if (advertised && advertised.sessionId === sessionId) commandsChanged?.(advertised.commands);
  }

  function publishModels(configOptions: SessionConfigOption[] = []) {
    modelConfig = modelConfiguration(configOptions, { modes: provider === 'claude' });
    modelsChanged(modelConfig?.models);
  }

  async function setOption(kind: 'model' | keyof AgentModelSettings, value: string, label: string) {
    const config = modelConfig?.[kind];
    if (closed || !connection || !acp || !sessionId || !config?.choices.options.some(({ id }) => id === value)) {
      throw new YokaiError('INVALID_INPUT', `This ${label} is unavailable for the thread.`);
    }
    if (value === config.choices.current) return;
    const timeout = new YokaiError('TIMEOUT', `${name} did not respond to the ${label} change.`);
    const timer = setTimeout(() => { void close(timeout); }, acpLimits.setupMs);
    try {
      const result = await connection.agent.request(acp.methods.agent.session.setConfigOption, {
        sessionId, configId: config.id, value,
      });
      publishModels(result.configOptions);
      if (modelConfig?.[kind]?.choices.current !== value) {
        throw new YokaiError('INVALID_OUTPUT', `${name} did not confirm the selected ${label}.`);
      }
    } catch (error) {
      if (error instanceof YokaiError) throw error;
      throw new YokaiError('INTERNAL', `${name} could not change the ${label}.`);
    } finally {
      clearTimeout(timer);
    }
  }

  async function configureSettings(settings?: AgentModelSettings) {
    if (settings?.contextLength && !modelConfig?.contextLength?.choices.options.some(({ id }) => id === settings.contextLength)) {
      throw new YokaiError('INVALID_INPUT', 'This context length is unavailable for the thread.');
    }
    if (settings?.effort) await setOption('effort', settings.effort, 'effort');
    if (settings?.contextLength) await setOption('contextLength', settings.contextLength, 'context length');
    if (settings?.effort && modelConfig?.effort?.choices.current !== settings.effort) {
      throw new YokaiError('INVALID_OUTPUT', `${name} did not keep the selected effort after changing the context length.`);
    }
    if (settings?.mode) await setOption('mode', settings.mode, 'permission mode');
  }

  async function setModel(modelId: string, settings?: AgentModelSettings) {
    await setOption('model', modelId, 'model');
    await configureSettings(settings);
  }

  function close(reason = new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`)) {
    if (closed) return shutdown;
    closed = true;
    lifetime.abort();
    if (modelConfig) publishModels();
    connection?.close(reason);
    if (child) shutdown = terminateAcpProcess(child);
    return shutdown;
  }

  async function connect(resumeId?: string) {
    const sdk = await import('@agentclientprotocol/sdk');
    if (closed) throw new YokaiError('CANCELLED', `${name} session closed.`);
    const process = launch();
    child = process;
    process.on('error', () => close(new YokaiError('HOST_EXITED', `Could not launch ${name}.`)));
    process.once('exit', () => close());
    acp = sdk;
    connection = sdk.client({ name: 'yokai' })
      .onNotification(sdk.methods.client.session.update, ({ params }) => {
        const { update } = params;
        if (update.sessionUpdate === 'available_commands_update') {
          advertised = { sessionId: params.sessionId, commands: agentCommands(update.availableCommands) };
          publishCommands();
        }
        if (params.sessionId !== sessionId) return;
        if (update.sessionUpdate === 'usage_update') {
          const { used, size, cost } = update;
          const usage = agentUsageSchema.safeParse({ used, size, ...(cost && { cost: { amount: cost.amount, currency: cost.currency } }) });
          if (usage.success) reportUsage?.(usage.data);
        }
        if (active && provider === 'codex' && update.sessionUpdate === 'session_info_update') {
          const codex = update._meta?.codex;
          if (codex && typeof codex === 'object' && 'error' in codex) {
            const error = codex.error;
            if (reportsContextOverflow(error) || (error && typeof error === 'object' && 'message' in error &&
                (!('willRetry' in error) || error.willRetry !== true) && reportsContextOverflow(error.message))) contextOverflow = true;
          }
        }
        if (update.sessionUpdate === 'config_option_update') publishModels(update.configOptions);
        if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
          active?.emitText(update.content.text);
        }
        if (update.sessionUpdate === 'agent_thought_chunk' && update.content.type === 'text') {
          active?.emitThought?.(update.content.text);
        }
        if (update.sessionUpdate === 'plan') {
          active?.emitPlan?.(update.entries.slice(0, agentActivityLimits.planSteps).flatMap(({ content, status }) => {
            const label = content.trim().slice(0, agentActivityLimits.label);
            return label ? [{ content: label, status }] : [];
          }));
        }
        if (active?.emitTool && (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') &&
          update.kind !== 'think' && update.toolCallId.length && update.toolCallId.length <= agentActivityLimits.label) {
          const contentText = update.content?.flatMap((item) =>
            item.type === 'content' && item.content.type === 'text' ? [item.content.text] : []).join('\n');
          const output = update.rawOutput == null ? contentText : JSON.stringify(update.rawOutput, null, 2);
          const details = activityToolDetails(update);
          const identity = toolIdentity(update);
          const chunk = outputChunk(update._meta);
          const streamed = chunk === undefined ? undefined : outputTail((streamedOutput.get(update.toolCallId) ?? '') + chunk);
          if (streamed !== undefined) streamedOutput.set(update.toolCallId, streamed);
          if (update.status === 'completed' || update.status === 'failed') streamedOutput.delete(update.toolCallId);
          active.emitTool({
            id: update.toolCallId,
            title: identity.title?.trim().slice(0, agentActivityLimits.label) ||
              (update.sessionUpdate === 'tool_call' ? 'Tool call' : undefined),
            name: identity.name?.trim().slice(0, agentActivityLimits.label) || undefined,
            kind: identity.kind === 'read' || identity.kind === 'edit' || identity.kind === 'execute'
              ? identity.kind : details.diffs ? 'edit' : undefined,
            status: update.status ?? (update.sessionUpdate === 'tool_call' ? 'pending' : undefined),
            input: update.rawInput == null ? undefined : toolPreview(JSON.stringify(update.rawInput, null, 2)),
            output: output === undefined ? undefined : toolPreview(output),
            ...details,
            terminalOutput: streamed ?? details.terminalOutput ?? (contentText ? toolPreview(contentText) : undefined),
          });
        }
      })
      .onRequest(sdk.methods.client.session.requestPermission, ({ params }) => permission(params, active, sessionId, name))
      .onRequest(sdk.methods.client.elicitation.create, ({ params, signal }) => elicitation(params, active, sessionId, name, signal))
      // Node's stdout emits Buffers. Its Web Stream type also includes Node-only iterator members.
      .connect(sdk.ndJsonStream(Writable.toWeb(process.stdin), Readable.toWeb(process.stdout) as unknown as ReadableStream<Uint8Array>, {
        maxMessageBytes: acpLimits.maxMessageBytes,
      }));
    void connection.closed.then(() => close());
    const { agent } = connection;
    const initialized = await agent.request(sdk.methods.agent.initialize, {
      protocolVersion: sdk.PROTOCOL_VERSION,
      // Claude Code only asks questions of a client that says it can show forms.
      clientCapabilities: provider === 'cursor' ? { _meta: { parameterizedModelPicker: true } }
        : provider === 'claude' ? { elicitation: { form: {} } } : {},
      clientInfo: { name: 'yokai', title: 'Yokai', version: '0.1.0' },
    });
    if (initialized.protocolVersion !== sdk.PROTOCOL_VERSION) {
      throw new YokaiError('PROTOCOL', `${name} did not negotiate ACP v1.`);
    }
    if (additionalDirectories.length && !initialized.agentCapabilities?.sessionCapabilities?.additionalDirectories) {
      throw new YokaiError('FORBIDDEN', `${name} does not support every folder in this project. Update its ACP adapter or choose a single-folder project.`);
    }
    const canResume = Boolean(initialized.agentCapabilities?.sessionCapabilities?.resume);
    supportsResume = canResume || initialized.agentCapabilities?.loadSession === true;
    takes = initialized.agentCapabilities?.promptCapabilities ?? {};
    if (tools && initialized.agentCapabilities?.mcpCapabilities?.http === true) {
      try {
        mcp = await startAgentMcp(tools, lifetime.signal);
      } catch {
        lifetime.signal.throwIfAborted();
        throw new YokaiError('INTERNAL', 'Could not open the Yokai tool bridge.');
      }
    }
    lifetime.signal.throwIfAborted();
    const scope: NewSessionRequest = {
      cwd: workspace,
      mcpServers: mcp ? [mcp.configuration] : [],
      ...(additionalDirectories.length ? { additionalDirectories } : {}),
    };
    if (resumeId) {
      if (!supportsResume) throw new YokaiError('FORBIDDEN', `This ${name} bridge no longer advertises session resumption.`);
      const request = { ...scope, sessionId: resumeId };
      const resumed = canResume
        ? await agent.request(sdk.methods.agent.session.resume, request)
        : await agent.request(sdk.methods.agent.session.load, request);
      // Keep provider replay separate from the durable Yokai transcript.
      sessionId = resumeId;
      publishModels(resumed.configOptions ?? []);
      publishCommands();
      return;
    }
    const created = await agent.request(sdk.methods.agent.session.new, scope);
    if (!created.sessionId.trim() || created.sessionId.length > 256) {
      throw new YokaiError('PROTOCOL', `${name} returned an invalid session ID.`);
    }
    sessionId = created.sessionId;
    publishModels(created.configOptions ?? []);
    publishCommands();
    try {
      if (initialModel && (provider !== 'cursor' || modelConfig?.models.options.some(({ id }) => id === initialModel))) {
        await setOption('model', initialModel, 'model');
      }
      await configureSettings(initialSettings);
    } catch (error) {
      void close();
      throw error;
    }
  }

  return {
    setModel,
    watchCommands(listener) {
      commandsChanged = listener;
      publishCommands();
    },
    watchUsage(listener) { reportUsage = listener; },
    resumableSession: () => supportsResume ? sessionId : undefined,
    /** Opens a session only to hear which commands the agent offers. The caller closes the thread. */
    async discoverCommands() {
      const deadline = setTimeout(() => { void close(new YokaiError('TIMEOUT', `${name} did not list its commands in time.`)); }, acpLimits.setupMs);
      try {
        await connect();
      } catch (error) {
        if (error instanceof YokaiError) throw error;
        if (acp && error instanceof acp.RequestError && error.code === acp.RequestError.authRequired().code) {
          throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI to load its commands.`);
        }
        throw new YokaiError('INTERNAL', `Could not load ${name} commands. Check the CLI sign-in and retry.`);
      } finally {
        clearTimeout(deadline);
      }
      // An agent may send the list just after the session opens, or have no commands at all.
      if (advertised?.sessionId !== sessionId) {
        await new Promise<void>((resolve) => {
          const done = () => { clearTimeout(timer); lifetime.signal.removeEventListener('abort', done); resolve(); };
          const timer = setTimeout(done, acpLimits.commandsMs);
          lifetime.signal.addEventListener('abort', done, { once: true });
          commandsArrived = done;
        });
      }
      return advertised && advertised.sessionId === sessionId ? advertised.commands : [];
    },
    async resume(id) {
      const timeout = new YokaiError('TIMEOUT', `${name} did not resume the session in time.`);
      let expired = false;
      const timer = setTimeout(() => {
        expired = true;
        void close(timeout);
      }, acpLimits.setupMs);
      try {
        await connect(id);
      } catch (error) {
        await close();
        if (expired) throw timeout;
        if (error instanceof YokaiError) throw error;
        if (acp && error instanceof acp.RequestError && error.code === acp.RequestError.authRequired().code) {
          throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI before resuming.`);
        }
        throw new YokaiError('NOT_FOUND', `${name} could not resume this session. Check its setup and try again.`);
      } finally {
        clearTimeout(timer);
      }
    },
    async run({ prompt, attachments }, context) {
      if (closed) throw new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`);
      const { signal } = context;
      contextOverflow = false;
      let cancelTimer: ReturnType<typeof setTimeout> | undefined;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      let timeoutError: YokaiError | undefined;
      let endToolTurn: (() => void) | undefined;
      const expire = () => {
        timeoutError = new YokaiError('TIMEOUT', `${name} did not respond in time. Start a new thread.`);
        close(timeoutError);
      };
      // The deadline is for the agent. Time a person takes to answer an approval does not count against it.
      let waiting = 0;
      const wait = async <T>(ask: () => Promise<T>) => {
        waiting++;
        clearTimeout(deadline);
        try {
          return await ask();
        } finally {
          // An agent can ask again while a card is open; only the last answer restarts the deadline.
          if (!--waiting && active === turn && !signal.aborted) deadline = setTimeout(expire, promptMs);
        }
      };
      const turn: TurnContext = {
        ...context,
        requestApproval: (...request) => wait(() => context.requestApproval(...request)),
        requestAnswers: context.requestAnswers && ((...request) => wait(() => context.requestAnswers!(...request))),
      };
      active = turn;
      const cancel = () => {
        if (!acp || !connection || !sessionId) {
          close();
          return;
        }
        void connection.agent.notify(acp.methods.agent.session.cancel, { sessionId }).catch(() => close());
        cancelTimer = setTimeout(() => close(), acpLimits.cancelGraceMs);
      };
      signal.addEventListener('abort', cancel, { once: true });
      try {
        signal.throwIfAborted();
        if (!sessionId) {
          deadline = setTimeout(expire, acpLimits.setupMs);
          await connect();
          clearTimeout(deadline);
        }
        signal.throwIfAborted();
        if (!connection || !acp || !sessionId) throw new YokaiError('PROTOCOL', `${name} session setup is incomplete.`);
        deadline = setTimeout(expire, promptMs);
        endToolTurn = mcp?.beginTurn(turn);
        const result = await connection.agent.request(acp.methods.agent.session.prompt, {
          sessionId,
          prompt: promptBlocks(prompt, attachments),
        });
        if (result.stopReason === 'cancelled') throw new YokaiError('CANCELLED', `${name} cancelled the response.`);
        if (contextOverflow) throw new ContextWindowError();
        if (result.stopReason !== 'end_turn') throw new YokaiError('INTERNAL', `${name} ended the response: ` + result.stopReason + '.');
      } catch (error) {
        if (timeoutError) throw timeoutError;
        if (!sessionId) close();
        if (acp && error instanceof acp.RequestError && error.code === acp.RequestError.authRequired().code) {
          throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI before starting a new thread.`);
        }
        if (acp && error instanceof acp.RequestError && (reportsContextOverflow(error.message) ||
          reportsContextOverflow(error.data) || (error.data && typeof error.data === 'object' &&
            (('code' in error.data && reportsContextOverflow(error.data.code)) ||
              ('message' in error.data && reportsContextOverflow(error.data.message)))))) throw new ContextWindowError();
        if (error instanceof YokaiError) throw error;
        if (closed) throw new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`);
        throw new YokaiError('INTERNAL', `${name} could not finish the request. Check its setup and try again.`);
      } finally {
        clearTimeout(deadline);
        clearTimeout(cancelTimer);
        signal.removeEventListener('abort', cancel);
        endToolTurn?.();
        active = undefined;
      }
    },
    async close() { await close(); },
  };
}
