import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { StreamableHTTPClientTransport, StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ErrorCode, McpError, ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { fitsJsonBudget } from '../shared/validation';
import { agentToolLimits } from '../config/constants';
import { appLimits, jsonSchema, mcpApp, mcpFields, mcpVariables, resolveMcpValue } from '@yokai/workbench-contract';
import type { McpRecord } from '@yokai/workbench-contract';
import type { AgentTool } from '../agents/agent-tools';
import { ToolError } from '../agents/agent-tools';
import type { AppPage, ToolRegistry } from '../agents/agent-tools';
import { account, guardedFetch, oauth, vault } from './mcp-auth';
import { programPath } from './login-path';

export type Scope = { project?: string; thread?: string };
type Tool = AgentTool & { upstream: string; page?: string };
const appType = 'text/html;profile=mcp-app';
/** What tells a server that its tools may bring a page with them. */
const capabilities = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [appType] } } };
type Catalog = { at: number; tools: Tool[]; paged: boolean };
const catalogs = new Map<string, Catalog>();
const running = new Set<{ id: string; scope: Scope; stop(): void }>();
export const health = new Map<string, { tools: string[]; status: string; signIn?: boolean }>();

/** A server signed in to with a browser, whose refusal means that someone has to do that. One with headers is set up instead. */
function refused({ transport }: McpRecord, error: unknown) {
  return 'url' in transport && !transport.headers && (error instanceof UnauthorizedError ||
    (error instanceof StreamableHTTPError && error.code === 401) || (error as Error).message === 'Sign in required');
}
const signIn = { tools: [], status: 'Could not connect. Sign in to use it.', signIn: true };

function forgetCatalogs(id: string) {
  for (const key of catalogs.keys()) if (key.startsWith(id + ':')) catalogs.delete(key);
}

export function revoke(id: string, affected?: Scope) {
  health.delete(id);
  forgetCatalogs(id);
  for (const session of running) if (session.id === id &&
    (!affected || (affected.thread ? affected.thread === session.scope.thread : affected.project === session.scope.project))) session.stop();
}

export function variables(record: McpRecord) {
  return mcpVariables(record.transport);
}

async function connection(record: McpRecord, signal: AbortSignal) {
  const transport = record.transport;
  const secrets = new Map<string, string>();
  for (const name of variables(record)) {
    const secret = await vault().read(account(record) + ':var:' + name, signal);
    if (secret) secrets.set(name, secret);
  }
  const values: Record<string, string> = Object.create(null);
  for (const [name, value] of Object.entries(mcpFields(transport))) values[name] = resolveMcpValue(value, secrets);
  signal.throwIfAborted();
  if ('command' in transport) {
    const PATH = await programPath();
    signal.throwIfAborted();
    return new StdioClientTransport({
      command: transport.command, cwd: homedir(), args: transport.args ?? [], stderr: 'ignore',
      env: { PATH, ...values },
    });
  }
  return new StreamableHTTPClientTransport(new URL(transport.url), {
    requestInit: { headers: values, redirect: 'error' },
    ...(record.oauth && !transport.headers && { authProvider: oauth(account(record), signal, undefined, vault(), transport.oauth) }),
    fetch: guardedFetch(transport.url, signal),
  });
}

