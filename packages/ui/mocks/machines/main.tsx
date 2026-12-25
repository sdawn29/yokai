// Choosing which machine a thread runs on: the composer chip, a paired machine in Settings, the sidebar and pairing.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpIcon, BranchIcon, Button, Checkbox, CheckboxIndicator, CheckIcon, CopyButton, FlatTabs, FolderIcon, IconButton, LaptopIcon, Loading, Modal, Notice, PageGroup, PageHeading, PlusIcon,
  Segments, Select, StatusLabel, Switch, TextField, TrashIcon,
} from '../../src';
import './style.css';

type Machine = 'this' | 'mini' | 'studio';
const machines = {
  this: { name: 'Local', detail: 'Ready', projects: ['yokai', 'website'], branch: 'main', model: 'Claude Code · Opus' },
  mini: { name: 'mac-mini', detail: 'Connected', projects: ['yokai', 'api-server'], branch: 'main', model: 'Codex · GPT-6' },
  studio: { name: 'studio', detail: 'Offline', projects: ['yokai'], branch: 'main', model: 'Claude Code · Opus' },
};
const copy = async () => {};

/** The project stays chosen across machines, matched by its Git remote. One the machine lacks is offered as a clone. */
function Composer({ initial, start = 'yokai', locked, cloning, reconnecting, signedOut, onAdd, onClone, onMove }: {
  initial: Machine; start?: string; locked?: boolean; cloning?: boolean; reconnecting?: boolean; signedOut?: boolean;
  onAdd(): void; onClone(): void; onMove?(): void;
}) {
  const [machine, setMachine] = useState<Machine>(initial);
  const [project, setProject] = useState(start);
  const chosen = machines[machine];
  const offline = machine === 'studio';
  const missing = !chosen.projects.includes(project);
  const uncommitted = !locked && !offline && !missing && !signedOut && machine !== 'this' && project === 'yokai';
  const [bring, setBring] = useState(true);
  return <div className="mx-auto grid w-full max-w-3xl min-w-0 gap-2">
    <div className="ui-squircle rounded-surface border border-solid border-line bg-sidebar">
      <div className="flex items-end gap-2 p-2">
        <IconButton label="Add"><PlusIcon /></IconButton>
        <p className="min-h-8 flex-1 py-1.5 text-ui leading-5 text-subtle">{locked ? 'Reply' : 'Describe a task'}</p>
        <Button variant="secondary" aria-label="Send message" disabled={offline || missing || reconnecting || signedOut}><ArrowUpIcon /></Button>
      </div>
    </div>
    {offline && <Notice form="line" tone="caution" className="px-2">studio is offline. Wake it, or choose another machine.</Notice>}
    {missing && !offline && (cloning ? <div className="px-2"><Loading size="line">{`Cloning ${project} to ${chosen.name}`}</Loading></div>
      : <div className="flex flex-wrap items-center gap-2 px-2">
        <Notice form="line" tone="info">{project} is not on {chosen.name} yet.</Notice>
        <Button variant="secondary" onClick={onClone}>Clone to {chosen.name}</Button>
      </div>)}
    {uncommitted && <div className="flex flex-wrap items-center gap-2 px-2 text-xs text-muted">
      <label className="flex items-center gap-2"><Checkbox checked={bring} onCheckedChange={(next) => setBring(next === true)}
        className="ui-squircle grid size-4 place-items-center rounded-sm border border-solid border-edge"><CheckboxIndicator><CheckIcon size={12} /></CheckboxIndicator></Checkbox>
        Bring 2 uncommitted files, on a new branch</label>
      <Button variant="ghost">Review changes</Button>
    </div>}
    {reconnecting && <div className="px-2"><Loading size="line">{`Reconnecting to ${chosen.name}. The agent there keeps working.`}</Loading></div>}
    {signedOut && <div className="flex flex-wrap items-center gap-2 px-2">
      <Notice form="line" tone="caution">Codex is not signed in on {chosen.name}.</Notice>
      <Button variant="secondary">Open terminal on {chosen.name}</Button>
    </div>}
    {locked && !reconnecting && <div className="flex flex-wrap items-center gap-2 px-2 text-xs text-muted">
      <span className="flex-1">Port 3000 is open on {chosen.name}.</span>
      <Button variant="ghost">Open here</Button>
      <Button variant="ghost" onClick={onMove}>Continue on Local</Button>
    </div>}
    <div className="flex flex-wrap items-center gap-2 px-1">
      {locked
        ? <span className="ui-chip" title="A thread stays on the machine it started on"><LaptopIcon size={16} />{chosen.name}</span>
        : <Select label="Run on" variant="outline" side="top" icon={<LaptopIcon />} value={machine}
          items={[
            ...Object.entries(machines).map(([value, { name, detail, projects }]) => ({
              value, label: name, detail: detail === 'Offline' || projects.includes(project) ? detail : `${detail}, no ${project}`, icon: <LaptopIcon />,
            })),
            { value: 'add', label: 'Add machine', detail: 'Pair another Mac', icon: <PlusIcon /> },
          ]}
          onValueChange={(next) => { if (next === 'add') onAdd(); else setMachine(next as Machine); }} />}
      <Select label="Project" variant="outline" side="top" icon={<FolderIcon />} value={project} disabled={offline || locked}
        items={[...new Set([...chosen.projects, project])].map((name) => ({ value: name, label: name }))} onValueChange={setProject} />
      {!missing && <span className="ui-chip"><BranchIcon size={16} />{chosen.branch}</span>}
      <span className="flex-1" />
      <span className="ui-chip text-ink">{chosen.model}</span>
    </div>
  </div>;
}

