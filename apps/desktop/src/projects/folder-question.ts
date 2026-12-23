/** What a folder would run once trusted, read from its own settings without running any of it. */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { agentProviderNames } from '@yokai/workbench-contract';
import type { AgentProvider, Confirmation, ConfirmationRow, GitAction } from '@yokai/workbench-contract';
import { visible } from '../agents/approval-view';
import { git } from './workspace-changes';

/** What the person did that needs the folder: started an agent, or a Git action. */
export type TrustCause = { provider: AgentProvider | undefined } | { action: GitAction };

const limits = { bytes: 256 * 1024, files: 32, lines: 100, line: 2000, waitMs: 5000 } as const;

type Reader = 'claude' | 'codex' | 'cursor' | 'grok';
type Json = Record<string, unknown>;
type Finding = ConfirmationRow & { readers: readonly Reader[] };

const object = (value: unknown): Json | undefined => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : undefined;
const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
const either = (readers: readonly Reader[]) => new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(readers.map((id) => agentProviderNames[id]));

/** Everything here is the folder's own text, so nothing in it may hide, and what is left out is said. */
function shown(lines: readonly string[]) {
  const kept = lines.slice(0, limits.lines).map((line) => visible(line.length > limits.line
    ? `${line.slice(0, limits.line)} (${line.length - limits.line} more characters)` : line));
  return lines.length > kept.length ? [...kept, `${lines.length - kept.length} more not shown`] : kept;
}

/** Undefined when there is no such file. Throws when there is one that cannot be read. */
async function text(filename: string) {
  const info = await stat(filename).catch((error: { code?: unknown }) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  });
  if (!info) return undefined;
  if (!info.isFile() || info.size > limits.bytes) throw new Error('Not a readable settings file');
  return readFile(filename, 'utf8');
}

async function json(filename: string) {
  const content = await text(filename);
  if (content === undefined) return undefined;
  const value = object(JSON.parse(content));
  if (!value) throw new Error('Expected an object');
  return value;
}

/** A section that is there but has another shape is one Yokai cannot vouch for. */
function section(settings: Json, name: string) {
  if (settings[name] === undefined) return {};
  const value = object(settings[name]);
  if (!value) throw new Error(`Unexpected ${name}`);
  return value;
}

function commandOf(entry: Json) {
  if (typeof entry.command === 'string') return [entry.command, ...(Array.isArray(entry.args) ? entry.args.map(String) : [])].join(' ');
  return typeof entry.url === 'string' ? entry.url : JSON.stringify(entry);
}

/** Claude Code, Codex and Grok Build nest handlers under a matcher; Cursor lists them directly. */
function hookLines(settings: Json) {
  return Object.entries(section(settings, 'hooks')).flatMap(([event, entries]) => {
    if (!Array.isArray(entries)) throw new Error('Unexpected hooks');
    return entries.flatMap((entry) => {
      const group = object(entry);
      if (!group) throw new Error('Unexpected hook');
      const handlers = Array.isArray(group.hooks) ? group.hooks.map((handler) => object(handler) ?? {}) : [group];
      return handlers.map((handler) => `${event}: ${commandOf(handler)}`);
    });
  });
}

function serverLines(settings: Json) {
  return Object.entries(section(settings, 'mcpServers')).flatMap(([name, value]) => {
    const server = object(value);
    if (!server) throw new Error('Unexpected server');
    return [`${name}: ${commandOf(server)}`, ...(typeof server.headersHelper === 'string' ? [`${name} headers: ${server.headersHelper}`] : [])];
  });
}

const helpers = ['apiKeyHelper', 'awsAuthRefresh', 'awsCredentialExport', 'gcpAuthRefresh', 'otelHeadersHelper'];

const hooks = (file: string, readers: readonly Reader[], settings: Json): Finding[] => {
  const lines = hookLines(settings);
  return lines.length ? [{ readers, icon: 'hook', title: count(lines.length, 'hook'), file, runs: shown(lines),
    note: `${lines.length === 1 ? 'Runs' : 'Run'} while ${either(readers)} works${readers.includes('codex') ? ', once reviewed in Codex' : ''}` }] : [];
};
const servers = (file: string, readers: readonly Reader[], settings: Json): Finding[] => {
  const total = Object.keys(section(settings, 'mcpServers')).length;
  return total ? [{ readers, icon: 'server', title: count(total, 'MCP server'), note: `${total === 1 ? 'Starts' : 'Start'} with ${either(readers)}`, file, runs: shown(serverLines(settings)) }] : [];
};
const rules = (file: string, readers: readonly Reader[], settings: Json): Finding[] => {
  const allow = section(settings, 'permissions').allow ?? [];
  if (!Array.isArray(allow)) throw new Error('Unexpected rules');
  return allow.length ? [{ readers, icon: 'rule', title: count(allow.length, 'allow rule'), note: `${either(readers)} may do these without asking`, file, runs: shown(allow.map(String)) }] : [];
};
const helperCommands = (file: string, settings: Json): Finding[] => {
  const lines = helpers.flatMap((name) => typeof settings[name] === 'string' ? [`${name}: ${settings[name]}`] : []);
  return lines.length ? [{ readers: ['claude'], icon: 'program', title: count(lines.length, 'helper command'), note: `${lines.length === 1 ? 'Runs' : 'Run'} when Claude Code signs in or reports usage`, file, runs: shown(lines) }] : [];
};

