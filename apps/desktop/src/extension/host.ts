import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import Ajv from 'ajv';
import type { ValidateFunction } from 'ajv';
import { extensionErrorCodes } from '@yokai/sdk';
import type { ExtensionContext, ExtensionModule, Invocation, Json, ReviewAgent, ReviewResult, ToolContribution } from '@yokai/sdk';
import { YokaiError, flatBlocks, problem, viewLimits } from '@yokai/workbench-contract';
import type { ViewBlock } from '@yokai/workbench-contract';
import { hostRequest, RPC_VERSION } from '../shared/rpc';
import type { AgentsRequest, CredentialFormat, HostMessage, HostRequest } from '../shared/rpc';
import { commandResult, fitsJsonBudget, json, viewActionResult, viewContent } from '../shared/validation';

type CredentialResult = Extract<HostRequest, { op: 'credential-result' }>['result'];

type Tool = {
  description: ToolContribution;
  input: ValidateFunction;
  output: ValidateFunction;
};

const extensionErrorCode = z.enum(extensionErrorCodes);

function invocationError(error: unknown) {
  if (error instanceof Error && error.name === 'YokaiExtensionError' && 'code' in error) {
    const code = extensionErrorCode.safeParse(error.code);
    if (code.success) return { code: code.data, message: error.message.slice(0, 1024) };
  }
  return problem(error, { code: 'EXTENSION_FAILED', message: 'Extension code failed' });
}

function moduleExports(value: unknown): value is ExtensionModule {
  return typeof value === 'object' && value !== null &&
    'activate' in value && typeof value.activate === 'function' &&
    (!('deactivate' in value) || typeof value.deactivate === 'function');
}

function isHandler(value: unknown) {
  if (typeof value === 'function') return true;
  return typeof value === 'object' && value !== null &&
    'render' in value && typeof value.render === 'function' && 'action' in value && typeof value.action === 'function';
}

function parseOutput<T>(schema: z.ZodType<T>, value: unknown, maxBytes?: number): T {
  const parsed = fitsJsonBudget(value, maxBytes) && schema.safeParse(value);
  if (!parsed || !parsed.success) throw new YokaiError('INVALID_OUTPUT', 'Extension returned invalid data');
  return parsed.data;
}

