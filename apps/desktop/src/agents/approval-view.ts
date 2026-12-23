import os from 'node:os';
import path from 'node:path';
import { approvalView, approvalViewLimits } from '@yokai/workbench-contract';
import type { ApprovalView } from '@yokai/workbench-contract';
import { lineChanges } from './line-diff';

type File = NonNullable<ApprovalView['files']>[number];
type Input = Record<string, unknown>;

const record = (value: unknown): Input => value && typeof value === 'object' && !Array.isArray(value) ? value as Input : {};
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;
const lines = (value: string) => value ? value.replace(/\n$/, '').split('\n') : [];
const marked = (sign: string, value: readonly string[]) => value.map((line) => sign + line);
const list = <T>(items: T[]) => items.length ? items : undefined;
/** Sentence case for an argument name such as `file_path` or `pullRequest`. */
const label = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().replace(/^./, (first) => first.toUpperCase());

/** Every argument the layout has no place of its own for, so that none goes unseen. */
function otherFields(input: Input, shown: readonly string[] = []) {
  return Object.entries(input).filter(([key, value]) => !shown.includes(key) && value !== undefined && value !== null)
    .map(([key, value]) => ({ name: label(key), value: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }));
}

/** Old and new text as one diff, keeping every unchanged line. Nothing when it is too long to compare. */
function textDiff(before: string, after: string) {
  if (before.length + after.length > approvalViewLimits.text) return;
  const old = lines(before), next = lines(after);
  const out: string[] = [];
  let read = 0;
  for (const change of lineChanges(old, next)) {
    out.push(...marked(' ', old.slice(read, change.before)), ...marked('-', old.slice(change.before, change.before + change.removed)),
      ...marked('+', next.slice(change.after, change.after + change.added)));
    read = change.before + change.removed;
  }
  out.push(...marked(' ', old.slice(read)));
  return out.join('\n');
}

export function claudeApprovalView(tool: string, input: Input, { blockedPath, requester, title }:
{ blockedPath?: string; requester?: string; title?: string } = {}): ApprovalView {
  const blocked = blockedPath ? [{ name: 'Blocked path', value: blockedPath }] : [];
  const view = (parts: ApprovalView, shown: readonly string[]) =>
    ({ requester, ...parts, fields: list([...blocked, ...otherFields(input, shown)]) });
  const file = text(input.file_path);

  if (tool === 'Bash' && text(input.command)) {
    const timeout = typeof input.timeout === 'number' ? [`Timeout ${duration(input.timeout)}`] : [];
    return view({
      command: input.command as string, reason: text(input.description) ?? title, notes: list(timeout),
      warnings: list([...input.run_in_background ? ['Runs in the background'] : [],
        ...input.dangerouslyDisableSandbox ? ['Outside the sandbox'] : []]),
    }, ['command', 'description', ...timeout.length ? ['timeout'] : [], 'run_in_background', 'dangerouslyDisableSandbox']);
  }
  if (tool === 'Edit' && file && typeof input.old_string === 'string' && typeof input.new_string === 'string') {
    const diff = textDiff(input.old_string, input.new_string);
    if (diff !== undefined) return view({
      files: [{ path: file, diff }], warnings: input.replace_all ? ['Replaces every match'] : undefined,
    }, ['file_path', 'old_string', 'new_string', 'replace_all']);
  }
  if (tool === 'Write' && file && typeof input.content === 'string') {
    return view({
      files: [{ path: file, diff: marked('+', lines(input.content)).join('\n') }], warnings: ['Writes the whole file'],
    }, ['file_path', 'content']);
  }
  return view({ reason: title }, []);
}

