// The right pane tab a GitLab extension would add: the merge requests of the project that is open.
import { useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRightIcon, BlocksIcon, BranchIcon, Button, Card, Checkbox, CheckboxIndicator, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, ComposeIcon, CopyButton,
  Disclosure, EmptyState, FileTypeIcon, FlatTabs, FolderIcon, GlobeIcon, IconButton, Loading, MessageIcon, Modal, Notice, PaneTabs, PencilIcon, PlugIcon, Progress, ProgressIndicator, ProgressTrack,
  RetryIcon, SearchField, SearchIcon, Segments, Select, SettingsIcon, Spinner, StatusLabel, SwitchRow, TerminalIcon, TextareaField, TextField,
  WrenchIcon } from '../../src';
import './style.css';

const states = {
  'closed': 'Pane: tab not added yet',
  'loading': 'List: loading',
  'list': 'List: for review',
  'branch-new': 'This branch: no request yet',
  'create-drafting': 'Create: agent is writing',
  'create': 'Create: review the request',
  'create-posting': 'Create: creating',
  'create-error': 'Create: failed',
  'created': 'Create: done',
  'yours': 'List: yours',
  'empty': 'List: nothing to review',
  'no-match': 'List: search finds nothing',
  'error': 'List: could not load',
  'signin': 'Setup: not signed in',
  'no-tool': 'Setup: glab not installed',
  'no-project': 'Setup: no project open',
  'not-gitlab': 'Setup: not a GitLab project',
  'off': 'Setup: extension turned off',
  'mr-loading': 'Request: loading',
  'mr-error': 'Request: could not load',
  'mr': 'Request: overview',
  'mr-failed': 'Request: pipeline failed',
  'mr-conflicts': 'Request: has conflicts',
  'mr-changes': 'Request: changes',
  'mr-comments': 'Request: comments',
  'mr-no-comments': 'Request: no comments',
  'mr-posting': 'Request: posting a comment',
  'mr-post-error': 'Request: comment failed',
  'mr-approve': 'Request: confirm approval',
  'mr-approved': 'Request: approved by you',
  'mr-own': 'Request: your own',
  'mr-merged': 'Request: merged',
  'review-start': 'Yokai review: not run yet',
  'review-running': 'Yokai review: working',
  'review-stopped': 'Yokai review: stopped',
  'review-failed': 'Yokai review: failed',
  'review-clean': 'Yokai review: no findings',
  'review': 'Yokai review: findings',
  'review-none': 'Yokai review: none selected',
  'review-edit': 'Yokai review: editing a comment',
  'review-stale': 'Yokai review: new commits since',
  'review-confirm': 'Yokai review: confirm posting',
  'review-posting': 'Yokai review: posting',
  'review-post-error': 'Yokai review: posting failed',
  'review-posted': 'Yokai review: posted',
  'review-own': 'Yokai review: your own request',
  'review-own-sent': 'Yokai review: added to thread',
  'own-failed': 'Thread: a job failed',
  'sent-failure': 'Thread: failure added to thread',
  'own-comments': 'Thread: a reviewer commented',
  'sent-comment': 'Thread: comment added to thread',
} as const;
type State = keyof typeof states;
const order = Object.keys(states) as State[];
type Go = (state: State) => void;
const ownStates: State[] = ['mr-own', 'created', 'own-failed', 'sent-failure', 'own-comments', 'sent-comment', 'review-own', 'review-own-sent'];

const requests = [
  { id: '!17', title: 'Cache the model list between launches', by: 'alex', age: '3 days ago', branch: 'model-cache', mine: false, comments: 2, pipeline: 'passed' },
  { id: '!21', title: 'Retry model downloads that stop halfway', by: 'mira', age: '5 hours ago', branch: 'download-retry', mine: false, comments: 0, pipeline: 'running' },
  { id: '!19', title: 'Report token counts for local models', by: 'you', age: 'Yesterday', branch: 'token-counts', mine: true, comments: 1, pipeline: 'passed' },
];
type Request = typeof requests[number];
const pipelines = { passed: ['on', 'Pipeline passed'], running: ['running', 'Pipeline running'], failed: ['failed', 'Pipeline failed'] } as const;

const files = [
  { path: 'src/models/cache.ts', add: 41, del: 0, lines: ['+export async function cached(store: Store) {', '+  const saved = await store.read();', '+  if (saved) return saved;', '+  return refresh(store);', '+}'] },
  { path: 'src/models/list.ts', add: 6, del: 4, lines: [' export async function models() {', '-  return client.list();', '+  return cached(store);', ' }'] },
];

const ownFiles = [
  { path: 'src/models/usage.ts', add: 28, del: 0, lines: ['+export function countTokens(reply: Reply) {', '+  return { prompt: reply.promptTokens, reply: reply.tokens };', '+}'] },
  { path: 'src/models/reply.ts', add: 3, del: 1, lines: [' export function show(reply: Reply) {', '-  return reply.text;', '+  return { ...reply, usage: countTokens(reply) };', ' }'] },
];

