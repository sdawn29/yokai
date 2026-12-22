// The page the extension would add, designed as a review workspace.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BlocksIcon, BranchIcon, Button, Card, Checkbox, CheckboxIndicator, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon,
  ComposeIcon, CopyButton, EmptyState, FileTypeIcon, FlatTabs, IconButton, Loading, MessageIcon, Modal, Notice, PageHeading,
  PencilIcon, PlugIcon, RetryIcon, SearchField, SearchIcon, Segments, Select, SettingsIcon, Spinner, StatusLabel, TerminalIcon,
  TextareaField, WrenchIcon } from '../../src';
import './style.css';


const pulls = [
  { id: '#42', repo: 'acme/yokai', title: 'Fix token refresh running twice', by: 'priya', age: '2 hours ago', host: 'github', branch: 'fix/token-refresh', mine: false, add: 48, del: 12, files: 4, comments: 2, checks: 'passed' },
  { id: '#39', repo: 'acme/yokai', title: 'Add paging to GitLab merge requests', by: 'sam', age: 'Yesterday', host: 'github', branch: 'gitlab-paging', mine: false, add: 214, del: 31, files: 9, comments: 5, checks: 'running', draft: true },
  { id: '!17', repo: 'platform/model-service', title: 'Cache the model list between launches', by: 'alex', age: '3 days ago', host: 'gitlab', branch: 'model-cache', mine: false, add: 96, del: 4, files: 3, comments: 0, checks: 'failed' },
  { id: '#44', repo: 'acme/yokai', title: 'Add PR review workflow', by: 'your agent', age: 'Just now', host: 'github', branch: 'feature/review-flow', mine: true, add: 332, del: 15, files: 9, comments: 0, checks: 'passed' },
];
type Pull = typeof pulls[number];

const checks = { passed: ['on', 'Checks passed'], running: ['working', 'Checks running'], failed: ['failed', 'Checks failed'] } as const;

type Line = [before: number | '', after: number | '', sign: ' ' | '+' | '-', code: string];
const findings: { id: string; level: string; tone: 'failed' | 'attention' | 'off'; file: string; line: number; title: string; body: string; code: Line[] }[] = [
  { id: '1', level: 'High', tone: 'failed', file: 'src/auth/refresh.ts', line: 88, title: 'Two requests can refresh the token at once',
    body: 'The check and the write are separate awaits, so both callers pass the check. The second refresh invalidates the first token. Store the pending promise before the first await.',
    code: [[84, 84, ' ', 'export async function session(store: Store) {'], [85, 85, ' ', '  const token = await store.read();'], [86, '', '-', '  if (!pending) pending = refresh();'],
      ['', 86, '+', '  if (!token.fresh) {'], ['', 87, '+', '    await store.lock();'], ['', 88, '+', '    pending = refresh();'], ['', 89, '+', '  }'], [87, 90, ' ', '  return pending ?? token;'], [88, 91, ' ', '}']] },
  { id: '2', level: 'Medium', tone: 'attention', file: 'src/auth/refresh.ts', line: 120, title: 'A failed refresh is swallowed',
    body: 'The catch block returns the old token, so the caller never learns it must sign in again.',
    code: [[112, 118, ' ', '  try {'], [113, 119, ' ', '    return await client.refresh(token);'], ['', 120, '+', '  } catch {'], ['', 121, '+', '    return token;'], [114, 122, ' ', '  }']] },
  { id: '3', level: 'Low', tone: 'off', file: 'src/auth/types.ts', line: 12, title: 'The name data says nothing',
    body: 'Call it credentials to match the rest of the module.',
    code: [[10, 10, ' ', 'export interface Session {'], [11, 11, ' ', '  expires: number;'], ['', 12, '+', '  data: Credentials;'], [12, 13, ' ', '}']] },
];

