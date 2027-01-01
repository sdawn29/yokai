import { useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Button, Card, Checkbox, CheckboxIndicator, CircleCheckIcon, CircleXIcon, ClockIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, Chevron, CopyButton, DiffIcon, EmptyState,
  EyeIcon, FileTextIcon, FileTypeIcon, FlatTabs, IconButton, Keycaps, Loading, Notice, PencilIcon, PlugIcon, Progress, ProgressIndicator, ProgressTrack, QuestionIcon, SearchField, SearchIcon, Select, Spinner,
  StatusLabel, StopIcon, Switch, TerminalIcon, Textarea, TextareaField, TextField, TriangleAlertIcon, XIcon } from '../../src';
import { changes, lineCount, projects, servers, steps } from './data';
import type { Change, Status, Step, Thread } from './data';

export type Sample = 'normal' | 'empty' | 'loading' | 'failed';
export const statusNames: Record<Status, string> = { needs: 'Needs you', failed: 'Failed', working: 'Working', review: 'To review', done: 'Done' };
export const statusOrder: Status[] = ['needs', 'failed', 'working', 'review', 'done'];

export function StatusIcon({ status }: { status: Status }) {
  const icon = { needs: <QuestionIcon size={16} className="text-caution" />, failed: <CircleXIcon size={16} className="text-danger" />, working: <Spinner />,
    review: <EyeIcon size={16} className="text-positive" />, done: null }[status];
  return <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center text-info">{icon}</span>;
}
export function Lines({ added, removed }: { added: number; removed: number }) {
  if (!added && !removed) return null;
  return <span className="inline-flex shrink-0 gap-1 text-caption tabular-nums"><span className="text-positive">+{added}</span><span className="text-danger">−{removed}</span></span>;
}

