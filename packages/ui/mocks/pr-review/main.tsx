import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Card, Checkbox, CheckboxIndicator, CircleCheckIcon, ComposeIcon, DiffIcon, FlatTabs, IconButton, Loading, Modal, Notice,
  PageGroup, PageHeading, PlugIcon, BlocksIcon, RetryIcon, SearchField, SearchIcon, Segments, Select, SettingsIcon, StatusLabel, SwitchRow,
  TextareaField, TextField, WrenchIcon, BranchIcon, SubagentsIcon, PencilIcon } from '../../src';
import './style.css';

type Scene = 'create' | 'list' | 'review' | 'settings';
type Phase = 'running' | 'ready' | 'saved';
type Pull = { id: string; title: string; by: string; age: string; host: 'GitHub' | 'GitLab'; branch: string; draft?: boolean; mine?: boolean };

const pulls: Pull[] = [
  { id: '#42', title: 'Fix token refresh running twice', by: 'priya', age: '2 hours ago', host: 'GitHub', branch: 'fix/token-refresh' },
  { id: '#39', title: 'Add paging to GitLab merge requests', by: 'sam', age: 'Yesterday', host: 'GitHub', branch: 'gitlab-paging', draft: true },
  { id: '!17', title: 'Cache the model list between launches', by: 'alex', age: '3 days ago', host: 'GitLab', branch: 'model-cache' },
  { id: '#44', title: 'Add PR review workflow', by: 'your agent', age: 'Just now', host: 'GitHub', branch: 'feature/review-flow', mine: true },
];

const findings = [
  { id: 1, level: 'High', tone: 'failed', file: 'src/auth/refresh.ts', line: 88, title: 'Two requests can refresh the token at once',
    body: 'The check and the write are separate awaits, so both callers pass the check. The second refresh invalidates the first token.',
    code: ["-  if (!pending) pending = refresh();", "+  if (!token.fresh) {", "+    await store.read();", "+    pending = refresh();", "+  }"] },
  { id: 2, level: 'Medium', tone: 'attention', file: 'src/auth/refresh.ts', line: 120, title: 'A failed refresh is swallowed',
    body: 'The catch block returns the old token, so the caller never learns that signing in again is needed.',
    code: ["   } catch {", "+    return token;", "   }"] },
  { id: 3, level: 'Low', tone: 'off', file: 'src/auth/types.ts', line: 12, title: 'The name data says nothing',
    body: 'Call it `credentials` to match the rest of the module.', code: ["+  data: Credentials;"] },
] as const;

const Row = ({ icon, children, on, onClick }: { icon: ReactNode; children: ReactNode; on?: boolean; onClick?(): void }) =>
  <button type="button" onClick={onClick} aria-current={on ? 'page' : undefined}
    className={`ui-press flex min-h-7.5 w-full items-center gap-2 rounded-control border-0 px-2 text-start text-ui ${on ? 'bg-selected font-semibold text-ink' : 'bg-transparent text-muted hover:bg-raised hover:text-ink'}`}>
    {icon}<span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
  </button>;

function Sidebar({ scene, go }: { scene: Scene; go(scene: Scene): void }) {
  return <nav aria-label="Workbench" className="flex w-58 shrink-0 flex-col gap-1 bg-sidebar p-2 max-md:hidden">
    <Row icon={<ComposeIcon />}>New thread</Row>
    <Row icon={<SearchIcon />}>Search</Row>
    <Row icon={<DiffIcon />} on={scene === 'list'} onClick={() => go('list')}>Reviews</Row>
    <Row icon={<BlocksIcon />}>Extensions</Row>
    <Row icon={<WrenchIcon />}>Tools</Row>
    <h2 className="ui-group-label mt-4 px-2">yokai</h2>
    <Row icon={<BranchIcon />} on={scene === 'create' || scene === 'review'} onClick={() => go('create')}>Add PR review workflow</Row>
    <Row icon={<BranchIcon />}>Split the main process</Row>
    <span className="flex-1" />
    <Row icon={<SettingsIcon />} on={scene === 'settings'} onClick={() => go('settings')}>Settings</Row>
  </nav>;
}

const Header = ({ path, children }: { path: string[]; children?: ReactNode }) =>
  <header className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 px-4">
    <span className="min-w-0 text-ui text-subtle">{path.slice(0, -1).join(' / ')} / <span className="font-semibold text-ink">{path.at(-1)}</span></span>
    <span className="ms-auto flex items-center gap-2">{children}</span>
  </header>;