const Row = ({ icon, children, on, onClick }: { icon: ReactNode; children: ReactNode; on?: boolean; onClick?(): void }) =>
  <button type="button" onClick={onClick} aria-current={on ? 'page' : undefined}
    className={`ui-press flex min-h-7.5 w-full items-center gap-2 rounded-control border-0 px-2 text-start text-ui ${on ? 'bg-selected font-semibold text-ink' : 'bg-transparent text-muted hover:bg-raised hover:text-ink'}`}>
    {icon}<span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
  </button>;

// Every state a person can meet, in the order they would meet them.
const states = {
  'list-loading': 'List: loading',
  'list': 'List: needs your review',
  'list-yours': 'List: yours',
  'list-empty': 'List: nothing to review',
  'list-yours-empty': 'List: none of yours',
  'list-no-match': 'List: search finds nothing',
  'list-repos': 'List: choosing repositories',
  'list-repos-loading': 'List: finding repositories',
  'list-repos-no-match': 'List: no repository matches',
  'list-unwatched': 'List: no repository watched',
  'list-partial': 'List: one host failed',
  'list-error': 'List: could not load',
  'list-signin': 'List: GitHub not signed in',
  'list-signin-both': 'List: no host signed in',
  'list-no-tool': 'List: gh not installed',
  'list-off': 'List: extension turned off',
  'review-loading': 'Review: loading',
  'review-load-error': 'Review: could not load',
  'review-start': 'Review: not reviewed yet',
  'review-no-agent': 'Review: no agent ready',
  'review-running': 'Review: agent working',
  'review-stopped': 'Review: stopped',
  'review-failed': 'Review: agent failed',
  'review-clean': 'Review: no findings',
  'review': 'Review: findings',
  'review-none': 'Review: none selected',
  'review-edit': 'Review: editing a comment',
  'review-large': 'Review: file cannot be shown',
  'review-stale': 'Review: new commits since',
  'review-confirm': 'Review: confirm the draft',
  'review-saving': 'Review: saving',
  'review-save-error': 'Review: save failed',
  'review-saved': 'Review: draft saved',
  'review-merged': 'Review: already merged',
  'review-own': 'Review: your own request',
  'review-own-sent': 'Review: sent to agent',
} as const;
type State = keyof typeof states;
const order = Object.keys(states) as State[];
type Go = (state: State) => void;

const Origin = ({ pull }: { pull: Pull }) =>
  <span className="flex flex-wrap items-center gap-1"><span className="font-medium text-muted">{pull.host === 'gitlab' ? 'GitLab' : 'GitHub'}</span><code>{pull.repo}</code></span>;

const repos = [
  { name: 'acme/yokai', host: 'GitHub', project: true },
  { name: 'platform/model-service', host: 'GitLab', project: true },
  { name: 'acme/gateway', host: 'GitHub', project: false },
  { name: 'acme/docs', host: 'GitHub', project: false },
  { name: 'platform/infra', host: 'GitLab', project: false },
];

const Delta = ({ add, del }: { add: number; del: number }) =>
  <span className="font-mono text-xs"><span className="text-positive">+{add}</span> <span className="text-danger">-{del}</span></span>;

const Header = ({ children, actions }: { children: ReactNode; actions?: ReactNode }) =>
  <header className="rule-b flex min-h-11 shrink-0 flex-wrap items-center gap-2 px-4 text-ui">
    {children}<span className="ms-auto flex flex-wrap items-center gap-2">{actions}</span>
  </header>;

const Middle = ({ children }: { children: ReactNode }) => <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">{children}</div>;
const Command = ({ children }: { children: string }) => <span className="flex items-center gap-1"><code>{children}</code>
  <CopyButton label={`Copy ${children}`} onCopy={() => navigator.clipboard.writeText(children)} /></span>;

