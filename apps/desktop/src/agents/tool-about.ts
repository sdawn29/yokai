import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { agentActivityLimits as limits } from '@yokai/workbench-contract';
import type { AgentToolCall } from '@yokai/workbench-contract';

/* What a call did, in the same terms for every agent. An adapter says what only it knows; `describeCall` adds the rest. */

type About = NonNullable<AgentToolCall['about']>;
type Fields = Record<string, unknown>;

export const fields = (value: unknown): Fields => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};

function line(value: unknown, limit: number = limits.label) {
  if (typeof value !== 'string') return undefined;
  return stripVTControlCharacters(value.slice(0, limit * 4)).replace(/\s+/g, ' ').trim().slice(0, limit) || undefined;
}

/** Undefined without a subject, so the row falls back to the agent's title. */
export function about(action: About['action'], subject: unknown, more: { place?: unknown; argument?: unknown; purpose?: unknown } = {}): About | undefined {
  const named = line(subject);
  if (!named) return undefined;
  const [place, argument, purpose] = [line(more.place), line(more.argument), line(more.purpose)];
  return { action, subject: named, ...(place && { place }), ...(argument && { argument }), ...(purpose && { purpose }) };
}

/** A file or folder by its name, with where it is beside it. */
export function aboutPath(action: About['action'], target: unknown) {
  if (typeof target !== 'string' || !target.trim()) return undefined;
  return about(action, path.basename(target) || target, { place: path.dirname(target) });
}

/** An address without its scheme, query or sign-in. */
export function aboutPage(address: unknown) {
  const url = typeof address === 'string' ? URL.parse(address) : null;
  return about('fetch', url ? `${url.host.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}` : address);
}

/** `get_issue` and `getIssue` as Get issue. */
export function readableName(name: string) {
  const words = name.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const secret = /token|secret|passw|credential|api.?key|auth|cookie/i;

/** The first short thing a tool was given, such as an issue key. Never one whose name says it is a secret. */
function firstArgument(input: unknown) {
  return Object.entries(fields(input)).flatMap(([key, value]) => {
    if (secret.test(key) || (typeof value !== 'string' && typeof value !== 'number')) return [];
    const text = String(value).trim();
    return text && text.length <= 60 && !text.includes('\n') ? [text] : [];
  })[0];
}

/** A tool of a connected server. Yokai's own tools do not name it. */
export function aboutTool(server: string | undefined, tool: string, input: unknown) {
  const own = server?.toLowerCase() === 'yokai';
  if (own && tool === 'show_html') return about('page', fields(input).title);
  return about('tool', readableName(tool), { place: own || !server ? undefined : readableName(server), argument: firstArgument(input) });
}

export const counted = (value: unknown, noun: string, many = `${noun}s`) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? `${value} ${value === 1 ? noun : many}` : undefined;

/** A folder as the thread's reader knows it: from the project, or by its last two names when it is elsewhere. */
function folderName(folder: string, roots: readonly string[]) {
  if (!path.isAbsolute(folder)) {
    const relative = path.normalize(folder);
    return relative === '.' ? undefined : relative;
  }
  for (const [index, root] of roots.entries()) {
    const relative = path.relative(root, folder);
    if (relative === '..' || relative.startsWith(`..${path.sep}`)) continue;
    // Only a second folder needs its name said.
    return (index ? path.join(path.basename(root), relative) : relative) || undefined;
  }
  return folder.split(path.sep).filter(Boolean).slice(-2).join('/') || undefined;
}

const inFolder: readonly About['action'][] = ['search', 'find', 'list', 'read', 'edit', 'delete', 'move'];

function placed({ place, ...rest }: About, roots: readonly string[]): About | undefined {
  // An agent that lists the project itself names it by a dot.
  if (rest.subject === '.' && !roots[0]) return undefined;
  if (rest.subject === '.') return { ...rest, subject: path.basename(roots[0]!) };
  if (!place || !inFolder.includes(rest.action)) return place ? { ...rest, place } : rest;
  const folder = folderName(place, roots);
  return folder ? { ...rest, place: folder } : rest;
}

/** What the call's own kind, files and command say. */
function known({ kind, diffs, paths, command, about }: AgentToolCall) {
  if (kind === 'execute' && (!about || about.action === 'run')) return aboutCommand(command, about?.purpose);
  if ((kind === 'read' || kind === 'edit') && (!about || about.action === kind)) return aboutPath(kind, diffs?.[0]?.path ?? paths?.[0]?.path);
  return undefined;
}
const aboutCommand = (command: string | undefined, purpose: string | undefined) => about('run', command, { purpose });

const resultLimit = 120;

/** The line that says how a command went: the last one, or for a failure the last that names it. */
function outcome({ status, about, output, terminalOutput }: AgentToolCall) {
  const command = about?.action === 'run';
  if (status !== 'failed' && !(status === 'completed' && command)) return undefined;
  const text = terminalOutput ?? output;
  if (!text || /^\s*[{[]/.test(text)) return undefined;
  const lines = stripVTControlCharacters(text).replace(/<\/?tool_use_error>/g, '').split('\n').map((entry) => entry.trim()).filter((entry) => /[\p{L}\p{N}]/u.test(entry));
  const said = lines.filter((entry) => !/^(Exit code \d+|No output)$/i.test(entry));
  if (status === 'completed') return line(said.at(-1), resultLimit);
  return line(command ? [...said].reverse().find((entry) => /error|fail|denied|not found|cannot|fatal/i.test(entry)) ?? said.at(-1) ?? lines.at(-1) : lines[0], resultLimit);
}

/** The call with what its row says: the folder beside its file, and how a command or a failed call ended. */
export function describeCall(call: AgentToolCall, roots: readonly string[]): AgentToolCall {
  const said = known(call) ?? call.about;
  const described = { ...call, about: said && placed(said, roots) };
  return { ...described, result: call.result ?? outcome(described) };
}