function CreateDialog({ open, onClose, onReview }: { open: boolean; onClose(): void; onReview(): void }) {
  const [draft, setDraft] = useState(false);
  const [target, setTarget] = useState('main');
  return <Modal open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Create pull request">
    <div className="mt-3 grid gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <BranchIcon /><code>feature/review-flow</code><span>into</span>
        <Select label="Target branch" variant="filled" value={target} onValueChange={setTarget} items={[{ value: 'main', label: 'main' }, { value: 'release', label: 'release' }]} />
        <span className="text-subtle">3 commits, 9 files, on GitHub</span>
      </div>
      <TextField label="Title" defaultValue="Add PR review workflow" />
      <TextareaField label="Description" rows={6} defaultValue={'Adds a Reviews page and a findings tab.\n\n- Lists open pull requests from GitHub and GitLab\n- An agent reviews one and reports findings\n- Nothing is posted until you approve it'} />
      <p className="m-0 text-xs text-subtle">Written by Claude Code from the commits on this branch.</p>
      <SwitchRow label="Open as draft" checked={draft} onChange={setDraft} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="secondary" onClick={onReview}>Review first</Button>
        <Button variant="primary" onClick={onClose}>{draft ? 'Create draft' : 'Create pull request'}</Button>
      </div>
    </div>
  </Modal>;
}

function Changes({ onCreate }: { onCreate(): void }) {
  return <>
    <Header path={['yokai', 'Add PR review workflow']}><StatusLabel indicator="on" tint>Completed</StatusLabel></Header>
    <div className="flex min-h-0 flex-1">
      <div className="grid flex-1 content-start gap-4 overflow-auto p-6 text-sm">
        <p className="m-0 justify-self-end rounded-surface bg-raised px-3 py-2">Build the review workflow, then open a PR.</p>
        <p className="m-0 max-w-prose">The review workflow is in place and the tests pass. The branch is pushed and ready for a pull request.</p>
      </div>
      <aside aria-label="Changes" className="flex w-72 shrink-0 flex-col gap-2 p-2 lg:w-80">
        <div className="flex items-center gap-2 px-2 text-ui"><BranchIcon /><code>feature/review-flow</code><span className="flex-1" />
          <Button variant="primary" onClick={onCreate}>Create PR</Button></div>
        <FlatTabs compact label="Changes" value="turn" onChange={() => {}} tabs={[{ value: 'turn', label: 'Last turn' }, { value: 'uncommitted', label: 'Uncommitted' }, { value: 'commits', label: 'Commits', suffix: '3' }]} />
        {['review-page.tsx', 'findings-tab.tsx', 'forge.ts'].map((file, index) => <div key={file} className="flex min-h-7.5 items-center gap-2 rounded-control px-2 text-xs">
          <code className="min-w-0 flex-1 wrap-anywhere">{file}</code><span className="text-positive">+{[182, 96, 54][index]}</span><span className="text-danger">-{[4, 0, 11][index]}</span></div>)}
      </aside>
    </div>
  </>;
}

function Reviews({ open }: { open(pull: Pull): void }) {
  const [host, setHost] = useState<'all' | 'GitHub' | 'GitLab'>('all');
  const shown = pulls.filter((pull) => host === 'all' || pull.host === host);
  return <>
    <Header path={['yokai', 'Reviews']}><IconButton label="Refresh"><RetryIcon /></IconButton></Header>
    <div className="min-h-0 flex-1 overflow-auto"><div className="mx-auto grid max-w-3xl gap-6 px-8 py-6">
      <PageHeading title="Reviews" description="Open pull and merge requests in this project." />
      <div className="flex flex-wrap items-center gap-2">
        <SearchField page label="Search by title, author or number" className="min-w-48 flex-1" />
        <Segments label="Host" value={host} onChange={setHost} options={[{ value: 'all', label: 'All' }, { value: 'GitHub', label: 'GitHub' }, { value: 'GitLab', label: 'GitLab' }]} />
      </div>
      {([['Yours', true], ['From others', false]] as const).map(([label, mine]) => {
        const rows = shown.filter((pull) => Boolean(pull.mine) === mine);
        return rows.length > 0 && <PageGroup key={label} id={label} label={label}>
          <ul className="m-0 grid list-none overflow-hidden rounded-field border border-solid border-line p-0">
            {rows.map((pull) => <li key={pull.id} className="flex flex-wrap items-center gap-3 border-0 border-b border-solid border-line px-3 py-2 last:border-b-0">
              <span className="w-8 shrink-0 font-mono text-xs text-subtle">{pull.id}</span>
              <span className="grid min-w-48 flex-1"><span className="text-ui wrap-anywhere">{pull.title}</span>
                <span className="text-xs text-subtle">{pull.by}, {pull.age}, {pull.host}</span></span>
              {pull.draft && <StatusLabel indicator="attention" tint>Draft review saved</StatusLabel>}
              <Button variant="secondary" onClick={() => open(pull)}>{pull.draft ? 'Open draft' : 'Review'}</Button>
            </li>)}
          </ul>
        </PageGroup>;
      })}
    </div></div>
  </>;
}