function Repositories({ state, go, watched, watch, stepper }: { state: State; go: Go; watched: string[]; watch(next: string[]): void; stepper: ReactNode }) {
  const [typed, setTyped] = useState('');
  const query = state === 'list-repos-no-match' ? 'payments' : typed;
  const found = repos.filter((repo) => repo.name.includes(query.trim().toLowerCase()));
  return <Modal open={state.startsWith('list-repos')} onOpenChange={(next) => { if (!next) go('list'); }} title="Repositories to watch">
    <div className="mt-3 grid gap-3">
      {stepper}
      <SearchField label="Search your repositories" value={query} onChange={(event) => { setTyped(event.target.value); if (state !== 'list-repos') go('list-repos'); }} />
      {state === 'list-repos-loading' ? <Loading>Reading your repositories</Loading>
        : !found.length ? <p className="m-0 text-ui text-muted">No repository matches.</p>
        : <div className="grid max-h-72 gap-3 overflow-auto">{([['In your projects', true], ['Everything else', false]] as const).map(([label, project]) => {
          const rows = found.filter((repo) => repo.project === project);
          return rows.length > 0 && <div key={label} className="grid gap-1">
            <h3 className="ui-group-label px-2">{label}</h3>
            {rows.map((repo) => <label key={repo.name} className="flex items-start gap-2 rounded-field p-2 hover:bg-raised">
              <span className="flex h-lh shrink-0 items-center text-ui"><Checkbox aria-label={repo.name} checked={watched.includes(repo.name)}
                onCheckedChange={(on) => watch(on === true ? [...watched, repo.name] : watched.filter((name) => name !== repo.name))}><CheckboxIndicator /></Checkbox></span>
              <span className="grid min-w-0 flex-1"><code className="text-ui wrap-anywhere">{repo.name}</code><span className="text-xs text-subtle">{repo.host}</span></span>
            </label>)}
          </div>;
        })}</div>}
      <div className="flex items-center justify-between gap-2"><span className="text-xs text-subtle">{watched.length} watched</span>
        <Button variant="primary" onClick={() => go(watched.length ? 'list' : 'list-unwatched')}>Done</Button></div>
    </div>
  </Modal>;
}

