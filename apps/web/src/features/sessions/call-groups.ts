import type { AgentToolCallView, AgentTurnView } from '@yokai/workbench-contract';

type Action = NonNullable<AgentToolCallView['about']>['action'] | 'browse' | 'other';

// Yokai's own page tool arrives under each agent's own title, such as Show HTML or mcp__yokai__show_html.
export const isPageCall = ({ title }: Pick<AgentToolCallView, 'title'>) => /show[_ ]html/i.test(title);

/** Whether a page is being written: its call has begun and the page it makes has not arrived. */
export const writingPage = ({ status, toolCalls, visuals }: AgentTurnView) => status === 'running' &&
  Boolean(toolCalls?.some((call) => isPageCall(call) && call.status === 'in_progress' && (visuals?.length ?? 0) <= (call.precedingPages ?? 0)));

const byKind = { read: 'read', edit: 'edit', execute: 'run', browse: 'browse' } as const;

/** What a call did. Without a description, as in older threads, its kind or title says so. */
export function callAction(call: Pick<AgentToolCallView, 'about' | 'kind' | 'title'>): Action {
  const { about, kind, title } = call;
  if (about) return about.action;
  if (kind) return byKind[kind];
  return title.startsWith('List files') ? 'list' : title.startsWith('Search') ? 'search' : isPageCall(call) ? 'page' : 'other';
}

const verbs: Record<Exclude<Action, 'browse' | 'other'>, readonly [active: string, done: string, other: string]> = {
  search: ['Searching for', 'Searched for', 'Search for'], find: ['Finding files', 'Found files', 'Find files'], list: ['Listing', 'Listed', 'List'],
  read: ['Reading', 'Read', 'Read'], edit: ['Editing', 'Edited', 'Edit'], delete: ['Deleting', 'Deleted', 'Delete'], move: ['Moving', 'Moved', 'Move'],
  run: ['Running', 'Ran', 'Run'], fetch: ['Opening', 'Opened', 'Open'],
  web: ['Searching the web for', 'Searched the web for', 'Search the web for'], tool: ['Using', 'Used', 'Use'],
  agent: ['Asking a subagent to', 'Asked a subagent to', 'Ask a subagent to'], page: ['Building', 'Built', 'Build'],
};

const fileName = (path: string | undefined) => path?.split(/[\\/]/).pop();

/** The file, words, command or tool a call was about. Undefined when only its title says. */
export const callSubject = ({ about, kind, command, diffs, paths }: AgentToolCallView) =>
  about?.subject ?? (kind === 'execute' ? command : kind && fileName(diffs?.[0]?.path ?? paths?.[0]?.path));

/** The words of a call's row. A call that names no subject has only its title. */
export function callWords(call: AgentToolCallView) {
  const action = callAction(call);
  const subject = callSubject(call);
  if (!subject || action === 'browse' || action === 'other') return { action, verb: call.title };
  const { place, argument, purpose } = call.about ?? {};
  return {
    action, subject, argument, verb: purpose ?? verbs[action][call.status === 'in_progress' ? 0 : call.status === 'completed' ? 1 : 2],
    place: place && `${action === 'tool' ? 'from' : action === 'agent' ? 'with' : 'in'} ${place}`,
    file: action === 'read' || action === 'edit' || action === 'delete' || action === 'move',
    code: action !== 'tool' && action !== 'agent' && action !== 'web' && action !== 'page',
    purpose: Boolean(purpose),
  };
}

const phases = {
  edit: 'change', delete: 'change', move: 'change', run: 'run', tool: 'tool', agent: 'agent', page: 'page', browse: 'browse', fetch: 'web', web: 'web',
  read: 'explore', search: 'explore', find: 'explore', list: 'explore', other: 'other',
} as const satisfies Record<Action, string>;
export type Phase = (typeof phases)[Action];
export const callPhase = (call: AgentToolCallView): Phase => phases[callAction(call)];

