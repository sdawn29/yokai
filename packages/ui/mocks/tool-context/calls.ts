// The same job as each agent reports it. `title` and `kind` are what the app has today, `say` is what an adapter would add.
import type { AgentToolCallView } from '@yokai/workbench-contract';

export type Action = 'search' | 'find' | 'list' | 'read' | 'edit' | 'delete' | 'run' | 'fetch' | 'web' | 'tool' | 'agent';
export interface Say {
  action: Action;
  /** The file, words, command, address or task it was about. */
  subject: string;
  /** The folder, server or agent it was in. */
  place?: string;
  /** What came back, only when the agent reported it. */
  result?: string;
  /** What a command is for, when the agent said so. */
  purpose?: string;
  detail?: string;
}
export type Call = AgentToolCallView & { say: Say };
export type Agent = 'claude' | 'codex' | 'cursor' | 'grok' | 'local';
export type State = 'finished' | 'running' | 'failed' | 'long';

let next = 0;
type Old = Pick<AgentToolCallView, 'title'> & Partial<AgentToolCallView>;
export const call = (say: Say, old: Old): Call => ({ id: `call-${next++}`, status: 'completed', ...old, say });
const root = '/work/storefront/';
const dir = 'apps/desktop/test/';
const test = 'pnpm --filter @yokai/desktop test';
export const read = (name: string, lines?: number, place = dir) => call({ action: 'read', subject: name, place: place.slice(0, -1), result: lines ? `${lines} lines` : undefined },
  { title: `Read ${name}`, kind: 'read', paths: [{ path: root + place + name }] });
export const edit = (name: string, added: number, removed: number, title = `Edit ${name}`) => call({ action: 'edit', subject: name, place: dir.slice(0, -1), detail: '- const file = \'shared.db\';\n+ const file = join(await tempDir(), \'test.db\');' },
  { title, kind: 'edit', paths: [{ path: root + dir + name }], diffs: [{ path: root + dir + name, added, removed }] as AgentToolCallView['diffs'] });
export const run = (command: string, result: string, purpose?: string, output = result) => call({ action: 'run', subject: command, result, purpose, detail: `$ ${command}\n${output}` },
  { title: command, kind: 'execute', command });

const ticket = '{\n  "ticket": "DESK-214"\n}';

