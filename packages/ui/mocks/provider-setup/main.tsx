import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codexLogo from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursorLogo from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import grokLogo from '../../../../apps/web/src/features/sessions/assets/grok.svg';
import lmStudioLogo from '../../../../apps/web/src/features/sessions/assets/lm-studio.svg';
import ollamaLogo from '../../../../apps/web/src/features/sessions/assets/ollama.svg';
import {
  ArrowUpIcon, BlocksIcon, Button, CopyButton, HouseIcon, Modal, PageHeading,
  PanelLeftCloseIcon, SearchField, SettingsIcon, StatusLabel, Switch, SwitchRow, WrenchIcon,
} from '../../src';
import { pages, pageSections } from '../../../../apps/web/src/features/settings/model/pages';
import './style.css';

type Id = 'claude' | 'codex' | 'cursor' | 'grok' | 'ollama' | 'lmstudio';
/** setup: the app is there but still needs a sign-in, a model or a running server. */
type State = 'missing' | 'installing' | 'setup' | 'waiting' | 'ready' | 'failed';

type Provider = {
  name: string;
  about: string;
  kind: 'Agent' | 'Local model';
  logo: string;
  dark?: boolean;
  command?: string;
  /** Set instead of a command when the person installs it themselves. */
  page?: string;
  path: string;
  install: string;
  /** What is left once installed. */
  setup: { label: string; action: string; detail: string; waiting: string; done: string };
};

const signIn = (name: string) => ({
  label: 'Sign in needed', action: 'Sign in', done: 'Installed and signed in.',
  detail: `${name} is installed. Sign in happens in your browser; Yokai does not read your account.`,
  waiting: 'Finish signing in in your browser. This page updates when you are done.',
});