type Finding = { id: string; level: string; tone: 'failed' | 'attention' | 'off'; at: string; title: string; body: string; code: string[] };
const findings: Finding[] = [
  { id: '1', level: 'High', tone: 'failed', at: 'src/models/cache.ts:4', title: 'The saved list never expires', body: 'A model added later is not shown until the cache is deleted. Refresh it after a day.', code: ['+  const saved = await store.read();', '+  if (saved) return saved;'] },
  { id: '2', level: 'Medium', tone: 'attention', at: 'src/models/cache.ts:3', title: 'A broken cache file stops the list', body: 'A read error reaches the caller. Fall back to reading the models again.', code: ['+  const saved = await store.read();'] },
  { id: '3', level: 'Low', tone: 'off', at: 'src/models/list.ts:2', title: 'The name cached says little', body: 'Call it savedModels.', code: ['+  return cached(store);'] },
];
const ownFindings: Finding[] = [
  { id: '1', level: 'Medium', tone: 'attention', at: 'src/models/usage.ts:2', title: 'Missing counts show as zero', body: 'A model that reports no tokens looks free. Leave the line out instead.', code: ['+  return { prompt: reply.promptTokens, reply: reply.tokens };'] },
];

/** As tall as the first line beside it, so it never floats between two lines. */
const Lead = ({ children }: { children: ReactNode }) => <span className="flex h-lh shrink-0 items-center text-ui text-subtle">{children}</span>;
const Middle = ({ children }: { children: ReactNode }) => <div className="flex min-h-full flex-col p-3">{children}</div>;
const Command = ({ children }: { children: string }) => <span className="flex items-center gap-1"><code>{children}</code>
  <CopyButton label={`Copy ${children}`} onCopy={() => navigator.clipboard.writeText(children)} /></span>;

function Item({ item, on, onClick }: { item: Request; on?: boolean; onClick(): void }) {
  return <button type="button" onClick={onClick} className={`ui-press flex w-full items-start gap-2 rounded-field border-0 p-2 text-start text-ink hover:bg-raised ${on ? 'bg-sidebar' : 'bg-transparent'}`}>
    <Lead><BranchIcon size={16} /></Lead>
    <span className="grid min-w-0 flex-1 gap-1">
      <span className="text-ui font-medium wrap-anywhere">{item.title}</span>
      <span className="text-xs text-subtle">{item.id}, {item.by}, {item.age}</span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
        <StatusLabel indicator={pipelines[item.pipeline as keyof typeof pipelines][0]}>{pipelines[item.pipeline as keyof typeof pipelines][1]}</StatusLabel>
        <span className="flex items-center gap-1"><MessageIcon size={12} aria-label="Comments" />{item.comments}</span>
      </span>
    </span>
  </button>;
}

function Create({ state, go }: { state: State; go: Go }) {
  const [title, setTitle] = useState('Report token counts for local models');
  const [body, setBody] = useState('Counts prompt and reply tokens for local models and shows them under each reply.\n\nTested with two Ollama models.');
  const [target, setTarget] = useState('main');
  const [draft, setDraft] = useState(false);
  const writing = state === 'create-drafting';
  const busy = writing || state === 'create-posting';
  useEffect(() => {
    if (!writing || location.hash === '#create-drafting') return;
    const timer = setTimeout(() => go('create'), 1200);
    return () => clearTimeout(timer);
  }, [writing, go]);
  return <div className="flex min-h-full flex-col">
    <div className="flex items-center gap-1 px-2 pt-2">
      <IconButton label="Back to merge requests" onClick={() => go('branch-new')}><ChevronLeftIcon size={16} /></IconButton>
      <h2 className="m-0 text-ui font-semibold">New merge request</h2>
    </div>
    <div className="grid flex-1 content-start gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-subtle"><code className="text-muted wrap-anywhere">token-counts</code> <ArrowRightIcon size={12} role="img" aria-label="into" />
        <Select variant="filled" label="Target branch" value={target} onValueChange={setTarget} items={[{ value: 'main', label: 'main' }, { value: 'release', label: 'release' }]} /></div>
      {writing && <Loading size="line">Your agent is writing the title and description</Loading>}
      <TextField label="Title" disabled={busy} value={writing ? '' : title} onChange={(event) => setTitle(event.target.value)} />
      <TextareaField label="Description" rows={6} disabled={busy} value={writing ? '' : body} onChange={(event) => setBody(event.target.value)} />
      <SwitchRow label="Mark as draft" checked={draft} onChange={setDraft} />
      <p className="m-0 text-xs text-subtle">2 commits are not pushed yet. Creating the request pushes them.</p>
      {state === 'create-error' && <Notice form="line">GitLab refused: this branch already has an open request. Your text is kept.</Notice>}
    </div>
    <footer className="rule-t sticky bottom-0 flex flex-wrap justify-end gap-2 bg-canvas px-3 py-2">
      <Button variant="secondary" onClick={() => go('branch-new')}>Cancel</Button>
      <Button variant="primary" disabled={busy || !title.trim()} onClick={() => { go('create-posting'); setTimeout(() => go('created'), 1200); }}>
        {state === 'create-posting' ? <><Spinner />Creating</> : 'Push and create'}</Button>
    </footer>
  </div>;
}

