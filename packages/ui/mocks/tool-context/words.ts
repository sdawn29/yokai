import type { Action, Call } from './calls';

export const verbs: Record<Action, [active: string, done: string, other: string]> = {
  search: ['Searching for', 'Searched for', 'Search for'], find: ['Finding files', 'Found files', 'Find files'], list: ['Listing', 'Listed', 'List'],
  read: ['Reading', 'Read', 'Read'], edit: ['Editing', 'Edited', 'Edit'], delete: ['Deleting', 'Deleted', 'Delete'], run: ['Running', 'Ran', 'Run'],
  fetch: ['Opening', 'Opened', 'Open'], web: ['Searching the web for', 'Searched the web for', 'Search the web for'],
  tool: ['Using', 'Used', 'Use'], agent: ['Asking a subagent to', 'Asked a subagent to', 'Ask a subagent to'],
};
export const verb = ({ status, say }: Call) => verbs[say.action][status === 'in_progress' ? 0 : status === 'completed' ? 1 : 2];

const phases = { search: 'explore', find: 'explore', list: 'explore', read: 'explore', edit: 'change', delete: 'change', run: 'run', fetch: 'web', web: 'web', tool: 'tool', agent: 'agent' } as const;
export type Phase = (typeof phases)[Action];
export const phaseOf = ({ say }: Call): Phase => phases[say.action];
const plural = (value: number, noun: string, many = `${noun}s`) => `${value} ${value === 1 ? noun : many}`;
export const subjects = (calls: Call[]) => [...new Set(calls.map(({ say }) => say.subject))];

/** One phase in words. Names the thing when there is only one of it. */
export function phaseWords(phase: Phase, calls: Call[]) {
  const names = subjects(calls);
  if (phase === 'change') {
    const edits = subjects(calls.filter(({ say }) => say.action === 'edit'));
    const deleted = subjects(calls.filter(({ say }) => say.action === 'delete'));
    return [edits.length && `edited ${edits.length === 1 ? edits[0] : plural(edits.length, 'file')}`,
      deleted.length && `deleted ${deleted.length === 1 ? deleted[0] : plural(deleted.length, 'file')}`].filter(Boolean).join(', ');
  }
  if (phase === 'run') return `ran ${plural(calls.length, 'command')}`;
  if (phase === 'tool') return `used ${[...new Set(calls.map(({ say }) => say.place))].join(' and ')}`;
  if (phase === 'agent') return `asked ${plural(calls.length, 'subagent')}`;
  if (phase === 'web') return calls.length === 1 && calls[0]!.say.action === 'fetch' ? `opened ${names[0]!.split('/')[0]}` : 'searched the web';
  const files = subjects(calls.filter(({ say }) => say.action === 'read'));
  const lists = calls.filter(({ say }) => say.action === 'list').length;
  const searches = calls.length - lists - calls.filter(({ say }) => say.action === 'read').length;
  return [files.length && `read ${files.length === 1 ? files[0] : plural(files.length, 'file')}`,
    searches && (searches === 1 ? 'searched once' : `searched ${searches} times`), lists && `listed ${plural(lists, 'folder')}`].filter(Boolean).join(', ');
}

/** The closed line: the outcome first, looking around last. */
export function headline(calls: Call[]) {
  const text = (['change', 'run', 'tool', 'agent', 'web', 'explore'] as const).flatMap((phase) => {
    const own = calls.filter((call) => phaseOf(call) === phase);
    return own.length ? [phaseWords(phase, own)] : [];
  });
  const shown = text.slice(0, 3).join(', ');
  return shown.charAt(0).toUpperCase() + shown.slice(1);
}

/** Neighbours in one phase. Looking around joins from two; the rest from three. A call that failed or runs stands alone. */
export function byPhase(calls: Call[]) {
  const runs: Call[][] = [];
  for (const call of calls) {
    const last = runs.at(-1)?.at(-1);
    if (last && phaseOf(last) === phaseOf(call) && last.status === 'completed' && call.status === 'completed') runs.at(-1)!.push(call);
    else runs.push([call]);
  }
  return runs.flatMap((run) => run.length >= (phaseOf(run[0]!) === 'explore' ? 2 : 3) ? [run] : run.map((call) => [call]));
}
