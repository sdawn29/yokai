import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { mcpConfig, mcpRecord, YokaiError } from '@yokai/workbench-contract';
import type { Actions, McpRecord } from '@yokai/workbench-contract';
import { account, login, vault } from './mcp-auth';
import { health, revoke, sessionRegistry, variables } from './mcp-client';
import type { Scope } from './mcp-client';
import { desktopHost, fromDevice, withDialog } from './host';
import { launch } from './launch';
import { discoverServers } from './mcp-discovery';

const schema = z.strictObject({
  version: z.literal(1), servers: z.array(mcpRecord).max(64),
  overrides: z.record(z.string().regex(/^(project|thread):[a-f0-9-]+:[a-f0-9-]+$/), z.boolean()),
});
type Settings = z.infer<typeof schema>;
let settings: Settings = { version: 1, servers: [], overrides: {} };
let broken = false;
const file = () => path.join(launch().profile, 'mcp-servers.json');
export async function loadMcp() {
  try {
    const loaded = schema.parse(JSON.parse(await readFile(file(), 'utf8')));
    if (new Set(loaded.servers.map(s => s.id)).size !== loaded.servers.length ||
      new Set(loaded.servers.map(s => [s.project, s.name].join(':'))).size !== loaded.servers.length) throw new Error();
    settings = loaded;
    broken = false;
  } catch (error) { broken = (error as NodeJS.ErrnoException).code !== 'ENOENT'; }
}
let changed = () => {};
/** Told when the tools on offer may differ, however the change was made, an agent's own proposal included. */
export function onMcpChange(listener: () => void) { changed = listener; }
export function stopMcp() { for (const record of settings.servers) revoke(record.id); }

export function selection(state: Settings, { project, thread }: Scope) {
  return state.servers.filter(server => server.project === project || (!server.project &&
    !state.servers.some(other => other.project === project && project && other.name === server.name))).map(server => {
    const local = project ? state.overrides['project:' + project + ':' + server.id] : undefined;
    const turn = thread ? state.overrides['thread:' + thread + ':' + server.id] : undefined;
    return { ...server, effective: server.enabled && (turn ?? local ?? true),
      overridden: (thread ? turn : local) !== undefined,
      tools: health.get(server.id)?.tools ?? [], status: health.get(server.id)?.status ?? '',
      ...(health.get(server.id)?.signIn && { signIn: true }) };
  });
}

export function toolsFor(scope: Scope, enabled: () => boolean) {
  const registry = sessionRegistry(() => enabled() ? selection(settings, scope).filter(s => s.effective) : [], scope);
  const proposal = {
    id: 'yokai.mcp.propose', title: 'Propose MCP server', sideEffects: 'write' as const,
    description: 'Propose a server for host review. Use transport {command,args,env} or {url,headers}. ' +
      'Use variable references for secrets. Never include credentials.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, transport: { type: 'object' } },
      required: ['name', 'transport'], additionalProperties: false },
  };
  const canPropose = () => enabled() && !fromDevice() && desktopHost() && Boolean(scope.thread);
  return {
    ...registry,
    list: () => canPropose() ? [...registry.list(), proposal] : registry.list(),
    async invoke(id: string, input: Parameters<typeof registry.invoke>[1], signal: AbortSignal, show?: Parameters<typeof registry.invoke>[3]) {
      if (id !== proposal.id) return registry.invoke(id, input, signal, show);
      if (!canPropose()) throw new Error('Unavailable');
      signal.throwIfAborted();
      const config = mcpConfig.omit({ project: true }).parse(input);
      await manageMcp({ action: 'save', config: { ...config, project: scope.project } }, signal);
      return { message: 'Server saved. Set credentials in Settings and start a new session.' };
    },
  };
}

async function clearSecrets(record: McpRecord) {
  for (const key of [...(record.oauth ? ['tokens', 'client'] : []), ...variables(record).map(name => 'var:' + name)]) {
    await vault().remove(account(record) + ':' + key);
  }
}

