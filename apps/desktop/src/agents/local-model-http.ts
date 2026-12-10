import { request } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { YokaiError } from '@yokai/workbench-contract';
import { nativeLimits } from '../config/constants';
import { ContextWindowError, reportsContextOverflow } from './context-window';

async function contextRejected(response: IncomingMessage) {
  let body = '';
  try {
    response.setEncoding('utf8');
    for await (const chunk of response as AsyncIterable<string>) {
      body += chunk;
      if (body.length > 16_384) return false;
    }
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== 'object' || !('error' in value)) return false;
    const error = value.error;
    if (typeof error === 'string') return reportsContextOverflow(error);
    return Boolean(error && typeof error === 'object' &&
      (('code' in error && reportsContextOverflow(error.code)) || ('message' in error && reportsContextOverflow(error.message))));
  } catch {
    return false;
  } finally {
    response.destroy();
  }
}

export function localModelHttp(name: string, port: number) {
  function send(path: string, signal: AbortSignal, input?: object) {
    const body = input && JSON.stringify(input);
    if (body !== undefined && Buffer.byteLength(body) > nativeLimits.requestBytes) {
      throw new ContextWindowError();
    }
    return new Promise<IncomingMessage>((resolve, reject) => {
      const call = request({
        host: nativeLimits.host, port, path, method: body === undefined ? 'GET' : 'POST', agent: false, signal,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      }, (response) => {
        if (response.statusCode === 200) {
          resolve(response);
          return;
        }
        if (response.statusCode === 400 || response.statusCode === 413 || response.statusCode === 422) {
          void contextRejected(response).then((overflow) => reject(overflow ? new ContextWindowError() :
            new YokaiError('INTERNAL', `${name} rejected the request. Check the local server and model configuration.`)));
          return;
        }
        response.destroy();
        if (response.statusCode === 404) reject(new YokaiError('NOT_FOUND', `The configured ${name} model or endpoint is unavailable.`));
        else if (response.statusCode === 401 || response.statusCode === 403) {
          reject(new YokaiError('FORBIDDEN', `${name} rejected the local connection. Check access in its server settings.`));
        } else reject(new YokaiError('INTERNAL', `${name} rejected the request. Check the local server and model configuration.`));
      });
      call.once('error', reject);
      call.end(body);
    });
  }

  async function local<T>(signal: AbortSignal, read: () => Promise<T>) {
    try {
      return await read();
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof YokaiError) throw error;
      throw new YokaiError('HOST_EXITED', `Could not read from the local ${name} server. Check that it is running.`);
    }
  }

  async function* readBody(body: IncomingMessage) {
    body.setEncoding('utf8');
    let bytes = 0;
    try {
      for await (const piece of body as AsyncIterable<string>) {
        bytes += Buffer.byteLength(piece);
        if (bytes > nativeLimits.responseBytes) throw new YokaiError('INVALID_OUTPUT', `${name} response exceeded its size limit.`);
        yield piece;
      }
    } finally {
      body.destroy();
    }
  }

  async function* lines(body: IncomingMessage) {
    let pending = '';
    for await (const piece of readBody(body)) {
      const records = (pending + piece).split('\n');
      pending = records.pop() ?? '';
      for (const line of records) yield line.replace(/\r$/, '');
    }
    if (pending) yield pending.replace(/\r$/, '');
  }

  function parse(text: string): unknown {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new YokaiError('PROTOCOL', `${name} returned malformed JSON.`);
    }
  }

  async function capabilities(path: string, signal: AbortSignal, input?: object) {
    const timeout = AbortSignal.timeout(nativeLimits.capabilityTimeoutMs);
    const probe = AbortSignal.any([signal, timeout]);
    return local(signal, async () => {
      let text = '';
      try {
        for await (const part of readBody(await send(path, probe, input))) text += part;
      } catch (error) {
        if (timeout.aborted && !signal.aborted) throw new YokaiError('TIMEOUT', `${name} did not return model capabilities in time.`);
        throw error;
      }
      return parse(text);
    });
  }

  return { send, local, lines, parse, capabilities };
}
