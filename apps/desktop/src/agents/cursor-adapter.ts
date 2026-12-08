import { spawn } from 'node:child_process';
import type { ChildProcessByStdio } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { agentLimits, YokaiError } from '@yokai/workbench-contract';
import type { ClientConnection, RequestPermissionRequest, RequestPermissionResponse } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { cursorAcp } from '../config/constants';
import type { AgentThread, TurnContext } from './adapter';

type Acp = typeof import('@agentclientprotocol/sdk', { with: { "resolution-mode": "import" } });
type AgentProcess = ChildProcessByStdio<Writable, Readable, null>;

export function findCursorAgent() {
  const executable = process.env[cursorAcp.executableEnv] || path.join(homedir(), ...cursorAcp.defaultExecutable);
  if (!path.isAbsolute(executable)) return undefined;
  try {
    if (!statSync(executable).isFile()) return undefined;
    accessSync(executable, constants.X_OK);
    return executable;
  } catch {
    return undefined;
  }
}

export function cursorAgent(executable: string, workspace: string): AgentThread {
  return cursorThread(workspace, () => spawn(executable, [...cursorAcp.args], {
    cwd: workspace,
    env: Object.fromEntries(cursorAcp.environment.flatMap((key) => {
      const value = process.env[key];
      return value === undefined ? [] : [[key, value]];
    })),
    stdio: ['pipe', 'pipe', 'ignore'],
  }));
}

async function permission(
  params: RequestPermissionRequest, active: TurnContext | undefined, sessionId: string | undefined,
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
    const choice = await active.requestApproval(title?.trim().slice(0, 256) || 'Cursor requests permission', details);
    if (active.signal.aborted) return cancelled;
    return choice === 'approved' ? { outcome: { outcome: 'selected', optionId: allow[0]!.optionId } } : reject;
  } catch {
    return active.signal.aborted ? cancelled : reject;
  }
}

/** One child and one remote session per Yokai thread. Context is lost if the child exits. */
export function cursorThread(workspace: string, launch: () => AgentProcess): AgentThread {
  let acp: Acp | undefined;
  let connection: ClientConnection | undefined;
  let child: AgentProcess | undefined;
  let sessionId: string | undefined;
  let active: TurnContext | undefined;
  let closed = false;
  let shutdown: Promise<void> | undefined;

  function close(reason = new YokaiError('HOST_EXITED', 'Cursor disconnected. Start a new Cursor session.')) {
    if (closed) return shutdown;
    closed = true;
    connection?.close(reason);
    const process = child;
    if (!process || process.exitCode !== null || process.signalCode !== null) return;
    shutdown = new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(force);
        clearTimeout(deadline);
        process.removeListener('close', finish);
        resolve();
      };
      const force = setTimeout(() => process.kill('SIGKILL'), cursorAcp.killGraceMs);
      const deadline = setTimeout(finish, cursorAcp.killGraceMs * 2);
      process.once('close', finish);
    });
    process.kill();
    return shutdown;
  }

  async function connect() {
    const sdk = await import('@agentclientprotocol/sdk');
    if (closed) throw new YokaiError('CANCELLED', 'Cursor session closed.');
    const process = launch();
    child = process;
    process.on('error', () => close(new YokaiError('HOST_EXITED', 'Could not launch Cursor CLI.')));
    process.once('exit', () => close());
    acp = sdk;
    connection = sdk.client({ name: 'yokai' })
      .onNotification(sdk.methods.client.session.update, ({ params }) => {
        const { update } = params;
        if (params.sessionId === sessionId && update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
          active?.emitText(update.content.text);
        }
      })
      .onRequest(sdk.methods.client.session.requestPermission, ({ params }) => permission(params, active, sessionId))
      // Node's stdout emits Buffers. Its Web Stream type also includes Node-only iterator members.
      .connect(sdk.ndJsonStream(Writable.toWeb(process.stdin), Readable.toWeb(process.stdout) as unknown as ReadableStream<Uint8Array>, {
        maxMessageBytes: cursorAcp.maxMessageBytes,
      }));
    void connection.closed.then(() => close());
    const { agent } = connection;
    const initialized = await agent.request(sdk.methods.agent.initialize, {
      protocolVersion: sdk.PROTOCOL_VERSION,
      clientCapabilities: {},
      clientInfo: { name: 'yokai', title: 'Yokai', version: '0.1.0' },
    });
    if (initialized.protocolVersion !== sdk.PROTOCOL_VERSION) {
      throw new YokaiError('PROTOCOL', 'Cursor did not negotiate ACP v1.');
    }
    const created = await agent.request(sdk.methods.agent.session.new, { cwd: workspace, mcpServers: [] });
    if (!created.sessionId.trim()) throw new YokaiError('PROTOCOL', 'Cursor returned an empty session ID.');
    sessionId = created.sessionId;
  }

  return {
    async run({ prompt }, context) {
      if (closed) throw new YokaiError('HOST_EXITED', 'Cursor disconnected. Start a new Cursor session.');
      const { signal } = context;
      active = context;
      let cancelTimer: ReturnType<typeof setTimeout> | undefined;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      let timeoutError: YokaiError | undefined;
      const expire = () => {
        timeoutError = new YokaiError('TIMEOUT', 'Cursor did not respond in time. Start a new Cursor session.');
        close(timeoutError);
      };
      const cancel = () => {
        if (!acp || !connection || !sessionId) {
          close();
          return;
        }
        void connection.agent.notify(acp.methods.agent.session.cancel, { sessionId }).catch(() => close());
        cancelTimer = setTimeout(() => close(), cursorAcp.cancelGraceMs);
      };
      signal.addEventListener('abort', cancel, { once: true });
      try {
        signal.throwIfAborted();
        if (!sessionId) {
          deadline = setTimeout(expire, cursorAcp.setupMs);
          await connect();
          clearTimeout(deadline);
        }
        signal.throwIfAborted();
        if (!connection || !acp || !sessionId) throw new YokaiError('PROTOCOL', 'Cursor session setup is incomplete.');
        deadline = setTimeout(expire, cursorAcp.promptMs);
        const result = await connection.agent.request(acp.methods.agent.session.prompt, {
          sessionId,
          prompt: [{ type: 'text', text: prompt }],
        });
        if (result.stopReason === 'cancelled') throw new YokaiError('CANCELLED', 'Cursor cancelled the response.');
        if (result.stopReason !== 'end_turn') throw new YokaiError('INTERNAL', 'Cursor ended the response: ' + result.stopReason + '.');
      } catch (error) {
        if (timeoutError) throw timeoutError;
        if (!sessionId) close();
        if (acp && error instanceof acp.RequestError && error.code === acp.RequestError.authRequired().code) {
          throw new YokaiError('FORBIDDEN', 'Sign in with the Cursor CLI before starting a new session.');
        }
        if (error instanceof YokaiError) throw error;
        if (closed) throw new YokaiError('HOST_EXITED', 'Cursor disconnected. Start a new Cursor session.');
        throw new YokaiError('INTERNAL', 'Cursor could not finish the request. Check the CLI and try again.');
      } finally {
        clearTimeout(deadline);
        clearTimeout(cancelTimer);
        signal.removeEventListener('abort', cancel);
        active = undefined;
      }
    },
    async close() { await close(); },
  };
}
