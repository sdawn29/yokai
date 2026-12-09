import type { ChildProcessByStdio } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { agentLimits, agentModelsSchema, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AgentModels, ExternalAgentProvider } from '@yokai/workbench-contract';
import type { ClientConnection, NewSessionRequest, RequestPermissionRequest, RequestPermissionResponse, SessionConfigOption } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { acpLimits } from '../config/constants';
import type { AgentThread, TurnContext } from './adapter';
import { startAgentMcp } from './agent-mcp';
import type { ToolRegistry } from './agent-tools';

type Acp = typeof import('@agentclientprotocol/sdk', { with: { "resolution-mode": "import" } });
type AgentProcess = ChildProcessByStdio<Writable, Readable, null>;

export function modelConfiguration(configOptions: readonly SessionConfigOption[] = []) {
  const config = configOptions.find((item) => item.category === 'model' && item.type === 'select');
  const options = config?.type === 'select' ? config.options.flatMap((item) => 'options' in item ? item.options : [item]) : [];
  const models = agentModelsSchema.safeParse({
    current: config?.type === 'select' ? config.currentValue : undefined,
    options: options.map(({ value, name }) => ({ id: value, name })),
  });
  const ids = new Set(options.map(({ value }) => value));
  return config && models.success && ids.size === options.length && ids.has(models.data.current)
    ? { id: config.id, models: models.data } : undefined;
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
  const { title, name, kind, rawInput, content, locations } = params.toolCall;
  const hasDetails = rawInput != null || content?.some((item) => item.type === 'diff');
  const uniqueOptionIds = new Set(params.options.map(({ optionId }) => optionId)).size === params.options.length;
  if (!hasDetails || allow.length !== 1 || !deny || !uniqueOptionIds) return reject;

  const details = JSON.stringify({ title, name, kind, input: rawInput, locations, content }, null, 2);
  if (details.length > agentLimits.approvalDetails) return reject;
  try {
    const choice = await active.requestApproval(title?.trim().slice(0, 256) || `${providerName} requests permission`, details);
    if (active.signal.aborted) return cancelled;
    return choice === 'approved' ? { outcome: { outcome: 'selected', optionId: allow[0]!.optionId } } : reject;
  } catch {
    return active.signal.aborted ? cancelled : reject;
  }
}

/** One child and one remote session per Yokai thread. Context is lost if the child exits. */
export function acpThread({ provider, workspace, additionalDirectories = [], launch, modelsChanged = () => {}, initialModel, tools }: {
  provider: ExternalAgentProvider;
  workspace: string;
  additionalDirectories?: string[];
  launch: () => AgentProcess;
  modelsChanged?: (models?: AgentModels) => void;
  initialModel?: string;
  tools?: ToolRegistry;
}): AgentThread {
  const name = agentProviderNames[provider];
  const lifetime = new AbortController();
  let mcp: Awaited<ReturnType<typeof startAgentMcp>>;
  let acp: Acp | undefined;
  let connection: ClientConnection | undefined;
  let child: AgentProcess | undefined;
  let sessionId: string | undefined;
  let supportsResume = false;
  let active: TurnContext | undefined;
  let closed = false;
  let shutdown: Promise<void> | undefined;
  let modelConfig: { id: string; models: AgentModels } | undefined;

  function publishModels(configOptions: SessionConfigOption[] = []) {
    modelConfig = modelConfiguration(configOptions);
    modelsChanged(modelConfig?.models);
  }

  async function setModel(modelId: string) {
    if (closed || !connection || !acp || !sessionId || !modelConfig?.models.options.some(({ id }) => id === modelId)) {
      throw new YokaiError('INVALID_INPUT', 'This model is unavailable for the thread.');
    }
    if (modelId === modelConfig.models.current) return;
    const timeout = new YokaiError('TIMEOUT', `${name} did not respond to the model change.`);
    const timer = setTimeout(() => { void close(timeout); }, acpLimits.setupMs);
    try {
      const result = await connection.agent.request(acp.methods.agent.session.setConfigOption, {
        sessionId, configId: modelConfig.id, value: modelId,
      });
      publishModels(result.configOptions);
      if (modelConfig?.models.current !== modelId) throw new YokaiError('INVALID_OUTPUT', `${name} did not confirm the selected model.`);
    } catch (error) {
      if (error instanceof YokaiError) throw error;
      throw new YokaiError('INTERNAL', `${name} could not change the model.`);
    } finally {
      clearTimeout(timer);
    }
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
        if (params.sessionId !== sessionId) return;
        if (update.sessionUpdate === 'config_option_update') publishModels(update.configOptions);
        if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
          active?.emitText(update.content.text);
        }
      })
      .onRequest(sdk.methods.client.session.requestPermission, ({ params }) => permission(params, active, sessionId, name))
      // Node's stdout emits Buffers. Its Web Stream type also includes Node-only iterator members.
      .connect(sdk.ndJsonStream(Writable.toWeb(process.stdin), Readable.toWeb(process.stdout) as unknown as ReadableStream<Uint8Array>, {
        maxMessageBytes: acpLimits.maxMessageBytes,
      }));
    void connection.closed.then(() => close());
    const { agent } = connection;
    const initialized = await agent.request(sdk.methods.agent.initialize, {
      protocolVersion: sdk.PROTOCOL_VERSION,
      clientCapabilities: {},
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
      return;
    }
    const created = await agent.request(sdk.methods.agent.session.new, scope);
    if (!created.sessionId.trim() || created.sessionId.length > 256) {
      throw new YokaiError('PROTOCOL', `${name} returned an invalid session ID.`);
    }
    sessionId = created.sessionId;
    publishModels(created.configOptions ?? []);
    if (initialModel && (provider !== 'cursor' || modelConfig?.models.options.some(({ id }) => id === initialModel))) {
      try {
        await setModel(initialModel);
      } catch (error) {
        void close();
        throw error;
      }
    }
  }

  return {
    setModel,
    resumableSession: () => supportsResume ? sessionId : undefined,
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
        throw new YokaiError('NOT_FOUND', `${name} could not resume this session. Check its setup or start a new thread.`);
      } finally {
        clearTimeout(timer);
      }
    },
    async run({ prompt }, context) {
      if (closed) throw new YokaiError('HOST_EXITED', `${name} disconnected. Start a new thread.`);
      const { signal } = context;
      active = context;
      let cancelTimer: ReturnType<typeof setTimeout> | undefined;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      let timeoutError: YokaiError | undefined;
      let endToolTurn: (() => void) | undefined;
      const expire = () => {
        timeoutError = new YokaiError('TIMEOUT', `${name} did not respond in time. Start a new thread.`);
        close(timeoutError);
      };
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
        deadline = setTimeout(expire, acpLimits.promptMs);
        endToolTurn = mcp?.beginTurn(context);
        const result = await connection.agent.request(acp.methods.agent.session.prompt, {
          sessionId,
          prompt: [{ type: 'text', text: prompt }],
        });
        if (result.stopReason === 'cancelled') throw new YokaiError('CANCELLED', `${name} cancelled the response.`);
        if (result.stopReason !== 'end_turn') throw new YokaiError('INTERNAL', `${name} ended the response: ` + result.stopReason + '.');
      } catch (error) {
        if (timeoutError) throw timeoutError;
        if (!sessionId) close();
        if (acp && error instanceof acp.RequestError && error.code === acp.RequestError.authRequired().code) {
          throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI before starting a new thread.`);
        }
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
