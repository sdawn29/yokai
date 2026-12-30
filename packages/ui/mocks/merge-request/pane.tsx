// One request in the side pane, and design B: the dialog that merges it. The status mock opens both too.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, GlobeIcon, Loading, MergeIcon, Modal, Notice, Segments, SwitchRow, TextareaField, TextField } from '../../src';
import { Blocks } from '../gitlab-redesign/blocks';
import type { Block, Fact, Press, Row } from '../gitlab-redesign/blocks';

export const states = [
  { value: 'ready', label: 'Ready to merge' }, { value: 'blocked', label: 'Blocked' }, { value: 'failing', label: 'Check failed' }, { value: 'running', label: 'Required checks running' },
  { value: 'optional', label: 'Optional check failed' }, { value: 'review', label: 'Needs your approval' }, { value: 'waiting', label: 'Waiting for someone else' }, { value: 'moved', label: 'New commits arrive' },
  { value: 'refused', label: 'Host refuses' }, { value: 'unknown', label: 'Host does not answer' }, { value: 'reader', label: 'No right to merge' },
  { value: 'queue', label: 'Merge queue' }, { value: 'long', label: 'Long text' }, { value: 'merged', label: 'Merged' },
] as const;
export type State = (typeof states)[number]['value'];
export type Host = 'github' | 'gitlab';
type Method = 'merge' | 'squash' | 'rebase';
type Phase = 'idle' | 'asking' | 'merging' | 'failed' | 'merged';

/** GitHub takes a method with each merge. GitLab's project settings decide it, and only squashing is asked. */
const methods: Record<Host, { value: Method; label: string }[]> = {
  github: [{ value: 'squash', label: 'Squash' }, { value: 'merge', label: 'Merge commit' }, { value: 'rebase', label: 'Rebase' }],
  gitlab: [{ value: 'squash', label: 'Squash' }, { value: 'merge', label: 'Keep commits' }],
};
const words = { github: { name: 'GitHub', mark: '#' }, gitlab: { name: 'GitLab', mark: '!' } };

export function sample(state: State, host: Host) {
  const long = state === 'long';
  return {
    id: `${words[host].mark}17`, name: words[host].name,
    title: long ? 'Report token counts for local models, including the ones that only say how many tokens they used after the last chunk has arrived' : 'Report token counts for local models',
    source: long ? 'feature/report-token-counts-for-local-models-after-the-last-chunk' : 'token-usage', target: long ? 'release/2027-01-long-term-support' : 'main',
    body: 'Reads usage from the last chunk, so the context line is right for Ollama and LM Studio.',
    author: state === 'review' ? 'mira' : 'you',
  };
}
type Sample = ReturnType<typeof sample>;

const outcome = (method: Method, { target }: Sample) => method === 'squash' ? `3 commits become one on ${target}.`
  : method === 'rebase' ? `3 commits are added to the end of ${target}.` : `3 commits are kept and joined to ${target}.`;

const optional = (state: State, { target }: Sample) => state === 'optional' && <Notice form="line" tone="caution">A check failed that {target} does not require: lint docs</Notice>;

export function MergeDialog({ open, state, host, as, approver = 'jonas', onCancel, onMerge }: {
  open: boolean; state: State; host: Host; as?: Partial<Sample>; approver?: string; onCancel(): void; onMerge(removed: boolean): void;
}) {
  const request = { ...sample(state, host), ...as };
  const [method, setMethod] = useState<Method>('squash');
  const [remove, setRemove] = useState(true);
  const [subject, setSubject] = useState(`${request.title} (${request.id})`);
  const [message, setMessage] = useState(request.body);
  const press: Press = { act: () => {}, set: () => {}, now: 0 };
  return <Modal open={open} onOpenChange={(next) => { if (!next) onCancel(); }} title={`Merge ${request.id} into ${request.target}`}>
    <form className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3" onSubmit={(event) => { event.preventDefault(); onMerge(remove); }}>
      <Blocks blocks={[{ type: 'list', id: 'what', label: 'What is merged', rows: [
        { id: 'branch', icon: 'branch', title: request.source, meta: '3 commits, the last 2 hr ago' },
        { id: 'checks', icon: 'checks', title: state === 'optional' ? 'Required checks passed' : 'Checks passed' },
        { id: 'by', icon: 'user', title: `Approved by ${approver}` }] }]} press={press} />
      {optional(state, request)}
      <MergeForm host={host} method={method} setMethod={setMethod} remove={remove} setRemove={setRemove} request={request}
        subject={subject} setSubject={setSubject} message={message} setMessage={setMessage} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary"><MergeIcon size={16} />Merge</Button>
      </div>
    </form>
  </Modal>;
}