function List({ state, go, open, watched, watch, stepper }: { state: State; go: Go; open(pull: Pull): void; watched: string[]; watch(next: string[]): void; stepper: ReactNode }) {
  const mine = state === 'list-yours' || state === 'list-yours-empty';
  const [host, setHost] = useState('all');
  const [only, setOnly] = useState('all');
  const followed = state === 'list-unwatched' ? [] : watched;
  const mineCount = pulls.filter((pull) => pull.mine && followed.includes(pull.repo)).length;
  const othersCount = pulls.filter((pull) => !pull.mine && followed.includes(pull.repo) && !(state === 'list-partial' && pull.host === 'gitlab')).length;
  const [typed, setTyped] = useState('');
  const query = state === 'list-no-match' ? 'websocket' : typed;
  const rows = state === 'list-empty' || state === 'list-yours-empty' ? [] : pulls.filter((pull) => pull.mine === mine && (host === 'all' || pull.host === host)
    && followed.includes(pull.repo) && (only === 'all' || pull.repo === only)
    && !(state === 'list-partial' && pull.host === 'gitlab')
    && `${pull.id} ${pull.title} ${pull.by} ${pull.repo}`.toLowerCase().includes(query.trim().toLowerCase()));
  const blocked: Partial<Record<State, ReactNode>> = {
    'list-error': <EmptyState icon={<RetryIcon size={16} />} title="Pull requests could not be loaded" description="GitHub did not answer. Check your connection." action={<Button variant="secondary" onClick={() => go('list-loading')}>Try again</Button>} />,
    'list-signin': <EmptyState icon={<PlugIcon size={16} />} title="Sign in to GitHub" description="Run this in a terminal. Yokai uses the gh sign-in and stores no token." action={<div className="grid justify-items-center gap-3"><Command>gh auth login</Command><Button variant="secondary" onClick={() => go('list-loading')}>Check again</Button></div>} />,
    'list-signin-both': <EmptyState icon={<PlugIcon size={16} />} title="Connect a code host" description="Sign in to GitHub, GitLab or both." action={<div className="grid justify-items-center gap-3"><Command>gh auth login</Command><Command>glab auth login</Command><Button variant="secondary" onClick={() => go('list-loading')}>Check again</Button></div>} />,
    'list-no-tool': <EmptyState icon={<TerminalIcon size={16} />} title="The gh tool is not installed" description="This project is on GitHub, which Yokai reads through gh." action={<div className="grid justify-items-center gap-3"><Command>brew install gh</Command><Button variant="secondary" onClick={() => go('list-loading')}>Check again</Button></div>} />,
    'list-off': <EmptyState icon={<BlocksIcon size={16} />} title="The extension is turned off" description="Turn it on to see pull requests." action={<Button variant="secondary" onClick={() => go('list-loading')}>Turn on</Button>} />,
  };
  return <>
    <Header actions={<IconButton label="Refresh" disabled={state === 'list-loading'} onClick={() => go('list-loading')}><RetryIcon size={16} /></IconButton>}><span className="font-semibold">Pull requests</span></Header>
    {state === 'list-partial' && <Notice form="strip" tone="caution" title="GitLab did not answer." actions={<Button variant="secondary" onClick={() => go('list')}>Try again</Button>}>Showing GitHub only.</Notice>}
    <div className="min-h-0 flex-1 overflow-auto"><div className="mx-auto grid max-w-4xl gap-4 p-8">
      <PageHeading title="Pull requests" description="Open pull and merge requests in your repositories." />
      {blocked[state] ?? <>
        <FlatTabs label="Whose requests" value={mine ? 'mine' : 'others'} onChange={(next) => go(next === 'mine' ? 'list-yours' : 'list')}
          tabs={[{ value: 'others', label: 'Needs your review', suffix: state === 'list-loading' ? undefined : state === 'list-empty' ? '0' : String(othersCount) },
            { value: 'mine', label: 'Yours', suffix: state === 'list-loading' ? undefined : state === 'list-yours-empty' ? '0' : String(mineCount) }]} />
        <div className="flex flex-wrap items-center gap-2">
          <SearchField page label="Search by title, repository, author or number" className="min-w-48 flex-1" value={query} onChange={(event) => { setTyped(event.target.value); if (state === 'list-no-match') go('list'); }} />
          <Select variant="filled" label="Code host" value={host} onValueChange={setHost}
            items={[{ value: 'all', label: 'All hosts' }, { value: 'github', label: 'GitHub' }, { value: 'gitlab', label: 'GitLab' }]} />
          <Select variant="filled" label="Repository" value={only} onValueChange={setOnly}
            items={[{ value: 'all', label: 'All repositories' }, ...followed.map((name) => ({ value: name, label: name }))]} />
          <Button variant="secondary" onClick={() => go('list-repos')}>Repositories</Button>
        </div>
        {state === 'list-loading' ? <Loading>Reading pull requests</Loading>
          : !followed.length ? <EmptyState icon={<BranchIcon size={16} />} title="No repositories watched" description="Choose which repositories to follow." action={<Button variant="primary" onClick={() => go('list-repos')}>Choose repositories</Button>} />
          : state === 'list-empty' ? <EmptyState icon={<CircleCheckIcon size={16} />} title="Nothing to review" description="New requests from others appear here." />
          : state === 'list-yours-empty' ? <EmptyState icon={<BranchIcon size={16} />} title="You have no open requests" description="Create one from a thread's changes." />
          : !rows.length ? <EmptyState icon={<SearchIcon size={16} />} title="No requests match" action={<Button variant="secondary" onClick={() => { setTyped(''); setHost('all'); setOnly('all'); go('list'); }}>Clear search</Button>} />
          : <ul role="list" className="overflow-hidden rounded-field border border-solid border-line">
            {rows.map((pull) => <li key={pull.id} className="not-first:rule-t">
              <button type="button" onClick={() => open(pull)} className="ui-press flex w-full flex-wrap items-center gap-x-4 gap-y-2 border-0 bg-transparent px-4 py-3 text-start text-ink hover:bg-raised">
                {/* As tall as the title's line, so the icon sits beside it and not between the two lines. */}
                <span className="flex h-lh shrink-0 items-center text-ui self-start text-subtle"><BranchIcon size={16} /></span>
                <span className="grid min-w-56 flex-1 gap-1">
                  <span className="text-ui font-medium wrap-anywhere">{pull.title} <span className="font-normal text-subtle">{pull.id}</span></span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle"><Origin pull={pull} /><span>{pull.by}, {pull.age}</span></span>
                </span>
                {pull.draft && <StatusLabel indicator="attention" tint>Draft saved</StatusLabel>}
                <StatusLabel indicator={checks[pull.checks as keyof typeof checks][0]}>{checks[pull.checks as keyof typeof checks][1]}</StatusLabel>
                <span className="flex w-10 items-center gap-1 text-xs text-subtle"><MessageIcon size={16} aria-label="Comments" />{pull.comments}</span>
                <span className="w-20 text-end"><Delta add={pull.add} del={pull.del} /></span>
              </button>
            </li>)}
          </ul>}
      </>}
    </div></div>
    <Repositories state={state} go={go} watched={watched} watch={watch} stepper={stepper} />
  </>;
}

