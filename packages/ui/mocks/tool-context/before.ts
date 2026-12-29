// How the app grouped calls before design A was built, kept for the Today view.
import type { AgentToolCallView, AgentTurnView } from '@yokai/workbench-contract';

/** What a call did. An agent names its own searches and listings only in their title. */
export function callKind({ kind, title }: Pick<AgentToolCallView, 'kind' | 'title'>) {
  return kind ?? (title.startsWith('List files') ? 'list' : title.startsWith('Search') ? 'search' : 'other');
}

const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

// Yokai's own page tool arrives under each agent's own title, such as Show HTML or mcp__yokai__show_html.
export const isPageCall = ({ title }: AgentToolCallView) => /show[_ ]html/i.test(title);

/** Whether a page is being written: its call has begun and the page it makes has not arrived. */
export const writingPage = ({ status, toolCalls, visuals }: AgentTurnView) => status === 'running' &&
  Boolean(toolCalls?.some((call) => isPageCall(call) && call.status === 'in_progress' && (visuals?.length ?? 0) <= (call.precedingPages ?? 0)));

export function summarizeCalls(calls: AgentToolCallView[]) {
  const of = (kind: ReturnType<typeof callKind>) => calls.filter((call) => callKind(call) === kind);
  // A file touched twice counts once; a call that names no file counts by itself.
  const files = (kind: 'read' | 'edit') => new Set(of(kind).flatMap((call) => {
    const paths = [...call.paths ?? [], ...call.diffs ?? []].map(({ path }) => path);
    return paths.length ? paths : [call.id];
  })).size;
  const [searches, lists, reads, edits, commands] = [of('search').length, of('list').length, files('read'), files('edit'), of('execute').length];
  const pages = of('other').filter(isPageCall).length;
  const others = of('other').length - pages;
  const browsed = of('browse').length;
  const text = [
    searches && (searches === 1 ? 'searched once' : `searched ${searches} times`), lists && `listed ${plural(lists, 'folder')}`,
    reads && `read ${plural(reads, 'file')}`, edits && `edited ${plural(edits, 'file')}`,
    commands && `ran ${plural(commands, 'command')}`, browsed && (browsed === 1 ? 'used the browser' : `used the browser ${browsed} times`), pages && `built ${pages === 1 ? 'a visual' : `${pages} visuals`}`, others && `used ${plural(others, 'tool')}`,
  ].filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const groupFrom = 3;

/**
 * The calls in order, with three or more finished ones of a kind in a row as one group. Reasoning ends a group, and
 * only `settled` calls join one, so a row on screen stays there when its call finishes.
 */
export function groupCalls(calls: AgentToolCallView[], thoughts: { after?: string }[], settled: ReadonlySet<string>): AgentToolCallView[][] {
  const broken = new Set(thoughts.map(({ after }) => after));
  const joins = (call: AgentToolCallView) => call.status === 'completed' && settled.has(call.id);
  const runs: AgentToolCallView[][] = [];
  for (const call of calls) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && joins(last) && joins(call) && callKind(last) === callKind(call) && !broken.has(last.id)) run.push(call);
    else runs.push([call]);
  }
  return runs.flatMap((run) => run.length >= groupFrom ? [run] : run.map((call) => [call]));
}
