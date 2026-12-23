import { useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRightIcon, BranchIcon, Button, ChevronLeftIcon, CopyButton, CornerDownLeftIcon, ExpandIcon, FileTypeIcon, GlobeIcon, HandIcon, IconButton,
  ImageIcon, ListChecksIcon, PaperclipIcon, PlusIcon, QuestionIcon, Segments, StatusLabel, StopIcon, SubagentsIcon, TerminalIcon, TriangleAlertIcon,
  XIcon, ZoomInIcon, ZoomOutIcon } from '../../src';
import { Cap, Card, Claude, Counts, Diff, Enter, Mark, copy } from './parts';

/** Only ever asked to finish the turn, so any page's states fit. */
type Go = (state: 'finished') => void;

export const diff = [" test('writes a row', async () => {", "-  const file = 'shared.db';", '+  const dir = await makeTempDir();', "+  const file = join(dir, 'test.db');", '   const db = open(file);'];

/* ---------- Message box ---------- */

export const Chip = ({ children, tone = '', label }: { children: ReactNode; tone?: string; label?: string }) =>
  <button type="button" aria-label={label} className={`ui-chip ui-press hover:bg-raised ${tone}`}>{children}</button>;

export function Chips({ plan }: { plan?: boolean }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <Chip><BranchIcon />main</Chip>
    {plan && <Chip tone="text-info" label="Turn off Plan mode"><ListChecksIcon />Plan<XIcon size={12} /></Chip>}
    <span className="flex-1" />
    <Chip><HandIcon />Ask</Chip>
    <Chip tone="text-ink"><Claude />Opus 5.6<span className="text-subtle">High</span></Chip>
  </div>;
}

export function Box({ top, placeholder = 'Message Claude Code', text = '', running, hint, over, tray, onSend, onStop }: {
  top?: ReactNode; placeholder?: string; text?: string; running?: boolean; hint?: ReactNode; over?: boolean; tray?: ReactNode; onSend?(): void; onStop?(): void;
}) {
  const [draft, setDraft] = useState(text);
  return <form className="relative min-w-0 overflow-hidden rounded-surface border border-solid border-line bg-sidebar" onSubmit={(event) => { event.preventDefault(); onSend?.(); }}>
    {top}{tray}
    <div className="flex items-end gap-2 p-2">
      <button type="button" aria-label="Add" className="ui-press grid size-main shrink-0 place-items-center rounded-control text-muted hover:bg-raised hover:text-ink"><PlusIcon /></button>
      <textarea aria-label="Message" rows={1} value={draft} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)}
        className="field-sizing-content max-h-40 min-h-8 min-w-0 flex-1 resize-none border-0 bg-transparent py-1.5 text-ui outline-none placeholder:text-subtle focus-visible:bg-transparent!" />
      {hint && <span className="flex h-8 shrink-0 items-center gap-2 text-caption text-muted">{hint}</span>}
      {running ? <Button variant="danger" aria-label="Stop response" className="size-main! shrink-0 p-0!" onClick={onStop}><StopIcon /></Button>
        : <Button type="submit" aria-label="Send message" variant={draft ? 'primary' : 'action'} disabled={!draft} className="size-main! shrink-0 p-0!"><CornerDownLeftIcon /></Button>}
    </div>
    {over && <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] bg-selected text-ui font-medium"><PaperclipIcon />Drop to attach</div>}
  </form>;
}

export const Stop = () => <IconButton label="Stop response" shortcut="⌘." danger><StopIcon /></IconButton>;
export const Attention = () => <TriangleAlertIcon className="shrink-0 text-caution" />;

export function Approval({ kind = 'command', go = () => undefined, dock = true }: { kind?: 'command' | 'edit' | 'plan'; go?: Go; dock?: boolean }) {
  const title = { command: 'Run this command?', edit: 'Edit this file?', plan: 'Start on this plan?' }[kind];
  return <Card dock={dock} label="Approval required" icon={<Attention />} title={<span className="text-ui">{title}</span>} meta="yokai/apps/desktop" actions={<Stop />} footer={<>
    {kind !== 'plan' && <Button className="me-auto text-xs font-normal text-muted">Full request</Button>}
    <Button onClick={() => go('finished')}>{kind === 'plan' ? 'Keep planning' : 'Deny'}<Cap>Esc</Cap></Button>
    {kind === 'edit' && <Button variant="secondary">Allow all edits</Button>}
    <Button variant="primary" onClick={() => go('finished')}>{kind === 'plan' ? 'Approve plan' : 'Allow once'}<Enter /></Button>
  </>}>
    {kind === 'command' && <>
      <pre className="rule-t m-0 px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere"><span className="text-subtle">$ </span>pnpm --filter @yokai/desktop test && rm -rf .cache/fixtures</pre>
      <p className="flex items-start gap-2 px-3 pb-2 text-caution"><TriangleAlertIcon size={12} className="mt-[3px] shrink-0" />Deletes files</p>
    </>}
    {kind === 'edit' && <div className="rule-t"><div className="flex h-7.5 items-center gap-2 px-3"><FileTypeIcon path="sample.test.ts" /><code className="font-mono">sample.test.ts</code><span className="ms-auto"><Counts add={2} del={1} /></span></div><Diff rows={diff} /></div>}
    {kind === 'plan' && <div className="prose rule-t px-3 py-2"><ol><li>Add <code>makeTempDir</code> to the test helpers.</li><li>Use it in both tests.</li><li>Run the suite twice.</li></ol></div>}
  </Card>;
}