function Review({ pull, state, go, stepper }: { pull: Pull; state: State; go: Go; stepper: ReactNode }) {
  const [agent, setAgent] = useState('codex');
  const [chosen, setChosen] = useState<string[]>(['1', '2']);
  const [active, setActive] = useState('1');
  const [bodies, setBodies] = useState<Record<string, string>>(() => Object.fromEntries(findings.map((item) => [item.id, item.body])));
  const [draft, setDraft] = useState(findings[0]!.body);
  const picked = state === 'review-none' ? [] : chosen;
  const current = findings.find((item) => item.id === active)!;
  const host = pull.host === 'gitlab' ? 'GitLab' : 'GitHub';
  const own = state === 'review-own' || state === 'review-own-sent' || pull.mine;
  const merged = state === 'review-merged';
  const done = state === 'review-saved' || state === 'review-own-sent';
  const base: State = own ? 'review-own' : 'review';
  const include = (id: string, on: boolean) => { setChosen(on ? [...picked, id] : picked.filter((other) => other !== id)); go(base); };
  const run = () => go('review-running');
  useEffect(() => {
    if (state !== 'review-running' || location.hash === '#review-running') return;
    const timer = setTimeout(() => go('review'), 1600);
    return () => clearTimeout(timer);
  }, [state, go]);

  const empty: Partial<Record<State, ReactNode>> = {
    'review-loading': <Loading>Reading the changes</Loading>,
    'review-load-error': <EmptyState icon={<RetryIcon size={16} />} title="This request could not be loaded" description={`${host} did not answer.`} action={<Button variant="secondary" onClick={() => go('review-loading')}>Try again</Button>} />,
    'review-start': <EmptyState icon={<SearchIcon size={16} />} title="Not reviewed yet" description="The agent reads the changes. It runs nothing from this branch." action={<Button variant="primary" onClick={run}>Review changes</Button>} />,
    'review-no-agent': <EmptyState icon={<PlugIcon size={16} />} title="No agent is ready" description="Sign in to an agent to review this request." action={<Button variant="secondary" onClick={() => go('review-start')}>Open providers</Button>} />,
    'review-running': <div className="m-auto grid justify-items-center gap-3"><Loading size="line">{`Reviewing ${pull.files} files`}</Loading>
      <span className="text-xs text-subtle">Read 2 of {pull.files}: src/auth/refresh.ts</span><Button variant="danger" onClick={() => go('review-stopped')}>Stop</Button></div>,
    'review-stopped': <EmptyState icon={<RetryIcon size={16} />} title="Review stopped" description="No findings were kept." action={<Button variant="secondary" onClick={run}>Review again</Button>} />,
    'review-failed': <div className="m-auto w-full max-w-md"><Notice title="The review failed" detail="codex: usage limit reached, resets at 18:00" actions={<Button variant="secondary" onClick={run}>Try again</Button>}>Try again or choose another agent.</Notice></div>,
    'review-clean': <EmptyState icon={<CircleCheckIcon size={16} />} title="No findings" description={`The agent read ${pull.files} files and found nothing to raise.`} action={<Button variant="secondary" onClick={run}>Review again</Button>} />,
  };
  const reviewing = !empty[state];
  return <>
    <Header actions={<>
      <Select variant="filled" label="Reviewing agent" value={agent} onValueChange={setAgent} disabled={state === 'review-running' || state === 'review-no-agent'}
        items={[{ value: 'codex', label: 'Codex' }, { value: 'claude', label: 'Claude Code' }, { value: 'ollama', label: 'Ollama' }]} />
      <IconButton label="Review again" disabled={state === 'review-running' || state === 'review-loading' || merged} onClick={run}><RetryIcon size={16} /></IconButton>
    </>}>
      <IconButton label="Back to pull requests" onClick={() => go(own ? 'list-yours' : 'list')}><ChevronLeftIcon size={16} /></IconButton>
      <span className="text-subtle">Pull requests /</span><span className="font-semibold">{pull.id}</span>
    </Header>
    {state === 'review-stale' && <Notice form="strip" tone="caution" title="2 new commits since this review." actions={<Button variant="secondary" onClick={run}>Review again</Button>}>Line numbers may have moved.</Notice>}
    {merged && <Notice form="strip" tone="info" title="This request is already merged.">You can read the review but not post it.</Notice>}
    {state !== 'review-loading' && state !== 'review-load-error' && <div className="rule-b grid shrink-0 gap-2 px-4 py-3">
      <h1 className="m-0 text-xl font-semibold wrap-anywhere">{pull.title}</h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
        <StatusLabel indicator={checks[pull.checks as keyof typeof checks][0]} tint>{checks[pull.checks as keyof typeof checks][1]}</StatusLabel>
        <Origin pull={pull} />
        <span>{pull.by}, {pull.age}</span>
        <span className="flex flex-wrap items-center gap-1"><code className="text-muted">{pull.branch}</code> into <code className="text-muted">main</code>
          <CopyButton label="Copy branch name" onCopy={() => navigator.clipboard.writeText(pull.branch)} /></span>
        <span>{pull.files} files</span><Delta add={pull.add} del={pull.del} />
      </div>
    </div>}
    {!reviewing ? <Middle>{empty[state]}</Middle> : <>
      <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-auto">
        <aside aria-label="Findings" className="flex w-full shrink-0 flex-col gap-1 p-2 lg:w-80 lg:overflow-auto">
          <h2 className="ui-group-label px-2 py-2">{findings.length} findings</h2>
          <ul role="list" className="grid gap-1">
            {findings.map((item) => <li key={item.id} className={`flex items-start gap-2 rounded-field p-2 ${item.id === active ? 'bg-selected' : 'hover:bg-raised'}`}>
              <span className="flex h-lh shrink-0 items-center text-ui"><Checkbox aria-label={`Include ${item.title}`} disabled={merged || done} checked={picked.includes(item.id)}
                onCheckedChange={(on) => include(item.id, on === true)}><CheckboxIndicator /></Checkbox></span>
              <button type="button" aria-pressed={item.id === active} onClick={() => setActive(item.id)} className="grid min-w-0 flex-1 gap-1 border-0 bg-transparent p-0 text-start text-ink">
                <span className="text-ui font-medium wrap-anywhere">{item.title}</span>
                <span className="flex flex-wrap items-center gap-2"><StatusLabel indicator={item.tone}>{item.level}</StatusLabel>
                  <code className="text-xs text-subtle">{item.file.split('/').at(-1)}:{item.line}</code></span>
              </button>
            </li>)}
          </ul>
        </aside>
        <div className="min-w-0 flex-1 p-4 lg:overflow-auto">
          <Card icon={<FileTypeIcon path={current.file} size={16} />} title={<code>{current.file}</code>} meta={`line ${current.line}`}>
            <div tabIndex={0} aria-label={`Changes to ${current.file}`} className="rule-t overflow-x-auto py-1 font-mono text-xs leading-6">
              {state === 'review-large' ? <div className="p-4 font-sans"><EmptyState icon={<FileTypeIcon path={current.file} size={16} />} title="This file is too large to show" description="The finding is below. Open the file to read the change." action={<Button variant="secondary">Open on {host}</Button>} />
                <p className="m-0 text-ui text-muted">{bodies[current.id]}</p></div>
              : current.code.map(([before, after, sign, code], index) => <div key={index}>
                <div className={`flex w-max min-w-full ${sign === '+' ? 'bg-positive-soft' : sign === '-' ? 'bg-danger-soft' : ''}`}>
                  <span className="w-10 shrink-0 pe-2 text-end text-subtle select-none">{before}</span>
                  <span className="w-10 shrink-0 pe-2 text-end text-subtle select-none">{after}</span>
                  <span className="w-4 shrink-0 select-none">{sign}</span><span className="whitespace-pre pe-4">{code}</span>
                </div>
                {after === current.line && <div className="rule-t rule-b sticky start-0 grid gap-2 bg-panel p-3 font-sans">
                  <div className="flex flex-wrap items-center gap-2"><StatusLabel indicator={current.tone} tint>{current.level}</StatusLabel>
                    <span className="min-w-0 flex-1 text-ui font-semibold wrap-anywhere">{current.title}</span>
                    {!merged && !done && <IconButton label="Edit comment" onClick={() => { setDraft(bodies[current.id]!); go('review-edit'); }}><PencilIcon size={16} /></IconButton>}</div>
                  <p className="m-0 max-w-prose text-ui text-muted">{bodies[current.id]}</p>
                  {!merged && !done && <div><Button variant="secondary" onClick={() => include(current.id, !picked.includes(current.id))}>
                    {picked.includes(current.id) ? <><CheckIcon size={16} />In your review</> : 'Add to review'}</Button></div>}
                </div>}
              </div>)}
            </div>
          </Card>
        </div>
      </div>
      {state === 'review-save-error' && <Notice form="strip" title={`The draft was not saved on ${host}.`} actions={<Button variant="secondary" onClick={() => go('review-saving')}>Try again</Button>}>Your selection is kept.</Notice>}
      <footer className="rule-t flex min-h-14 shrink-0 flex-wrap items-center gap-2 px-4 py-2">
        {done ? <span role="status" className="flex min-w-0 flex-1 items-center gap-2 text-ui text-muted"><CircleCheckIcon size={16} className="text-positive" />{own ? 'Sent to the thread that wrote this branch.' : `Draft saved on ${host}. Only you can see it.`}</span>
          : <span className="min-w-0 flex-1 text-ui text-muted">{merged ? 'This review is read only.' : picked.length ? `${picked.length} of ${findings.length} findings in your review` : 'Select a finding to include it.'}</span>}
        {done ? <Button variant="secondary">{own ? 'Open thread' : <>Open on {host}<ChevronRightIcon size={16} /></>}</Button>
          : !merged && <Button variant="primary" disabled={!picked.length || state === 'review-saving'} onClick={() => go('review-confirm')}>
            {state === 'review-saving' ? <><Spinner />Saving</> : own ? 'Send to agent' : `Save draft on ${host}`}</Button>}
      </footer>
    </>}
    <Modal open={state === 'review-edit'} onOpenChange={(next) => { if (!next) go(base); }} title="Edit comment">
      <div className="mt-3 grid gap-3">
        {stepper}
        <TextareaField label="Comment" rows={5} value={draft} onChange={(event) => setDraft(event.target.value)} />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => go(base)}>Cancel</Button>
          <Button variant="primary" disabled={!draft.trim()} onClick={() => { setBodies({ ...bodies, [active]: draft }); go(base); }}>Save</Button></div>
      </div>
    </Modal>
    <Modal open={state === 'review-confirm'} onOpenChange={(next) => { if (!next) go(base); }} title={own ? 'Send findings to your agent?' : `Save a draft on ${host}?`}>
      <div className="mt-3 grid gap-3">
        {stepper}
        <p className="m-0 text-ui text-muted">{picked.length} findings on {pull.id}. {own ? 'They go to the thread that wrote this branch.' : 'Only you can see a draft.'}</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => go(base)}>Cancel</Button>
          <Button variant="primary" onClick={() => { go('review-saving'); setTimeout(() => go(own ? 'review-own-sent' : 'review-saved'), 1200); }}>{own ? 'Send' : 'Save draft'}</Button></div>
      </div>
    </Modal>
  </>;
}