function Review({ pull, phase, setPhase }: { pull: Pull; phase: Phase; setPhase(phase: Phase): void }) {
  const [picked, setPicked] = useState<number[]>([1, 2]);
  const [active, setActive] = useState<number>(1);
  const [editing, setEditing] = useState<number>();
  const [agent, setAgent] = useState('codex');
  const [sent, setSent] = useState(false);
  const current = findings.find((finding) => finding.id === active)!;
  const host = pull.host;
  return <>
    <Header path={['Reviews', `${pull.id} ${pull.title}`]}>
      <Select label="Reviewing agent" variant="filled" value={agent} onValueChange={setAgent}
        items={[{ value: 'codex', label: 'Codex' }, { value: 'claude', label: 'Claude Code' }, { value: 'ollama', label: 'Ollama' }]} />
    </Header>
    <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-auto">
      <div className="grid min-w-0 flex-1 content-start gap-4 p-4 lg:overflow-auto">
        <p className="m-0 text-xs text-subtle">{pull.by} wants to merge <code>{pull.branch}</code> into <code>main</code>. Read only: nothing from this branch is run.</p>
        <Card icon={<DiffIcon />} title={<code>{current.file}</code>} meta={`line ${current.line}`}>
          <pre tabIndex={0} className="rule-t m-0 overflow-auto py-2 font-mono text-xs leading-5">{current.code.map((row, index) =>
            <div key={index} className={`px-3 ${row.startsWith('+') ? 'bg-positive-soft' : row.startsWith('-') ? 'bg-danger-soft' : ''}`}>{row}</div>)}</pre>
        </Card>
      </div>
      <aside aria-label="Findings" className="flex w-full shrink-0 flex-col gap-2 p-2 lg:w-96 lg:overflow-auto">
        {phase === 'running' ? <div className="grid gap-3 p-4 justify-items-start"><Loading>Reviewing 4 files</Loading><Button variant="danger" onClick={() => setPhase('ready')}>Stop</Button></div> : <>
          <div className="flex items-center gap-2 px-2 text-xs text-subtle"><span className="flex-1">3 findings, {picked.length} selected</span>
            <IconButton label="Review again" onClick={() => { setPhase('running'); setTimeout(() => setPhase('ready'), 1400); }}><RetryIcon /></IconButton></div>
          {phase === 'saved' && <Notice tone="info" title={`Draft saved on ${host}.`}>Only you can see it. Submit it on {host} when you are ready.</Notice>}
          {sent && <Notice tone="info">Sent {picked.length} findings to the thread that wrote this branch.</Notice>}
          <ul className="m-0 grid list-none gap-1 p-0">
            {findings.map((finding) => <li key={finding.id} className={`grid gap-1 rounded-field p-2 ${finding.id === active ? 'bg-selected' : 'hover:bg-raised'}`}>
              <div className="flex items-start gap-2">
                <Checkbox aria-label={`Include: ${finding.title}`} className="mt-0.5 shrink-0" checked={picked.includes(finding.id)}
                  onCheckedChange={() => setPicked((all) => all.includes(finding.id) ? all.filter((id) => id !== finding.id) : [...all, finding.id])}><CheckboxIndicator /></Checkbox>
                <button type="button" onClick={() => setActive(finding.id)} className="grid min-w-0 flex-1 gap-1 border-0 bg-transparent p-0 text-start text-ink">
                  <span className="flex flex-wrap items-center gap-2"><StatusLabel indicator={finding.tone}>{finding.level}</StatusLabel>
                    <code className="text-caption text-subtle">{finding.file.split('/').at(-1)}:{finding.line}</code></span>
                  <span className="text-ui font-medium">{finding.title}</span>
                </button>
                <IconButton label="Edit comment" aria-pressed={editing === finding.id} onClick={() => { setActive(finding.id); setEditing(editing === finding.id ? undefined : finding.id); }}><PencilIcon /></IconButton>
              </div>
              {editing === finding.id ? <TextareaField label="Comment" rows={4} defaultValue={finding.body} />
                : finding.id === active && <p className="m-0 ps-6 text-xs text-muted">{finding.body}</p>}
            </li>)}
          </ul>
          <Card icon={<CircleCheckIcon />} title="Jira PROJ-42" meta="2 of 3 requirements met">
            <p className="rule-t m-0 px-3 py-2 text-muted">Not met: show the person a sign-in prompt when a refresh fails.</p>
          </Card>
          <div className="mt-auto flex flex-wrap justify-end gap-2 pt-2">
            {pull.mine ? <Button variant="primary" disabled={!picked.length} onClick={() => setSent(true)}>Send to agent</Button>
              : <Button variant="primary" disabled={!picked.length || phase === 'saved'} onClick={() => setPhase('saved')}>Save draft on {host}</Button>}
          </div>
        </>}
      </aside>
    </div>
  </>;
}

