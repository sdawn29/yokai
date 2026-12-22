import { desktopLimits } from '../config/constants';
import type { Json } from '@yokai/sdk';
import { problem, YokaiError } from '@yokai/workbench-contract';
import { hostMessage, RPC_VERSION } from '../shared/rpc';
import type { AgentsRequest, CredentialFormat, HostCall, HostRequest } from '../shared/rpc';
import { fitsJsonBudget } from '../shared/validation';

export interface Transport {
  send(message: HostRequest): void;
  kill(): void;
  onMessage(callback: (message: unknown) => void): void;
  onExit(callback: () => void): void;
}

interface CredentialInvocation {
  contribution: string;
  input?: Json;
  remaining: number;
  busy: boolean;
}

interface Pending {
  credential?: CredentialInvocation;
  controller: AbortController;
  finish(error: YokaiError | null, value?: Json): void;
}

export class Supervisor {
  private readonly pending = new Map<number, Pending>();
  private sequence = 0;
  private readonly agentRuns = new Map<number, AbortController>();
  private closed = false;
  private closing = false;
  private stopping?: Promise<void>;

  constructor(
    private readonly transport: Transport,
    private readonly onFailure: (error: YokaiError) => void,
    log: (message: string) => void,
    private readonly getCredential?: (contribution: string, input: Json | undefined,
      format: CredentialFormat, signal: AbortSignal) => Promise<Json>,
    refresh: (view: string) => void = () => {},
    private readonly agents?: (request: AgentsRequest, signal: AbortSignal) => Promise<Json>,
  ) {
    transport.onExit(() => this.close(new YokaiError('HOST_EXITED', 'Extension host exited'), false));
    transport.onMessage((value) => {
      if (this.closed) return;
      const parsed = fitsJsonBudget(value, 131_072) && hostMessage.safeParse(value);
      if (!parsed || !parsed.success) {
        this.close(new YokaiError('PROTOCOL', 'Extension host sent an invalid message'));
        return;
      }
      const response = parsed.data;
      if (response.kind === 'log') {
        log(response.message);
      } else if (response.kind === 'refresh') {
        refresh(response.view);
      } else if (response.kind === 'credential-get') {
        void this.readCredential(response.id, response.format);
      } else if (response.kind === 'agents-request') {
        void this.serveAgents(response.id, response.request);
      } else if (response.kind === 'agents-stop') {
        this.agentRuns.get(response.id)?.abort();
      } else if (response.kind === 'error') {
        this.pending.get(response.id)?.finish(new YokaiError(response.error.code, response.error.message));
      } else {
        this.pending.get(response.id)?.finish(null, response.value);
      }
    });
  }

  private async serveAgents(id: number, request: AgentsRequest) {
    if (this.closing || this.agentRuns.has(id)) return;
    const controller = new AbortController();
    this.agentRuns.set(id, controller);
    let result: Extract<HostRequest, { op: 'agents-result' }>['result'];
    try {
      if (!this.agents) throw new YokaiError('FORBIDDEN', 'This extension may not ask your agents for this.');
      if (this.agentRuns.size > 4) throw new YokaiError('BUSY', 'Too many agent requests at once.');
      result = { ok: true, value: await this.agents(request, controller.signal) };
    } catch (error) {
      result = { ok: false, error: problem(error, { code: 'INTERNAL', message: 'The agent could not do this.' }) };
    } finally {
      this.agentRuns.delete(id);
    }
    if (!controller.signal.aborted && !this.closed) this.send({ v: RPC_VERSION, id, op: 'agents-result', result });
  }

  private async readCredential(id: number, format: CredentialFormat) {
    const operation = this.pending.get(id);
    if (!operation || operation.controller.signal.aborted || operation.credential?.busy) return;
    const { credential, controller: { signal } } = operation;
    let result: Extract<HostRequest, { op: 'credential-result' }>['result'];
    try {
      if (!credential || !this.getCredential || this.closing) {
        throw new YokaiError('FORBIDDEN', 'This invocation has no credential grant.');
      }
      if (!credential.remaining) throw new YokaiError('FORBIDDEN', 'This invocation reached its authenticated GET limit.');
      credential.remaining--;
      credential.busy = true;
      result = { ok: true, value: await this.getCredential(credential.contribution, credential.input, format, signal) };
    } catch (error) {
      result = { ok: false, error: problem(error, { code: 'INTERNAL', message: 'Credential request failed.' }) };
    } finally {
      if (credential) credential.busy = false;
    }
    if (!signal.aborted && !this.closed) this.send({ v: RPC_VERSION, id, op: 'credential-result', result });
  }

  call(call: HostCall, signal?: AbortSignal, timeout: number = desktopLimits.hostCallMs,
    authenticatedTool = false): Promise<Json> {
    if (this.closed || (this.closing && call.op !== 'deactivate')) {
      return Promise.reject(new YokaiError('HOST_EXITED', 'Extension host is unavailable'));
    }
    if (signal?.aborted) return Promise.reject(new YokaiError('CANCELLED', 'Operation cancelled'));
    if (this.pending.size >= 16 && call.op !== 'deactivate') {
      return Promise.reject(new YokaiError('BUSY', 'Extension host is busy'));
    }
    const id = ++this.sequence;
    const controller = new AbortController();
    const credential = call.op === 'command' ? { contribution: call.contribution, remaining: 1, busy: false }
      : call.op === 'tool' && authenticatedTool
        ? { contribution: call.contribution, input: call.input, remaining: desktopLimits.credentialToolCalls, busy: false }
        : undefined;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new YokaiError('TIMEOUT', 'Extension host did not respond in time');
        this.close(error);
      }, timeout);
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        this.pending.delete(id);
        controller.abort();
      };
      const cancel = () => {
        controller.abort();
        reject(new YokaiError('CANCELLED', 'Operation cancelled'));
        signal?.removeEventListener('abort', cancel);
        // Retain the deadline and capacity slot until the worker acknowledges completion.
        this.send({ v: RPC_VERSION, id, op: 'cancel' });
      };
      this.pending.set(id, {
        credential,
        controller,
        finish(error, value = null) {
          cleanup();
          if (error) reject(error);
          else resolve(value);
        },
      });
      signal?.addEventListener('abort', cancel, { once: true });
      this.send({ ...call, v: RPC_VERSION, id });
    });
  }

  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    if (this.closed) return Promise.resolve();
    this.closing = true;
    for (const run of this.agentRuns.values()) run.abort();
    for (const operation of this.pending.values()) operation.controller.abort();
    this.stopping = this.call({ op: 'deactivate' }, undefined, desktopLimits.hostDisposalMs)
      .then(() => undefined, () => undefined)
      .finally(() => this.close(new YokaiError('CANCELLED', 'Extension disabled')));
    return this.stopping;
  }

  private send(request: HostRequest) {
    try {
      this.transport.send(request);
    } catch {
      this.close(new YokaiError('HOST_EXITED', 'Extension host could not receive a message'));
    }
  }

  private close(error: YokaiError, kill = true) {
    if (this.closed) return;
    this.closed = true;
    for (const run of this.agentRuns.values()) run.abort();
    for (const operation of this.pending.values()) operation.finish(error);
    if (kill) this.transport.kill();
    if (!this.closing) this.onFailure(error);
  }
}