export function startHost(send: (message: HostMessage) => void, listen: (receive: (value: unknown) => void) => void) {
  const lifetime = new AbortController();
  const pending = new Map<number, AbortController>();
  const credentialReplies = new Map<number, (reply: CredentialResult) => void>();
  const agentReplies = new Map<number, (reply: CredentialResult) => void>();
  let agentRequests = 0;
  const commands = new Map<string, Parameters<ExtensionContext['commands']['register']>[1]>();
  const views = new Map<string, Parameters<ExtensionContext['views']['register']>[1]>();
  const tools = new Map<string, Parameters<ExtensionContext['tools']['register']>[1]>();
  const validators = new Map<string, Tool>();
  const subscriptions: ExtensionContext['subscriptions'] = [];
  let state: 'idle' | 'activating' | 'active' | 'stopping' = 'idle';
  let extension: ExtensionModule | undefined;
  let credentialTool: string | undefined;

  function log(message: string) {
    if (typeof message !== 'string') throw new TypeError('Logs must be strings');
    send({ v: RPC_VERSION, kind: 'log', message: message.slice(0, 4096) });
  }

  function askAgents(request: AgentsRequest, signal: AbortSignal): Promise<Json> {
    signal.throwIfAborted();
    if (state !== 'active') throw new YokaiError('PROTOCOL', 'Extension is inactive');
    const message: HostMessage = { v: RPC_VERSION, kind: 'agents-request', id: ++agentRequests, request };
    // Main stops the host on a message over its limit.
    if (!fitsJsonBudget(message, 126_976)) throw new YokaiError('INVALID_INPUT', 'This is too large to send to an agent.');
    const { id } = message;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        agentReplies.delete(id);
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        cleanup();
        send({ v: RPC_VERSION, kind: 'agents-stop', id });
        reject(new YokaiError('CANCELLED', 'The agent was stopped.'));
      };
      agentReplies.set(id, (reply) => {
        cleanup();
        if (reply.ok) resolve(reply.value);
        else reject(new YokaiError(reply.error.code, reply.error.message));
      });
      signal.addEventListener('abort', cancel, { once: true });
      send(message);
    });
  }

  async function activate(request: Extract<HostRequest, { op: 'activate' }>) {
    if (state !== 'idle') throw new YokaiError('PROTOCOL', 'Unexpected activation request');
    state = 'activating';
    const { contributes, credential } = request.manifest;
    credentialTool = credential && 'tool' in credential ? credential.tool : undefined;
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
          map.has(id) || !isHandler(handler)) {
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
      agents: {
        list: async () => await askAgents({ op: 'list' }, lifetime.signal) as unknown as ReviewAgent[],
        review: async (input, signal) => await askAgents({ op: 'review', input },
          AbortSignal.any([signal, lifetime.signal])) as unknown as ReviewResult,
        write: async (input, signal) => await askAgents({ op: 'write', input },
          AbortSignal.any([signal, lifetime.signal])) as string,
      },
      commands: { register: (id, handler) => register(commands, contributes.commands, id, handler) },
      views: {
        register: (id, handler) => register(views, contributes.views, id, handler),
        refresh: (id) => {
          if (state === 'active' && views.has(id)) send({ v: RPC_VERSION, kind: 'refresh', view: id });
        },
      },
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

  async function getAuthenticated(id: number, signal: AbortSignal, format: CredentialFormat): Promise<Json> {
    signal.throwIfAborted();
    if (credentialReplies.has(id)) throw new YokaiError('BUSY', 'Another authenticated GET is in progress.');
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        credentialReplies.delete(id);
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        cleanup();
        reject(new YokaiError('CANCELLED', 'Credential request cancelled.'));
      };
      credentialReplies.set(id, (reply) => {
        cleanup();
        if (reply.ok) resolve(reply.value);
        else reject(new YokaiError(reply.error.code, reply.error.message));
      });
      signal.addEventListener('abort', cancel, { once: true });
      send({ v: RPC_VERSION, kind: 'credential-get', id, format });
    });
  }

  function requireOwnCommands(blocks: readonly ViewBlock[]) {
    if (flatBlocks(blocks).some((block) => block.type === 'command' && !commands.has(block.commandId))) {
      throw new YokaiError('INVALID_OUTPUT', 'A view can only link to commands declared by its extension');
    }
  }

  async function invoke(request: Exclude<HostRequest, { op: 'cancel' | 'credential-result' | 'agents-result' }>, context: Invocation): Promise<Json> {
    if (request.op === 'activate') return activate(request);
    if (request.op === 'deactivate') return deactivate();
    if (state !== 'active') throw new YokaiError('PROTOCOL', 'Extension is inactive');
    if (request.op === 'command') {
      const handler = commands.get(request.contribution);
      if (handler) return parseOutput(commandResult, await handler({
        ...context,
        getAuthenticatedJson: () => getAuthenticated(request.id, context.signal, 'json'),
      }));
    }
    if (request.op === 'view') {
      const view = views.get(request.contribution);
      const render = typeof view === 'function' ? view : view?.render;
      if (render) {
        const content = parseOutput(viewContent, await render({ ...context, folder: request.folder }), viewLimits.contentBytes);
        requireOwnCommands(content.blocks);
        return content;
      }
    }
    if (request.op === 'action') {
      const view = views.get(request.contribution);
      if (typeof view === 'object') {
        const result = parseOutput(viewActionResult, await view.action(request.input, { ...context, folder: request.folder }),
          viewLimits.contentBytes);
        if (result.dialog) requireOwnCommands(result.dialog.blocks);
        if (result.open && !views.has(result.open)) {
          throw new YokaiError('INVALID_OUTPUT', 'A view can only open views declared by its extension');
        }
        return result;
      }
    }
    if (request.op === 'tool') {
      const handler = tools.get(request.contribution);
      const validator = validators.get(request.contribution);
      if (handler && validator) {
        const { sideEffects } = validator.description;
        if (sideEffects !== 'none' && (sideEffects !== 'read' || request.contribution !== credentialTool)) {
          throw new YokaiError('FORBIDDEN', 'This tool is unavailable for execution.');
        }
        if (!validator.input(request.input)) throw new YokaiError('INVALID_INPUT', 'Tool input did not match its JSON Schema');
        const result = parseOutput(json, await handler(request.input, {
          ...context,
          getAuthenticatedJson: () => getAuthenticated(request.id, context.signal, 'json'),
          async getAuthenticatedText() {
            const result = await getAuthenticated(request.id, context.signal, 'text');
            if (typeof result !== 'string') throw new YokaiError('INVALID_OUTPUT', 'Expected a text response.');
            return result;
          },
        }));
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
    if (request.op === 'credential-result') {
      credentialReplies.get(request.id)?.(request.result);
      return;
    }
    if (request.op === 'agents-result') {
      agentReplies.get(request.id)?.(request.result);
      return;
    }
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
          : invocationError(error),
      }),
    ).finally(() => {
      pending.delete(request.id);
      if (credentialReplies.has(request.id)) controller.abort();
    }).catch(() => process.exit(1));
  });
}
