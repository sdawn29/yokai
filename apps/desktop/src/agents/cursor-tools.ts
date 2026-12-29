import type { ToolCallUpdate } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { agentActivityLimits } from '@yokai/workbench-contract';
import type { AgentToolCall } from '@yokai/workbench-contract';
import { outputPreview } from './adapter';
import { outputTail, windowDiff } from './tool-output';
import { counted } from './tool-about';

/* Turns the fixed shapes release 2026.12.15 puts in `rawInput` and `rawOutput` into text to read. */

const record = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : undefined;
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;
const count = (value: unknown, noun: string) => typeof value === 'number' ? `${value} ${noun}${value === 1 ? '' : 's'}` : undefined;
const fieldName = (key: string) => key.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`)
  .replace(/^./, (first) => first.toUpperCase());

/** Arguments the row already shows: the command, and the files listed under it. */
const shownElsewhere = ['command', 'path', 'paths'];

function show(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string') return value.replace(/\n+$/, '');
  if (Array.isArray(value)) {
    // To-dos carry their words in `content`; other lists are plain values.
    return value.map((item) => `• ${text(record(item)?.content) ?? (typeof item === 'string' ? item : JSON.stringify(item))}`).join('\n') || undefined;
  }
  if (typeof value === 'object') return Object.keys(value).length ? JSON.stringify(value) : undefined;
  return String(value);
}

function fields(values: Record<string, unknown>) {
  const lines = Object.entries(values).flatMap(([key, value]) => {
    const shown = key === '_toolName' ? undefined : show(value);
    if (shown === undefined) return [];
    return [`${fieldName(key)}:${shown.includes('\n') ? '\n' : ' '}${shown}`];
  });
  return lines.length ? outputPreview(lines.join('\n')) : undefined;
}

function readableInput(rawInput: unknown) {
  const input = record(rawInput);
  if (!input) return text(rawInput) && outputPreview(rawInput as string);
  // An MCP call's title already names the server and tool.
  if ('providerIdentifier' in input) return fields(record(input.args) ?? {});
  return Object.keys(input).every((key) => shownElsewhere.includes(key)) ? undefined : fields(input);
}

function readableOutput(output: Record<string, unknown>) {
  if (typeof output.content === 'string') return output.content;
  const failure = output.rejected === true ? `Rejected${text(output.reason) ? `: ${output.reason as string}` : ''}`
    : output.permissionDenied === true ? 'Permission denied' : show(output.error);
  if (failure !== undefined) return failure;
  if (output.success === true) return undefined;
  const summary = count(output.totalMatches, 'result') ?? count(output.resultCount, 'result') ??
    count(output.referenceCount, 'reference') ?? (typeof output.totalDiagnostics === 'number'
      ? [count(output.totalDiagnostics, 'diagnostic'), count(output.totalFiles, 'file')].filter(Boolean).join(' in ')
      : count(output.totalFiles, 'file'));
  if (summary !== undefined) return output.truncated === true ? `${summary} (more not shown)` : summary;
  if (typeof output.isBackground === 'boolean') {
    if (output.isBackground) return 'Running in the background';
    return typeof output.durationMs === 'number' ? `Finished in ${Math.round(output.durationMs / 1000)}s` : 'Finished';
  }
  return fields(output);
}

/** The count a finished call reports. */
function counts(output: Record<string, unknown>) {
  if (output.truncated === true) return undefined;
  return counted(output.totalMatches, 'match', 'matches') ?? counted(output.resultCount, 'result') ?? counted(output.totalFiles, 'file');
}

/** A title without Markdown ticks, worded so a search or a listing gets its icon. */
function readableTitle(title: string, input: Record<string, unknown> | undefined) {
  const pattern = text(input?.pattern);
  const worded = /^grep\b/.test(title) && pattern ? `Search for "${pattern}"`
    : /^Find\b/.test(title) && pattern ? `Search files for ${pattern}`
    : title.replace(/^List the (.+) directory's contents$/s, 'List files in $1').replace(/^Web Search:/, 'Search the web for');
  return worded.replace(/(?<!\\)`/g, '').replace(/\\`/g, '`').trim().slice(0, agentActivityLimits.label);
}

/** The file changes of a Cursor call. Cursor sends whole files, so each is cut to what changed. */
function readableDiffs(update: ToolCallUpdate, diffs: AgentToolCall['diffs']) {
  return diffs?.map(({ path }) => {
    const whole = update.content?.filter((item) => item.type === 'diff' && item.path === path).pop();
    const { oldText = null, newText = '' } = whole?.type === 'diff' ? whole : {};
    return { path, ...windowDiff(oldText, newText) };
  });
}

/** What replaces the protocol's raw fields in a Cursor tool call. An absent value keeps what the row had. */
export function cursorToolView(update: ToolCallUpdate, rawInput: unknown, details: { diffs?: AgentToolCall['diffs'] }) {
  const output = record(update.rawOutput);
  const exitCode = typeof output?.exitCode === 'number' ? output.exitCode : undefined;
  const shell = exitCode !== undefined || typeof output?.stdout === 'string';
  const failed = output && (shell ? Boolean(exitCode)
    : output.error !== undefined || output.rejected === true || output.permissionDenied === true);
  const streams = shell ? [output?.stdout, output?.stderr, exitCode ? `Exit code ${exitCode}` : undefined]
    .flatMap((stream) => text(stream)?.replace(/\n+$/, '') ?? []) : [];
  const result = shell || !update.rawOutput ? undefined : output ? readableOutput(output) : show(update.rawOutput);
  return {
    ...(update.title && { title: readableTitle(update.title, record(rawInput)) || undefined }),
    // Lints are reported as a read, but the row would say the file was opened.
    ...(update.title?.startsWith('Read Lints') && { kind: undefined }),
    ...(update.rawInput !== undefined && { input: readableInput(update.rawInput) }),
    ...(update.rawOutput !== undefined && {
      output: result === undefined ? undefined : outputPreview(result),
      terminalOutput: shell ? outputTail(streams.join('\n') || 'No output') : undefined,
    }),
    ...(output && !failed && { result: counts(output) }),
    ...(details.diffs && { diffs: readableDiffs(update, details.diffs) }),
    ...(failed && { status: 'failed' as const }),
  };
}
