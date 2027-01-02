import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { NewSessionRequest } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { agentToolLimits, browserToolLimits } from '../config/constants';
import { fitsJsonBudget } from '../shared/validation';
import type { TurnContext } from './adapter';
import { callAgentTool, exposed, toolOptions } from './agent-tools';
import type { ToolRegistry } from './agent-tools';
import { browserTools, callBrowserTool, isBrowserTool } from './browser-tools';
import { callDevServerTool, devServerTools, isDevServerTool } from './dev-server-tools';
import { callThreadTool, isThreadTool, threadTools } from './thread-tools';
import { callShowHtml, showHtml } from './show-html';
import { callYokaiDocs, yokaiDocs } from './yokai-docs';

const host = '127.0.0.1';
const path = '/mcp';
/** Room for a whole page sent to `show_html`, escaped. */
const requestBytes = 1024 * 1024;

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > requestBytes) return undefined;
    chunks.push(chunk);
  }
  const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return body && typeof body === 'object' && !Array.isArray(body) && fitsJsonBudget(body, requestBytes)
    ? body : undefined;
}

interface ActiveTurn {
  context: TurnContext;
  controller: AbortController;
  remaining: number;
  /** Uses of the browser, which are many and small, so they have a limit of their own and wait for each other. */
  browsing: { remaining: number; last: Promise<unknown> };
}

function toolError(text: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text }] };
}