function duration(milliseconds: number) {
  const seconds = Math.round(milliseconds / 1000);
  return seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`;
}

export function codexCommandView({ command, cwd, reason, networkApprovalContext }:
{ command: unknown; cwd?: unknown; reason?: unknown; networkApprovalContext?: unknown }): ApprovalView | undefined {
  if (typeof command !== 'string') return;
  const network = record(networkApprovalContext);
  const host = text(network.host);
  return {
    command, folder: text(cwd), reason: text(reason),
    warnings: host ? [`Network access: ${host}`] : undefined,
    fields: list(otherFields(network, host ? ['host'] : [])),
  };
}

export function codexChangesView(changes: readonly { path: string; kind: { type: string; move_path?: string | null }; diff: string }[]): ApprovalView {
  return {
    files: changes.map(({ path: file, kind, diff }) => ({
      path: file, movedTo: kind.move_path ?? undefined,
      diff: kind.type === 'update' ? lines(diff).join('\n') : marked(kind.type === 'add' ? '+' : '-', lines(diff)).join('\n'),
    })),
    warnings: changes.some(({ kind }) => kind.type === 'delete') ? ['Deletes a file'] : undefined,
  };
}

/** A tool call described over ACP. Nothing when it carries content that has no place here. */
export function acpApprovalView({ rawInput, content, locations }:
{ rawInput?: unknown; content?: readonly unknown[] | null; locations?: readonly { path: string }[] | null }): ApprovalView | undefined {
  const files: File[] = [];
  const said: string[] = [];
  const repeated = new Set<unknown>();
  for (const value of content ?? []) {
    const item = record(value);
    const block = record(item.content);
    if (item.type === 'diff' && typeof item.path === 'string' && typeof item.newText === 'string') {
      const before = typeof item.oldText === 'string' ? item.oldText : '';
      const diff = textDiff(before, item.newText);
      if (diff === undefined) return;
      files.push({ path: item.path, diff });
      [item.path, item.newText, before].forEach((part) => repeated.add(part));
    } else if (item.type === 'content' && block.type === 'text' && typeof block.text === 'string') said.push(block.text);
    else return;
  }
  if (rawInput !== undefined && rawInput !== null && (typeof rawInput !== 'object' || Array.isArray(rawInput))) return;
  const input = record(rawInput);
  const command = text(input.command);
  for (const [key, value] of Object.entries(input)) if (value === '' || repeated.has(value)) delete input[key];
  const elsewhere = (locations ?? []).map(({ path: file }) => file)
    .filter((file) => !repeated.has(file) && !Object.values(input).includes(file));
  return {
    command, files: list(files), folder: command ? text(input.cwd) : undefined,
    reason: command ? text(input.description) : undefined,
    fields: list([
      ...otherFields(input, command ? ['command', 'cwd', 'description'] : []),
      ...elsewhere.map((value) => ({ name: 'Path', value })),
      ...said.map((value) => ({ name: 'Details', value })),
    ]),
  };
}

export function toolApprovalView(tool: string, input: unknown): ApprovalView {
  return { fields: [{ name: 'Tool', value: tool }, ...otherFields(record(input))] };
}

/** Characters that hide or reorder what is on screen. The request as it arrived shows them escaped. */
const deceptive = /[^\P{Cc}\t\n]|[\p{Cf}\p{Zl}\p{Zp}]/u;
/** The same text with those characters escaped, for a place that has no request to show beside it. */
export const visible = (text: string) => text.replace(new RegExp(deceptive, 'gu'), (character) => `\\u{${character.codePointAt(0)!.toString(16)}}`);
const readable = (value: unknown): boolean => typeof value === 'string' ? !deceptive.test(value)
  : !value || typeof value !== 'object' || Object.values(value).every(readable);

const fromHome = (file: string) => file === os.homedir() || file.startsWith(os.homedir() + path.sep) ? `~${file.slice(os.homedir().length)}` : file;

/** The view the card gets: whole, honest about what it holds, with paths short enough to read. */
export function shownView(view: ApprovalView | undefined, root: string | undefined): ApprovalView | undefined {
  if (!view || !(view.command || view.files || view.fields) || !readable(view)) return;
  const within = (file: string) => root && file.startsWith(root + path.sep) ? file.slice(root.length + 1) : fromHome(file);
  const inRoot = root && view.files?.some(({ path: file }) => !path.isAbsolute(file) || file.startsWith(root + path.sep));
  const folder = view.folder ?? (inRoot ? root : undefined);
  return approvalView.safeParse(JSON.parse(JSON.stringify({
    ...view,
    folder: folder && fromHome(folder),
    files: view.files?.map((file) => ({ ...file, path: within(file.path), movedTo: file.movedTo && within(file.movedTo) })),
  }))).data;
}