export function Pane({ state, host, as, onBack, onMerged }: { state: State; host: Host; as?: Partial<Sample>; onBack?(): void; onMerged?(): void }) {
  const request = { ...sample(state, host), ...as };
  const [phase, setPhase] = useState<Phase>(state === 'merged' ? 'merged' : 'idle');
  const [removed, setRemoved] = useState(true);
  const [approved, setApproved] = useState(state !== 'review' && state !== 'waiting');
  const [seen, setSeen] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const done = () => { setPhase('merged'); onMerged?.(); };
  const merge = (remove: boolean) => {
    setRemoved(remove);
    setPhase('merging');
    timer.current = window.setTimeout(() => (state === 'moved' && !seen) || state === 'refused' || state === 'unknown' ? setPhase('failed') : done(), 1400);
  };
  const press: Press = { act: (id) => { if (id === 'back') onBack?.(); }, set: () => {}, now: Date.now() };
  const merged = phase === 'merged';
  const failure = phase === 'failed' && (state === 'moved'
    ? <Notice title="Not merged" actions={<Button variant="secondary" onClick={() => { setSeen(true); setPhase('idle'); }}>Show the new changes</Button>}>New commits arrived. Read them, then merge again.</Notice>
    : state === 'unknown'
      ? <Notice tone="caution" title={`${request.name} did not answer`} actions={<Button variant="secondary" onClick={done}>Check again</Button>}>It may have been merged. Check before trying again.</Notice>
      : <Notice title="Not merged">{`${request.name} refused the merge. The rules of ${request.target} may have changed.`}</Notice>);

  let footer: ReactNode;
  if (merged) footer = null;
  else if (phase === 'merging') footer = <Bar><Loading size="line">{`Merging into ${request.target}`}</Loading></Bar>;
  else if (state === 'reader') footer = <Bar text="You need write access to merge" />;
  else if (state === 'queue') footer = <Bar text={`${request.target} merges through a queue`}><Button variant="secondary"><GlobeIcon size={16} />Open in browser</Button></Bar>;
  else {
    const why = state === 'blocked' ? '3 things left' : state === 'failing' ? '1 thing left' : state === 'running' ? 'Waiting for required checks' : !approved ? 'Needs 1 approval'
      : phase === 'failed' && state === 'unknown' ? 'Check it first' : phase === 'failed' && state === 'moved' ? 'Read the new commits first' : '';
    footer = <Bar text={why || (state === 'optional' ? 'Can be merged' : 'Ready to merge')}>
      {!approved && state === 'review' && <Button variant="primary" onClick={() => setApproved(true)}>Approve</Button>}
      <Button variant={why ? 'secondary' : 'primary'} disabled={Boolean(why)} onClick={() => setPhase('asking')}><MergeIcon size={16} />Merge</Button>
    </Bar>;
  }
  return <>
    <div className="rule-b shrink-0"><Blocks blocks={[{ type: 'heading', title: request.id, back: true, link: true, updated: { at: press.now } }]} press={press} /></div>
    <div className="min-h-0 flex-1 overflow-y-auto p-3"><div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {failure}
      <Blocks blocks={page(request, state, { merged, approved, seen, remove: removed })} press={press} />
    </div></div>
    {footer}
    <MergeDialog as={as} open={phase === 'asking'} state={state} host={host} approver={state === 'review' ? 'you' : undefined} onCancel={() => setPhase('idle')} onMerge={merge} />
  </>;
}

/** As the tab's own footer: words first, and buttons that fill a line of their own when narrow. */
function Bar({ text, children }: { text?: string; children?: ReactNode }) {
  return <div className="rule-t flex shrink-0 flex-wrap items-center justify-end gap-2 p-3">
    {text && <span className="min-w-0 grow-[999] basis-24 text-xs text-subtle wrap-anywhere">{text}</span>}
    {children && <div className="flex grow flex-wrap justify-end gap-2 [&>button]:grow [&>span]:grow">{children}</div>}
  </div>;
}