function List({ state, go, open }: { state: State; go: Go; open(request: Request): void }) {
  const [typed, setTyped] = useState('');
  const mine = state === 'yours';
  const query = state === 'no-match' ? 'websocket' : typed;
  const rows = state === 'empty' ? [] : requests.filter((item) => item.mine === mine && `${item.id} ${item.title} ${item.by}`.toLowerCase().includes(query.trim().toLowerCase()));
  const current = requests[2]!;
  return <div className="grid content-start gap-2 p-2">
    <div className="flex items-center gap-2 ps-2">
      <code className="min-w-0 flex-1 text-xs text-muted wrap-anywhere">platform/model-service</code>
      <IconButton label="Refresh" disabled={state === 'loading'} onClick={() => go('loading')}><RetryIcon size={16} /></IconButton>
    </div>
    {state !== 'loading' && <section aria-label="This branch" className="grid gap-1">
      <h2 className="ui-group-label px-2">This branch</h2>
      {state === 'branch-new' ? <div className="grid justify-items-start gap-2 rounded-field border border-solid border-line p-3">
        <p className="m-0 text-ui text-muted"><code className="wrap-anywhere">{current.branch}</code> has no merge request.</p>
        <Button variant="primary" onClick={() => { go('create-drafting'); }}>Create merge request</Button>
      </div> : <Item item={current} on onClick={() => open(current)} />}
    </section>}
    <FlatTabs compact label="Whose requests" value={mine ? 'yours' : 'review'} onChange={(next) => go(next === 'yours' ? 'yours' : 'list')}
      tabs={[{ value: 'review', label: 'For review', suffix: state === 'loading' ? undefined : state === 'empty' ? '0' : '2' }, { value: 'yours', label: 'Yours', suffix: state === 'loading' ? undefined : '1' }]} />
    <SearchField label="Search merge requests" value={query} onChange={(event) => { setTyped(event.target.value); if (state === 'no-match') go('list'); }} />
    {state === 'loading' ? <div className="p-2"><Loading>Reading merge requests</Loading></div>
      : state === 'empty' ? <EmptyState icon={<CircleCheckIcon size={16} />} title="Nothing to review" description="New requests from others appear here." />
      : !rows.length ? <EmptyState icon={<SearchIcon size={16} />} title="No requests match" action={<Button variant="secondary" onClick={() => { setTyped(''); go('list'); }}>Clear search</Button>} />
      : <ul role="list" className="grid gap-1">{rows.map((item) => <li key={item.id}><Item item={item} onClick={() => open(item)} /></li>)}</ul>}
  </div>;
}