export const jobs: Record<Agent, () => Call[]> = {
  claude: () => [
    call({ action: 'tool', subject: 'Get issue', place: 'Tickets', result: 'DESK-214', detail: ticket }, { title: 'tickets · get_issue' }),
    call({ action: 'search', subject: 'shared\\.db', place: 'apps/desktop', result: '2 matches', detail: `${dir}sample.test.ts:11\n${dir}history.test.ts:8` }, { title: 'Grep shared\\.db' }),
    call({ action: 'find', subject: '**/*.test.ts', place: 'apps/desktop', result: '24 files' }, { title: 'Glob **/*.test.ts' }),
    read('sample.test.ts', 84), read('history.test.ts', 132),
    call({ action: 'fetch', subject: 'nodejs.org/api/fs.html', detail: 'Asked: How does mkdtemp name its folders?' }, { title: 'WebFetch https://nodejs.org/api/fs.html' }),
    edit('sample.test.ts', 14, 6), edit('history.test.ts', 9, 4), edit('temp-dir.ts', 22, 0, 'Write temp-dir.ts'),
    run(test, '24 passed', 'Run the desktop tests', 'running 24 tests\n24 passed'),
    call({ action: 'agent', subject: 'Check the other suites', place: 'Explore' }, { title: 'Agent' }),
  ],
  codex: () => [
    call({ action: 'tool', subject: 'Get issue', place: 'Tickets', result: 'DESK-214', detail: ticket }, { title: 'tickets · get_issue' }),
    call({ action: 'search', subject: 'shared.db', place: 'apps/desktop', result: '2 matches' }, { title: "Search for 'shared.db'" }),
    call({ action: 'list', subject: 'test', place: 'apps/desktop', result: '26 items' }, { title: 'List files in test' }),
    read('sample.test.ts', 84),
    call({ action: 'read', subject: 'history.test.ts', place: 'apps/desktop/test', result: '80 lines' }, { title: `sed -n '1,80p' ${dir}history.test.ts && rg -n mkdtemp ${dir}`, kind: 'execute', command: `sed -n '1,80p' ${dir}history.test.ts && rg -n mkdtemp ${dir}` }),
    call({ action: 'web', subject: 'node mkdtemp folder names' }, { title: 'Search node mkdtemp folder names' }),
    edit('sample.test.ts', 14, 6, 'Edit files'), edit('history.test.ts', 9, 4, 'Edit files'), edit('temp-dir.ts', 22, 0, 'Edit files'),
    run(test, '24 passed', undefined, 'running 24 tests\n24 passed'),
  ],
  cursor: () => [
    call({ action: 'tool', subject: 'Get issue', place: 'Tickets', result: 'DESK-214', detail: ticket }, { title: 'tickets: get_issue' }),
    call({ action: 'search', subject: 'shared.db', place: 'apps/desktop', result: '2 matches' }, { title: 'Search for "shared.db"' }),
    call({ action: 'find', subject: '*.test.ts', result: '24 files' }, { title: 'Search files for *.test.ts' }),
    read('sample.test.ts', 84), read('history.test.ts', 132),
    call({ action: 'fetch', subject: 'nodejs.org/api/fs.html' }, { title: 'Web Fetch: https://nodejs.org/api/fs.html' }),
    edit('sample.test.ts', 14, 6), edit('history.test.ts', 9, 4), edit('temp-dir.ts', 22, 0),
    call({ action: 'delete', subject: 'shared.db', place: dir.slice(0, -1) }, { title: 'Delete shared.db' }),
    run(test, '24 passed', undefined, 'running 24 tests\n24 passed'),
  ],
  grok: () => [
    call({ action: 'search', subject: 'shared.db', place: 'apps/desktop', result: '2 matches' }, { title: 'grep shared.db' }),
    call({ action: 'list', subject: 'test', place: 'apps/desktop' }, { title: 'List files in test' }),
    read('sample.test.ts'), read('history.test.ts'),
    edit('sample.test.ts', 14, 6, 'Edit'), edit('history.test.ts', 9, 4, 'Edit'), edit('temp-dir.ts', 22, 0, 'Edit'),
    run(test, '24 passed', undefined, 'running 24 tests\n24 passed'),
  ],
  local: () => [
    call({ action: 'tool', subject: 'Get issue', place: 'Tickets', result: 'DESK-214', detail: ticket }, { title: 'Get issue' }),
    call({ action: 'tool', subject: 'List comments', place: 'Tickets', result: 'DESK-214', detail: ticket }, { title: 'List comments' }),
    call({ action: 'tool', subject: 'Add comment', place: 'Tickets', result: 'DESK-214', detail: ticket }, { title: 'Add comment' }),
  ],
};

export function callsFor(agent: Agent, state: State): Call[] {
  const calls = jobs[agent]();
  const last = calls.findLastIndex(({ say }) => say.action === 'run' || say.action === 'tool');
  const target = calls[last]!;
  if (state === 'running') return [...calls.slice(0, last), { ...target, status: 'in_progress', say: { ...target.say, result: undefined, ...(target.command && { detail: `$ ${target.command}\nrunning 24 tests\n11 passed` }) } }];
  if (state === 'failed') {
    const reason = target.command ? 'spawn pnpm ENOENT' : 'Not signed in';
    return calls.map((item, index) => index === last ? { ...item, status: 'failed', say: { ...item.say, result: reason, ...(item.command && { detail: `$ ${item.command}\nError: ${reason}` }) } } : item);
  }
  if (state === 'long') {
    const command = `NODE_OPTIONS='--max-old-space-size=8192 --enable-source-maps' ${test} --test-name-pattern 'keeps one record for each run' --test-concurrency 1`;
    return [...calls.slice(0, last), ...['export', 'import', 'settings', 'terminal-with-a-very-long-descriptive-name-for-one-file'].map((name) => read(`${name}.test.ts`, 210)),
      run(command, 'Finished with 24 passed, 0 failed, 3 skipped and 1 slow test over the time limit')];
  }
  return calls;
}