function MergeForm({ host, method, setMethod, remove, setRemove, request, subject, setSubject, message, setMessage }: {
  host: Host; method: Method; setMethod(next: Method): void; remove: boolean; setRemove(next: boolean): void; request: Sample;
  subject: string; setSubject(next: string): void; message: string; setMessage(next: string): void;
}) {
  return <>
    <div className="grid justify-items-start gap-1">
      <Segments label="How to merge" value={method} options={methods[host]} onChange={setMethod} />
      <span className="text-xs text-subtle wrap-anywhere">{outcome(method, request)}</span>
    </div>
    {method === 'squash' && <>
      <TextField label="Commit title" required value={subject} onChange={(event) => setSubject(event.target.value)} />
      <TextareaField label="Description" rows={3} value={message} onChange={(event) => setMessage(event.target.value)} />
    </>}
    <div className="-mx-3"><SwitchRow label="Delete branch after merging" description={`${request.source} on ${request.name}. Your local branch stays.`} checked={remove} onChange={setRemove} /></div>
  </>;
}

function page(request: Sample, state: State, { merged, approved, seen, remove }: { merged: boolean; approved: boolean; seen: boolean; remove: boolean }): Block[] {
  const left: Row[] = [];
  const fine: Fact[] = [];
  if (state === 'blocked') {
    left.push({ id: 'checks', icon: 'checks', title: 'Checks failed', facts: [{ text: 'test (macos)', state: 'failed' }], actions: [{ id: 'checks', label: 'Open' }] },
      { id: 'threads', icon: 'comment', title: '1 unresolved thread', meta: 'src/usage.ts:41', actions: [{ id: 'threads', label: 'Show' }] },
      { id: 'conflicts', icon: 'branch', title: `Conflicts with ${request.target}`, meta: 'Resolve them in the branch' });
  } else if (state === 'failing') left.push({ id: 'checks', icon: 'checks', title: 'Checks failed', facts: [{ text: 'test (macos)', state: 'failed' }], actions: [{ id: 'checks', label: 'Open' }] });
  else if (state === 'running') left.push({ id: 'checks', icon: 'checks', title: 'Checks running', facts: [{ text: 'test (macos)', state: 'running' }], actions: [{ id: 'checks', label: 'Open' }] });
  else fine.push(state === 'optional' ? { text: 'Required checks passed', state: 'on' } : { text: 'Checks passed', state: 'on' });
  if (!approved) left.push({ id: 'approval', icon: 'user', title: '1 approval needed', meta: state === 'review' ? 'Asked you' : 'Asked jonas' });
  else fine.push({ text: state === 'review' ? 'Approved by you' : 'Approved by jonas', state: 'on' });
  if (state === 'optional') fine.push({ text: 'lint docs failed, not required', state: 'attention' });
  if (state !== 'blocked') fine.push({ text: 'No conflicts', state: 'on' });
  return [
    { type: 'column', gap: 8, blocks: [
      { type: 'text', text: request.title, strong: true },
      { type: 'facts', items: [merged ? { text: 'Merged', state: 'on' } : { text: 'Open', state: 'off' }, { text: request.author, icon: 'user' }, { text: '2 days ago', icon: 'clock' }] },
      { type: 'branches', source: request.source, target: request.target }] },
    { type: 'field', id: 'tab', label: 'Request', kind: 'tabs', value: 'overview', options: [{ value: 'overview', label: 'Overview' }, { value: 'changes', label: 'Changes', suffix: seen ? '5' : '4' }] },
    ...(merged ? [{ type: 'facts' as const, items: [{ text: 'Merged by you just now', icon: 'user' as const }, { text: `4f2c91a on ${request.target}`, icon: 'branch' as const },
      ...(remove ? [{ text: `Branch deleted on ${request.name}` }] : [])] }] : [
      ...(left.length ? [{ type: 'list' as const, id: 'left', label: `${left.length} ${left.length === 1 ? 'thing' : 'things'} left before it can merge`, rows: left }] : []),
      { type: 'facts' as const, items: fine }]),
    { type: 'column', gap: 8, blocks: [{ type: 'text', label: true, text: 'Description' }, { type: 'text', text: request.body }] },
    { type: 'column', gap: 8, blocks: [{ type: 'text', label: true, text: '1 comment' },
      { type: 'thread', file: 'src/usage.ts:41', resolved: state !== 'blocked', comments: [{ author: 'jonas', time: '1 day ago', text: 'LM Studio leaves usage out when the reply is stopped. Can this keep the last count?' }] }] },
  ];
}