function Review({ request, state, go, stepper }: { request: Request; state: State; go: Go; stepper: ReactNode }) {
  const list = request.mine ? ownFindings : findings;
  const [agent, setAgent] = useState('claude');
  const [chosen, setChosen] = useState<string[]>(['1', '2']);
  const [bodies, setBodies] = useState<Record<string, string>>(() => Object.fromEntries(list.map((item) => [item.id, item.body])));
  const [editing, setEditing] = useState<string>();
  const own = request.mine;
  const base: State = own ? 'review-own' : 'review';
  const picked = state === 'review-none' ? [] : chosen.filter((id) => list.some((item) => item.id === id));
  const open = state === 'review-edit' ? '1' : editing;
  const done = state === 'review-posted' || state === 'review-own-sent';
  const posting = state === 'review-posting';
  const many = `${picked.length} ${picked.length === 1 ? 'comment' : 'comments'}`;
  useEffect(() => {
    if (state !== 'review-running' || location.hash === '#review-running') return;
    const timer = setTimeout(() => go(base), 1500);
    return () => clearTimeout(timer);
  }, [state, go, base]);
  const agentName = { claude: 'Claude Code', codex: 'Codex', ollama: 'Ollama' }[agent];
  const picker = <Select variant="filled" label="Reviewing agent" value={agent} onValueChange={setAgent}
    items={[{ value: 'claude', label: 'Claude Code' }, { value: 'codex', label: 'Codex' }, { value: 'ollama', label: 'Ollama' }]} />;
  const start = (label: string) => <div className="grid justify-items-center gap-2">{picker}
    <Button variant="primary" onClick={() => go('review-running')}>{label}</Button></div>;
  const steps = [['Read the description', 'on'], ['src/models/cache.ts', 'on'], ['src/models/list.ts', 'running']] as const;
  const empty: Partial<Record<State, ReactNode>> = {
    'review-start': <EmptyState icon={<SearchIcon size={16} />} title="Review with Yokai" description="Finds bugs and risks in these changes. Only you see the findings until you post them." action={start('Start review')} />,
    'review-running': <div className="grid gap-3 p-3"><Card icon={<Spinner />} title="Reviewing" meta={agentName} actions={<Button variant="danger" onClick={() => go('review-stopped')}>Stop</Button>}>
      <div className="rule-t grid gap-2 p-3">
        <Progress value={66} aria-label="Review progress"><ProgressTrack className="block h-1 overflow-hidden rounded-sm bg-edge"><ProgressIndicator className="block h-full bg-ink" style={{ width: '66%' }} /></ProgressTrack></Progress>
        <ul role="list" className="grid gap-1">{steps.map(([step, status]) => <li key={step}><StatusLabel indicator={status}>{step}</StatusLabel></li>)}</ul>
      </div>
    </Card><p className="m-0 text-center text-xs text-subtle">Nothing from this branch is run.</p></div>,
    'review-stopped': <EmptyState icon={<RetryIcon size={16} />} title="Review stopped" description="No findings were kept." action={start('Review again')} />,
    'review-failed': <div className="grid gap-3 p-3"><Notice title="The review failed" detail="claude: usage limit reached, resets at 18:00">Try again or choose another agent.</Notice>{start('Try again')}</div>,
    'review-clean': <EmptyState icon={<CircleCheckIcon size={16} />} title="No findings" description="Yokai read 2 files and found nothing to raise." action={start('Review again')} />,
  };
  if (empty[state]) return <div className={`flex flex-1 flex-col ${state === 'review-running' ? '' : 'justify-center'}`}>{empty[state]}</div>;
  const locked = done || posting;
  const all = picked.length === list.length;
  const levels = (['High', 'Medium', 'Low'] as const).map((level) => [level, list.filter((item) => item.level === level)] as const).filter(([, rows]) => rows.length);
  const select = (next: string[]) => { setChosen(next); go(base); };
  return <>
    <div className="grid flex-1 content-start gap-2 p-2">
      {state === 'review-stale' && <Notice tone="caution" title="New commits since this review." actions={<Button variant="secondary" onClick={() => go('review-running')}>Review again</Button>}>Line numbers may have moved.</Notice>}
      <div className="flex items-center gap-2 px-1">
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">{levels.map(([level, rows]) => <StatusLabel key={level} indicator={rows[0]!.tone}>{rows.length} {level.toLowerCase()}</StatusLabel>)}</span>
          <span className="text-xs text-subtle">{agentName}, 2 minutes ago</span>
        </span>
        <IconButton label="Review again" disabled={posting} onClick={() => go('review-running')}><RetryIcon size={16} /></IconButton>
      </div>
      {!locked && list.length > 1 && <label className="flex items-center gap-2 px-3 text-xs text-muted">
        <Checkbox checked={all} onCheckedChange={() => select(all ? [] : list.map((item) => item.id))}><CheckboxIndicator /></Checkbox>Select all</label>}
      <ul role="list" className="grid gap-2">{list.map((item) => <li key={item.id} className={picked.includes(item.id) ? '' : 'opacity-60'}>
        <Card title={<StatusLabel indicator={item.tone}>{item.level}</StatusLabel>}
          icon={<Checkbox aria-label={`Include ${item.title}`} disabled={locked} checked={picked.includes(item.id)}
            onCheckedChange={(on) => select(on === true ? [...picked, item.id] : picked.filter((id) => id !== item.id))}><CheckboxIndicator /></Checkbox>}
          actions={!locked && open !== item.id && <IconButton label={`Edit ${item.title}`} onClick={() => setEditing(item.id)}><PencilIcon size={16} /></IconButton>}>
          <div className="rule-t grid gap-2 p-3">
            <h3 className="m-0 text-ui font-semibold wrap-anywhere">{item.title}</h3>
            {open === item.id ? <div className="grid gap-2">
              <TextareaField label="Comment" rows={4} value={bodies[item.id]} onChange={(event) => setBodies({ ...bodies, [item.id]: event.target.value })} />
              <div className="flex justify-end"><Button variant="secondary" disabled={!bodies[item.id]!.trim()} onClick={() => { setEditing(undefined); go(base); }}>Done</Button></div>
            </div> : <p className="m-0 text-ui text-muted">{bodies[item.id]}</p>}
          </div>
          <div className="rule-t">
            <div className="flex items-start gap-2 px-3 py-2"><Lead><FileTypeIcon path={item.at.split(':')[0]!} size={16} /></Lead><code className="min-w-0 flex-1 text-xs text-subtle wrap-anywhere">{item.at}</code></div>
            <div tabIndex={0} aria-label={`Lines at ${item.at}`} className="overflow-x-auto pb-1 font-mono text-xs leading-5">
              {item.code.map((line, index) => <div key={index} className="w-max min-w-full whitespace-pre bg-positive-soft px-3">{line}</div>)}
            </div>
          </div>
        </Card>
      </li>)}</ul>
    </div>
    <footer className="rule-t sticky bottom-0 grid gap-2 bg-canvas px-3 py-2">
      {state === 'review-post-error' && <Notice form="line">GitLab refused the comments. Your selection is kept.</Notice>}
      {done ? <span role="status" className="flex min-w-0 items-center gap-2 py-1 text-xs text-muted"><CircleCheckIcon size={16} className="shrink-0 text-positive" />{own ? 'Added to your message box.' : `${many} posted on ${request.id}. Not approved.`}</span>
        : <>
          <span className="text-xs text-muted">{picked.length} of {list.length} selected</span>
          <Button variant="primary" disabled={!picked.length || posting} onClick={() => go(own ? 'review-own-sent' : 'review-confirm')}>
            {posting ? <><Spinner />Posting</> : own ? 'Send to thread' : picked.length ? `Post ${many}` : 'Post comments'}</Button>
        </>}
    </footer>
    <Modal open={state === 'review-confirm'} onOpenChange={(next) => { if (!next) go('review'); }} title={`Post ${many} on ${request.id}?`}>
      <div className="mt-3 grid gap-3">
        {stepper}
        <p className="m-0 text-ui text-muted">They are posted as you, and others can see them. This does not approve the request.</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => go('review')}>Cancel</Button>
          <Button variant="primary" onClick={() => { go('review-posting'); setTimeout(() => go('review-posted'), 1200); }}>Post</Button></div>
      </div>
    </Modal>
  </>;
}

