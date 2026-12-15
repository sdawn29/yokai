import { spawn } from 'node:child_process';
import { z } from 'zod';
import { YokaiError } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import { agentEnvironment } from './executable';
import { ContextWindowError, reportsContextOverflow } from './context-window';

const envelope = z.object({
  id: z.union([z.int(), z.string()]).optional(), method: z.string().optional(),
  params: z.unknown().optional(), result: z.unknown().optional(), error: z.object({ message: z.string() }).optional(),
});

export function codexRpc(executable: string, cwd: string, signal: AbortSignal, handlers?: {
  notify(method: string, params: unknown): void;
  request(method: string, params: unknown): Promise<unknown>;
  disconnected(error: YokaiError): void;
}) {
  signal.throwIfAborted();
  const child = spawn(executable, ['app-server'], { cwd, env: agentEnvironment(), stdio: ['pipe', 'pipe', 'ignore'] });
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: YokaiError): void }>();
  let sequence = 0;
  let closed: YokaiError | undefined;
  const cancel = () => close(new YokaiError('CANCELLED', 'Codex connection cancelled.'));
  function close(error = new YokaiError('HOST_EXITED', 'Codex App Server disconnected.')) {
    if (closed) return;
    closed = error;
    signal.removeEventListener('abort', cancel);
    for (const call of pending.values()) call.reject(error);
    pending.clear();
    child.stdin.destroy();
    if (child.pid && child.exitCode === null && !child.signalCode) {
      child.kill();
      const timer = setTimeout(() => child.kill('SIGKILL'), acpLimits.killGraceMs);
      child.once('exit', () => clearTimeout(timer));
    }
    handlers?.disconnected(error);
  }
  signal.addEventListener('abort', cancel, { once: true });
  for (const stream of [child, child.stdout, child.stdin]) stream.once('error', () => close());
  child.once('close', () => close());
  child.stdout.once('end', () => close());

  function send(message: unknown) {
    if (!closed) child.stdin.write(JSON.stringify(message) + '\n');
  }
  function receive(line: string) {
    const { id, method, params, result, error } = envelope.parse(JSON.parse(line));
    if (method && id === undefined) return handlers?.notify(method, params);
    if (method) {
      void Promise.resolve(handlers?.request(method, params)).then((response) => {
        if (response === undefined) send({ id, error: { code: -32601, message: 'Unsupported request' } });
        else send({ id, result: response });
      }, () => send({ id, error: { code: -32602, message: 'Invalid request' } }));
      return;
    }
    if (typeof id !== 'number') throw new Error();
    const call = pending.get(id);
    if (!call) return;
    if (!error) call.resolve(result);
    else if (reportsContextOverflow(error.message)) call.reject(new ContextWindowError());
    else call.reject(new YokaiError('INTERNAL', 'Codex rejected the request. Check Codex CLI sign-in and version.'));
  }
  let partial = '';
  async function read() {
    try {
      for await (const chunk of child.stdout.setEncoding('utf8') as AsyncIterable<string>) {
        const lines = chunk.split('\n');
        for (const [index, part] of lines.entries()) {
          partial += part;
          if (Buffer.byteLength(partial) > 16 * 1024 * 1024) throw new Error();
          if (index === lines.length - 1) break;
          if (partial.trim()) receive(partial);
          partial = '';
          // Let the request continuation bind the new turn before dispatching later frames.
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
      }
    } catch { close(new YokaiError('PROTOCOL', 'Invalid Codex App Server message.')); }
  }
  void read();

  async function request<T>(method: string, params: object | undefined, schema: z.ZodType<T>, cancelSignal?: AbortSignal): Promise<T> {
    cancelSignal?.throwIfAborted();
    if (closed) throw closed;
    const id = ++sequence;
    const reply = new Promise<unknown>((resolve, reject) => pending.set(id, { resolve, reject }));
    const stop = () => pending.get(id)?.reject(new YokaiError('CANCELLED', 'Codex request cancelled.'));
    cancelSignal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => pending.get(id)?.reject(new YokaiError('TIMEOUT', 'Codex request timed out.')), acpLimits.setupMs);
    try {
      send({ id, method, params });
      const parsed = schema.safeParse(await reply);
      if (!parsed.success) throw new YokaiError('PROTOCOL', 'Unexpected Codex response to ' + method + '.');
      return parsed.data;
    } finally {
      clearTimeout(timer);
      cancelSignal?.removeEventListener('abort', stop);
      pending.delete(id);
    }
  }
  async function initialize() {
    await request('initialize', { clientInfo: { name: 'yokai', title: 'Yokai', version: '0.1.0' },
      capabilities: { experimentalApi: true } }, z.object({ userAgent: z.string() }));
    send({ method: 'initialized' });
  }
  async function list<T>(method: string, params: object, item: z.ZodType<T>) {
    const rows: T[] = [];
    let cursor: string | null | undefined;
    for (let i = 0; i < 32; i++) {
      const page = await request(method, { ...params, cursor }, z.object({
        data: z.array(item), nextCursor: z.string().nullish(),
      }));
      rows.push(...page.data);
      cursor = page.nextCursor;
      if (!cursor) return rows;
    }
    throw new YokaiError('PROTOCOL', 'Codex returned too many pages.');
  }
  return { request, initialize, close, list };
}
export type CodexRpc = ReturnType<typeof codexRpc>;