const claude = (file: string, settings: Json) => [
  // Cursor and Grok Build run Claude Code's hooks too, unless turned off there. Grok Build also takes its rules.
  ...hooks(file, ['claude', 'cursor', 'grok'], settings), ...helperCommands(file, settings), ...rules(file, ['claude', 'grok'], settings),
];
const jsonFiles: Record<string, (file: string, settings: Json) => Finding[]> = {
  '.claude/settings.json': claude,
  '.claude/settings.local.json': claude,
  '.mcp.json': (file, settings) => servers(file, ['claude', 'grok'], settings),
  '.codex/hooks.json': (file, settings) => hooks(file, ['codex'], settings),
  '.cursor/hooks.json': (file, settings) => hooks(file, ['cursor'], settings),
  '.cursor/mcp.json': (file, settings) => servers(file, ['cursor', 'grok'], settings),
  '.cursor/cli.json': (file, settings) => rules(file, ['cursor'], settings),
};
const tomlFiles: Record<string, Reader> = { '.codex/config.toml': 'codex', '.grok/config.toml': 'grok' };

/** Shown as written. ponytail: no TOML parser; add one if these should be split into hooks, servers and rules. */
function toml(file: string, reader: Reader, content: string): Finding[] {
  const lines = content.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith('#'));
  return lines.length ? [{ readers: [reader], icon: 'settings', title: `${agentProviderNames[reader]} settings`, note: 'Can add hooks, MCP servers and permission rules', file, runs: shown(lines) }] : [];
}

async function gitHooks(folder: string, signal: AbortSignal) {
  const ask = async (...args: string[]) => (await git(folder, args, signal)).toString('utf8').trim();
  const top = await ask('rev-parse', '--show-toplevel').catch(() => { signal.throwIfAborted(); return undefined; });
  if (!top) return [];
  // The last value is the /dev/null that reads are made with; the one before it is the repository's or the person's.
  const configured = (await ask('config', '--type=path', '--get-all', 'core.hooksPath')).split('\n').at(-2);
  let directory = path.resolve(top, configured || path.join(await ask('rev-parse', '--path-format=absolute', '--git-common-dir'), 'hooks'));
  // Husky points Git at stubs, each of which runs the file of its name one folder up.
  const husky = path.basename(directory) === '_' && path.basename(path.dirname(directory)) === '.husky';
  if (husky) directory = path.dirname(directory);
  const names = await readdir(directory).catch((error: { code?: unknown }) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
    throw error;
  });
  const found: { name: string; line: string }[] = [];
  for (const name of names.filter((entry) => /^[a-z][a-z0-9-]*$/.test(entry)).sort()) {
    const filename = path.join(directory, name);
    const info = await stat(filename).catch(() => undefined);
    // Git skips a hook that is not executable. Husky runs its own through a shell.
    if (!info?.isFile() || !husky && process.platform !== 'win32' && !(info.mode & 0o111)) continue;
    const content = info.size > limits.bytes ? '\0' : await readFile(filename, 'utf8');
    const lines = content.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith('#'));
    found.push({ name, line: `${name}: ${content.includes('\0') ? 'a program' : lines.length === 1 ? lines[0]!.trim() : `a script of ${count(lines.length, 'line')}`}` });
  }
  const within = path.relative(top, directory);
  return found.map((hook) => ({ ...hook, file: within.startsWith('..') ? directory : within }));
}

type GitHook = Awaited<ReturnType<typeof gitHooks>>[number];
interface Found { findings: Finding[]; hooks: GitHook[]; unread: string[] }

export async function inspectFolder(folder: string): Promise<Found> {
  const found: Found = { findings: [], hooks: [], unread: [] };
  const signal = AbortSignal.timeout(limits.waitMs);
  const late = new Promise<never>((_resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('Took too long')), { once: true }); });
  const attempt = async <T>(name: string, read: Promise<T>) => {
    try {
      return await Promise.race([read, late]);
    } catch {
      found.unread.push(name);
      return undefined;
    }
  };
  const grokHooks = (await attempt('.grok/hooks', readdir(path.join(folder, '.grok/hooks')).catch((error: { code?: unknown }) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
    throw error;
  })) ?? []).filter((name) => name.endsWith('.json')).sort();
  if (grokHooks.length > limits.files) found.unread.push('all of .grok/hooks');
  const readers = {
    ...jsonFiles,
    ...Object.fromEntries(grokHooks.slice(0, limits.files).map((name) => [`.grok/hooks/${name}`, (file: string, settings: Json) => hooks(file, ['grok'], settings)])),
  };
  const reads = [
    ...Object.entries(readers).map(([file, read]) => attempt(file, json(path.join(folder, file)).then((settings) => settings ? read(visible(file), settings) : []))),
    ...Object.entries(tomlFiles).map(([file, reader]) => attempt(file, text(path.join(folder, file)).then((content) => content ? toml(file, reader, content) : []))),
  ];
  const [git, ...settings] = await Promise.all([attempt('its Git hooks', gitHooks(folder, signal)), ...reads]);
  // Reads end in any order.
  found.unread.sort();
  found.hooks = git ?? [];
  found.findings = settings.flatMap((entry) => entry ?? []);
  return found;
}