/** A thread on another machine says so with the laptop glyph and its name. */
function Sidebar() {
  const rows = [
    { title: 'Fix flaky upload test', machine: 'mac-mini', age: '2m', on: true },
    { title: 'Polish the settings page', age: '1h' },
    { title: 'Nightly data backfill', machine: 'mac-mini', age: '3h' },
    { title: 'Render preview bug', machine: 'studio', age: 'Offline' },
  ];
  return <nav aria-label="Threads" className="ui-squircle w-58 shrink-0 rounded-surface bg-sidebar p-2">
    <p className="ui-group-label px-2 py-1">Threads</p>
    {rows.map((row) => <div key={row.title} className={`ui-squircle flex h-7.5 items-center gap-2 rounded-control px-2 text-ui ${row.on ? 'bg-raised' : ''}`}>
      <span className="min-w-0 flex-1 truncate">{row.title}</span>
      {row.machine && <span role="img" aria-label={`On ${row.machine}`} title={`On ${row.machine}`} className="shrink-0 text-subtle"><LaptopIcon size={12} /></span>}
      <span className="shrink-0 text-caption text-subtle">{row.age}</span>
    </div>)}
  </nav>;
}

function Devices({ onAdd }: { onAdd(): void }) {
  const rows = [
    { name: 'mac-mini', address: 'mac-mini.local:47821', state: 'on' as const, words: 'Connected' },
    { name: 'studio', address: 'studio.local:47821', state: 'failed' as const, words: 'Offline' },
  ];
  return <div className="mx-auto grid w-full max-w-3xl content-start gap-6 p-8">
    <p className="text-xs text-subtle">Settings / Devices</p>
    <PageHeading title="Devices" description="Run threads on other Macs, or use this Mac from your phone." />
    <PageGroup id="machines" label="Machines" action={<Button variant="secondary" onClick={onAdd}>Add machine</Button>}>
      <ul className="ui-list">{rows.map((row) => <li key={row.name} className="ui-row min-h-11 gap-3 py-2">
        <LaptopIcon className="shrink-0 text-subtle" />
        <div className="min-w-0 flex-1"><p className="text-ui font-medium">{row.name}</p><p className="font-mono text-xs text-muted">{row.address}</p></div>
        <StatusLabel indicator={row.state} tint>{row.words}</StatusLabel>
        <IconButton label={`Remove ${row.name}`} danger><TrashIcon /></IconButton>
      </li>)}</ul>
    </PageGroup>
    <PageGroup id="remote" label="Remote access">
      <ul className="ui-list"><li className="ui-row min-h-11 justify-between gap-4 py-2">
        <div><p className="text-ui font-medium">Allow paired devices to connect</p><p className="text-xs text-muted">Devices on the same network as this Mac can connect.</p></div>
        <Switch aria-label="Allow paired devices to connect" checked={false} onCheckedChange={() => {}} />
      </li></ul>
    </PageGroup>
  </div>;
}

