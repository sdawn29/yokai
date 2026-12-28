import { mcpConfig, mcpValueAllowed } from '@yokai/workbench-contract';
import type { McpConfig } from '@yokai/workbench-contract';

type Transport = McpConfig['transport'];
export interface McpField { key: string; value: string }
export type McpSource = 'url' | 'command' | 'json' | 'agents';

/** What the server dialog holds. `base` keeps the settings the form has no field for, such as an OAuth client. */
export interface McpDraft {
  source: McpSource;
  name: string;
  /** Set once the name is typed or comes with the server, so it is no longer suggested. */
  named: boolean;
  url: string;
  command: string;
  text: string;
  fields: McpField[];
  base?: Transport;
}

export const emptyDraft: McpDraft = { source: 'url', name: '', named: false, url: '', command: '', text: '', fields: [] };

/** A value that looks like a credential can only be a reference to one in Keychain. */
export const isSecret = (key: string) => !mcpValueAllowed(key, 'value');

/** The reference a secret is saved as. One already written, such as `Bearer ${TOKEN}`, is kept. */
export function reference({ key, value }: McpField) {
  if (value.includes('${')) return value;
  const name = key.toUpperCase().replace(/[^A-Z0-9_]/g, '_').replace(/^(?=\d)/, '_');
  return `${key.toLowerCase() === 'authorization' ? 'Bearer ' : ''}\${${name}}`;
}

const word = /(?:"[^"]*"|'[^']*'|[^\s"'])+/g;
/** Splits a command line the way a shell quotes it. Nothing is expanded. */
export function commandWords(line: string) {
  if (line.replace(word, '').trim()) return undefined;
  return (line.match(word) ?? []).map((part) => part.replace(/"([^"]*)"|'([^']*)'/g, (_, double?: string, single?: string) => double ?? single ?? ''));
}

function quote(part: string) {
  if (part && !/[\s"']/.test(part)) return part;
  return part.split('"').map((piece) => `"${piece}"`).join(`'"'`);
}
export const commandLine = (command: string, args: string[] = []) => [command, ...args].map(quote).join(' ');

/** A short name from what was typed: the host of an address, or the package a command runs. */
export function suggestName(source: McpSource, value: string) {
  const text = source === 'url' ? URL.parse(value)?.hostname.split('.').find((part) => !['mcp', 'api', 'www'].includes(part))
    : commandWords(value)?.filter((part) => !part.startsWith('-')).pop()?.split('/').at(-1)
      ?.replace(/(?<=.)@.*$/, '').replace(/^(server-|mcp-)|(-mcp-server|-mcp|-server)$/g, '');
  return (text ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').replace(/^[^a-z]+/, '').slice(0, 48);
}

/** The form for a server that is saved, pasted or found. */
export function draftOf(name: string, transport: Transport): McpDraft {
  const local = 'command' in transport;
  const source = local ? 'command' : 'url';
  const command = local ? commandLine(transport.command, transport.args) : '';
  const url = local ? '' : transport.url;
  return { ...emptyDraft, source, url, command, base: transport, name: name || suggestName(source, command || url), named: Boolean(name),
    fields: Object.entries((local ? transport.env : transport.headers) ?? {}).map(([key, value]) => ({ key, value })) };
}

const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown) => record(value) ? Object.fromEntries(Object.entries(value).filter(([, text]) => typeof text === 'string')) : {};

/**
 * One server from pasted configuration, with or without the `mcpServers` wrapper other apps write. It is not validated
 * here, so that a literal secret can still be replaced by a reference in the form.
 */
export function parseServer(text: string): McpDraft | undefined {
  let input: unknown;
  try { input = JSON.parse(text); } catch { return undefined; }
  if (!record(input)) return undefined;
  let name = '';
  let server: unknown = input;
  if (record(input.mcpServers)) {
    const entries = Object.entries(input.mcpServers);
    if (entries.length !== 1) return undefined;
    [name, server] = entries[0]!;
  }
  if (!record(server)) return undefined;
  const { command, url, args, env, headers, ...rest } = server;
  if (typeof command === 'string') {
    const list = Array.isArray(args) ? args.filter((arg): arg is string => typeof arg === 'string') : [];
    return draftOf(name.toLowerCase(), { ...rest, command, args: list, env: strings(env) } as Transport);
  }
  if (typeof url === 'string') return draftOf(name.toLowerCase(), { ...rest, url, headers: strings(headers) } as Transport);
  return undefined;
}

/** The settings the form writes itself are left out of what it keeps. */
const without = (value: object | undefined, ...keys: string[]) => Object.fromEntries(Object.entries(value ?? {})
  .filter(([key]) => !keys.includes(key)));

/** The configuration the form would write, or what is wrong with it beside the field it is about. */
export function buildServer(draft: McpDraft, project: string | undefined, taken: readonly string[]) {
  const errors: { target?: string; name?: string; fields?: string; form?: string } = {};
  const local = draft.source === 'command';
  const base = draft.base && 'command' in draft.base === local ? draft.base : undefined;
  if (!draft.name) errors.name = 'Enter a name';
  else if (!/^[a-z][a-z0-9_-]{0,47}$/.test(draft.name)) errors.name = 'Start with a letter. Use lowercase letters, numbers, - and _';
  else if (taken.includes(draft.name)) errors.name = 'A server already has this name';

  const used = draft.fields.filter(({ key, value }) => key.trim() || value);
  if (used.some(({ key }) => !key.trim())) errors.fields = 'Give every value a name';
  else if (new Set(used.map(({ key }) => key)).size !== used.length) errors.fields = 'Each name can be used once';
  const values = Object.fromEntries(used.map((field) => [field.key.trim(), isSecret(field.key) ? reference(field) : field.value]));
  const extra = used.length ? values : undefined;

  let transport: unknown;
  if (local) {
    const saved = base && 'command' in base ? base : undefined;
    // An untouched line keeps the arguments exactly, including what quoting cannot express.
    const same = saved && commandLine(saved.command, saved.args) === draft.command;
    const [command, ...args] = same ? [saved.command, ...saved.args ?? []] : commandWords(draft.command) ?? [];
    if (!draft.command.trim()) errors.target = 'Enter the command that starts the server';
    else if (!command) errors.target = 'Close every quotation mark';
    const kept = without(saved, 'args', 'env');
    transport = { ...kept, command, ...(args.length && { args }), ...(extra && { env: extra }) };
  } else {
    const url = URL.parse(draft.url.trim());
    if (!draft.url.trim()) errors.target = 'Enter the server address';
    else if (url?.protocol !== 'https:' && !(url?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
      errors.target = 'Use an https address, or http on this Mac';
    }
    const kept = without(base && 'url' in base ? base : undefined, 'headers');
    if (extra && kept.oauth) errors.fields = 'Remove the headers, or the OAuth client in JSON';
    transport = { ...kept, url: draft.url.trim(), ...(extra && { headers: extra }) };
  }
  if (Object.keys(errors).length) return { errors };
  const config = mcpConfig.safeParse({ name: draft.name, transport, ...(project && { project }) });
  if (!config.success) {
    errors.form = 'This server can’t be saved. Keep credentials out of the address and arguments, and write secrets as references such as ${TOKEN}.';
    return { errors };
  }
  return { errors, config: config.data };
}