const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 24);
async function enumerate(client: Client, record: McpRecord, signal: AbortSignal): Promise<Catalog> {
  const tools: Tool[] = [];
  const seen = new Set<string>();
  let bytes = 0;
  let cursor: string | undefined;
  let pages = 0;
  do {
    if (++pages > 32) throw new Error('Too many pages');
    const page = await client.listTools({ cursor }, { signal, timeout: 8000 });
    for (const item of page.tools) {
      if (seen.size >= 512 || seen.has(item.name) || !/^[\w.-]{1,128}$/.test(item.name)) throw new Error('Invalid catalog');
      seen.add(item.name);
      const ui = item._meta?.ui as { resourceUri?: unknown; visibility?: unknown } | undefined;
      // A tool meant only for its page is not one for the agent.
      if (Array.isArray(ui?.visibility) && !ui.visibility.includes('model')) continue;
      const page = ui?.resourceUri ?? item._meta?.['ui/resourceUri'];
      if (!fitsJsonBudget(item.inputSchema, agentToolLimits.toolSchemaBytes)) continue;
      const inputSchema = jsonSchema.parse(item.inputSchema);
      bytes += Buffer.byteLength(JSON.stringify(inputSchema)) + Buffer.byteLength(item.description?.slice(0, 1024) ?? '');
      if (bytes > 2_097_152) throw new Error('Catalog exceeds budget');
      tools.push({
        id: 'mcp.' + record.id + '.' + hash(JSON.stringify([record.id, item.name, inputSchema, item.description])),
        title: (record.name + ' / ' + item.name).slice(0, 120), upstream: item.name,
        description: (item.description ?? item.name).slice(0, 1024), sideEffects: 'write', inputSchema,
        ...(typeof page === 'string' && page.startsWith('ui://') && { page }),
      });
    }
    cursor = page.nextCursor;
  } while (cursor);
  return { tools, at: Date.now(), paged: pages > 1 };
}

/** What the agent reads. Pictures and sound would reach it as text, so they are only named. */
function readable(content: unknown) {
  if (!Array.isArray(content)) return content;
  return content.map((block: { type?: unknown }) => block.type === 'image' || block.type === 'audio'
    ? { type: 'text', text: `[${block.type} left out]` } : block);
}

function failure(content: unknown) {
  const text = Array.isArray(content) ? content.flatMap((block: { type?: unknown; text?: unknown }) =>
    block.type === 'text' && typeof block.text === 'string' ? [block.text] : []).join('\n').trim() : '';
  return new ToolError(text ? 'The server reported an error: ' + text : 'The server reported an error without a reason.');
}

/** The page a tool names, with what it was called with. Nothing when it breaks a limit: the text result still stands. */
async function appPage(client: Client, server: string, tool: Tool, input: unknown, result: unknown, signal: AbortSignal): Promise<AppPage | undefined> {
  const { contents: [content] } = await client.readResource({ uri: tool.page! }, { signal, timeout: 15_000 });
  if (!content || content.mimeType !== appType) return undefined;
  const html = 'text' in content ? content.text as string : Buffer.from(content.blob as string, 'base64').toString('utf8');
  if (!html || html.length > appLimits.html) return undefined;
  const declared = (content._meta?.ui as { csp?: Record<string, unknown> } | undefined)?.csp ?? {};
  // Each origin is checked by itself, so that one that is not allowed does not take the others with it.
  const origins = (value: unknown) => (Array.isArray(value) ? value : [])
    .filter((origin) => mcpApp.shape.csp.safeParse({ connectDomains: [origin] }).success).slice(0, appLimits.domains) as string[];
  const app = mcpApp.safeParse({ server: hash(server).slice(0, 16), csp: { connectDomains: origins(declared.connectDomains), resourceDomains: origins(declared.resourceDomains) },
    input: JSON.stringify(input), result: JSON.stringify(result) });
  return app.success ? { title: tool.title, html, app: app.data } : undefined;
}