const committing = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit'];
/** Git runs these for almost anything that writes. */
const always = ['reference-transaction', 'post-index-change'];

/** The hooks an action runs, for the actions people take most. Any other lists every hook. */
function hooksOf(action: GitAction): { name: string; hooks: string[] } | undefined {
  switch (action.type) {
    case 'commit': return { name: 'commit', hooks: [...committing, ...(action.push ? ['pre-push'] : []), ...(action.newBranch ? ['post-checkout'] : [])] };
    case 'push': return { name: 'push', hooks: ['pre-push'] };
    case 'pull': return { name: 'pull', hooks: [...committing, 'pre-merge-commit', 'post-merge', 'pre-rebase', 'post-checkout', 'post-rewrite'] };
    case 'switch': case 'createBranch': return { name: 'branch change', hooks: ['post-checkout'] };
    default: return undefined;
  }
}

const gitRow = (hooks: readonly GitHook[], note: string): ConfirmationRow[] => hooks.length
  ? [{ icon: 'git', title: count(hooks.length, 'Git hook'), note, file: visible(hooks[0]!.file), runs: shown(hooks.map(({ line }) => line)) }] : [];
const row = ({ icon, title, note, file, runs }: Finding): ConfirmationRow => ({ icon, title, note, file, runs });
const later = 'For when you or an agent uses Git here';

/** Asks to trust these folders, with what the cause would run ahead of what other agents and Git could. */
export async function folderQuestion(folders: readonly string[], cause: TrustCause, othersTrusted = false): Promise<Confirmation> {
  const found = await Promise.all(folders.map(async (folder) => ({ folder, ...await inspectFolder(folder) })));
  const several = folders.length > 1;
  const agent = 'provider' in cause && cause.provider ? agentProviderNames[cause.provider] : 'An agent';
  let groups: { label: string; rows: ConfirmationRow[] }[];
  let reason: string;
  if ('action' in cause) {
    const own = hooksOf(cause.action);
    const runs = found.flatMap(({ hooks: all }) => all.filter(({ name }) => !own || own.hooks.includes(name) || always.includes(name)));
    const rest = found.flatMap(({ hooks: all }) => all.filter((hook) => !runs.includes(hook)));
    groups = [
      { label: own ? `This ${own.name} can run` : 'Git can run', rows: gitRow(runs, own ? `Run by this ${own.name}` : later) },
      { label: 'Agents and Git can run later', rows: [...found.flatMap(({ findings }) => findings.map(row)), ...gitRow(rest, later)] },
    ];
    reason = own ? `Your ${own.name} is about to run in this repository.` : 'Git is about to change this repository.';
  } else {
    const mine = (finding: Finding) => finding.readers.some((reader) => reader === cause.provider);
    groups = several
      ? found.map(({ folder, findings, hooks: all }) => ({ label: visible(folder), rows: [...findings.filter(mine), ...findings.filter((finding) => !mine(finding))].map(row).concat(gitRow(all, later)) }))
      : [
        { label: `${agent} can run`, rows: found.flatMap(({ findings }) => findings.filter(mine).map(row)) },
        { label: 'Other agents and Git can run', rows: found.flatMap(({ findings, hooks: all }) => [...findings.filter((finding) => !mine(finding)).map(row), ...gitRow(all, later)]) },
      ];
    reason = `${agent} is about to start in ${several ? 'these folders' : 'this folder'}.${othersTrusted ? ' The project’s other folders are already trusted.' : ''}`;
  }
  if (!several) {
    groups = groups.filter(({ rows }) => rows.length);
    // The first thing that would run is in view without a click.
    const first = groups[0]?.rows[0];
    if (first) first.open = true;
  }
  const unread = found.flatMap(({ folder, unread: names }) => names.map((name) => several ? `${name} in ${path.basename(folder)}` : name));
  if (!groups.length && !unread.length) reason += ' Yokai found no hooks, MCP servers or allow rules in it.';
  return {
    title: several ? `Trust these ${folders.length} folders?` : `Trust ${visible(path.basename(folders[0]!) || folders[0]!)}?`,
    details: several ? [] : folders.map(visible),
    reason,
    groups,
    ...(unread.length && { notice: visible(`Yokai could not read ${new Intl.ListFormat('en-GB').format(unread)}, so more than this may run.`) }),
    body: `Trust covers every agent and Git action in ${several ? 'these folders' : 'this folder'}, including plugins, skills and anything added later, which are not listed. ` +
      'You can revoke it in Settings, under Permissions.',
    confirm: several ? 'Trust folders' : 'Trust folder',
  };
}
