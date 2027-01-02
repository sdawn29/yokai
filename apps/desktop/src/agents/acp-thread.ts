import { homedir } from 'node:os';
import { yokaiContext } from './yokai-context';
import path from 'node:path';
import type { ChildProcessByStdio } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { z } from 'zod';
import { agentActivityLimits, agentLimits, agentModelsSchema, agentProviderNames, agentUsageSchema, YokaiError } from '@yokai/workbench-contract';
import type { AccessLevel, AgentAttachment, AgentCommand, AgentModels, AgentModelSettings, AgentUsage } from '@yokai/workbench-contract';
import type { ClientCapabilities, ClientConnection, ContentBlock, NewSessionRequest, RequestPermissionRequest, RequestPermissionResponse, SessionConfigOption, ToolCallUpdate } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { acpLimits, cursorAcp, grokAcp } from '../config/constants';
import { outputPreview, toolPreview } from './adapter';
import { agentCommands } from './agent-commands';
import { cursorExtensions, withSubagentUpdates } from './cursor-requests';
import { approvalDetails } from './approval-details';
import { acpApprovalView } from './approval-view';
import type { AgentThread, TurnContext } from './adapter';
import { ContextWindowError, reportsContextOverflow } from './context-window';
import { outputTail } from './tool-output';
import { about, aboutPage, aboutPath, aboutTool, fields } from './tool-about';
import { startAgentMcp } from './agent-mcp';
import { namesOwnCall } from './own-calls';
import type { ToolRegistry } from './agent-tools';
import { GrokTurnDiff } from './grok-diff';
import { grokModelState, grokModeCommands, grokSessionModels } from './grok-models';
import { answerQuestions, askRequest, planRequest, reviewPlan } from './grok-requests';
import { GrokWork } from './grok-work';
import { CursorWork } from './cursor-work';
import { CursorTurnDiff } from './cursor-diff';
import { cursorToolView } from './cursor-tools';
import { agentEnvironment } from './executable';

type Acp = typeof import('@agentclientprotocol/sdk', { with: { "resolution-mode": "import" } });
type AgentProcess = ChildProcessByStdio<Writable, Readable, null>;

const selectChoices = agentModelsSchema.pick({ current: true, options: true });
/** Slash commands that change what runs without asking. The Access control owns that. */
const permissionCommands = { grok: grokModeCommands, cursor: cursorAcp.permissionCommands };
/** Grok Build counts cost in ticks, ten billion to the dollar. */
const ticksPerDollar = 1e10;
/** Grok Build’s JSON-RPC code for a rate or usage limit. */
const rateLimited = -32003;

const promptMeta = z.object({
  totalTokens: z.number().int().nonnegative(),
  usage: z.object({ costUsdTicks: z.number().nonnegative().optional().catch(undefined) }).optional().catch(undefined),
});
const rewindPoints = z.object({ rewind_points: z.array(z.object({ prompt_index: z.number().int().nonnegative() })) });
const forked = z.object({ newSessionId: z.string().min(1).max(256) });
const sessionNotification = z.object({ sessionId: z.string(), update: z.record(z.string(), z.unknown()) });
const interjected = z.object({ result: z.object({ status: z.literal('queued') }) });
const subagentCancelled = z.object({ result: z.object({ cancelled: z.literal(true) }) });
const taskKilled = z.object({ result: z.object({ outcome: z.enum(['killed', 'already_exited']) }) });

const effortIds = ['effort', 'reasoning', 'reasoning_effort', 'thinking_effort'];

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

export function modelConfiguration(configOptions: readonly SessionConfigOption[]) {
  const selector = configOptions.find((option) => option.type === 'select' && option.category === 'model');
  const model = readSelect(selector);
  if (!model) return;
  // Cursor files its Thinking on/off switch with effort, so an option named for effort comes first.
  const effort = readSelect(
    configOptions.find((option) => option.type === 'select' && effortIds.includes(option.id)) ??
    configOptions.find((option) => option.type === 'select' && option.category === 'thought_level'));
  const contextLength = readSelect(configOptions.find((option) => option.type === 'select' &&
    (option.category == null || option.category === 'model_config') &&
    (/^(?:model[-_])?context(?:[-_](?:size|length|window(?:[-_](?:size|length))?))?$/.test(option.id) ||
      /^context (?:size|length|window(?: size| length)?)$/i.test(option.name.trim()))));
  return {
    model, effort, contextLength,
    models: { ...model.choices, effort: effort?.choices, contextLength: contextLength?.choices },
  };
}