export function sessionRegistry(resolve: () => McpRecord[], scope: Scope, test = false): ToolRegistry {
  const sessions = new Map<string, ReturnType<typeof session>>();
  function session(record: McpRecord, lifetime: AbortSignal) {
    const key = [record.id, record.revision, scope.project].join(':');
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, lifetime]);
    let client: Client | undefined;
    let pending: Promise<void> | undefined;
    let tools: Tool[] = [];
    let stale = false;
    let loading: Promise<void> | undefined;
    const entry = { id: record.id, scope, stop: () => controller.abort() };
    running.add(entry);
    signal.addEventListener('abort', () => {
      running.delete(entry);
      sessions.delete(record.id);
      void client?.close().catch(() => {});
      tools = [];
    }, { once: true });
    async function load(from: Client, deadline: AbortSignal) {
      stale = false;
      let catalog: Catalog;
      try { catalog = await enumerate(from, record, deadline); } catch (error) { stale = true; throw error; }
      signal.throwIfAborted();
      tools = catalog.tools;
      health.set(record.id, { tools: tools.map(t => t.upstream), status: tools.length ? 'Catalog loaded' : 'No compatible tools' });
      // The list changed again while it was read, so it is not one to keep for later sessions.
      if (stale) return;
      if (catalogs.size >= 128) catalogs.delete(catalogs.keys().next().value!);
      catalogs.set(key, catalog);
    }
    /** Reads the list again after the server said that it changed. The connection and its calls carry on. */
    async function refresh() {
      if (!loading && stale && client) {
        loading = load(client, AbortSignal.any([signal, AbortSignal.timeout(12000)])).finally(() => { loading = undefined; });
      }
      await loading;
    }
    async function start() {
      const current = new Client({ name: 'Yokai', version: '1.0.0' }, { capabilities });
      client = current;
      current.onclose = () => { if (client === current) client = undefined; };
      current.setNotificationHandler(ToolListChangedNotificationSchema, () => {
        stale = true;
        forgetCatalogs(record.id);
      });
      try {
        const deadline = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
        await current.connect(await connection(record, signal), { signal: deadline, timeout: 8000 });
        await load(current, deadline);
      } catch (error) {
        if (!signal.aborted) health.set(record.id, refused(record, error) ? signIn : { tools: [], status: 'Could not connect. Check setup or sign in.' });
        await current.close().catch(() => {});
        client = undefined;
        tools = [];
      }
    }
    async function connect() {
      if (!pending && !client) pending = start().finally(() => { pending = undefined; });
      await pending;
    }
    return {
      record, signal,
      list: () => tools,
      refresh,
      async prepare() {
        const cached = catalogs.get(key);
        if (!test && 'command' in record.transport && !record.transport.eager && cached?.tools.length &&
          !cached.paged && Date.now() - cached.at < 14_400_000) {
          tools = cached.tools;
          if (Date.now() - cached.at >= 900_000) void connect();
        } else await connect();
      },
      async invoke(id: string, input: unknown, turn: AbortSignal, show?: (page: AppPage) => void) {
        const active = AbortSignal.any([signal, turn]);
        active.throwIfAborted();
        await connect();
        await refresh();
        active.throwIfAborted();
        const tool = tools.find(t => t.id === id);
        if (!client || !tool || !resolve().some(r => r.id === record.id && r.revision === record.revision)) throw new Error('Server changed');
        const result = await client.callTool({ name: tool.upstream, arguments: input as Record<string, unknown> }, undefined,
          { signal: active, timeout: 60_000 }).catch((error: unknown) => {
          active.throwIfAborted();
          if (refused(record, error)) {
            health.set(record.id, signIn);
            throw new ToolError('The server needs the person to sign in again. The call did not run.');
          }
          if (error instanceof McpError && error.code !== Number(ErrorCode.RequestTimeout) && error.code !== Number(ErrorCode.ConnectionClosed)) {
            throw new ToolError(error.message);
          }
          throw new ToolError('The server did not answer. The call may still have taken effect, so check before repeating it.');
        });
        active.throwIfAborted();
        // A call can itself change the list, such as one that turns on more tools.
        void refresh().catch(() => {});
        if (result.isError) throw failure(result.content);
        if (tool.page && show) {
          const page = await appPage(client, record.id, tool, input, result, active).catch(() => undefined);
          active.throwIfAborted();
          if (page) show(page);
        }
        return result.structuredContent ?? readable(result.content);
      },
    };
  }
  const current = () => resolve().flatMap(record => {
    const active = sessions.get(record.id);
    return active?.record.revision === record.revision ? [active] : [];
  });
  return {
    managedMcp: true,
    async prepare(lifetime) {
      lifetime.throwIfAborted();
      await Promise.all(resolve().map(async record => {
        const existing = sessions.get(record.id);
        if (existing) return existing.refresh().catch(() => {});
        const active = session(record, lifetime);
        sessions.set(record.id, active);
        await active.prepare();
      }));
    },
    list: () => current().flatMap(active => active.list()),
    cancellation: id => current().find(active => active.list().some(t => t.id === id))?.signal,
    async invoke(id, input, signal, show) {
      const active = current().find(s => s.list().some(t => t.id === id));
      if (!active) throw new Error('Tool unavailable');
      return active.invoke(id, input, signal, show);
    },
  };
}