const providers: Record<Id, Provider> = {
  claude: { name: 'Claude Code', about: 'Anthropic’s coding agent', kind: 'Agent', logo: claudeLogo, path: '~/.local/bin/claude',
    command: 'curl -fsSL https://claude.ai/install.sh | bash', install: 'Installs Claude Code with Anthropic’s installer.', setup: signIn('Claude Code') },
  codex: { name: 'Codex', about: 'OpenAI’s coding agent', kind: 'Agent', logo: codexLogo, dark: true, path: '~/.local/bin/codex',
    command: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh', install: 'Installs Codex CLI with OpenAI’s installer.', setup: signIn('Codex') },
  cursor: { name: 'Cursor', about: 'Cursor’s agent in the terminal', kind: 'Agent', logo: cursorLogo, path: '~/.local/bin/cursor-agent',
    command: 'curl https://cursor.com/install -fsS | bash', install: 'Installs Cursor CLI with Cursor’s installer.', setup: signIn('Cursor') },
  grok: { name: 'Grok Build', about: 'xAI’s coding agent', kind: 'Agent', logo: grokLogo, path: '~/.grok/bin/grok',
    command: 'curl -fsSL https://x.ai/cli/install.sh | bash', install: 'Installs Grok Build with xAI’s installer.', setup: signIn('Grok Build') },
  ollama: { name: 'Ollama', about: 'Open models on this computer', kind: 'Local model', logo: ollamaLogo, dark: true, path: '127.0.0.1:11434',
    page: 'https://ollama.com/download', install: 'Download Ollama from ollama.com and open it.',
    setup: { label: 'No model', action: 'Get model', done: 'Running with qwen3:4b.',
      detail: 'Ollama is running. It needs a model; qwen3:4b is small and can call tools. A few gigabytes.',
      waiting: 'Downloading qwen3:4b…' } },
  lmstudio: { name: 'LM Studio', about: 'Local model server with an app', kind: 'Local model', logo: lmStudioLogo, path: '127.0.0.1:1234',
    page: 'https://lmstudio.ai/download', install: 'Download LM Studio from lmstudio.ai and open it.',
    setup: { label: 'Server off', action: 'Open', done: 'Server running.',
      detail: 'LM Studio is installed. Load a model and start its server under Developer.',
      waiting: 'Waiting for the server on port 1234…' } },
};

const initial: Record<Id, State> = { claude: 'ready', codex: 'missing', cursor: 'setup', grok: 'missing', ollama: 'missing', lmstudio: 'missing' };

function status(provider: Provider, state: State) {
  if (state === 'ready') return { indicator: 'on', label: 'Ready' } as const;
  if (state === 'installing') return { indicator: 'running', label: 'Installing' } as const;
  if (state === 'waiting') return { indicator: 'running', label: provider.kind === 'Agent' ? 'Signing in' : 'Setting up' } as const;
  if (state === 'setup') return { indicator: 'attention', label: provider.setup.label } as const;
  if (state === 'failed') return { indicator: 'failed', label: 'Install failed' } as const;
  return { indicator: 'off', label: 'Not installed' } as const;
}

const Logo = ({ provider, size }: { provider: Provider; size: number }) =>
  <img src={provider.logo} alt="" width={size} height={size} className={'object-contain ' + (provider.dark ? 'logo-dark' : '')} style={{ width: size, height: size }} />;

const ids = Object.keys(providers) as Id[];
const groups = [['Agents', 'Agent'], ['Local models', 'Local model']] as const;
// Stands in for what the native file picker would return.
const picked = (id: Id) => '/opt/homebrew/bin/' + providers[id].path.split('/').pop();

// Made-up version numbers for the mock.
const versions: Record<Id, string> = { claude: '2.1.332', codex: '0.177.1', cursor: '2026.12.15', grok: '1.0.112', ollama: '0.14.0', lmstudio: '0.4.1' };
const bump = (version: string) => version.replace(/\d+$/, (last) => String(Number(last) + 1));
const published = () => ({ ...versions, claude: bump(versions.claude) });

/** One running or failed update; a provider without one is idle. */
type Job = { percent: number; failed?: boolean };

/** The workbench window around the page, drawn with the app's own classes. */
function Frame({ waiting, onUpdates, children }: { waiting: number; onUpdates(): void; children: ReactNode }) {
  return <div className="workspace-shell mock-shell">
    <aside id="workbench-sidebar" aria-label="Workbench sidebar">
      <header className="sidebar-header"><div className="sidebar-toolbar">
        <div className="flex items-center gap-1">
          <Button aria-label="Collapse left sidebar" className="size-control px-0! text-muted"><PanelLeftCloseIcon size={16} aria-hidden="true" /></Button>
          <span className="sidebar-brand">yokai</span>
        </div>
      </div></header>
      <div className="sidebar-panes">
        <div className="activity-rail">
          <nav aria-label="Sections" className="section-nav">
            {([['Home', HouseIcon], ['Extensions', BlocksIcon], ['Tools', WrenchIcon]] as const).map(([name, Icon]) =>
              <button key={name} type="button" aria-label={name} className="section-nav-link"><Icon size={16} /></button>)}
          </nav>
          <div className="activity-footer">
            {waiting > 0 && <button type="button" aria-label={waiting === 1 ? '1 provider update' : `${waiting} provider updates`}
              aria-haspopup="dialog" onClick={onUpdates} className="section-nav-link relative bg-info-soft! text-info!">
              <ArrowUpIcon size={16} />
              <span aria-hidden="true" className="absolute -end-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-sm bg-info px-0.5 text-[0.625rem] font-semibold tabular-nums text-canvas">{waiting}</span>
            </button>}
            <button type="button" aria-label="Settings" aria-current="page" className="section-nav-link"><SettingsIcon size={16} /></button>
          </div>
        </div>
        <div className="context-sidebar"><div className="context-sidebar-content grid content-start gap-2">
          <SearchField label="Search settings" />
          <nav aria-label="Settings pages" className="grid gap-0.5">
            {pageSections.map(({ label, ids: entries }) => <div key={label} className="grid gap-0.5">
              <div className="section-heading"><h2 className="ui-group-label">{label}</h2></div>
              {entries.map((id) => {
                const Icon = pages[id].icon;
                return <button key={id} type="button" aria-current={id === 'providers' ? 'page' : undefined} className="section-link section-item">
                  <Icon size={16} className="shrink-0" />{pages[id].title}
                </button>;
              })}
            </div>)}
          </nav>
        </div></div>
      </div>
    </aside>
    <main className="workspace-main min-h-0">
      <header className="workspace-header">
        <span className="text-ui text-muted">Settings <span className="text-subtle">/</span> <span className="font-semibold text-ink">Providers</span></span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </main>
  </div>;
}

function App() {
  const [states, setStates] = useState(initial);
  const [percent, setPercent] = useState<Partial<Record<Id, number>>>({});
  const [off, setOff] = useState<Partial<Record<Id, boolean>>>({});
  /** A chosen executable, with the state to go back to when it is cleared. */
  const [custom, setCustom] = useState<Partial<Record<Id, State>>>({});
  const [asking, setAsking] = useState<Id>();
  const [fail, setFail] = useState(false);
  const [selected, setSelected] = useState<Id>('claude');
  const [installed, setInstalled] = useState(versions);
  const [releases, setReleases] = useState(published);
  /** What the last check found, which can be behind what has been released. */
  const [latest, setLatest] = useState(published);
  const [notify, setNotify] = useState(true);
  /** The providers listed in the updates dialog; they stay listed while they update. */
  const [reviewing, setReviewing] = useState<Id[]>([]);
  const [jobs, setJobs] = useState<Partial<Record<Id, Job>>>({});
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState('Checked 2 hours ago');
  const set = (id: Id, state: State) => setStates((current) => ({ ...current, [id]: state }));
  const setJob = (id: Id, job?: Job) => setJobs((current) => ({ ...current, [id]: job }));

  const isFound = (id: Id) => ['ready', 'setup', 'waiting'].includes(states[id]);
  // A file the person chose is theirs to update.
  const outdated = (id: Id) => isFound(id) && !providers[id].page && !custom[id] && installed[id] !== latest[id];
  const updating = (id: Id) => jobs[id] !== undefined && !jobs[id]?.failed;

  useEffect(() => {
    const timer = setInterval(() => {
      for (const id of ids) {
        if (states[id] === 'installing' || states[id] === 'waiting') {
          const next = (percent[id] ?? 0) + 10;
          setPercent((current) => ({ ...current, [id]: next % 110 }));
          if (states[id] === 'installing' && fail && next >= 60) { set(id, 'failed'); setFail(false); }
          else if (next >= 100) {
            set(id, states[id] === 'installing' ? 'setup' : 'ready');
            if (states[id] === 'installing') setInstalled((current) => ({ ...current, [id]: latest[id] }));
          }
        }
        const job = jobs[id];
        if (job && !job.failed) {
          const next = job.percent + 10;
          if (fail && next >= 60) { setJob(id, { percent: next, failed: true }); setFail(false); }
          else if (next >= 100) { setJob(id); setInstalled((current) => ({ ...current, [id]: latest[id] })); }
          else setJob(id, { percent: next });
        }
      }
    }, 500);
    return () => clearInterval(timer);
  });

  useEffect(() => {
    if (!checking) return;
    const timer = setTimeout(() => {
      setChecking(false);
      setChecked('Checked just now');
      setLatest(releases);
    }, 1200);
    return () => clearTimeout(timer);
  }, [checking, releases]);

  function start(id: Id, state: State) {
    setPercent((current) => ({ ...current, [id]: 0 }));
    set(id, state);
  }

  function choose(id: Id) {
    setCustom((current) => ({ ...current, [id]: current[id] ?? states[id] }));
    setJob(id);
    if (states[id] === 'missing' || states[id] === 'failed') set(id, 'setup');
  }

  function useDefault(id: Id) {
    const before = custom[id];
    if (before) set(id, before);
    setCustom((current) => ({ ...current, [id]: undefined }));
  }

  function summary(id: Id) {
    if (updating(id)) return { indicator: 'running', label: `Updating… ${jobs[id]?.percent}%` } as const;
    if (jobs[id]?.failed) return { indicator: 'failed', label: 'Update failed' } as const;
    const current = status(providers[id], states[id]);
    if (states[id] === 'installing') return { ...current, label: `Installing… ${percent[id] ?? 0}%` };
    return states[id] === 'ready' && outdated(id) ? { indicator: 'running', label: 'Update available' } as const : current;
  }

  const badge = (id: Id) => {
    const { indicator, label } = summary(id);
    return <StatusLabel indicator={indicator}><span className="tabular-nums">{label}</span></StatusLabel>;
  };

  /** The one thing standing between this provider and answering in a thread. */
  function setup(id: Id) {
    const provider = providers[id];
    const state = states[id];
    const named = (label: string) => `${label} ${provider.name}`;
    const text = {
      missing: provider.install + (provider.kind === 'Agent' ? ' You sign in afterwards.' : ''),
      installing: `Installing ${provider.name}…`,
      setup: provider.setup.detail,
      waiting: provider.setup.waiting,
      ready: '',
      failed: 'The installer stopped before it finished.',
    }[state];
    return <div className="ui-surface grid justify-items-start gap-3 p-4">
      {badge(id)}
      <p role="status" className={'text-ui ' + (state === 'failed' ? 'text-danger' : '')}>{text}</p>
      {state === 'installing' || state === 'waiting'
        ? <Button variant="secondary" aria-label={named('Cancel setup of')} onClick={() => set(id, state === 'installing' ? 'missing' : 'setup')}>Cancel</Button>
        : state === 'setup'
          ? <Button variant="primary" aria-label={named(provider.setup.action)} onClick={() => start(id, 'waiting')}>{provider.setup.action}</Button>
          : provider.page
            // The mock skips ahead as if the download had been installed.
            ? <Button variant="primary" aria-label={named('Open the download page for')} onClick={() => set(id, 'setup')}>Open download page</Button>
            : <Button variant="primary" aria-label={named(state === 'failed' ? 'Try again to install' : 'Install')} onClick={() => setAsking(id)}>
            {state === 'failed' ? 'Try again' : 'Install'}</Button>}
    </div>;
  }

  const block = (title: string, hint: string, body: ReactNode) => <div className="rule-t grid gap-3 pt-5">
    <div className="grid gap-0.5">
      <h3 className="ui-section-title">{title}</h3>
      <p className="text-xs text-subtle">{hint}</p>
    </div>
    {body}
  </div>;

  function updates(id: Id) {
    const provider = providers[id];
    if (provider.page) return block('Updates', `${provider.name} updates itself. Yokai does not update it.`, null);
    if (custom[id]) return block('Updates', 'Yokai does not update a file you chose.', null);
    const job = jobs[id];
    const behind = outdated(id);
    return block('Updates', checking ? 'Checking for a new version…' : checked + '.', <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="grid min-w-0 flex-1 basis-40 gap-0.5">
          <p className="text-ui font-medium tabular-nums">
            {behind ? <>{installed[id]} <span aria-label="to" className="text-subtle">→</span> {latest[id]}</> : <>Version {installed[id]}</>}
          </p>
          <p role="status" className={'text-xs tabular-nums ' + (job?.failed ? 'text-danger' : 'text-muted')}>
            {job?.failed ? `The update stopped. Still on ${installed[id]}.`
              : job ? `Updating… ${job.percent}%` : behind ? 'A new version is available.' : 'Up to date.'}
          </p>
        </div>
        {updating(id) ? <Button variant="secondary" aria-label={`Cancel update of ${provider.name}`}
          onClick={() => setJob(id)}>Cancel</Button>
          : behind && <Button variant={states[id] === 'ready' ? 'primary' : 'secondary'} aria-label={`Update ${provider.name}`}
            onClick={() => setReviewing([id])}>{job?.failed ? 'Try again' : 'Update'}</Button>}
      </div>
    </>);
  }

  function detail(id: Id) {
    const provider = providers[id];
    const state = states[id];
    const agent = provider.kind === 'Agent';
    const found = isFound(id);
    return <section aria-label={provider.name} className="grid min-w-0 content-start gap-6 p-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="ui-emblem size-10! shrink-0"><Logo provider={provider} size={20} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="ui-page-title">{provider.name}</h2>
          <p className="text-xs text-muted">{provider.about}</p>
        </div>
        {state === 'ready' && <Switch aria-label={'Enable ' + provider.name} checked={!off[id]}
          onCheckedChange={(next) => setOff((current) => ({ ...current, [id]: !next }))} />}
      </div>
      {state !== 'ready' && setup(id)}
      {found && updates(id)}
      {block(agent ? 'Executable' : 'Address', agent ? 'The command-line tool Yokai runs for this agent.' : 'The local server Yokai connects to.',
        <div className="flex flex-wrap items-center gap-2">
          <div className={'ui-inset flex min-h-8 min-w-0 flex-1 basis-48 items-center px-3 py-1.5 font-mono text-xs wrap-anywhere ' + (found ? 'text-ink' : 'text-subtle')}>
            {found ? custom[id] ? picked(id) : provider.path : agent ? 'No executable found' : provider.path}
          </div>
          {agent && <Button variant="secondary" aria-label={`Choose ${provider.name} executable`}
            disabled={state === 'installing' || state === 'waiting' || updating(id)} onClick={() => choose(id)}>Choose file</Button>}
          {custom[id] && <Button aria-label={`Use the default ${provider.name} executable`} onClick={() => useDefault(id)}>Use default</Button>}
        </div>)}
      {!found && provider.command && block('Install command', 'The official script Install runs. Copy it to run it yourself.',
        <div className="flex min-w-0 items-start gap-1">
          <code className="min-w-0 flex-1 self-center font-mono text-xs wrap-anywhere text-muted">{provider.command}</code>
          <CopyButton label={`Copy ${provider.name} command`} onCopy={() => navigator.clipboard.writeText(provider.command ?? '')} />
        </div>)}
    </section>;
  }

  function reset() {
    setStates(initial); setCustom({}); setFail(false); setInstalled(versions); setReleases(published()); setLatest(published());
    setNotify(true); setReviewing([]); setJobs({}); setChecking(false); setChecked('Checked 2 hours ago'); setSelected('claude');
  }

  const ready = ids.filter((id) => states[id] === 'ready').length;

  return <>
    <Frame waiting={notify ? ids.filter(outdated).length : 0} onUpdates={() => setReviewing(ids.filter(outdated))}>
      <section className="page-content @container" aria-label="Providers">
        <PageHeading title="Providers" description={`${ready} of ${ids.length} ready. ${checking ? 'Checking for updates…' : checked + '.'}`}
          actions={<>
            <Button variant="secondary" disabled={checking} onClick={() => setChecking(true)}>{checking ? 'Checking…' : 'Check for updates'}</Button>
          </>} />
        <ul className="ui-list">
          <li className="ui-row block px-1 py-1">
            <SwitchRow label="Notify me about updates" description="Checks when Yokai starts and once a day." checked={notify} onChange={setNotify} />
          </li>
        </ul>
        <div className="ui-list grid @2xl:grid-cols-[15rem_minmax(0,1fr)]">
          <nav aria-label="Providers" className="grid content-start gap-4 bg-sidebar p-2">
            {groups.map(([label, kind]) => <div key={kind} className="grid gap-0.5">
              <h2 className="ui-group-label px-2 py-1">{label}</h2>
              {ids.filter((id) => providers[id].kind === kind).map((id) => <button key={id} type="button" aria-current={selected === id}
                onClick={() => setSelected(id)}
                className="ui-focus-inside flex min-h-12 items-center gap-3 rounded-control border-0 bg-transparent px-2 py-1 text-start text-ink hover:bg-raised aria-[current=true]:bg-selected">
                <Logo provider={providers[id]} size={18} />
                <span className="grid min-w-0">
                  <span className="truncate text-ui font-medium">{providers[id].name}</span>
                  {badge(id)}
                </span>
              </button>)}
            </div>)}
          </nav>
          {detail(selected)}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-subtle">
          <span>Mockup only. Nothing is installed.</span>
          <Button onClick={() => setReleases((current) => Object.fromEntries(ids.map((id) => [id, bump(current[id])])) as Record<Id, string>)}>Release new versions</Button>
          <Button onClick={() => setFail(true)} disabled={fail}>{fail ? 'Next one will fail' : 'Fail the next install or update'}</Button>
          <Button onClick={reset}>Reset</Button>
        </div>
      </section>
    </Frame>
    <Modal open={reviewing.length > 0} onOpenChange={() => setReviewing([])} initialFocus="#close-updates"
      title={reviewing.length === 1 ? `Update ${providers[reviewing[0]!].name}` : 'Provider updates'}>
      <div className="grid gap-4 pt-2">
        <p className="text-ui text-muted">Nothing is installed until you choose Update. Yokai runs each command with your account’s access.</p>
        <ul className="ui-list">
          {reviewing.map((id) => <li key={id} className="ui-row block p-3">
            <div className="flex items-center gap-3">
              <Logo provider={providers[id]} size={18} />
              <div className="grid min-w-0 flex-1">
                <span className="text-ui font-medium">{providers[id].name}</span>
                <span className="text-xs tabular-nums text-muted">
                  {outdated(id) ? <>{installed[id]} <span aria-label="to" className="text-subtle">→</span> {latest[id]}</> : <>Version {installed[id]}</>}
                </span>
              </div>
              {updating(id) ? <StatusLabel indicator="running"><span className="tabular-nums">Updating… {jobs[id]?.percent}%</span></StatusLabel>
                : !outdated(id) ? <StatusLabel indicator="on">Updated</StatusLabel>
                : <>
                  {jobs[id]?.failed && <StatusLabel indicator="failed">Failed</StatusLabel>}
                  {reviewing.length > 1 && <Button variant="secondary" aria-label={`Update ${providers[id].name}`}
                    onClick={() => setJob(id, { percent: 0 })}>{jobs[id]?.failed ? 'Try again' : 'Update'}</Button>}
                </>}
            </div>
            {outdated(id) && <code className="ui-inset mt-2 block px-2.5 py-2 font-mono wrap-anywhere text-muted">
              {providers[id].command?.replace(versions[id], latest[id])}
            </code>}
          </li>)}
        </ul>
        <div className="flex justify-end gap-2">
          <Button id="close-updates" variant="ghost" onClick={() => setReviewing([])}>
            {reviewing.some((id) => outdated(id) && !updating(id)) ? 'Later' : 'Close'}
          </Button>
          {reviewing.some((id) => outdated(id) && !updating(id)) && <Button variant="primary"
            onClick={() => reviewing.filter((id) => outdated(id) && !updating(id)).forEach((id) => setJob(id, { percent: 0 }))}>
            {reviewing.length === 1 ? 'Update' : 'Update all'}
          </Button>}
        </div>
      </div>
    </Modal>
    <Modal open={Boolean(asking)} onOpenChange={() => setAsking(undefined)} title={asking ? `Install ${providers[asking].name}?` : ''}
      initialFocus="#cancel-install">
      {asking && <div className="grid gap-3 pt-2">
        <p className="text-ui text-muted">Yokai downloads this script from the vendor and runs it with your account’s access. It can change at any time.</p>
        <code className="ui-inset block px-2.5 py-2 font-mono wrap-anywhere text-ink">{providers[asking].command}</code>
        <div className="flex justify-end gap-2">
          <Button id="cancel-install" variant="ghost" onClick={() => setAsking(undefined)}>Cancel</Button>
          <Button variant="primary" onClick={() => { start(asking, 'installing'); setAsking(undefined); }}>Install</Button>
        </div>
      </div>}
    </Modal>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