const fromHash = () => order.find((name) => name === location.hash.slice(1));

function Mock() {
  // Never touch the address here: a preview opens the page as a data: URL, where history calls throw.
  const [state, go] = useState<State>(() => fromHash() ?? 'list');
  const [watched, watch] = useState(['acme/yokai', 'platform/model-service']);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [pull, setPull] = useState<Pull>(pulls[0]!);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    const follow = () => go((now) => fromHash() ?? now);
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  const open = (next: Pull) => {
    setPull(next);
    go('draft' in next && next.draft ? 'review-saved' : next.mine ? 'review-own' : 'review-running');
  };
  const step = (by: number) => go(order[(order.indexOf(state) + by + order.length) % order.length]!);
  const shown = state.startsWith('review-own') ? pulls[3]! : pull;
  // A dialog covers the bar above, so it carries its own way to the next state.
  const stepper = <div className="rule-b flex items-center justify-end gap-2 pb-2 text-xs text-subtle">Mock state
    <IconButton label="Previous mock state" onClick={() => step(-1)}><ChevronLeftIcon size={16} /></IconButton>
    <IconButton label="Next mock state" onClick={() => step(1)}><ChevronRightIcon size={16} /></IconButton></div>;
  return <div className="flex h-dvh flex-col bg-canvas text-ink">
    <div className="rule-b flex shrink-0 flex-wrap items-center justify-center gap-2 p-2">
      <span className="text-xs text-subtle">Mock state {order.indexOf(state) + 1} of {order.length}</span>
      <IconButton label="Previous state" onClick={() => step(-1)}><ChevronLeftIcon size={16} /></IconButton>
      <Select variant="filled" label="Mock state" value={state} onValueChange={(next) => go(next as State)} items={order.map((value) => ({ value, label: states[value] }))} />
      <IconButton label="Next state" onClick={() => step(1)}><ChevronRightIcon size={16} /></IconButton>
      <Segments label="Theme" value={theme} onChange={setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
    </div>
    <div className="flex min-h-0 flex-1">
      <nav aria-label="Workbench" className="flex w-58 shrink-0 flex-col gap-1 bg-sidebar p-2 max-md:hidden">
        <Row icon={<ComposeIcon />}>New thread</Row>
        <Row icon={<SearchIcon />}>Search</Row>
        <Row icon={<BlocksIcon />}>Extensions</Row>
        {state !== 'list-off' && <Row icon={<BranchIcon />} on onClick={() => go('list')}>Pull requests</Row>}
        <Row icon={<WrenchIcon />}>Tools</Row>
        <h2 className="ui-group-label mt-4 px-2">yokai</h2>
        <Row icon={<span className="w-4" />}>Add PR review workflow</Row>
        <Row icon={<span className="w-4" />}>Split the main process</Row>
        <span className="flex-1" />
        <Row icon={<SettingsIcon />}>Settings</Row>
      </nav>
      <main className="flex min-w-0 flex-1 flex-col">
        {state.startsWith('list') ? <List state={state} go={go} open={open} watched={watched} watch={watch} stepper={stepper} /> : <Review key={shown.id} pull={shown} state={state} go={go} stepper={stepper} />}
      </main>
    </div>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