/** Cursor's Agent, Plan and Ask switch, when the session offers planning. */
export function cursorModeSelect(configOptions: readonly SessionConfigOption[]) {
  const mode = readSelect(configOptions.find((option) => option.type === 'select' && option.category === 'mode'));
  return mode?.choices.options.some(({ id }) => id === 'plan') ? mode : undefined;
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

/** The server and tool Cursor says a call is for. */
function mcpCall(input: unknown) {
  const { providerIdentifier, toolName } = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  return typeof providerIdentifier === 'string' && typeof toolName === 'string' ? `${providerIdentifier}: ${toolName}` : undefined;
}

async function permission(
  params: RequestPermissionRequest, active: TurnContext | undefined, sessionId: string | undefined, providerName: string, requestSignal?: AbortSignal,
  /** Cursor can describe a request with its title alone, such as the address it wants to fetch. */
  titleDescribes = false,
  /** The request comes from the session of a subagent of this thread. */
  fromSubagent = false,
): Promise<RequestPermissionResponse> {
  const cancelled = { outcome: { outcome: 'cancelled' } } as const;
  if (!active || active.signal.aborted || (!fromSubagent && params.sessionId !== sessionId)) return cancelled;

  const allow = params.options.filter(({ kind }) => kind === 'allow_once');
  const deny = params.options.find(({ kind }) => kind === 'reject_once');
  const reject = deny ? { outcome: { outcome: 'selected', optionId: deny.optionId } } as const : cancelled;
  const { title, rawInput, content, kind: toolKind, locations } = params.toolCall;
  const hasDetails = rawInput != null || content?.some((item) => item.type === 'diff') || (titleDescribes && Boolean(title?.trim()));
  const uniqueOptionIds = new Set(params.options.map(({ optionId }) => optionId)).size === params.options.length;
  if (!hasDetails || allow.length !== 1 || !deny || !uniqueOptionIds) return reject;

  // These tools ask for themselves where they need to, so their calls are not asked about twice.
  if (toolKind !== 'execute' && toolKind !== 'edit' && (active.browser || active.devServer || active.threads) && (namesOwnCall(params.toolCall) || namesOwnCall({ name: mcpCall(rawInput) }))) {
    return { outcome: { outcome: 'selected', optionId: allow[0]!.optionId } };
  }
  const { details, kind } = approvalDetails(params.toolCall);
  // An edit is judged by every path the request names. Without one it counts as anything else.
  const input = rawInput && typeof rawInput === 'object' ? rawInput as Record<string, unknown> : {};
  const files = toolKind !== 'edit' ? [] : [
    ...(locations ?? []).map(({ path }) => path),
    ...(content ?? []).flatMap((item) => item.type === 'diff' ? [item.path] : []),
    ...[input.file_path, input.path, input.target_file].filter((path): path is string => typeof path === 'string'),
  ];
  const subject = kind === 'plan' ? kind : files.length ? { edits: [...new Set(files)] } : undefined;
  const requester = params.toolCall._meta?.['x.ai/requestingSessionId'];
  const subagent = fromSubagent || (typeof requester === 'string' && requester !== sessionId);
  if (details.length > agentLimits.agentApprovalDetails && !active.approves?.(subject)) {
    active.emitNotice?.(`${providerName} asked for “${title?.trim().slice(0, 200) || 'a tool call'}” (${Math.ceil(details.length / 1024)} KB). ` +
      `Yokai can show up to ${agentLimits.agentApprovalDetails / 1024} KB, so it denied the request. Nothing was run.`);
    return reject;
  }
  try {
    const description = `${subagent ? 'Subagent · ' : ''}${title?.trim() || `${providerName} requests permission`}`;
    const view = acpApprovalView(params.toolCall);
    const choice = await active.requestApproval(description.slice(0, 256), details, requestSignal, subject,
      view && { ...view, requester: subagent ? 'Subagent' : undefined });
    if (active.signal.aborted || requestSignal?.aborted) return cancelled;
    if (typeof choice === 'object') active.followUp?.(choice.note);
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
    terminalOutput: terminalOutput ? outputPreview(terminalOutput) : undefined,
  };
}

/** A chunk of command output in `_meta` for clients without terminals. */
function outputChunk(meta: Record<string, unknown> | null | undefined) {
  const chunk = meta?.terminal_output_delta ?? meta?.terminal_output;
  return chunk && typeof chunk === 'object' && 'data' in chunk && typeof chunk.data === 'string' ? chunk.data : undefined;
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

/** What a call did, from the kind and arguments the agent sent, or from its title where that says more. */
function acpAbout({ title, kind, locations }: ToolCallUpdate, rawInput: unknown) {
  const input = fields(rawInput);
  const { providerIdentifier: server, toolName: tool } = input;
  if (typeof server === 'string' && typeof tool === 'string') return aboutTool(server, tool, input.args);
  const text = title?.replaceAll('`', '').trim() ?? '';
  const own = text.match(/^([\w-]+?)__([\w-]+)$/);
  if (own) return aboutTool(own[1], own[2]!, rawInput);
  const file = input.path ?? input.file_path ?? input.filePath ?? input.target_file ?? locations?.[0]?.path;
  const listed = text.match(/^List files in '?(.+?)'?$/s)?.[1] ?? text.match(/^List the (.+) directory's contents$/s)?.[1];
  if (listed) return aboutPath('list', typeof file === 'string' ? file : listed);
  const task = text.match(/^Task: (.+)$/s)?.[1];
  if (task) return about('agent', task);
  if (/^Web Search\b/i.test(text) || (kind === 'fetch' && !input.url && input.query)) return about('web', input.query ?? text.replace(/^Web Search:?\s*/i, ''));
  if (kind === 'fetch') return aboutPage(input.url ?? text.match(/https?:\/\/\S+/)?.[0]);
  if (kind === 'delete' || kind === 'move') return aboutPath(kind, file);
  const pattern = input.pattern ?? input.query ?? input.glob_pattern ?? input.globPattern;
  if (kind === 'search') return about(/^(Find|Glob)\b/i.test(text) || input.glob_pattern || input.globPattern ? 'find' : 'search', pattern, { place: file });
  return kind === 'execute' ? about('run', input.command, { purpose: input.description }) : undefined;
}

/** One child and one remote session per Yokai thread. Context is lost if the child exits. */
export function acpThread({ provider, workspace, additionalDirectories = [], launch, modelsChanged = () => {}, initialModel, initialSettings, tools, authMethods, promptMs = acpLimits.promptMs, review = false }: {
  provider: 'grok' | 'cursor';
  workspace: string;
  additionalDirectories?: string[];
  launch: (env: Record<string, string>) => AgentProcess;
  modelsChanged?: (models?: AgentModels) => void;
  initialModel?: string;
  initialSettings?: AgentModelSettings;
  tools?: ToolRegistry;
  /** Sign-ins to use without a person, best first. Omit for an agent that needs no `authenticate` call. */
  authMethods?: readonly string[];
  promptMs?: number;
  /** A review: its one long turn carries its prompt alone, which asks for a list and nothing else. */
  review?: boolean;
}): AgentThread {
  const name = agentProviderNames[provider];
  /** Grok Build and Cursor share the protocol, not their extensions. */
  const cursor = provider === 'cursor';
  const modeCommand = new RegExp(`^\\s*/(${permissionCommands[provider].join('|')})(\\s|$)`);
  let modeConfig: ReturnType<typeof cursorModeSelect>;
  /** What each Cursor tool call was given, since its permission request may leave that out. */
  const calls = new Map<string, Pick<ToolCallUpdate, 'title' | 'rawInput' | 'kind'>>();
  /** Cursor sends the text before and after a tool call as one run, so the break is put back. */
  let spoke = false;
  let broken = false;
  /** Cursor stays in Plan mode after a plan is approved, so the thread leaves it when the turn ends. */
  let approved = false;
  const lifetime = new AbortController();
  let mcp: Awaited<ReturnType<typeof startAgentMcp>>;
  let acp: Acp | undefined;
  let connection: ClientConnection | undefined;
  let child: AgentProcess | undefined;
  let sessionId: string | undefined;
  /** The session that has been told about Yokai. ACP has no place for instructions, so they lead its first prompt. */
  let briefed: string | undefined;
  let supportsResume = false;
  let planMode = Boolean(initialSettings?.planMode);
  /** Cursor's read-only question mode, which it keeps in the same setting as Plan. */
  let askMode = Boolean(initialSettings?.askMode);
  let access: AccessLevel = 'ask';
  /** Whether Grok Build's own classifier is on. */
  let autoOn = false;
  const work = new GrokWork();
  const subagents = new CursorWork();
  const contextSizes = new Map<string, number>();
  let spent: number | undefined;
  const turnMs = review ? acpLimits.reviewMs : promptMs;
  let turnDiff: GrokTurnDiff | CursorTurnDiff | undefined;
  let takes: { image?: boolean; embeddedContext?: boolean } = {};

  function brief(): ContentBlock {
    briefed = sessionId;
    return { type: 'text', text: yokaiContext({ agent: cursor ? 'Cursor' : 'Grok Build', visuals: Boolean(mcp), browser: Boolean(mcp && tools?.browser?.()), devServer: Boolean(mcp && tools?.devServer?.()), threads: Boolean(mcp && tools?.threads?.()),
      folders: [workspace, ...additionalDirectories] }) };
  }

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

  const sessionModels = (): AgentModels | undefined => {
    if (!modelConfig) return;
    if (!cursor) return grokSessionModels(modelConfig.models, planMode);
    // Cursor has no Auto level over ACP.
    return { ...modelConfig.models, asksAt: ['auto'], ...(modeConfig && { planMode }), ...(cursorMode('ask') && { askMode }) };
  };

  /** The ID of one of Cursor's session modes, if it offers it. */
  const cursorMode = (mode: 'agent' | 'plan' | 'ask') => modeConfig?.choices.options.find(({ id }) => id === mode)?.id;

  function readConfiguration(configOptions: SessionConfigOption[]) {
    modelConfig = modelConfiguration(configOptions);
    if (!cursor) return;
    modeConfig = cursorModeSelect(configOptions);
    if (modeConfig) {
      planMode = modeConfig.choices.current === 'plan';
      askMode = modeConfig.choices.current === 'ask';
    }
  }

  function publishModels(configOptions: SessionConfigOption[] = []) {
    readConfiguration(configOptions);
    modelsChanged(sessionModels());
  }

  /** Always-approve stays off at every level: at Full access Yokai answers. Auto is off while planning. */
  async function applyAccess(plans = planMode) {
    if (cursor || !connection || !sessionId) return;
    const auto = access === 'auto' && !plans;
    await connection.agent.notify('_x.ai/yolo_mode_changed', { yolo_mode: false, auto_mode: auto });
    autoOn = auto;
  }

  async function setCursorMode(mode: 'agent' | 'plan' | 'ask') {
    const unavailable = () => new YokaiError('INVALID_INPUT', `${mode === 'ask' ? 'Q&A' : 'Plan'} mode is unavailable for the thread.`);
    const value = cursorMode(mode);
    if (!connection || !acp || !sessionId || !modeConfig || !value) throw unavailable();
    const result = await connection.agent.request(acp.methods.agent.session.setConfigOption, { sessionId, configId: modeConfig.id, value });
    publishModels(result.configOptions);
    if (modeConfig?.choices.current !== value) throw new YokaiError('INVALID_OUTPUT', `${name} did not confirm the mode change.`);
  }

  /** Plan is a session mode in Grok Build, and a setting of the session in Cursor. */
  async function setPlan(next: boolean) {
    if (cursor) return setCursorMode(next ? 'plan' : 'agent');
    if (!connection || !acp || !sessionId) throw new YokaiError('INVALID_INPUT', 'Plan mode is unavailable for the thread.');
    await connection.agent.request(acp.methods.agent.session.setMode, { sessionId, modeId: next ? 'plan' : 'default' });
    await applyAccess(next);
    planMode = next;
    modelsChanged(sessionModels());
  }

  async function changeMode(change: () => Promise<void>) {
    const timer = setTimeout(() => { void close(new YokaiError('TIMEOUT', `${name} did not respond to the mode change.`)); }, acpLimits.setupMs);
    try {
      await change();
    } catch (error) {
      if (error instanceof YokaiError) throw error;
      throw new YokaiError('INTERNAL', `${name} could not change its mode.`);
    } finally {
      clearTimeout(timer);
    }
  }

  /** The mode the chosen settings ask for, where that differs from the mode the session is in. */
  async function applyMode(settings?: AgentModelSettings) {
    if (!cursor) {
      const next = settings?.planMode;
      if (next !== undefined && next !== planMode) await changeMode(() => setPlan(next));
      return;
    }
    const next = settings?.askMode ? 'ask' : settings?.planMode ? 'plan'
      : (settings?.askMode === false && askMode) || (settings?.planMode === false && planMode) ? 'agent' : undefined;
    if (next && next !== (askMode ? 'ask' : planMode ? 'plan' : 'agent')) await changeMode(() => setCursorMode(next));
  }

  async function setOption(kind: 'model' | 'effort' | 'contextLength', value: string, label: string) {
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

  function reportTurnUsage(meta: unknown) {
    const report = promptMeta.safeParse(meta).data;
    const size = contextSizes.get(modelConfig?.model.choices.current ?? '');
    if (!report || !size) return;
    const ticks = report.usage?.costUsdTicks;
    if (ticks !== undefined) spent = (spent ?? 0) + ticks / ticksPerDollar;
    const usage = agentUsageSchema.safeParse({ used: report.totalTokens, size, ...(spent !== undefined && { cost: { amount: spent, currency: 'USD' } }) });
    if (usage.success) reportUsage?.(usage.data);
  }

  /** A fork names the last prompt it keeps, so note which one this turn was. Without it the reply cannot be forked. */
  async function recordForkPoint(live: string, turn: TurnContext, signal: AbortSignal) {
    if (!connection || !turn.recordTurnId) return;
    const reply = await connection.agent.request('_x.ai/rewind/points', { sessionId: live },
      { cancellationSignal: AbortSignal.any([signal, AbortSignal.timeout(acpLimits.commandsMs)]), stopWaitingOnCancel: true }).catch(() => undefined);
    const points = rewindPoints.safeParse(reply).data?.rewind_points;
    if (points?.length) turn.recordTurnId(String(Math.max(...points.map((point) => point.prompt_index))));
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
  }

  async function setModel(modelId: string, settings?: AgentModelSettings) {
    await setOption('model', modelId, 'model');
    await configureSettings(settings);
    await applyMode(settings);
  }

  function close(reason = new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`)) {
    if (closed) return shutdown;
    closed = true;
    lifetime.abort();
    work.disconnect();
    subagents.disconnect();
    if (modelConfig) publishModels();
    connection?.close(reason);
    if (child) shutdown = terminateAcpProcess(child);
    return shutdown;
  }

  async function connect(resumeId?: string, fork?: { sessionId: string; promptIndex: number }) {
    const sdk = await import('@agentclientprotocol/sdk');
    const env = await agentEnvironment();
    if (closed) throw new YokaiError('CANCELLED', `${name} session closed.`);
    const process = launch(env);
    child = process;
    process.on('error', () => close(new YokaiError('HOST_EXITED', `Could not launch ${name}.`)));
    process.once('exit', () => close());
    acp = sdk;
    const stream = sdk.ndJsonStream(Writable.toWeb(process.stdin), Readable.toWeb(process.stdout) as unknown as ReadableStream<Uint8Array>, {
      maxMessageBytes: acpLimits.maxMessageBytes,
    });
    const client = sdk.client({ name: 'yokai' })
      .onNotification(sdk.methods.client.session.update, ({ params }) => {
        const { update } = params;
        if (update.sessionUpdate === 'available_commands_update') {
          const hidden: readonly string[] = permissionCommands[provider];
          const commands = update.availableCommands.filter((command) => !hidden.includes(command.name.replace(/^\/+/, '')));
          advertised = { sessionId: params.sessionId, commands: agentCommands(commands) };
          publishCommands();
        }
        const remember = () => {
          if (update.sessionUpdate !== 'tool_call' && update.sessionUpdate !== 'tool_call_update') return;
          const known = calls.get(update.toolCallId);
          calls.set(update.toolCallId, { title: update.title ?? known?.title, rawInput: update.rawInput ?? known?.rawInput, kind: update.kind ?? known?.kind });
        };
        const changes = () => {
          if ((update.sessionUpdate !== 'tool_call' && update.sessionUpdate !== 'tool_call_update') ||
            update.status !== 'completed' || !update.content) return;
          const diff = turnDiff?.add(update.toolCallId, update.content, calls.get(update.toolCallId)?.kind === 'delete');
          if (diff !== undefined) active?.emitTurnDiff?.(diff);
        };
        if (params.sessionId !== sessionId) {
          // A subagent's own session. Its files count towards the reply, and its words stay with it.
          if (cursor && subagents.running(params.sessionId)) {
            remember();
            subagents.observe(params.sessionId, update);
            changes();
          }
          return;
        }
        if (cursor && update.sessionUpdate === 'tool_call') broken = spoke;
        if (cursor && update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text' && active) {
          if (broken) active.emitText('\n\n');
          broken = false;
          spoke = true;
        }
        if (cursor) remember();
        if (update.sessionUpdate === 'current_mode_update') {
          // Approving a plan leaves plan mode, and Grok Build can enter it itself.
          const next = update.currentModeId === 'plan';
          const asking = cursor && update.currentModeId === 'ask';
          if (next !== planMode || asking !== askMode) {
            planMode = next;
            askMode = asking;
            modelsChanged(sessionModels());
            // The thread's level comes back when a plan ends.
            void applyAccess().catch(() => {});
          }
        }
        if (update.sessionUpdate === 'usage_update') {
          const { used, size, cost } = update;
          const usage = agentUsageSchema.safeParse({ used, size, ...(cost && { cost: { amount: cost.amount, currency: cost.currency } }) });
          if (usage.success) reportUsage?.(usage.data);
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
        changes();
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
            input: update.rawInput == null ? undefined : outputPreview(JSON.stringify(update.rawInput, null, 2)),
            output: output === undefined ? undefined : outputPreview(output),
            ...details,
            about: acpAbout({ ...update, ...calls.get(update.toolCallId) }, calls.get(update.toolCallId)?.rawInput),
            terminalOutput: streamed ?? details.terminalOutput ?? (contentText ? outputPreview(contentText) : undefined),
            ...(cursor && cursorToolView(update, update.rawInput ?? calls.get(update.toolCallId)?.rawInput, details)),
          });
        }
      })
      .onRequest(sdk.methods.client.session.requestPermission, ({ params, signal }) => {
        if (!cursor) return permission(params, active, sessionId, name, signal);
        const child = subagents.running(params.sessionId);
        const known = calls.get(params.toolCall.toolCallId);
        const given = [params.toolCall.rawInput, known?.rawInput].find((input) =>
          input != null && (typeof input !== 'object' || Object.keys(input).length > 0));
        // Cursor asks about a delete as an edit. It keeps its own kind, so Accept edits still asks.
        const kind = known?.kind === 'delete' ? known.kind : params.toolCall.kind ?? known?.kind;
        const toolCall = { ...params.toolCall, rawInput: given, kind };
        return permission({ ...params, toolCall }, active, sessionId, name, signal, true, child);
      })
      .onRequest('_x.ai/ask_user_question', askRequest, ({ params, signal }) => {
        return active && params.sessionId === sessionId ? answerQuestions(params, active, signal) : { outcome: 'cancelled' };
      })
      .onRequest('_x.ai/exit_plan_mode', planRequest, ({ params, signal }) => {
        return active && params.sessionId === sessionId ? reviewPlan(params, active, signal) : { outcome: 'cancelled' };
      })
      .onNotification('_x.ai/session_notification', sessionNotification, ({ params }) => {
        if (params.sessionId === sessionId) work.apply(params.update);
      })
      .onNotification('_x.ai/task_backgrounded', sessionNotification, ({ params }) => {
        if (params.sessionId === sessionId) work.apply(params.update);
      })
      .onNotification('_x.ai/task_completed', sessionNotification, ({ params }) => {
        if (params.sessionId === sessionId) work.apply(params.update);
      });
    connection = cursor
      ? cursorExtensions(client, () => active, {
        planApproved: () => { approved = true; },
        subagent: (event) => {
          if (event.sessionId !== sessionId && !subagents.running(event.sessionId)) return;
          subagents.apply(event, (toolCallId) => calls.get(toolCallId)?.rawInput);
        },
      }).connect(withSubagentUpdates(stream))
      : client.connect(stream);
    void connection.closed.then(() => close());
    const { agent } = connection;
    const clientCapabilities: ClientCapabilities = cursor ? cursorAcp.clientCapabilities : {};
    const initialized = await agent.request(sdk.methods.agent.initialize, {
      protocolVersion: sdk.PROTOCOL_VERSION,
      clientCapabilities,
      clientInfo: { name: 'yokai', title: 'Yokai', version: '0.1.0' },
    });
    if (initialized.protocolVersion !== sdk.PROTOCOL_VERSION) {
      throw new YokaiError('PROTOCOL', `${name} did not negotiate ACP v1.`);
    }
    for (const [modelId, { contextTokens }] of grokModelState(initialized._meta?.modelState).models) {
      if (contextTokens) contextSizes.set(modelId, contextTokens);
    }
    if (authMethods && initialized.authMethods?.length) {
      const methodId = authMethods.find((id) => initialized.authMethods?.some((method) => method.id === id));
      if (!methodId) throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI before starting a new thread.`);
      await agent.request(sdk.methods.agent.authenticate, { methodId, _meta: { headless: true } });
    }
    const canResume = Boolean(initialized.agentCapabilities?.sessionCapabilities?.resume);
    supportsResume = canResume || initialized.agentCapabilities?.loadSession === true;
    takes = initialized.agentCapabilities?.promptCapabilities ?? {};
    if (tools && initialized.agentCapabilities?.mcpCapabilities?.http === true) {
      try {
        mcp = await startAgentMcp(tools, lifetime.signal, name);
      } catch {
        lifetime.signal.throwIfAborted();
        throw new YokaiError('INTERNAL', 'Could not open the Yokai tool bridge.');
      }
    }
    lifetime.signal.throwIfAborted();
    // Both get the other folders as launch flags. Grok Build is also told about them or it will not look there.
    const rules = !cursor && additionalDirectories.length
      ? `This project also has these source folders, which you may read and edit like the working directory: ${additionalDirectories.map((folder) => JSON.stringify(folder)).join(', ')}`
      : undefined;
    const scope: NewSessionRequest = {
      cwd: workspace,
      mcpServers: mcp ? [mcp.configuration] : [],
      // Named either way, so the person's own always-approve setting does not decide for this thread.
      ...(!cursor && { _meta: { yoloMode: false, autoMode: (autoOn = access === 'auto' && !planMode), ...(rules && { rules }) } }),
    };
    const wantsPlan = planMode;
    const wantsMode = askMode ? 'ask' : planMode ? 'plan' : 'agent';
    if (fork) {
      const copy = await agent.request('_x.ai/session/fork', {
        sourceSessionId: fork.sessionId, sourceCwd: workspace, newCwd: workspace, targetPromptIndex: fork.promptIndex,
      });
      resumeId = forked.parse(copy).newSessionId;
    }
    if (resumeId) {
      if (!supportsResume) throw new YokaiError('FORBIDDEN', `This ${name} bridge no longer advertises session resumption.`);
      const request = { ...scope, sessionId: resumeId };
      const resumed = canResume
        ? await agent.request(sdk.methods.agent.session.resume, request)
        : await agent.request(sdk.methods.agent.session.load, request);
      // Keep provider replay separate from the durable Yokai transcript.
      sessionId = resumeId;
      readConfiguration(resumed.configOptions ?? []);
      // A session saved while planning would otherwise stay there, unseen.
      if (!cursor) await setPlan(wantsPlan);
      else if (modeConfig && modeConfig.choices.current !== wantsMode) await setCursorMode(wantsMode);
      // Without this a reconnected thread offers only the model it was saved with.
      modelsChanged(sessionModels());
      publishCommands();
      return;
    }
    const created = await agent.request(sdk.methods.agent.session.new, scope);
    if (!created.sessionId.trim() || created.sessionId.length > 256) {
      throw new YokaiError('PROTOCOL', `${name} returned an invalid session ID.`);
    }
    sessionId = created.sessionId;
    publishCommands();
    try {
      publishModels(created.configOptions ?? []);
      if (initialModel) {
        await setOption('model', initialModel, 'model');
      }
      await configureSettings(initialSettings);
      if (cursor) {
        if (wantsMode !== 'agent' && modeConfig?.choices.current !== wantsMode) await setCursorMode(wantsMode);
      } else if (wantsPlan) await setPlan(true);
    } catch (error) {
      void close();
      throw error;
    }
  }

  async function open(resumeId?: string, fork?: { sessionId: string; promptIndex: number }) {
    const timeout = new YokaiError('TIMEOUT', `${name} did not resume the session in time.`);
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      void close(timeout);
    }, acpLimits.setupMs);
    try {
      await connect(resumeId, fork);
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
  }

  const grokThread = (): Pick<AgentThread, 'watchWork' | 'stopWork' | 'fork'> => ({
    watchWork(listener) { work.watch(listener); },
    async stopWork(workId) {
      await work.stop(workId, async (kind, remote) => {
        if (!connection) return false;
        const signal = AbortSignal.timeout(acpLimits.setupMs);
        if (kind === 'subagent') {
          const reply = await connection.agent.request('_x.ai/subagent/cancel', { subagentId: remote }, { cancellationSignal: signal, stopWaitingOnCancel: true });
          return subagentCancelled.safeParse(reply).success;
        }
        const reply = await connection.agent.request('_x.ai/task/kill', { sessionId, taskId: remote }, { cancellationSignal: signal, stopWaitingOnCancel: true });
        return taskKilled.safeParse(reply).success;
      });
    },
    async fork(sourceId, lastTurnId) {
      const promptIndex = Number(lastTurnId);
      if (!/^\d+$/.test(lastTurnId) || !Number.isSafeInteger(promptIndex)) throw new YokaiError('NOT_FOUND', `${name} could not find that reply.`);
      await open(undefined, { sessionId: sourceId, promptIndex });
      const models = sessionModels();
      if (!sessionId || !models) throw new YokaiError('PROTOCOL', `${name} did not report a model for the forked thread.`);
      return { sessionId, models };
    },
  });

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
    resume: (id) => open(id),
    // Cursor has no way over ACP to fork a session or to stop one task of it.
    ...(cursor ? { watchWork(listener: Parameters<CursorWork['watch']>[0]) { subagents.watch(listener); } } : grokThread()),
    async run({ prompt, attachments, access: level }, context) {
      if (closed) throw new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`);
      const { signal } = context;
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
          if (!--waiting && active === turn && !signal.aborted) deadline = setTimeout(expire, turnMs);
        }
      };
      const turn: TurnContext = {
        ...context,
        requestApproval: (...request) => wait(() => context.requestApproval(...request)),
        requestAnswers: context.requestAnswers && ((...request) => wait(() => context.requestAnswers!(...request))),
      };
      active = turn;
      turnDiff = cursor ? new CursorTurnDiff(workspace, process.env[cursorAcp.configEnv] || path.join(homedir(), '.cursor'))
        : new GrokTurnDiff(workspace, process.env[grokAcp.homeEnv] || path.join(homedir(), '.grok'));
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
        if (modeCommand.test(prompt)) throw new YokaiError('INVALID_INPUT', `Use the Access control to change what ${name} may do without asking.`);
        access = level ?? 'ask';
        spoke = broken = approved = false;
        if (!sessionId) {
          deadline = setTimeout(expire, acpLimits.setupMs);
          await connect();
          clearTimeout(deadline);
        }
        signal.throwIfAborted();
        if (!connection || !acp || !sessionId) throw new YokaiError('PROTOCOL', `${name} session setup is incomplete.`);
        if (autoOn !== (access === 'auto' && !planMode)) await applyAccess();
        deadline = setTimeout(expire, turnMs);
        endToolTurn = mcp?.beginTurn(turn);
        const pending = connection.agent.request(acp.methods.agent.session.prompt, {
          sessionId,
          // A leading slash is a command, which has to come first.
          prompt: [...(review || briefed === sessionId || prompt.startsWith('/') ? [] : [brief()]), ...promptBlocks(prompt, attachments)],
        });
        const live = sessionId;
        // A second prompt would cancel Cursor's turn, so it cannot be steered.
        if (!cursor) context.enableSteering?.(async (text) => {
          const reply = await connection!.agent.request('_x.ai/interject', { sessionId: live, text }, { cancellationSignal: signal, stopWaitingOnCancel: true })
            .catch(() => undefined);
          if (!interjected.safeParse(reply).success) throw new YokaiError('INTERNAL', `${name} did not take the instruction.`);
        });
        const result = await pending;
        reportTurnUsage(result._meta);
        if (!cursor) await recordForkPoint(live, turn, signal);
        if (result.stopReason === 'cancelled') throw new YokaiError('CANCELLED', `${name} cancelled the response.`);
        if (result.stopReason !== 'end_turn') throw new YokaiError('INTERNAL', `${name} ended the response: ` + result.stopReason + '.');
        // The reply stands even if the switch fails. The Plan chip then stays, to turn off by hand.
        if (approved && planMode) await setPlan(false).catch(() => {});
      } catch (error) {
        if (timeoutError) throw timeoutError;
        if (!sessionId) close();
        if (!cursor && acp && error instanceof acp.RequestError && error.code === rateLimited) {
          // A short limit and a used-up allowance share a code. Only the text tells them apart.
          throw new YokaiError('BUSY', JSON.stringify(error.data)?.includes('usage-exhausted')
            ? `You’ve used up your ${name} usage for this model for now. It resets over time, or you can change your plan with xAI.`
            : `${name} is rate limited. Wait a moment and send again.`);
        }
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
        calls.clear();
        active = undefined;
      }
    },
    async close() { await close(); },
  };
}