export function Question({ go = () => undefined, dock = true, multiple = false }: { go?: Go; dock?: boolean; multiple?: boolean }) {
  const [picks, setPicks] = useState<number[]>(multiple ? [0, 1] : [0]);
  const options = multiple ? [['Unit tests', ''], ['Desktop tests', 'about 4 minutes'], ['Storybook', '']] : [['A folder for each test', 'slower by about 1 s'], ['One folder for each file', 'tests in a file still share'], ['Keep the shared file', 'run tests one at a time']];
  return <Card dock={dock} label="Question" icon={<QuestionIcon className="shrink-0 text-caution" />} title={<span className="text-ui">{multiple ? 'Which suites should run?' : 'How should the tests be kept apart?'}</span>}
    meta={multiple ? '2 of 2' : undefined} actions={<Stop />} footer={<>
      {multiple && <Button className="me-auto"><ChevronLeftIcon size={12} />Back</Button>}
      <Button onClick={() => go('finished')}>Skip<Cap>Esc</Cap></Button><Button variant="primary" disabled={!picks.length} onClick={() => go('finished')}>{multiple ? 'Send answers' : 'Send answer'}<Enter /></Button></>}>
    <div role={multiple ? 'group' : 'radiogroup'} aria-label="Answers" className="rule-t p-1">{options.map(([name, note], index) => {
      const on = picks.includes(index);
      return <label key={name} className={`flex min-h-7.5 cursor-pointer items-center gap-2 rounded-control px-2 ${on ? 'bg-selected' : 'hover:bg-raised'}`}>
        <input type={multiple ? 'checkbox' : 'radio'} name={`q-${dock}`} checked={on} className="m-0 size-4 shrink-0 accent-(--color-primary)"
          onChange={() => setPicks(multiple ? on ? picks.filter((pick) => pick !== index) : [...picks, index] : [index])} />
        <span className="text-ui">{name}</span><span className="min-w-0 truncate text-subtle">{note}</span><span className="ms-auto"><Cap>{String(index + 1)}</Cap></span></label>;
    })}
      <label className="flex min-h-7.5 items-center gap-2 rounded-control px-2 focus-within:bg-raised"><PlusIcon className="shrink-0 text-subtle" />
        <input aria-label="Other" placeholder="Something else" className="min-w-0 flex-1 border-0 bg-transparent text-ui outline-none placeholder:text-subtle focus-visible:bg-transparent!" /></label>
    </div>
  </Card>;
}

/* ---------- Reply widgets ---------- */

export const WrapIcon = () => <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M4 18h5M15 16l-2 2 2 2" /></svg>;

export function Code({ shell }: { shell?: boolean }) {
  const [wrap, setWrap] = useState(false);
  return <Card label="Code" icon={<FileTypeIcon path={shell ? 'a.sh' : 'a.ts'} />} title={shell ? 'Shell' : 'TypeScript'} actions={<>
    {shell && <IconButton label="Run in a new terminal"><TerminalIcon /></IconButton>}
    <IconButton label="Wrap lines" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapIcon /></IconButton><CopyButton label="Copy code" onCopy={copy} /></>}>
    <pre tabIndex={0} className={`rule-t m-0 overflow-x-auto px-3 py-2 font-mono text-xs leading-5 ${wrap ? 'whitespace-pre-wrap' : ''}`}>{shell ? 'pnpm --filter @yokai/desktop test' : <>
      <span className="k">export async function</span> <span className="f">makeTempDir</span>() {'{\n'}{'  '}<span className="k">return</span> <span className="f">mkdtemp</span>(join(tmpdir(), <span className="s">'yokai-'</span>));{'\n}'}</>}</pre>
  </Card>;
}

export function Table() {
  return <div className="overflow-x-auto rounded-field border border-solid border-line bg-sidebar"><table className="w-full border-collapse text-start text-xs">
    <thead><tr className="text-subtle">{['Test', 'Before', 'After'].map((name, index) => <th key={name} className={`h-9 px-3 font-semibold ${index ? 'text-end' : 'text-start'}`}>{name}</th>)}</tr></thead>
    <tbody>{[['writes a row', '3 of 10 failed', '10 of 10 passed'], ['reads it back', '2 of 10 failed', '10 of 10 passed']].map((row) => <tr key={row[0]} className="rule-t">
      {row.map((cell, index) => <td key={index} className={`h-7.5 px-3 tabular-nums ${index ? 'text-end' : ''}`}>{cell}</td>)}</tr>)}</tbody></table></div>;
}