type Command = Actions['mcp']['args'];
const enter = promisify(execFile);
async function change(args: Exclude<Command, { action: 'list' | 'discover' }>, signal?: AbortSignal) {
  const next = structuredClone(settings);
  const ref = args.action === 'save' ? args.previous : args;
  const record = next.servers.find(r => r.id === ref?.id && r.revision === ref.revision);
  if (ref && !record) throw new YokaiError('NOT_FOUND', 'Server changed. Refresh Tools.');
  let removeSecrets = false;
  if (args.action === 'save') {
    const config = args.config;
    if (JSON.stringify(config.transport).length > 8192) throw new YokaiError('INVALID_INPUT', 'Configuration is too long to review.');
    if (next.servers.some(r => r !== record && r.name === config.name && r.project === config.project)) {
      throw new YokaiError('INVALID_INPUT', 'Choose a unique server name.');
    }
    const accepted = await withDialog(host => host.confirm({
      title: 'Trust ' + config.name + '?', confirm: 'Trust server',
      details: ['command' in config.transport ? 'This runs a local program with your permissions, including when testing.' :
        'This server receives approved tool arguments.', JSON.stringify(config.transport, null, 2)],
    }));
    signal?.throwIfAborted();
    if (!accepted) throw new YokaiError('CANCELLED', 'Server setup cancelled.');
    if (record) { next.servers.splice(next.servers.indexOf(record), 1); removeSecrets = true; }
    next.servers.push({ ...config, enabled: record?.enabled ?? true, id: randomUUID(), revision: randomUUID() });
  } else if (record) {
    if (args.action === 'test') {
      const lifetime = new AbortController();
      try { await sessionRegistry(() => [record], { project: record.project }, true).prepare?.(lifetime.signal); }
      finally { lifetime.abort(); }
      // A session that started while the server was unreachable has none of its tools.
      changed();
      return;
    }
    if (args.action === 'remove') {
      const agreed = await withDialog(host => host.confirm({ title: 'Remove ' + record.name + '?',
        details: ['Removes the configuration, saved credentials and overrides on this Mac.'], danger: true, confirm: 'Remove' }));
      if (!agreed) return;
      next.servers.splice(next.servers.indexOf(record), 1);
      removeSecrets = true;
    } else if (args.action === 'toggle') {
      const scope = args.thread ? 'thread:' + args.thread : args.project ? 'project:' + args.project : undefined;
      if (scope) {
        const key = scope + ':' + record.id;
        if (args.enabled === null) delete next.overrides[key];
        else next.overrides[key] = args.enabled;
      } else record.enabled = args.enabled ?? true;
    } else if (args.action === 'secret') {
      const variable = args.variable;
      if (!variable || !variables(record).includes(variable)) throw new Error();
      await withDialog(async (_, signal) => {
        const { stdout } = await enter('/usr/bin/osascript', ['-e',
          'text returned of (display dialog "Save ' + variable + ' for ' + record.name + '" with title "Yokai MCP" default answer "" with hidden answer)',
        ], { signal, timeout: 120000, maxBuffer: 8192, env: {} });
        const value = stdout.trimEnd();
        if (!value) throw new Error();
        await vault().save(account(record) + ':var:' + variable, value);
      });
    } else if (args.action === 'login' && 'url' in record.transport) {
      const { url, oauth: registered } = record.transport;
      await withDialog((host, signal) => login(account(record), url, host, signal, registered));
      record.oauth = true;
    } else if (args.action === 'logout') {
      revoke(record.id);
      await clearSecrets(record);
      delete record.oauth;
    }
    if (args.action !== 'toggle' || (!args.thread && !args.project)) record.revision = randomUUID();
  }
  if (removeSecrets && record) {
    for (const key of Object.keys(next.overrides)) if (key.endsWith(':' + record.id)) delete next.overrides[key];
  }
  schema.parse(next);
  const temp = file() + '.' + randomUUID();
  await writeFile(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
  await rename(temp, file());
  settings = next;
  if (record) {
    if (args.action === 'toggle' && (args.thread || args.project)) revoke(record.id, args);
    else revoke(record.id);
  }
  if (args.action === 'save' && args.config.project) {
    const shadowed = next.servers.find(r => !r.project && r.name === args.config.name);
    if (shadowed) revoke(shadowed.id, { project: args.config.project });
  }
  if (removeSecrets && record) await clearSecrets(record);
  changed();
}

let busy = false;
export async function manageMcp(args: Command, signal?: AbortSignal): Promise<Actions['mcp']['result']> {
  if (fromDevice()) {
    if (args.action !== 'list') throw new YokaiError('FORBIDDEN', 'Manage servers on this Mac.');
    return { servers: [], found: [], summaries: selection(settings, args).map(({ id, name, effective, status, signIn }) =>
      ({ id, name, effective, status, signIn })) };
  }
  if (broken) throw new YokaiError('INTERNAL', 'Could not read mcp-servers.json. Repair the profile and restart.');
  if (args.action === 'list') return { servers: selection(settings, args), found: [] };
  if (args.action === 'discover') return { servers: [], found: await discoverServers() };
  if (busy) throw new YokaiError('BUSY', 'Another server is being configured.');
  busy = true;
  try {
    await change(args, signal);
    return { servers: [], found: [] };
  } catch (error) {
    if (error instanceof YokaiError) throw error;
    throw new YokaiError('INTERNAL', 'Could not complete MCP setup. Check the server and Keychain.');
  } finally { busy = false; }
}

/** The local headless socket accepts a secret only for an unambiguous configured target. */
export function mcpTokenTarget(id: string) {
  const matching = settings.servers.flatMap(record => variables(record)
    .filter(variable => record.name + ':' + variable === id).map(variable => ({ record, variable })));
  if (matching.length !== 1) throw new YokaiError('NOT_FOUND', 'Use a unique server:VARIABLE from Tools.');
  const { record, variable } = matching[0]!;
  return {
    endpoint: 'url' in record.transport ? record.transport.url : record.transport.command,
    async save(token: string) {
      if (!settings.servers.includes(record)) throw new YokaiError('NOT_FOUND', 'Server changed.');
      await vault().save(account(record) + ':var:' + variable, token);
      revoke(record.id);
      changed();
    },
  };
}
