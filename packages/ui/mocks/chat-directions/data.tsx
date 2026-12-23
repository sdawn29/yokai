import type { ReactNode } from 'react';
import { CopyButton, FileTypeIcon } from '../../src';
import { Card, Diff, Mention, Output, copy } from '../chat-redesign/parts';
import type { Step } from '../chat-redesign/parts';

export const states = [['working', 'Working'], ['approval', 'Approval'], ['finished', 'Finished'], ['stopped', 'Stopped'], ['failed', 'Failed']] as const;
export type State = typeof states[number][0];
export type Turn = {
  id: number; prompt: ReactNode; answer?: ReactNode; extra?: ReactNode; summary: string; steps: Step[]; at: string;
  time?: string; add?: number; del?: number; failed?: number; files?: boolean; state: State; live?: { label: string; target: string; from: number };
};

const test = 'pnpm --filter @yokai/desktop test';
const passed = <Output command={test}>{'running 24 tests\n24 passed'}</Output>;
const diff = [" test('writes a row', async () => {", "-  const file = 'shared.db';", '+  const dir = await makeTempDir();', "+  const file = join(dir, 'test.db');", '   const db = open(file);'];
export const PaneDiff = () => <Diff rows={diff} />;
const edits: Step[] = [
  { thought: 'All three open the same file. A temporary folder for each removes the shared state.' },
  { kind: 'edit', verb: 'Edited', target: 'temp-dir.ts', add: 22, del: 0 },
  { kind: 'edit', verb: 'Edited', target: 'sample.test.ts', add: 14, del: 6, detail: <Diff rows={diff} /> },
  { kind: 'edit', verb: 'Edited', target: 'package.json', add: 1, del: 1 },
];

const earlier: Turn[] = [
  { id: 1, state: 'finished', at: '11:02', time: '14s', summary: 'Searched once, read 2 files', prompt: <>Why is <Mention name="sample.test.ts" /> flaky?</>,
    steps: [{ thought: 'It only fails on a second run, so something must survive between tests.' }, { kind: 'search', verb: 'Searched', target: 'shared.db' },
      { kind: 'read', verb: 'Read', target: 'sample.test.ts' }, { kind: 'read', verb: 'Read', target: 'temp-dir.ts' }],
    answer: <><p>Both tests write to the same <code>shared.db</code>. The first run leaves rows behind, so the second run reads more than it wrote.</p>
      <ul><li>It passes alone, because nothing ran before it.</li><li>It fails in a suite about one time in four.</li></ul></> },
  { id: 2, state: 'finished', at: '11:04', time: '21s', summary: 'Searched once, read 4 files', prompt: 'Do any other tests share a file like this?',
    steps: [{ kind: 'search', verb: 'Searched', target: 'open(' }, { kind: 'read', verb: 'Read', target: 'history.test.ts' }, { kind: 'read', verb: 'Read', target: 'export.test.ts' },
      { kind: 'read', verb: 'Read', target: 'import.test.ts' }, { kind: 'read', verb: 'Read', target: 'settings.test.ts' }],
    answer: <><p>One more does. <code>history.test.ts</code> opens <code>shared.db</code> too, so it can fail for the same reason.</p>
      <p>The export, import and settings tests each make their own file and are safe.</p></> },
  { id: 3, state: 'finished', at: '11:06', time: '18s', summary: 'Thought for 18s', prompt: 'What are the options, and which would you pick?',
    steps: [{ thought: 'Running tests one at a time hides the problem. A folder for each test removes it.' }],
    answer: <><p>I would give each test its own folder.</p><ol><li><strong>A folder for each test.</strong> Slower by about a second, and nothing is shared.</li>
      <li><strong>A folder for each test file.</strong> Faster, but tests in one file still share.</li><li><strong>One test at a time.</strong> No code change, but the suite takes three times as long.</li></ol></> },
];

const Code = () => <Card label="Code" icon={<FileTypeIcon path="a.ts" />} title="TypeScript" actions={<CopyButton label="Copy code" onCopy={copy} />}>
  <pre tabIndex={0} className="rule-t m-0 overflow-x-auto px-3 py-2 font-mono text-xs leading-5">
    <span className="k">export async function</span> <span className="f">makeTempDir</span>() {'{\n'}{'  '}<span className="k">return</span> <span className="f">mkdtemp</span>(join(tmpdir(), <span className="s">'yokai-'</span>));{'\n}'}</pre></Card>;

const base = { id: 4, prompt: 'Fix it, and run the suite twice', at: '11:09', add: 37, del: 7 };
const latest: Record<State, Turn> = {
  working: { ...base, state: 'working', summary: '', live: { label: 'Running', target: test, from: 12 }, steps: [...edits, { kind: 'run', verb: 'Running', target: test, state: 'running' }],
    answer: <p>Each test now gets its own folder. I’m running the suite to check it.</p> },
  approval: { ...base, state: 'approval', summary: 'Edited 3 files', steps: edits, answer: <p>Each test now gets its own folder. Next I need to run the suite.</p> },
  finished: { ...base, state: 'finished', time: '1m 12s', summary: 'Edited 3 files, ran 2 commands', files: true, extra: <Code />,
    steps: [...edits, { kind: 'run', verb: 'Ran', target: test, note: 'Allowed once', detail: passed }, { kind: 'run', verb: 'Ran', target: test, detail: passed }],
    answer: <p>Fixed. Each test makes its own folder, and the suite passed twice in a row.</p> },
  stopped: { ...base, state: 'stopped', time: '31s', summary: 'Edited 3 files', steps: edits, files: true, answer: <p>Each test now gets its own folder.</p> },
  failed: { ...base, state: 'failed', time: '48s', summary: 'Edited 3 files, ran 1 command', failed: 1, files: true,
    steps: [...edits, { kind: 'run', verb: 'Run', target: test, state: 'failed', open: true, detail: <Output command={test}>{'running 24 tests\nError: spawn pnpm ENOENT'}</Output> }] },
};
export const turnsFor = (state: State) => [...earlier, latest[state]];