export function Page() {
  const [view, setView] = useState<'page' | 'code'>('page');
  const [count, setCount] = useState(24);
  return <Card label="Page" icon={<GlobeIcon className="shrink-0 text-subtle" />} title="Suite time estimate" actions={<>
    <Segments label="Page view" value={view} options={[{ value: 'page', label: 'Preview' }, { value: 'code', label: 'Code' }]} onChange={(next) => setView(next)} />
    <CopyButton label="Copy source" onCopy={copy} /><IconButton label="Expand page"><ExpandIcon /></IconButton></>}>
    {view === 'page' ? <div className="rule-t grid gap-3 p-4 text-ui">
      <label className="flex items-center gap-3"><span className="shrink-0 text-muted">Tests</span><input type="range" min={1} max={100} value={count} onChange={(event) => setCount(Number(event.target.value))} className="min-w-0 flex-1 accent-(--color-primary)" /><span className="w-8 text-end tabular-nums">{count}</span></label>
      <p className="text-title font-semibold tabular-nums">{(count * 0.4).toFixed(1)} s</p><p className="text-xs text-muted">With a folder for each test, at 0.4 s a test</p>
    </div> : <pre className="rule-t m-0 px-3 py-2 font-mono text-xs leading-5 text-muted">{'<label>Tests\n  <input type="range" min="1" max="100">\n</label>'}</pre>}
  </Card>;
}

export function Diagram() {
  const box = (x: number, name: string) => <g key={name}><rect x={x} y="20" width="112" height="36" rx="10" fill="var(--color-raised)" /><text x={x + 56} y="43" textAnchor="middle" fill="var(--color-ink)" fontSize="13">{name}</text></g>;
  return <Card bare label="Diagram" icon={<FileTypeIcon path="flow.mmd" />} title="Diagram" actions={<><IconButton label="Zoom out"><ZoomOutIcon /></IconButton><IconButton label="Zoom in"><ZoomInIcon /></IconButton>
    <CopyButton label="Copy source" onCopy={copy} /><IconButton label="Expand diagram"><ExpandIcon /></IconButton></>}>
    <div className="rule-t"><svg role="img" aria-label="Test, temporary folder, database" viewBox="0 0 456 76" className="mx-auto block w-full max-w-lg p-2">
      {box(4, 'Test')}{box(172, 'Own folder')}{box(340, 'Database')}
      {[118, 286].map((x) => <path key={x} d={`M${x} 38h48m-6-5 6 5-6 5`} fill="none" stroke="var(--color-subtle)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />)}</svg></div>
  </Card>;
}

export const Picture = () => <Card bare label="Picture" icon={<ImageIcon className="shrink-0 text-subtle" />} title="empty-state.png" actions={<IconButton label="Expand picture"><ExpandIcon /></IconButton>}>
  <div className="rule-t grid h-32 place-items-center bg-inset"><Mark size={40} /></div></Card>;

export const Plan = () => <Card label="Proposed plan" icon={<ListChecksIcon className="shrink-0 text-subtle" />} title="Proposed plan" actions={<CopyButton label="Copy plan" onCopy={copy} />}
  footer={<><Button variant="secondary">Request changes</Button><Button variant="primary">Implement plan</Button></>}>
  <div className="prose rule-t px-3 py-2"><ol><li>Add <code>makeTempDir</code> to the test helpers.</li><li>Use it in both tests.</li><li>Run the suite twice.</li></ol></div></Card>;

export const Answered = () => <div className="-mx-2 flex min-h-7.5 items-center gap-2 px-2 text-xs"><QuestionIcon className="shrink-0 text-subtle" /><span className="shrink-0 text-muted">You answered</span><span className="min-w-0 truncate">A folder for each test</span></div>;

export function Agent({ name, state, tail }: { name: string; state: 'running' | 'on' | 'failed'; tail: ReactNode }) {
  return <Card label={name} icon={<SubagentsIcon className={`shrink-0 ${state === 'failed' ? 'text-danger' : 'text-subtle'}`} />} title={name}
    actions={<><StatusLabel indicator={state}>{{ running: 'Running', on: 'Completed', failed: 'Failed' }[state]}</StatusLabel>
      {state === 'running' && <IconButton label={`Stop ${name}`} danger><StopIcon /></IconButton>}<IconButton label={`Open ${name} transcript`}><ArrowRightIcon /></IconButton></>}>
    <div className="rule-t px-3 py-2 leading-5 text-muted">{tail}</div></Card>;
}

export const File = ({ remove }: { remove?: boolean }) => <span className="flex h-8 max-w-full items-center gap-2 rounded-control bg-raised ps-2 pe-1 text-xs">
  <FileTypeIcon path="run.log" /><span className="truncate">run.log</span><span className="shrink-0 pe-1 text-subtle">12 KB</span>{remove && <IconButton label="Remove run.log"><XIcon size={12} /></IconButton>}</span>;