/** The outcome of a turn first, what it only looked at near the end. */
const telling = ['change', 'run', 'tool', 'agent', 'page', 'browse', 'web', 'explore', 'other'] as const;
export const tellingPhase = (calls: AgentToolCallView[]) => telling.find((phase) => calls.some((call) => callPhase(call) === phase)) ?? 'other';

const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
const times = (value: number, verb: string) => value === 1 ? `${verb} once` : `${verb} ${value} times`;

/** The files of some calls. One touched twice counts once; a call that names no file counts by itself. */
function filesOf(calls: AgentToolCallView[]) {
  const files = new Map<string, string | undefined>();
  for (const call of calls) {
    const paths = [...call.paths ?? [], ...call.diffs ?? []].map(({ path }) => path);
    if (paths.length) for (const path of paths) files.set(path, fileName(path));
    else files.set(call.id, call.about?.subject);
  }
  return [...files.values()];
}

/** One file by its name, more by their number. */
function filesText(verb: string, calls: AgentToolCallView[]) {
  const files = filesOf(calls);
  return files.length > 0 && `${verb} ${files.length === 1 && files[0] ? files[0] : plural(files.length, 'file')}`;
}

function phaseText(phase: Phase, calls: AgentToolCallView[]): string {
  const of = (...actions: Action[]) => calls.filter((call) => actions.includes(callAction(call)));
  const count = calls.length;
  const join = (parts: (string | false)[]) => parts.filter(Boolean).join(', ');
  switch (phase) {
    case 'change': return join([filesText('edited', of('edit')), filesText('deleted', of('delete')), filesText('moved', of('move'))]);
    case 'explore': {
      const searches = of('search', 'find').length;
      const lists = of('list').length;
      return join([filesText('read', of('read')), searches > 0 && times(searches, 'searched'), lists > 0 && `listed ${plural(lists, 'folder')}`]);
    }
    case 'run': return `ran ${plural(count, 'command')}`;
    case 'tool': {
      const servers = [...new Set(calls.map(({ about }) => about?.place))];
      return servers.length <= 2 && servers.every(Boolean) ? `used ${servers.join(' and ')}` : count === 1 ? `used ${callSubject(calls[0]!) ?? '1 tool'}` : `used ${plural(count, 'tool')}`;
    }
    case 'agent': return `asked ${plural(count, 'subagent')}`;
    case 'page': return count === 1 ? 'built a visual' : `built ${count} visuals`;
    case 'browse': return count === 1 ? 'used the browser' : `used the browser ${count} times`;
    case 'web': {
      const pages = of('fetch').length;
      const searches = of('web').length;
      return join([pages > 0 && `opened ${plural(pages, 'web page')}`, searches > 0 && times(searches, 'searched the web')]);
    }
    case 'other': return `used ${plural(count, 'tool')}`;
  }
}

const summaryPhases = 3;

/** What some calls did, from the most telling thing. The log has whatever this leaves out. */
export function summarizeCalls(calls: AgentToolCallView[]) {
  const text = telling.flatMap((phase) => {
    const own = calls.filter((call) => callPhase(call) === phase);
    return own.length ? [phaseText(phase, own)] : [];
  }).slice(0, summaryPhases).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Looking around folds from two calls. Anything else is worth its own row until there are three. */
const groupFrom = (phase: Phase) => phase === 'explore' ? 2 : 3;

/**
 * The calls in order, with finished ones that had the same purpose as one group. Reasoning ends a group, and
 * only `settled` calls join one, so a row on screen stays there when its call finishes.
 */
export function groupCalls(calls: AgentToolCallView[], thoughts: { after?: string }[], settled: ReadonlySet<string>): AgentToolCallView[][] {
  const broken = new Set(thoughts.map(({ after }) => after));
  const joins = (call: AgentToolCallView) => call.status === 'completed' && settled.has(call.id);
  const runs: AgentToolCallView[][] = [];
  for (const call of calls) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && joins(last) && joins(call) && callPhase(last) === callPhase(call) && !broken.has(last.id)) run.push(call);
    else runs.push([call]);
  }
  return runs.flatMap((run) => run.length >= groupFrom(callPhase(run[0]!)) ? [run] : run.map((call) => [call]));
}