function Detail({ request, state, go, stepper }: { request: Request; state: State; go: Go; stepper: ReactNode }) {
  const [draft, setDraft] = useState('');
  const back = () => go(request.mine ? 'yours' : 'list');
  const changed = request.mine ? ownFiles : files;
  const tab = state.startsWith('review') ? 'review' : state === 'mr-changes' ? 'changes' : ['mr-comments', 'mr-no-comments', 'mr-posting', 'mr-post-error', 'own-comments', 'sent-comment'].includes(state) ? 'comments' : 'overview';
  const merged = state === 'mr-merged';
  const own = request.mine;
  const pipeline = state === 'mr-failed' || state === 'own-failed' || state === 'sent-failure' ? 'failed' : request.pipeline as keyof typeof pipelines;
  const approved = state === 'mr-approved';
  const text = state === 'mr-posting' || state === 'mr-post-error' ? 'Could the cache expire after a day?' : draft;
  const none = state === 'mr-no-comments';
  return <div className="flex min-h-full flex-col">
    <div className="flex items-center gap-1 px-2 pt-2">
      <IconButton label="Back to merge requests" onClick={back}><ChevronLeftIcon size={16} /></IconButton>
      <span className="flex-1 text-ui font-semibold">{request.id}</span>
      <IconButton label="Open in GitLab"><GlobeIcon size={16} /></IconButton>
    </div>
    {state === 'mr-loading' ? <div className="p-3"><Loading>Reading the merge request</Loading></div>
    : state === 'mr-error' ? <Middle><EmptyState icon={<RetryIcon size={16} />} title="This request could not be loaded" description="GitLab did not answer." action={<Button variant="secondary" onClick={() => go('mr-loading')}>Try again</Button>} /></Middle>
    : <>
      <div className="grid gap-2 px-3 py-2">
        <h2 className="m-0 text-base font-semibold wrap-anywhere">{request.title}</h2>
        <div className="flex flex-wrap items-center gap-2 text-xs text-subtle">
          <StatusLabel indicator={merged ? 'on' : 'off'} tint>{merged ? 'Merged' : 'Open'}</StatusLabel>
          <span>{request.by}, {request.age}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs text-subtle"><code className="text-muted wrap-anywhere">{request.branch}</code> <ArrowRightIcon size={12} role="img" aria-label="into" /> <code className="text-muted">main</code>
          <CopyButton label="Copy branch name" onCopy={() => navigator.clipboard.writeText(request.branch)} /></div>
      </div>
      {/* Four names do not fit the narrowest pane, so they wrap; none is cut off. */}
      <div className="px-2 [&_[role=tablist]]:flex-wrap"><FlatTabs compact label="Merge request" value={tab} onChange={(next) => go(next === 'review' ? (own ? 'review-own' : 'review-start') : next === 'changes' ? 'mr-changes' : next === 'comments' ? (own ? 'own-comments' : 'mr-comments') : own ? 'mr-own' : 'mr')}
        tabs={[{ value: 'overview', label: 'Overview' }, { value: 'changes', label: 'Changes', suffix: String(changed.length) }, { value: 'comments', label: 'Comments', suffix: none ? '0' : own ? '1' : '2' }, { value: 'review', label: 'Review' }]} /></div>
      {tab === 'review' ? <Review request={request} state={state} go={go} stepper={stepper} /> : <>
      <div className="grid flex-1 content-start gap-3 p-3">
        {state === 'created' && <Notice tone="info">Created {request.id}. Reviewers can see it now.</Notice>}
        {tab === 'overview' && <>
          {state === 'mr-conflicts' && <Notice tone="caution" title="This branch has conflicts">Resolve them in the branch before it can merge.</Notice>}
          <p className="m-0 text-ui text-muted">{own ? 'Counts prompt and reply tokens for local models and shows them under each reply.' : 'Reads the model list once and keeps it, so the picker opens without waiting. The list is refreshed in the background.'}</p>
          <ul role="list" className="overflow-hidden rounded-field border border-solid border-line">
            <li className="flex flex-wrap items-center gap-2 px-3 py-2"><StatusLabel indicator={pipelines[pipeline][0]}>{pipelines[pipeline][1]}</StatusLabel>
              <span className="ms-auto text-xs text-subtle">{pipeline === 'failed' ? '1 of 3 jobs' : pipeline === 'running' ? '2 of 3 jobs' : '3 jobs'}</span></li>
            {pipeline === 'failed' && <li className="rule-t px-3 py-2 text-xs text-muted"><code>test</code> stopped: 2 tests failed in <code>{own ? 'usage.test.ts' : 'cache.test.ts'}</code>
              {own && <div className="mt-2"><Button variant="secondary" disabled={state === 'sent-failure'} onClick={() => go('sent-failure')}>
                {state === 'sent-failure' ? <><CheckIcon size={16} />Added to thread</> : 'Send to thread'}</Button></div>}</li>}
            <li className="rule-t flex flex-wrap items-center gap-2 px-3 py-2"><StatusLabel indicator={approved || merged ? 'on' : 'off'}>{approved || merged ? 'Approved' : 'Needs 1 approval'}</StatusLabel>
              {approved && <span className="ms-auto text-xs text-subtle">by you</span>}</li>
            {!merged && <li className="rule-t flex flex-wrap items-center gap-2 px-3 py-2"><StatusLabel indicator="off">Not reviewed by Yokai</StatusLabel>
              <span className="ms-auto"><Button variant="secondary" onClick={() => go(own ? 'review-own' : 'review-start')}>Review</Button></span></li>}
          </ul>
        </>}
        {tab === 'changes' && <div className="grid gap-2">{changed.map((file) => <div key={file.path} className="overflow-hidden rounded-field border border-solid border-line bg-sidebar">
          <Disclosure summary={<span className="flex min-w-0 flex-1 items-start gap-2"><Lead><FileTypeIcon path={file.path} size={16} /></Lead>
            <code className="min-w-0 flex-1 text-xs wrap-anywhere">{file.path}</code>
            <span className="font-mono text-xs"><span className="text-positive">+{file.add}</span> <span className="text-danger">-{file.del}</span></span></span>}>
            <div tabIndex={0} aria-label={`Changes to ${file.path}`} className="rule-t overflow-x-auto py-1 font-mono text-xs leading-5">
              {file.lines.map((line, index) => <div key={index} className={`w-max min-w-full whitespace-pre px-3 ${line.startsWith('+') ? 'bg-positive-soft' : line.startsWith('-') ? 'bg-danger-soft' : ''}`}>{line}</div>)}
            </div>
          </Disclosure>
        </div>)}</div>}
        {tab === 'comments' && <>
          {none ? <EmptyState icon={<MessageIcon size={16} />} title="No comments yet" />
            : <ul role="list" className="grid gap-3">{(own ? [['mira', '20 minutes ago', 'Streamed replies are not counted yet.', 'src/models/usage.ts:18']]
              : [['mira', '2 hours ago', 'Should this cache be cleared when a model is deleted?', 'src/models/cache.ts:4'], ['alex', '1 hour ago', 'Yes. I will add that.', '']]).map(([by, age, body, at]) =>
              <li key={body} className="grid justify-items-start gap-1"><span className="text-xs text-subtle"><span className="font-semibold text-ink">{by}</span>, {age}</span>
                {at && <code className="text-xs text-subtle">{at}</code>}<p className="m-0 text-ui text-muted">{body}</p>
                {own && <Button variant="secondary" disabled={state === 'sent-comment'} onClick={() => go('sent-comment')}>
                  {state === 'sent-comment' ? <><CheckIcon size={16} />Added to thread</> : 'Send to thread'}</Button>}</li>)}</ul>}
          {!merged && <div className="grid gap-2">
            <TextareaField label="Comment" rows={3} value={text} disabled={state === 'mr-posting'} onChange={(event) => { setDraft(event.target.value); if (state === 'mr-post-error') go('mr-comments'); }} />
            {state === 'mr-post-error' && <Notice form="line">GitLab refused the comment. Your text is kept.</Notice>}
            <div className="flex justify-end"><Button variant="secondary" disabled={!text.trim() || state === 'mr-posting'} onClick={() => { go('mr-posting'); setTimeout(() => { setDraft(''); go('mr-comments'); }, 1200); }}>
              {state === 'mr-posting' ? <><Spinner />Posting</> : 'Post comment'}</Button></div>
          </div>}
        </>}
      </div>
      <footer className="rule-t sticky bottom-0 flex flex-wrap items-center gap-2 bg-canvas px-3 py-2">
        <span className="min-w-0 flex-1 text-xs text-muted">{merged ? 'Merged into main.' : own ? 'Waiting for a reviewer.' : approved ? 'You approved this.' : 'Your review is needed.'}</span>
        {!merged && !own && <Button variant={approved ? 'secondary' : 'primary'} disabled={state === 'mr-conflicts'} onClick={() => go(approved ? 'mr' : 'mr-approve')}>
          {approved ? 'Revoke approval' : <><CheckIcon size={16} />Approve</>}</Button>}
      </footer>
      </>}
    </>}
    <Modal open={state === 'mr-approve'} onOpenChange={(next) => { if (!next) go('mr'); }} title={`Approve ${request.id}?`}>
      <div className="mt-3 grid gap-3">
        {stepper}
        <p className="m-0 text-ui text-muted">Your approval is posted on GitLab, where others can see it.</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => go('mr')}>Cancel</Button><Button variant="primary" onClick={() => go('mr-approved')}>Approve</Button></div>
      </div>
    </Modal>
  </div>;
}

