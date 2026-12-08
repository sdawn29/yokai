import { desktopLimits } from '../config/constants';
import type { Json } from '@yokai/sdk';
import { YokaiError } from '@yokai/workbench-contract';
import { hostMessage, RPC_VERSION } from '../shared/rpc';
import type { HostCall, HostRequest } from '../shared/rpc';
import { fitsJsonBudget } from '../shared/validation';

export interface Transport {
  send(message: HostRequest): void;
  kill(): void;
  onMessage(callback: (message: unknown) => void): void;
  onExit(callback: () => void): void;
}

interface Pending {
  finish(error: YokaiError | null, value?: Json): void;
}

export class Supervisor {
  private readonly pending = new Map<number, Pending>();
  private sequence = 0;
  private closed = false;
  private closing = false;
  private stopping?: Promise<void>;

  constructor(
    private readonly transport: Transport,
    private readonly onFailure: (error: YokaiError) => void,
    log: (message: string) => void,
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
      } else if (response.kind === 'error') {
        this.pending.get(response.id)?.finish(new YokaiError(response.error.code, response.error.message));
      } else {
        this.pending.get(response.id)?.finish(null, response.value);
      }
    });
  }

  call(call: HostCall, signal?: AbortSignal, timeout: number = desktopLimits.hostCallMs): Promise<Json> {
    if (this.closed || (this.closing && call.op !== 'deactivate')) {
      return Promise.reject(new YokaiError('HOST_EXITED', 'Extension host is unavailable'));
    }
    if (signal?.aborted) return Promise.reject(new YokaiError('CANCELLED', 'Operation cancelled'));
    if (this.pending.size >= 16 && call.op !== 'deactivate') {
      return Promise.reject(new YokaiError('BUSY', 'Extension host is busy'));
    }
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new YokaiError('TIMEOUT', 'Extension host did not respond in time');
        this.close(error);
      }, timeout);
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        this.pending.delete(id);
      };
      const cancel = () => {
        reject(new YokaiError('CANCELLED', 'Operation cancelled'));
        signal?.removeEventListener('abort', cancel);
        // Retain the deadline and capacity slot until the worker acknowledges completion.
        this.send({ v: RPC_VERSION, id, op: 'cancel' });
      };
      this.pending.set(id, {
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
    for (const operation of this.pending.values()) operation.finish(error);
    if (kill) this.transport.kill();
    if (!this.closing) this.onFailure(error);
  }
}
