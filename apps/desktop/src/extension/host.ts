import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import Ajv from 'ajv';
import type { ValidateFunction } from 'ajv';
import type { ExtensionContext, ExtensionModule, Invocation, Json, ToolContribution } from '@yokai/sdk';
import { YokaiError, problem } from '@yokai/workbench-contract';
import { hostRequest, RPC_VERSION } from '../shared/rpc';
import type { HostMessage, HostRequest } from '../shared/rpc';
import { commandResult, fitsJsonBudget, json, viewContent } from '../shared/validation';

type Tool = {
  description: ToolContribution;
  input: ValidateFunction;
  output: ValidateFunction;
};

function moduleExports(value: unknown): value is ExtensionModule {
  return typeof value === 'object' && value !== null &&
    'activate' in value && typeof value.activate === 'function' &&
    (!('deactivate' in value) || typeof value.deactivate === 'function');
}

function parseOutput<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = fitsJsonBudget(value) && schema.safeParse(value);
  if (!parsed || !parsed.success) throw new YokaiError('INVALID_OUTPUT', 'Extension returned invalid data');
  return parsed.data;
}

export function startHost(send: (message: HostMessage) => void, listen: (receive: (value: unknown) => void) => void) {
  const lifetime = new AbortController();
  const pending = new Map<number, AbortController>();
  const commands = new Map<string, Parameters<ExtensionContext['commands']['register']>[1]>();
  const views = new Map<string, Parameters<ExtensionContext['views']['register']>[1]>();
  const tools = new Map<string, Parameters<ExtensionContext['tools']['register']>[1]>();
  const validators = new Map<string, Tool>();
  const subscriptions: ExtensionContext['subscriptions'] = [];
  let state: 'idle' | 'activating' | 'active' | 'stopping' = 'idle';
  let extension: ExtensionModule | undefined;

  function log(message: string) {
    if (typeof message !== 'string') throw new TypeError('Logs must be strings');
    send({ v: RPC_VERSION, kind: 'log', message: message.slice(0, 4096) });
  }

  async function activate(request: Extract<HostRequest, { op: 'activate' }>) {
    if (state !== 'idle') throw new YokaiError('PROTOCOL', 'Unexpected activation request');
    state = 'activating';
    const { contributes } = request.manifest;
    const ajv = new Ajv({ strict: true, ownProperties: true, addUsedSchema: false });
    for (const description of contributes.tools) {
      try {
        const input = ajv.compile(description.inputSchema);
        const output = ajv.compile(description.outputSchema);
        if ('$async' in input || '$async' in output) throw new TypeError('Asynchronous schemas are unsupported');
        validators.set(description.id, { description, input, output });
      } catch {
        throw new YokaiError('INVALID_MANIFEST', `Invalid JSON Schema for ${description.id}`);
      }
    }

    function register<Handler>(map: Map<string, Handler>, declared: { id: string }[], id: string, handler: Handler) {
      if (state !== 'activating' || !declared.some((entry) => entry.id === id) ||
          map.has(id) || typeof handler !== 'function') {
        throw new YokaiError('EXTENSION_FAILED', 'Invalid or duplicate contribution registration');
      }
      map.set(id, handler);
    }

    const imported = await import(pathToFileURL(request.entry).href) as { default?: unknown };
    const exports: unknown = moduleExports(imported) ? imported : imported.default;
    if (!moduleExports(exports)) throw new YokaiError('EXTENSION_FAILED', 'Missing activate export or invalid deactivate export');
    extension = exports;
    lifetime.signal.throwIfAborted();
    await extension.activate({
      signal: lifetime.signal,
      commands: { register: (id, handler) => register(commands, contributes.commands, id, handler) },
      views: { register: (id, handler) => register(views, contributes.views, id, handler) },
      tools: { register: (id, handler) => register(tools, contributes.tools, id, handler) },
      subscriptions,
      log,
    });
    lifetime.signal.throwIfAborted();
    if (commands.size !== contributes.commands.length || views.size !== contributes.views.length ||
        tools.size !== contributes.tools.length) {
      throw new YokaiError('EXTENSION_FAILED', 'Activation must register all declared contributions');
    }
    state = 'active';
    return null;
  }

  async function deactivate() {
    state = 'stopping';
    lifetime.abort();
    for (const operation of pending.values()) operation.abort();
    try {
      await extension?.deactivate?.();
    } finally {
      for (const subscription of subscriptions.splice(0).reverse()) {
        try {
          await subscription.dispose();
        } catch {
          log('A subscription failed to dispose.');
        }
      }
    }
    return null;
  }

  async function invoke(request: Exclude<HostRequest, { op: 'cancel' }>, context: Invocation): Promise<Json> {
    if (request.op === 'activate') return activate(request);
    if (request.op === 'deactivate') return deactivate();
    if (state !== 'active') throw new YokaiError('PROTOCOL', 'Extension is inactive');
    if (request.op === 'command') {
      const handler = commands.get(request.contribution);
      if (handler) return parseOutput(commandResult, await handler(context));
    }
    if (request.op === 'view') {
      const handler = views.get(request.contribution);
      if (handler) {
        const content = parseOutput(viewContent, await handler(context));
        if (content.blocks.some((block) => block.type === 'command' && !commands.has(block.commandId))) {
          throw new YokaiError('INVALID_OUTPUT', 'A view can only link to commands declared by its extension');
        }
        return content;
      }
    }
    if (request.op === 'tool') {
      const handler = tools.get(request.contribution);
      const validator = validators.get(request.contribution);
      if (handler && validator) {
        if (validator.description.sideEffects !== 'none') {
          throw new YokaiError('FORBIDDEN', 'Milestone 1 tool execution is limited to tools declared side-effect-free');
        }
        if (!validator.input(request.input)) throw new YokaiError('INVALID_INPUT', 'Tool input did not match its JSON Schema');
        const result = parseOutput(json, await handler(request.input, context));
        if (!validator.output(result)) throw new YokaiError('INVALID_OUTPUT', 'Tool output did not match its JSON Schema');
        return result;
      }
    }
    throw new YokaiError('NOT_FOUND', 'Contribution is not registered');
  }

  listen((value) => {
    const parsed = fitsJsonBudget(value, 131_072) && hostRequest.safeParse(value);
    if (!parsed || !parsed.success) {
      // Exit so the supervisor can invalidate every registration from this generation.
      process.exit(1);
    }
    const request = parsed.data;
    if (request.op === 'cancel') {
      pending.get(request.id)?.abort();
      return;
    }
    const controller = new AbortController();
    // Deactivation aborts all in-flight operations, so it must stay out of that set.
    if (request.op !== 'deactivate') pending.set(request.id, controller);
    void invoke(request, { signal: controller.signal }).then(
      (result) => {
        if (controller.signal.aborted) {
          send({ v: RPC_VERSION, kind: 'error', id: request.id, error: { code: 'CANCELLED', message: 'Operation cancelled' } });
        } else {
          send({ v: RPC_VERSION, kind: 'result', id: request.id, value: result });
        }
      },
      (error: unknown) => send({
        v: RPC_VERSION, kind: 'error', id: request.id,
        error: controller.signal.aborted
          ? { code: 'CANCELLED', message: 'Operation cancelled' }
          : problem(error, { code: 'EXTENSION_FAILED', message: 'Extension code failed' }),
      }),
    ).finally(() => pending.delete(request.id)).catch(() => process.exit(1));
  });
}