const terminal = `$ pnpm yokai install
$ pnpm yokai pair
Remote access is on: https://mac-mini.local:47821

  [ QR code ]

Or paste this link into Yokai on another Mac:
https://mac-mini.local:47821/pair#code=SAMPLE&cert=SAMPLE

"MacBook Pro, Yokai" wants to pair. Allow it? [y/N] y
Paired.`;

const scenes = { local: 'Local', remote: 'Same project', missing: 'Not cloned', clone: 'Clone', cloning: 'Cloning', failed: 'Clone failed', signin: 'Sign-in', reconnecting: 'Reconnecting', move: 'Continue on', offline: 'Offline', thread: 'Thread', devices: 'Settings', add: 'Add machine', ssh: 'Over SSH', building: 'Setting up', setupFailed: 'Setup failed', waiting: 'Waiting', terminal: 'Other Mac setup' } as const;
type Scene = keyof typeof scenes;

function Mock() {
  const [scene, setScene] = useState<Scene>(() => (location.hash.slice(1) in scenes ? location.hash.slice(1) as Scene : 'local'));
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const add = () => setScene('add');
  const close = () => setScene('devices');
  const initial = scene === 'local' ? 'this' : scene === 'offline' ? 'studio' : 'mini';
  const unmatched = ['missing', 'clone', 'cloning', 'failed'].includes(scene);
  const inThread = ['thread', 'reconnecting', 'move'].includes(scene);
  return <main className="grid min-h-screen grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] gap-4 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-title font-semibold">Machines</h1>
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Segments label="Scene" value={scene} options={Object.entries(scenes).map(([value, label]) => ({ value: value as Scene, label }))} onChange={(next) => setScene(next as Scene)} /></div>
      <span className="flex-1" />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next as typeof theme)} /></div>
    {['devices', 'add', 'ssh', 'building', 'setupFailed', 'waiting'].includes(scene) ? <Devices onAdd={add} />
      : scene === 'terminal' ? <pre className="ui-squircle mx-auto h-fit w-full max-w-3xl overflow-x-auto rounded-field bg-sidebar p-4 font-mono text-xs leading-5">{terminal}</pre>
      : <div className="flex min-w-0 gap-4">
        {inThread && <Sidebar />}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-6">
          {!inThread && <h2 className="ui-page-title text-center">Start a conversation</h2>}
          <Composer key={unmatched ? 'unmatched' : scene} initial={initial} start={unmatched ? 'website' : 'yokai'} locked={inThread} reconnecting={scene === 'reconnecting'} signedOut={scene === 'signin'} onMove={() => setScene('move')}
            cloning={scene === 'cloning'} onAdd={add} onClone={() => setScene('clone')} />
        </div>
      </div>}
    <Modal open={scene === 'clone'} onOpenChange={() => setScene('missing')} title="Clone to mac-mini">
      <div className="mt-3 grid gap-3">
        <p className="text-ui text-muted">mac-mini clones the repository with its own Git sign-in. Ignored files such as <code className="font-mono text-xs">.env</code> are not copied.</p>
        <p className="font-mono text-xs wrap-anywhere">git@github.com:acme/website.git</p>
        <TextField label="Folder on mac-mini" defaultValue="~/Developer/website" />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setScene('missing')}>Cancel</Button><Button variant="primary" onClick={() => setScene('cloning')}>Clone</Button></div>
      </div>
    </Modal>
    <Modal open={scene === 'failed'} onOpenChange={() => setScene('missing')} title="Clone to mac-mini">
      <div className="mt-3 grid gap-3">
        <Notice title="mac-mini couldn’t clone website" detail="git@github.com: Permission denied (publickey).">Sign in to Git on mac-mini, then try again.</Notice>
        <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary">Open terminal on mac-mini</Button><Button variant="primary" onClick={() => setScene('cloning')}>Try again</Button></div>
      </div>
    </Modal>
    <Modal open={scene === 'move'} onOpenChange={() => setScene('thread')} title="Continue on Local">
      <div className="mt-3 grid gap-3">
        <p className="text-ui text-muted">The conversation and changes move to Local, including uncommitted and new files, on a new branch. Ignored files stay on mac-mini.</p>
        <p className="text-ui text-muted">The thread on mac-mini becomes read-only. The agent starts a fresh session with the conversation so far.</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setScene('thread')}>Cancel</Button><Button variant="primary" onClick={() => setScene('local')}>Continue</Button></div>
      </div>
    </Modal>
    <Modal open={scene === 'add' || scene === 'ssh'} onOpenChange={close} title="Add machine">
      <div className="mt-3 grid gap-3">
      <FlatTabs label="How to add it" value={scene === 'ssh' ? 'ssh' : 'link'} tabs={[{ value: 'link', label: 'Pairing link' }, { value: 'ssh', label: 'Over SSH' }]} onChange={(way) => setScene(way === 'ssh' ? 'ssh' : 'add')} />
      {scene === 'ssh' ? <>
        <p className="text-ui text-muted">Yokai copies this checkout to the other Mac, builds it, starts it in the background and pairs. It needs Remote Login, SSH key sign-in, Node.js and pnpm there.</p>
        <TextField label="SSH address" placeholder="name@mac-mini.local" />
      </> : <>
        <p className="text-ui text-muted">On the other Mac, run <code className="font-mono text-xs">pnpm yokai pair</code> and paste the link it prints.</p>
        <TextField label="Pairing link" />
      </>}
      <TextField label="Name" placeholder="mac-mini" maxLength={40} />
      <p className="-mt-2 text-xs text-muted">Optional. Left empty, the Mac keeps its own name.</p>
      <p className="text-xs text-subtle">Threads you start there can read and change its files and run commands.{scene === 'ssh' && ' Remote access is turned on there.'}</p>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="primary" onClick={() => setScene(scene === 'ssh' ? 'building' : 'waiting')}>{scene === 'ssh' ? 'Set up' : 'Pair'}</Button></div>
      </div>
    </Modal>
    <Modal open={scene === 'building'} onOpenChange={close} title="Setting up mac-mini">
      <div className="mt-3 grid gap-3">
      <Loading size="line">Installing and building on mac-mini. This takes a few minutes.</Loading>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button></div>
      </div>
    </Modal>
    <Modal open={scene === 'setupFailed'} onOpenChange={close} title="Not set up">
      <div className="mt-3 grid gap-3">
      <Notice title="A step failed on mac-mini." detail="ERR_PNPM_OUTDATED_LOCKFILE">Nothing was paired.</Notice>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Close</Button><Button variant="primary" onClick={() => setScene('building')}>Try again</Button></div>
      </div>
    </Modal>
    <Modal open={scene === 'waiting'} onOpenChange={close} title="Approve on mac-mini">
      <div className="mt-3 grid gap-3">
      <p className="text-ui text-muted">Choose Allow on mac-mini, or answer in the terminal that printed the link.</p>
      <StatusLabel indicator="running">Waiting</StatusLabel>
      <div className="flex justify-end gap-2"><CopyButton label="Copy address" onCopy={copy} /><Button variant="secondary" onClick={close}>Cancel</Button></div>
      </div>
    </Modal>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