function Pane({ state, go, request, open, stepper }: { state: State; go: Go; request: Request; open(request: Request): void; stepper: ReactNode }) {
  const [files, showFiles] = useState(false);
  const blocked: Partial<Record<State, ReactNode>> = {
    'error': <EmptyState icon={<RetryIcon size={16} />} title="Merge requests could not be loaded" description="GitLab did not answer. Check your connection." action={<Button variant="secondary" onClick={() => go('loading')}>Try again</Button>} />,
    'signin': <EmptyState icon={<PlugIcon size={16} />} title="Sign in to GitLab" description="Run this in a terminal. Yokai stores no token." action={<div className="grid justify-items-center gap-3"><Command>glab auth login</Command><Button variant="secondary" onClick={() => go('loading')}>Check again</Button></div>} />,
    'no-tool': <EmptyState icon={<TerminalIcon size={16} />} title="The glab tool is not installed" description="The extension reads GitLab through glab." action={<div className="grid justify-items-center gap-3"><Command>brew install glab</Command><Button variant="secondary" onClick={() => go('loading')}>Check again</Button></div>} />,
    'no-project': <EmptyState icon={<FolderIcon size={16} />} title="Open a project" description="Merge requests are shown for the open project." />,
    'not-gitlab': <EmptyState icon={<BranchIcon size={16} />} title="No GitLab remote" description="This project does not point at GitLab." />,
    'off': <EmptyState icon={<BlocksIcon size={16} />} title="The extension is turned off" action={<Button variant="secondary" onClick={() => go('loading')}>Turn on</Button>} />,
  };
  const body = blocked[state] ? <Middle>{blocked[state]}</Middle>
    : state.startsWith('create-') || state === 'create' ? <Create state={state} go={go} />
    : state.startsWith('mr') || state.startsWith('review') || ownStates.includes(state) ? <Detail key={request.id} request={request} state={state} go={go} stepper={stepper} />
    : <List state={state} go={go} open={open} />;
  const added = state !== 'closed';
  const tabs = [
    { value: 'files', label: 'Files', icon: <FolderIcon size={16} />, content: <p className="m-0 p-3 text-ui text-subtle">The project's files.</p> },
    ...(added ? [{ value: 'gitlab', label: 'Merge requests', icon: <BranchIcon size={16} />, content: <div className="h-full overflow-y-auto">{body}</div> }] : []),
  ];
  return <PaneTabs label="Open tabs" value={added && !files ? 'gitlab' : 'files'} tabs={tabs}
    additions={[{ value: 'gitlab', label: 'Merge requests', icon: <BranchIcon size={16} /> }]}
    onAdd={() => { showFiles(false); if (!added) go('loading'); }} onChange={(value) => showFiles(value === 'files')} onClose={(value) => { if (value === 'gitlab') go('closed'); }} />;
}

const fromHash = () => order.find((name) => name === location.hash.slice(1));

function Mock() {
  // The address is never changed here: a preview opens the page as a data: URL, where history calls throw.
  const [state, go] = useState<State>(() => fromHash() ?? 'list');
  const jump = (next: State) => { setRequest(ownStates.includes(next) ? requests[2]! : requests[0]!); go(next); };
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [width, setWidth] = useState<'18rem' | '25rem' | '35rem'>('25rem');
  const [request, setRequest] = useState<Request>(() => ownStates.includes(fromHash() ?? 'list') ? requests[2]! : requests[0]!);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    if (state !== 'loading' || location.hash === '#loading') return;
    const timer = setTimeout(() => go('list'), 900);
    return () => clearTimeout(timer);
  }, [state]);
  const step = (by: number) => jump(order[(order.indexOf(state) + by + order.length) % order.length]!);
  const stepper = <div className="rule-b flex items-center justify-end gap-2 pb-2 text-xs text-subtle">Mock state
    <IconButton label="Previous mock state" onClick={() => step(-1)}><ChevronLeftIcon size={16} /></IconButton>
    <IconButton label="Next mock state" onClick={() => step(1)}><ChevronRightIcon size={16} /></IconButton></div>;
  const open = (next: Request) => { setRequest(next); go(next.mine ? 'mr-own' : 'mr'); };
  const shown = ownStates.includes(state) ? requests[2]! : request;
  const added = state === 'sent-failure' ? 'The test job failed on !19: 2 tests in usage.test.ts. Find the cause and fix it.'
    : state === 'review-own-sent' ? 'Yokai review of !19, src/models/usage.ts:2: Missing counts show as zero. Leave the line out instead.'
    : state === 'sent-comment' ? 'mira on src/models/usage.ts:18: Streamed replies are not counted yet. Address this.' : '';
  const Row = ({ icon, children, on }: { icon: ReactNode; children: ReactNode; on?: boolean }) =>
    <span className={`flex min-h-7.5 items-center gap-2 rounded-control px-2 text-ui ${on ? 'bg-selected font-semibold text-ink' : 'text-muted'}`}>{icon}{children}</span>;
  return <div className="flex h-dvh flex-col bg-canvas text-ink">
    <div className="rule-b flex shrink-0 flex-wrap items-center justify-center gap-2 p-2">
      <span className="text-xs text-subtle">Mock state {order.indexOf(state) + 1} of {order.length}</span>
      <IconButton label="Previous state" onClick={() => step(-1)}><ChevronLeftIcon size={16} /></IconButton>
      <Select variant="filled" label="Mock state" value={state} onValueChange={(next) => jump(next as State)} items={order.map((value) => ({ value, label: states[value] }))} />
      <IconButton label="Next state" onClick={() => step(1)}><ChevronRightIcon size={16} /></IconButton>
      <Segments label="Theme" value={theme} onChange={setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
      <Segments label="Pane width" value={width} onChange={setWidth} options={[{ value: '18rem', label: 'Narrow' }, { value: '25rem', label: 'Medium' }, { value: '35rem', label: 'Wide' }]} />
    </div>
    <div className="flex min-h-0 flex-1">
      <nav aria-label="Workbench" className="flex w-58 shrink-0 flex-col gap-1 bg-sidebar p-2 max-lg:hidden">
        <Row icon={<ComposeIcon />}>New thread</Row>
        <Row icon={<SearchIcon />}>Search</Row>
        <Row icon={<BlocksIcon />}>Extensions</Row>
        <Row icon={<WrenchIcon />}>Tools</Row>
        <h2 className="ui-group-label mt-4 px-2">model-service</h2>
        <Row icon={<span className="w-4" />} on>Report token counts</Row>
        <span className="flex-1" />
        <Row icon={<SettingsIcon />}>Settings</Row>
      </nav>
      <main className="flex min-w-0 flex-1 flex-col max-md:hidden">
        <header className="rule-b flex h-toolbar shrink-0 items-center px-4 text-ui font-semibold">Report token counts</header>
        <div className="grid flex-1 content-start gap-4 overflow-auto p-6 text-sm">
          <p className="m-0 justify-self-end rounded-surface bg-raised px-3 py-2">Count tokens for local models.</p>
          <p className="m-0 max-w-prose">Local models now report their token counts. The tests pass.</p>
        </div>
        <div className="p-4"><TextareaField label="Message" rows={3} value={added} readOnly placeholder="Ask your agent" /></div>
      </main>
      <aside aria-label="Utility pane" style={{ width }} className="flex max-w-full shrink-0 flex-col border-0 border-l border-solid border-line max-md:flex-1">
        <Pane state={state} go={go} request={shown} open={open} stepper={stepper} />
      </aside>
    </div>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
