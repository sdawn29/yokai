/** Requests and answers across the two processes. */
import { problem, YokaiError } from '@yokai/workbench-contract';
import type { Problem, Result } from '@yokai/workbench-contract';
import type { Host } from '../service/host';
import { hostSchemas } from './service-messages';
import type { FromService } from './service-messages';

/** Matches numbered requests to results. */
export class Pending {
  #last = 0;
  #waiting = new Map<number, (result: Result<unknown>) => void>();
  #ended?: Problem;

  add(send: (id: number) => void): Promise<Result<unknown>> {
    return new Promise((resolve) => {
      if (this.#ended) return resolve({ ok: false, error: this.#ended });
      const id = ++this.#last;
      this.#waiting.set(id, resolve);
      try {
        send(id);
      } catch {
        this.settle(id, { ok: false, error: { code: 'INTERNAL', message: 'The request could not be sent' } });
      }
    });
  }

  settle(id: number, result: Result<unknown>) {
    const resolve = this.#waiting.get(id);
    this.#waiting.delete(id);
    resolve?.(result);
  }

  /** The channel is gone: nothing waiting, or added later, gets an answer. */
  failAll(error: Problem) {
    this.#ended = error;
    for (const id of [...this.#waiting.keys()]) this.settle(id, { ok: false, error });
  }
}

/** The host of the other process. A question without a proper answer fails: taken for a no, it would undo what was agreed before. */
export function remoteHost(send: (message: FromService) => void, pending: Pending): Host {
  const ask = async (method: keyof Host, args: unknown[]) => {
    const result = await pending.add((id) => send({ kind: 'host', id, method, args }));
    if (!result.ok) throw new YokaiError(result.error.code, result.error.message);
    const value = hostSchemas[method].result.safeParse(result.value);
    if (!value.success) throw new YokaiError('PROTOCOL', 'The desktop gave an unexpected answer');
    return value.data;
  };
  const host = Object.fromEntries((Object.keys(hostSchemas) as (keyof Host)[])
    .map((method) => [method, (...args: unknown[]) => ask(method, args)])) as unknown as Host;
  return { ...host, confirm: async (question) => await ask('confirm', [question]) === true };
}

/** Runs what the service asked of this host. Never throws. */
export async function answerHost(host: Host, request: Extract<FromService, { kind: 'host' }>): Promise<Result<unknown>> {
  try {
    const args = hostSchemas[request.method].args.safeParse(request.args);
    if (!args.success) throw new YokaiError('INVALID_REQUEST', 'Invalid desktop request');
    const run = host[request.method] as (...values: unknown[]) => Promise<unknown>;
    return { ok: true, value: await run.apply(host, args.data) };
  } catch (error) {
    return { ok: false, error: problem(error, { code: 'INTERNAL', message: 'The desktop could not do that' }) };
  }
}