/** Up and Down move between the rows of a list. */
export function rove(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  event.preventDefault();
  rows[at + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
}

export function WorkTable({ items, onOpen, sample }: { items: Thread[]; onOpen(id: string): void; sample: Sample }) {
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [query, setQuery] = useState('');
  if (sample === 'loading') return <div className="p-4"><Loading>Loading threads</Loading></div>;
  if (!items.length) return <div className="flex min-h-64"><EmptyState icon={<ListGlyph />} title="No threads yet" description="Threads you start are listed here." /></div>;
  const shown = items.filter((item) => (filter === 'all' || item.status === filter) && `${item.title} ${item.branch} ${item.project}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status));
  const count = (status: Status) => items.filter((item) => item.status === status).length;
  return <section aria-label="Threads" className="table-box min-w-0">
    <div className="rule-b flex flex-wrap items-center gap-2 px-2 py-2">
      <div className="min-w-0 overflow-x-auto" data-no-scrollbar><FlatTabs<'all' | Status> label="Show" tight value={filter} onChange={setFilter} tabs={[{ value: 'all' as const, label: 'All', suffix: items.length },
        ...statusOrder.filter((status) => count(status)).map((status) => ({ value: status, label: statusNames[status], suffix: count(status) }))]} /></div>
      <SearchField label="Filter threads" className="ms-auto w-48" shortcut="/" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
    </div>
    <table className="work-table" onKeyDown={rove}>
      <thead><tr><th scope="col">State</th><th scope="col" className="w-full">Thread</th><th scope="col" className="col-2">Project</th><th scope="col" className="col-3">Branch</th><th scope="col" className="col-3">Agent</th><th scope="col" className="col-1">Changes</th><th scope="col">Updated</th></tr></thead>
      <tbody>{shown.map((item) => <tr key={item.id} data-open="" onClick={() => onOpen(item.id)}>
        <td><span className="flex items-center gap-2"><StatusIcon status={item.status} /><span className={item.status === 'done' ? 'text-subtle' : ''}>{statusNames[item.status]}</span></span></td>
        <td className="max-w-0"><button type="button" data-row="" onClick={(event) => { event.stopPropagation(); onOpen(item.id); }}
          className="flex h-control w-full min-w-0 items-center gap-2 rounded-control border-0 bg-transparent p-0 text-start text-xs text-ink"><span className="truncate font-medium">{item.title}</span>{item.note && <span className="col-2 shrink-0 text-subtle">{item.note}</span>}</button></td>
        <td className="col-2 text-muted">{item.project}</td>
        <td className="col-3 max-w-44 truncate font-mono text-caption text-muted">{item.branch}</td>
        <td className="col-3 text-muted">{item.agent}</td>
        <td className="col-1"><Lines added={item.added} removed={item.removed} /></td>
        <td className="text-subtle tabular-nums">{item.updated}</td>
      </tr>)}</tbody>
    </table>
    {!shown.length && <p role="status" className="px-4 py-3 text-xs text-muted">No threads match</p>}
  </section>;
}
const ListGlyph = () => <FileTextIcon size={16} />;

const agents = ['Claude Code', 'Codex', 'Cursor'].map((name) => ({ value: name, label: name }));
const levels = ['Ask', 'Accept edits', 'Auto', 'Full access'].map((name) => ({ value: name, label: name }));

function FormRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="rule-b flex min-h-10 flex-wrap items-center gap-x-4 py-1"><span className="w-24 shrink-0 text-xs text-muted">{label}</span>{children}</div>;
}
/** Every choice a thread starts with, in view and named. */
export function StartForm({ onStart }: { onStart(task: string, project: string, agent: string): void }) {
  const [task, setTask] = useState('');
  const [project, setProject] = useState(projects[0]!);
  const [where, setWhere] = useState('worktree');
  const [agent, setAgent] = useState('Claude Code');
  const [level, setLevel] = useState('Ask');
  const start = () => { if (task.trim()) onStart(task.trim(), project, agent); };
  return <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); start(); }}>
    <TextareaField label="Task" rows={4} value={task} onChange={(event) => setTask(event.currentTarget.value)}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); start(); } }} />
    <div className="rule-t">
      <FormRow label="Project"><Select label="Project" variant="filled" value={project} items={projects.map((name) => ({ value: name, label: name }))} onValueChange={setProject} /></FormRow>
      <FormRow label="Work in"><Select label="Work in" variant="filled" value={where} items={[{ value: 'worktree', label: 'New worktree' }, { value: 'folder', label: 'Project folder' }]} onValueChange={setWhere} /></FormRow>
      <FormRow label="Agent"><Select label="Agent" variant="filled" value={agent} items={agents} onValueChange={setAgent} /></FormRow>
      <FormRow label="Access"><Select label="Access" variant="filled" value={level} items={levels} onValueChange={setLevel} /></FormRow>
    </div>
    <div className="flex items-center justify-end gap-2"><Keycaps keys="⌘↵" /><Button type="submit" variant="primary" disabled={!task.trim()}>Start thread</Button></div>
  </form>;
}

const stepIcons = { read: FileTextIcon, edit: PencilIcon, run: TerminalIcon, search: SearchIcon };
function DiffLines({ change }: { change: Change }) {
  let before = 0, after = 0;
  return <div tabIndex={0} aria-label={`Changes in ${change.path}`} className="overflow-x-auto bg-inset font-mono text-xs leading-5"><div className="w-max min-w-full">{change.lines.map(([kind, text], at) => {
    if (kind !== '+') before++;
    if (kind !== '-') after++;
    return <div key={at} className={`flex ${kind === '+' ? 'bg-positive-soft' : kind === '-' ? 'bg-danger-soft' : ''}`}>
      <span aria-hidden="true" className="w-10 shrink-0 pe-2 text-end text-subtle select-none">{kind === '-' ? before : after}</span>
      <span className={`w-4 shrink-0 ${kind === '+' ? 'text-positive' : 'text-danger'}`}>{kind === '-' ? '−' : kind.trim()}</span><span className="pe-4 whitespace-pre">{text}</span></div>;
  })}</div></div>;
}
function StepRow({ step }: { step: Step }) {
  const Icon = stepIcons[step.kind];
  const change = changes.find((item) => item.path === step.change);
  return <Collapsible className="min-w-0">
    <CollapsibleTrigger className="group/step flex h-control min-h-control w-full min-w-0 items-center gap-2 rounded-control border-0 bg-transparent px-2 text-start text-xs text-ink hover:bg-raised">
      <Icon size={16} className="shrink-0 text-subtle" /><span className="w-12 shrink-0">{step.verb}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-caption text-muted">{step.target}</span>
      {change ? <Lines added={change.added} removed={change.removed} /> : <span className="shrink-0 text-caption text-muted">{step.result}</span>}
      <span className="w-10 shrink-0 text-end text-caption text-subtle tabular-nums">{step.time}</span>
      <span className="text-subtle"><Chevron /></span>
    </CollapsibleTrigger>
    <CollapsiblePanel><div className="ms-8 mb-2 overflow-hidden rounded-field">{change ? <DiffLines change={change} /> : <pre tabIndex={0} className="m-0 max-h-48 overflow-auto bg-inset p-3 font-mono text-xs text-muted">{step.output}</pre>}</div></CollapsiblePanel>
  </Collapsible>;
}
/** One entry of the log: when and who on the left, what on the right. */
function Entry({ time, who, children }: { time: string; who: string; children: ReactNode }) {
  return <article className="rule-b grid gap-x-4 gap-y-1 px-4 py-3 @xl:grid-cols-[6rem_minmax(0,1fr)]">
    <header className="flex gap-2 text-xs @xl:block @xl:pt-0.5"><span className="font-semibold">{who}</span><time className="text-caption text-subtle tabular-nums @xl:block">{time}</time></header>
    <div className="grid min-w-0 max-w-3xl gap-2 text-chat">{children}</div>
  </article>;
}

export function Log({ thread, sent, sample, onRetry }: { thread: Thread; sent: string[]; sample: Sample; onRetry(): void }) {
  if (sample === 'loading') return <div className="p-4"><Loading>Loading messages</Loading></div>;
  const main = thread.id === 'codes';
  const fresh = thread.id.startsWith('new-');
  const end = <>
      {thread.status === 'failed' && <Notice form="text" title="The agent stopped responding" actions={<Button variant="secondary" onClick={onRetry}>Retry</Button>}>Its process ended with code 1. The changes made so far are kept.</Notice>}
      {thread.status === 'working' && <p role="status" className="m-0 flex items-center gap-2 text-xs text-info"><Spinner />{thread.note}</p>}
      {(thread.status === 'review' || thread.status === 'done') && <>
        <p className="m-0">{thread.note === 'Denied' ? 'The migration was not run, so the codes table does not exist yet. The code changes are ready to review.' : main && !sent.length ? 'Discount codes work in checkout. The migration ran and all 42 tests pass. Codes ignore case and spaces; an unknown code shows an error under the field.' : 'Done. The tests for this area pass.'}</p>
        <div className="-ms-1 flex"><CopyButton label="Copy reply" onCopy={async () => {}} /></div>
      </>}
  </>;
  return <div className="@container min-w-0">
    <Entry time="14:02" who="You"><p className="m-0 wrap-anywhere">{main ? 'Add discount codes to checkout. A code takes a fixed amount off and never makes the total negative.' : thread.title}</p></Entry>
    {(thread.status !== 'working' || main || thread.updated === 'Now') && <Entry time="14:02" who={thread.agent}>
      {main ? <p className="m-0">The total is worked out in one place, so the code can be applied there. I will add a table for the codes, then a field in the form.</p> : !fresh && <p className="m-0">I read the code this touches and made the change on <code className="font-mono text-xs">{thread.branch}</code>.</p>}
      <div className="-mx-2 grid empty:hidden">{(main ? steps : fresh ? [] : steps.slice(0, 2)).map((step) => <StepRow key={step.target + step.verb} step={step} />)}</div>
      {sent.length ? <p className="m-0">{main ? 'Discount codes work in checkout, and all 42 tests pass.' : 'Done. The tests for this area pass.'}</p> : end}
    </Entry>}
    {sent.map((text, at) => <Entry key={at} time="Now" who="You"><p className="m-0 whitespace-pre-wrap wrap-anywhere">{text}</p></Entry>)}
    {sent.length > 0 && <Entry time="Now" who={thread.agent}>{end}</Entry>}
  </div>;
}

export function Approval({ thread, onAnswer }: { thread: Thread; onAnswer(allow: boolean): void }) {
  const main = thread.id === 'codes';
  return <div className="rule-t p-2"><Card dock label={main ? 'Run a database migration?' : 'Which rounding rule?'} title={main ? 'Run a database migration?' : 'Which rounding rule?'} icon={<TriangleAlertIcon size={16} className="text-caution" />}
    footer={<><Button onClick={() => onAnswer(false)}>{main ? 'Deny' : 'Half up'} <Keycaps keys={main ? 'Esc' : '1'} /></Button><Button variant="primary" onClick={() => onAnswer(true)}>{main ? 'Allow once' : 'Half to even'} <Keycaps keys={main ? '⌘↵' : '2'} /></Button></>}>
    {main ? <dl className="m-0 grid grid-cols-[6rem_minmax(0,1fr)] gap-y-1 px-2 text-xs">
      <dt className="text-muted">Command</dt><dd className="m-0 font-mono">pnpm db:migrate</dd>
      <dt className="text-muted">Folder</dt><dd className="m-0 font-mono">~/Developer/storefront</dd>
      <dt className="text-muted">Changes</dt><dd className="m-0 text-caution">Adds a table to the development database</dd>
    </dl> : <p className="m-0 px-2 text-xs text-muted">Invoices before March used half up.</p>}
  </Card></div>;
}

export function Composer({ working, onSend, onStop }: { working: boolean; onSend(text: string): void; onStop(): void }) {
  const [text, setText] = useState('');
  const send = () => { if (text.trim()) { onSend(text.trim()); setText(''); } };
  return <div className="rule-t ui-focus-proxy flex shrink-0 items-end gap-2 p-2">
    <Textarea surface="embedded" aria-label="Message" placeholder={working ? 'Steer the agent' : 'Reply'} rows={2} value={text} onChange={(event) => setText(event.currentTarget.value)} className="min-w-0 flex-1 px-2 py-1"
      onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} />
    {working && <Button variant="danger" onClick={onStop}><StopIcon size={16} />Stop</Button>}
    <Button variant="primary" disabled={!text.trim()} onClick={send}>{working ? 'Steer' : 'Send'}</Button>
  </div>;
}

export function Changes({ thread, file, onFile }: { thread: Thread; file: string; onFile(path: string): void }) {
  const [picked, setPicked] = useState(() => changes.map((change) => change.path));
  const [message, setMessage] = useState('Add discount codes to checkout');
  const [committed, setCommitted] = useState(false);
  if (thread.id !== 'codes' || committed) return <div className="flex h-full"><EmptyState icon={<DiffIcon size={16} />} title="No uncommitted changes" description={committed ? `${picked.length} ${picked.length === 1 ? 'file' : 'files'} committed to ${thread.branch}.` : `Everything on ${thread.branch} is committed.`}
    action={committed ? <Button variant="secondary" onClick={() => setCommitted(false)}>Undo commit</Button> : undefined} /></div>;
  const open = changes.find((change) => change.path === file) ?? changes[0]!;
  return <div className="flex h-full min-h-0 min-w-0 flex-col">
    <ul className="rule-b m-0 shrink-0 list-none p-0" aria-label="Changed files" onKeyDown={rove}>{changes.map((change) => <li key={change.path} className="relative flex items-center">
      <span className="absolute start-4 z-1 flex"><Checkbox aria-label={`Include ${change.path} in the commit`} checked={picked.includes(change.path)} onCheckedChange={() => setPicked((old) => old.includes(change.path) ? old.filter((path) => path !== change.path) : [...old, change.path])}><CheckboxIndicator /></Checkbox></span>
      <button type="button" data-row="" className="app-row ps-10!" aria-current={open === change ? 'true' : undefined} onClick={() => onFile(change.path)}>
        <FileTypeIcon path={change.path} /><span className="shrink-0">{change.path.slice(change.path.lastIndexOf('/') + 1)}</span><span className="min-w-0 flex-1 truncate text-caption text-subtle">{change.path.slice(0, change.path.lastIndexOf('/'))}</span><Lines {...change} />
      </button></li>)}</ul>
    <div className="min-h-0 flex-1 overflow-y-auto bg-inset"><DiffLines change={open} /></div>
    <form className="rule-t flex shrink-0 items-end gap-2 p-2" onSubmit={(event) => { event.preventDefault(); setCommitted(true); }}>
      <div className="min-w-0 flex-1"><TextField label="Commit message" value={message} onChange={(event) => setMessage(event.currentTarget.value)} /></div>
      <Button type="submit" variant="primary" className="h-8" disabled={!picked.length || !message.trim()}>Commit {picked.length}</Button>
    </form>
  </div>;
}
export type WorkTab = 'changes' | 'terminal';
/** Where the work itself shows, beside the conversation. */
export function WorkPane({ thread, tab, onTab, file, onFile, onClose }: { thread: Thread; tab: WorkTab; onTab(tab: WorkTab): void; file: string; onFile(path: string): void; onClose?(): void }) {
  return <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
    <div className="rule-b flex h-toolbar shrink-0 items-center gap-2 px-2"><FlatTabs label="Work" value={tab} onChange={onTab} tabs={[{ value: 'changes', label: 'Changes' }, { value: 'terminal', label: 'Terminal' }]} />
      {onClose && <span className="ms-auto"><IconButton label="Close work" onClick={onClose}><XIcon size={16} /></IconButton></span>}</div>
    <div className="min-h-0 flex-1">{tab === 'changes' ? <Changes key={thread.id} thread={thread} file={file} onFile={onFile} /> : <pre tabIndex={0} aria-label="Terminal" className="m-0 h-full overflow-auto px-4 py-3 font-mono text-xs leading-5 text-muted"><span className="text-ink">~/Developer/storefront $ pnpm dev</span>{'\n\n  VITE ready in 412 ms\n\n  Local    http://localhost:5173/\n\n14:04:11  page reload src/checkout/total.ts\n14:04:38  page reload src/checkout/checkout-form.tsx'}</pre>}</div>
  </div>;
}

const plan = ['Apply a code in total', 'Add the codes table', 'Add the field to the form', 'Run the tests', 'Run the migration'];
function Section({ label, end, children }: { label: string; end?: ReactNode; children: ReactNode }) {
  return <section className="rule-b py-2"><h2 className="ui-group-label m-0 flex min-h-control items-center justify-between px-4">{label}{end}</h2>{children}</section>;
}
/** Everything known about the thread, in one fixed order. */
export function Inspector({ thread, onFile, onClose }: { thread: Thread; onFile(path: string): void; onClose(): void }) {
  const main = thread.id === 'codes';
  const finished = thread.status === 'review' && thread.note !== 'Denied';
  return <div className="flex h-full w-full flex-col"><div className="rule-b flex h-toolbar shrink-0 items-center justify-between ps-4 pe-2 text-ui font-semibold">Details<IconButton label="Close details" onClick={onClose}><XIcon size={16} /></IconButton></div>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Section label="Thread"><dl className="m-0 grid grid-cols-[5rem_minmax(0,1fr)] gap-y-1 px-4 pb-1 text-xs [&>dd]:m-0 [&>dd]:wrap-anywhere [&>dt]:text-muted">
        <dt>State</dt><dd>{statusNames[thread.status]}</dd><dt>Project</dt><dd>{thread.project}</dd><dt>Branch</dt><dd className="font-mono text-caption">{thread.branch}</dd><dt>Agent</dt><dd>{thread.agent}</dd><dt>Access</dt><dd>Ask</dd></dl></Section>
      <Section label="Changes" end={<Lines added={thread.added} removed={thread.removed} />}>{main ? <div onKeyDown={rove}>{changes.map((change) => <button key={change.path} type="button" data-row="" className="app-row" onClick={() => onFile(change.path)}><FileTypeIcon path={change.path} /><span className="min-w-0 flex-1 truncate">{change.path.slice(change.path.lastIndexOf('/') + 1)}</span><Lines {...change} /></button>)}</div> : <p className="m-0 px-4 text-xs text-muted">No uncommitted changes</p>}</Section>
      {main && <Section label="Plan" end={<span className="font-normal tabular-nums">{finished ? 5 : 4} of 5</span>}><ol className="m-0 list-none p-0">{plan.map((step, at) => <li key={step} className="app-row">{finished || at < 4 ? <CircleCheckIcon size={16} className="text-positive" /> : <ClockIcon size={16} className="text-subtle" />}<span className={finished || at < 4 ? 'text-muted' : ''}>{step}</span></li>)}</ol></Section>}
      <Section label="Checks"><ul className="m-0 list-none p-0">{['Types', 'Tests'].map((name) => <li key={name} className="app-row"><span className="flex-1">{name}</span><StatusLabel indicator="on">Passed</StatusLabel></li>)}</ul></Section>
      <Section label="Usage"><div className="grid gap-3 px-4 pb-1">{[['Context', thread.used], ['5-hour limit', 24]].map(([name, used]) => <div key={name} className="grid gap-1 text-xs"><p className="m-0 flex justify-between"><span>{name}</span><span className="tabular-nums text-muted">{used}%</span></p>
        <Progress aria-label={`${name} used`} value={Number(used)} className="block"><ProgressTrack className="block h-1 overflow-hidden rounded-sm bg-edge"><ProgressIndicator className="block h-full bg-muted" style={{ width: `${used}%` }} /></ProgressTrack></Progress></div>)}</div></Section>
    </div></div>;
}

export function Tools({ sample }: { sample: Sample }) {
  const [off, setOff] = useState<string[]>([]);
  if (sample === 'loading') return <div className="p-4"><Loading>Loading servers</Loading></div>;
  if (sample === 'empty') return <div className="flex min-h-64"><EmptyState icon={<PlugIcon size={16} />} title="No servers yet" description="An MCP server gives agents more tools." action={<Button variant="secondary">Add server</Button>} /></div>;
  return <div className="table-box"><table className="work-table"><thead><tr><th scope="col">Server</th><th scope="col" className="col-1 w-full">Address</th><th scope="col" className="col-1">Tools</th><th scope="col">State</th><th scope="col">On</th></tr></thead>
    <tbody>{servers.map((server) => { const on = !off.includes(server.name); return <tr key={server.name}><td className="font-medium">{server.name}</td><td className="col-1 max-w-0 truncate font-mono text-caption text-muted">{server.address}</td><td className="col-1 tabular-nums text-muted">{server.tools || ''}</td>
      <td>{on ? server.state === 'attention' ? <Button variant="secondary" className="min-h-6! py-0! text-xs!">Sign in</Button> : <StatusLabel indicator={server.state}>{server.words}</StatusLabel> : <span className="text-subtle">Off</span>}</td>
      <td><span className="inline-flex"><Switch aria-label={server.name} checked={on} onCheckedChange={() => setOff((old) => on ? [...old, server.name] : old.filter((name) => name !== server.name))} /></span></td></tr>; })}</tbody></table></div>;
}

type Setting = { label: string; group: string; choices?: string[]; text?: string; on?: boolean };
const settings: Setting[] = [
  { group: 'General', label: 'Open on launch', choices: ['Last thread', 'New thread'] },
  { group: 'General', label: 'Message during a turn', choices: ['Steer', 'Queue'] },
  { group: 'General', label: 'Keep the computer awake', text: 'Only while an agent works', on: true },
  { group: 'General', label: 'Confirm before quitting', on: true },
  { group: 'Notifications', label: 'Needs you', on: true },
  { group: 'Notifications', label: 'Finished', on: true },
  { group: 'Notifications', label: 'Failed', on: true },
  { group: 'Appearance', label: 'Mode', choices: ['System', 'Dark', 'Light'] },
  { group: 'Appearance', label: 'Theme', choices: ['Ink', 'Ruri', 'Matcha', 'Kaki', 'Sumire', 'Yoru'] },
  { group: 'Appearance', label: 'Code size', choices: ['13 px', '12 px', '14 px', '16 px'] },
  { group: 'Appearance', label: 'Reduce motion', on: false },
  { group: 'Agents', label: 'Default agent', choices: ['Claude Code', 'Codex', 'Cursor'] },
  { group: 'Agents', label: 'Default access', choices: ['Ask', 'Accept edits', 'Auto'] },
  { group: 'Git', label: 'Start threads in a worktree', on: true },
  { group: 'Git', label: 'Branch prefix', choices: ['None', 'Your name', 'Yokai'] },
];
/** Every setting on one page, one line each. */
export function Settings() {
  const [query, setQuery] = useState('');
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const shown = settings.filter((item) => `${item.group} ${item.label}`.toLowerCase().includes(query.toLowerCase()));
  const key = (item: Setting) => `${item.group}/${item.label}`;
  return <div className="table-box"><div className="rule-b px-4 py-2"><SearchField label="Search settings" shortcut="/" className="max-w-80" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></div>
    {[...new Set(shown.map((item) => item.group))].map((group) => <section key={group} aria-label={group} className="rule-b grid px-4 py-2 @2xl:grid-cols-[10rem_minmax(0,1fr)]">
      <h2 className="m-0 flex min-h-9 items-center self-start text-xs font-semibold">{group}</h2>
      <div className="max-w-2xl">{shown.filter((item) => item.group === group).map((item) => <div key={item.label} className="flex min-h-9 items-center gap-4 text-xs"><span className="min-w-0 flex-1">{item.label}{item.text && <span className="ms-2 text-subtle">{item.text}</span>}</span>
        {item.choices ? <Select label={item.label} variant="filled" align="end" value={String(values[key(item)] ?? item.choices[0])} items={item.choices.map((value) => ({ value, label: value }))} onValueChange={(value) => setValues((old) => ({ ...old, [key(item)]: value }))} />
          : <Switch aria-label={item.label} checked={Boolean(values[key(item)] ?? item.on)} onCheckedChange={(value) => setValues((old) => ({ ...old, [key(item)]: value }))} />}</div>)}</div>
    </section>)}
    {!shown.length && <p role="status" className="px-4 py-3 text-xs text-muted">No settings match</p>}</div>;
}
export { lineCount };