function Connections() {
  return <>
    <Header path={['Settings', 'Connections']} />
    <div className="min-h-0 flex-1 overflow-auto"><div className="mx-auto grid max-w-3xl gap-6 px-8 py-6">
      <PageHeading title="Connections" description="Yokai uses the sign-ins of the gh and glab tools. It stores no tokens." />
      <Notice tone="caution" title="GitHub is not signed in." actions={<Button variant="secondary">Check again</Button>}>Run <code>gh auth login</code> in a terminal.</Notice>
      <PageGroup id="hosts" label="Code hosts">
        <ul className="m-0 grid list-none rounded-field border border-solid border-line p-0">
          {[['GitHub', 'gh 2.98.0', 'attention', 'Sign-in needed'], ['GitLab', 'glab 1.114.0, gitlab.com', 'on', 'Signed in']].map(([name, detail, state, label]) =>
            <li key={name} className="flex flex-wrap items-center gap-3 border-0 border-b border-solid border-line px-3 py-2 last:border-b-0">
              <PlugIcon /><span className="grid flex-1"><span className="text-ui font-medium">{name}</span><span className="text-xs text-subtle">{detail}</span></span>
              <StatusLabel indicator={state as 'on' | 'attention'} tint>{label}</StatusLabel>
            </li>)}
        </ul>
      </PageGroup>
    </div></div>
  </>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('create');
  const [dialog, setDialog] = useState(false);
  const [pull, setPull] = useState(pulls[0]!);
  const [phase, setPhase] = useState<Phase>('ready');
  const open = (next: Pull) => {
    setPull(next); setScene('review');
    if (next.draft) return setPhase('saved');
    setPhase('running'); setTimeout(() => setPhase('ready'), 1400);
  };
  return <div className="flex h-dvh flex-col bg-canvas text-ink">
    <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-0 border-b border-solid border-line p-2">
      <span className="text-xs text-subtle"><SubagentsIcon className="me-1 inline" />Mock screens</span>
      <Segments label="Mock screen" value={scene} onChange={(next) => { setScene(next); if (next === 'review') setPhase('ready'); }}
        options={[{ value: 'create', label: '1. Create PR' }, { value: 'list', label: '2. Reviews' }, { value: 'review', label: '3. Findings' }, { value: 'settings', label: '4. Connections' }]} />
    </div>
    <div className="flex min-h-0 flex-1">
      <Sidebar scene={scene} go={setScene} />
      <main className="flex min-w-0 flex-1 flex-col">
        {scene === 'create' && <Changes onCreate={() => setDialog(true)} />}
        {scene === 'list' && <Reviews open={open} />}
        {scene === 'review' && <Review key={pull.id} pull={pull} phase={phase} setPhase={setPhase} />}
        {scene === 'settings' && <Connections />}
      </main>
    </div>
    <CreateDialog open={dialog} onClose={() => setDialog(false)} onReview={() => { setDialog(false); open(pulls[3]!); }} />
  </div>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