export async function startAgentMcp(registry: ToolRegistry, lifetime: AbortSignal, agent: string) {
  await registry.prepare?.(lifetime);
  // Keep a tool's name stable when a resumed session gets a different catalog.
  const options = new Map(toolOptions(registry).map((option) => {
    const hash = createHash('sha256').update(option.tool.id).digest('hex').slice(0, 32);
    const name: string = `tool_${hash}`;
    return [name, option] as const;
  }));
  lifetime.throwIfAborted();
  const authorization = 'Bearer ' + randomBytes(32).toString('hex');
  const credential = Buffer.from(authorization);
  let turn: ActiveTurn | undefined;
  let authority = '';

  async function handle(request: IncomingMessage, response: ServerResponse, receivedDuring: ActiveTurn | undefined) {
    const supplied = Buffer.from(request.headers.authorization ?? '');
    if (request.headers.host !== authority || request.headers.origin !== undefined || request.url !== path ||
      supplied.length !== credential.length || !timingSafeEqual(credential, supplied)) {
      response.writeHead(403, { Connection: 'close' }).end();
      return;
    }
    if (request.method !== 'POST') {
      response.writeHead(405, { Allow: 'POST', Connection: 'close' }).end();
      return;
    }
    const body = await readBody(request);
    if (!body) {
      response.writeHead(400, { Connection: 'close' }).end();
      return;
    }
    if (response.destroyed || lifetime.aborted) return;

    const disconnected = new AbortController();
    const mcp = new Server({ name: 'Yokai', version: '0.1.0' }, { capabilities: { tools: {} } });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    response.once('close', () => {
      disconnected.abort();
      void mcp.close().catch(() => {});
    });
    mcp.setRequestHandler(ListToolsRequestSchema, () => {
      const available = new Set(exposed(registry).filter(({ sideEffects }) => registry.managedMcp || sideEffects === 'none').map(({ id }) => id));
      const tools = [...options].filter(([, { tool }]) => available.has(tool.id)).map(([name, { definition, tool }]) => ({
        name, title: tool.title, description: definition.description, inputSchema: definition.schema,
      }));
      return { tools: [{ name: showHtml.name, title: 'Show HTML', description: showHtml.description, inputSchema: showHtml.schema,
        annotations: { readOnlyHint: true, openWorldHint: false } },
      { name: yokaiDocs.name, title: 'Yokai docs', description: yokaiDocs.description, inputSchema: yokaiDocs.schema,
        annotations: { readOnlyHint: true, openWorldHint: false } }, ...(registry.browser?.() ? browserTools : []), ...(registry.devServer?.() ? devServerTools : []),
      ...(registry.threads?.() ? threadTools : []), ...tools] };
    });
    mcp.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal: requestSignal }) => {
      const active = receivedDuring;
      if (!active || active !== turn) return toolError('Yokai tools require an active response.');
      const signal = AbortSignal.any([active.context.signal, active.controller.signal, requestSignal, disconnected.signal, lifetime]);
      if (signal.aborted) return toolError('Tool call cancelled.');
      if (isBrowserTool(params.name)) {
        const { name, arguments: args } = params;
        if (active.browsing.remaining === 0) return toolError('This response has used the browser as often as it may.');
        active.browsing.remaining--;
        const call = active.browsing.last.then(async () => {
          signal.throwIfAborted();
          return callBrowserTool(name, args, agent, active.context, signal);
        });
        active.browsing.last = call.catch(() => {});
        try {
          const { text, error, image } = await call;
          return error !== undefined ? toolError(error) : { content: [{ type: 'text', text: text ?? '' }, ...(image ? [{ type: 'image' as const, ...image }] : [])] };
        } catch {
          return toolError(signal.aborted ? 'Tool call cancelled.' : 'The browser could not do that.');
        }
      }
      if (active.remaining === 0) return toolError('The response reached its tool-call limit.');
      active.remaining--;
      try {
        const result = params.name === showHtml.name ? callShowHtml(params.arguments, active.context)
          : isDevServerTool(params.name) ? await callDevServerTool(params.name, params.arguments, active.context, signal)
          : isThreadTool(params.name) ? callThreadTool(params.name, params.arguments, active.context)
          : params.name === yokaiDocs.name ? callYokaiDocs(params.arguments, agentToolLimits.toolResultBytes)
          : await callAgentTool(options.get(params.name), params.arguments ?? {}, registry, active.context, signal);
        return result.error !== undefined ? toolError(result.error) : { content: [{ type: 'text', text: result.text }] };
      } catch {
        return toolError(signal.aborted ? 'Tool call cancelled.' : 'Tool call could not be approved.');
      }
    });
    await mcp.connect(transport);
    await transport.handleRequest(request, response, body);
  }

  const server = createServer({ headersTimeout: 5_000, requestTimeout: 10_000, connectionsCheckingInterval: 1_000 },
    (request, response) => {
      void handle(request, response, turn).catch(() => {
        if (!response.headersSent) response.writeHead(400, { Connection: 'close' }).end();
        else response.destroy();
      });
    });
  // Calls made at once each hold a connection while they wait for an answer.
  server.maxConnections = 32;
  const listening = once(server, 'listening', { signal: lifetime });
  server.listen({ host, port: 0, signal: lifetime });
  lifetime.addEventListener('abort', () => server.closeAllConnections(), { once: true });
  await listening;
  lifetime.throwIfAborted();
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not open the Yokai MCP endpoint.');
  authority = `${host}:${address.port}`;
  const configuration: NewSessionRequest['mcpServers'][number] = {
    type: 'http', name: 'yokai', url: `http://${authority}${path}`,
    headers: [{ name: 'Authorization', value: authorization }],
  };
  return {
    configuration,
    beginTurn(context: TurnContext) {
      // A thread shows one question at a time, so calls made together ask in turn. Once approved they run side by side.
      let asked: Promise<unknown> = Promise.resolve();
      const queued: TurnContext = {
        ...context,
        requestApproval(description, details, signal, ...rest) {
          const answer = asked.then(() => {
            signal?.throwIfAborted();
            return context.requestApproval(description, details, signal, ...rest);
          });
          asked = answer.catch(() => {});
          return answer;
        },
      };
      const active = { context: queued, controller: new AbortController(), remaining: agentToolLimits.toolCalls,
        browsing: { remaining: browserToolLimits.calls, last: Promise.resolve() } };
      turn = active;
      return () => {
        turn = undefined;
        active.controller.abort();
      };
    },
  };
}
