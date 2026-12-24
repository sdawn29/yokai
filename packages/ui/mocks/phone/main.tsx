// The desktop app at phone width: the same header, sidebar, thread, composer and panes, plus what only a remote device needs.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpIcon, BlocksIcon, Button, Card, ChevronLeftIcon, ChevronRightIcon, ComposeIcon, CopyIcon, DiffIcon, EllipsisIcon, FileTextIcon,
  FolderAddIcon, FolderIcon, FolderOpenIcon, GhostIcon, IconButton, LockIcon, Modal, PanelLeftOpenIcon, PanelRightCloseIcon, PanelRightOpenIcon,
  PlusIcon, SearchField, SearchIcon, Segments, SettingsIcon, SlidersIcon, Switch, TriangleAlertIcon,
} from '../../src';
import './style.css';

const scenes = {
  thread: 'Thread', approval: 'Approval', sidebar: 'Sidebar', fresh: 'New thread', files: 'Files', file: 'One file', changes: 'Changes',
  terminal: 'Terminal', settings: 'Settings', trust: 'Trust', folders: 'Add project',
} as const;
type Scene = keyof typeof scenes;

function Header({ title }: { title: string }) {
  return <header className="rule-b flex h-11 shrink-0 items-center gap-1 px-2">
    <IconButton label="Expand left sidebar"><PanelLeftOpenIcon /></IconButton>
    <h2 className="min-w-0 flex-1 truncate px-1 text-ui font-semibold">{title}</h2>
    <IconButton label="Thread actions"><EllipsisIcon /></IconButton>
    <IconButton label="Expand right sidebar"><PanelRightOpenIcon /></IconButton>
  </header>;
}

const chip = (icon: ReactNode, label: string) => <span className="ui-chip inline-flex h-control items-center gap-2 rounded-control px-2 text-xs text-muted">{icon}{label}</span>;

function Composer({ fresh }: { fresh?: boolean }) {
  return <div className="shrink-0 px-4 pb-3">
    <div className="ui-squircle flex items-center gap-2 rounded-surface border border-solid border-line bg-sidebar p-2">
      <IconButton label="Add"><PlusIcon /></IconButton>
      <span className="min-w-0 flex-1 text-chat text-subtle">{fresh ? 'Ask anything' : 'Reply'}</span>
      <IconButton label="Send message"><ArrowUpIcon /></IconButton>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-1 pt-2">
      <span className="flex gap-1">{fresh && chip(<FolderIcon />, 'web-app')}{chip(<LockIcon />, 'Ask')}</span>
      {chip(<GhostIcon />, 'Mock agent')}
    </div>
  </div>;
}

const row = (name: string) => <p className="flex min-w-0 items-center gap-2 text-ui text-muted"><FileTextIcon className="shrink-0 text-subtle" /><span className="min-w-0 truncate">{name}</span><ChevronRightIcon className="shrink-0 text-subtle" /></p>;

function Thread({ approval }: { approval?: boolean }) {
  return <>
    <Header title="Fix login redirect" />
    <div className="grid min-h-0 flex-1 content-end gap-3 overflow-auto p-4">
      <p className="ui-squircle ms-8 justify-self-end rounded-surface bg-raised px-3 py-2 text-chat">After signing in I land on a blank page. Fix it.</p>
      <p className="text-chat">The redirect runs before the session is saved. I’ll move it after the save and run the tests.</p>
      {row('Read src/auth/session.ts')}{row('Edit src/auth/session.ts')}
      <span className="flex gap-1"><IconButton label="Copy reply"><CopyIcon /></IconButton></span>
    </div>
    {approval ? <div className="shrink-0 p-2">
      <Card dock label="Approval required" icon={<TriangleAlertIcon className="shrink-0 text-caution" />} title="Run this command?"
        footer={<><Button variant="ghost">Deny</Button><Button variant="secondary">Allow all edits</Button><Button variant="primary">Allow once</Button></>}>
        <pre className="rule-t overflow-auto px-3 py-2 font-mono text-xs leading-5">$ npm test -- auth</pre>
      </Card>
    </div> : <Composer />}
  </>;
}

const nav = (icon: ReactNode, label: string, on?: boolean) => <p key={label} className={`ui-squircle flex min-h-11 items-center gap-2 rounded-control px-2 text-ui ${on ? 'bg-selected' : ''}`}>{icon}<span className="min-w-0 truncate">{label}</span></p>;

function Drawer({ children }: { children: ReactNode }) {
  return <div className="relative flex min-h-0 flex-1 flex-col">
    <Thread />
    <div className="absolute inset-0 bg-black/50" />
    <nav className="absolute inset-y-0 left-0 flex w-72 max-w-full flex-col gap-1 bg-sidebar p-2">{children}</nav>
  </div>;
}

const sidebar = <Drawer>
  {nav(<ComposeIcon />, 'New thread')}{nav(<SearchIcon />, 'Search')}{nav(<BlocksIcon />, 'Extensions')}
  <p className="ui-group-label flex items-center justify-between px-2 pt-3">Projects<span className="flex"><IconButton label="Sidebar options"><SlidersIcon /></IconButton><IconButton label="Add project"><FolderAddIcon /></IconButton></span></p>
  {nav(<FolderOpenIcon />, 'web-app')}{nav(<span className="w-4" />, 'Fix login redirect', true)}{nav(<span className="w-4" />, 'Add export to CSV')}
  <span className="flex-1" />
  <p className="rule-t flex items-center justify-between pt-2 ps-2 text-ui font-semibold">yokai<IconButton label="Settings"><SettingsIcon /></IconButton></p>
</Drawer>;

function Sheet({ tab, children }: { tab: 'Files' | 'Changes' | 'Terminal'; children: ReactNode }) {
  return <>
    <header className="rule-b flex h-11 shrink-0 items-center gap-1 px-2">
      {['Files', 'Changes', 'Terminal'].map((name) => <span key={name} className={`ui-squircle inline-flex h-control items-center rounded-control px-3 text-xs ${name === tab ? 'bg-selected' : 'text-subtle'}`}>{name}</span>)}
      <span className="flex-1" />
      <IconButton label="Add to the side pane"><PlusIcon /></IconButton>
      <IconButton label="Collapse right sidebar"><PanelRightCloseIcon /></IconButton>
    </header>
    {children}
  </>;
}

const tree = <Sheet tab="Files"><div className="grid content-start gap-1 p-2">
  <SearchField label="Search files" value="" onValueChange={() => {}} />
  {nav(<FolderOpenIcon />, 'src')}{nav(<FolderOpenIcon />, 'auth')}{nav(<FileTextIcon />, 'session.ts')}{nav(<FileTextIcon />, 'login.ts')}{nav(<FolderIcon />, 'test')}
</div></Sheet>;

const code = (lines: [string, string][]) => <pre className="min-h-0 flex-1 overflow-auto py-2 font-mono text-xs leading-5">{lines.map(([tone, text], index) => <span key={index} className={`block px-3 ${tone}`}>{text}</span>)}</pre>;

const file = <Sheet tab="Files">
  <p className="rule-b flex h-11 shrink-0 items-center gap-2 px-2 text-xs"><IconButton label="Back to files"><ChevronLeftIcon /></IconButton><span className="min-w-0 flex-1 truncate">session.ts <span className="text-subtle">src/auth</span></span><IconButton label="Copy path"><CopyIcon /></IconButton></p>
  {code([['', 'export async function signIn(user) {'], ['', '  const session = create(user);'], ['', '  await save(session);'], ['', '  redirect(session.next);'], ['', '}']])}
</Sheet>;

const changes = <Sheet tab="Changes">
  <p className="rule-b flex h-11 shrink-0 items-center gap-2 px-3 text-xs"><DiffIcon className="shrink-0 text-subtle" /><span className="flex-1">main · 1 file</span><span className="text-positive">+1</span><span className="text-danger">−1</span></p>
  {code([['text-subtle', '@@ src/auth/session.ts'], ['bg-danger/10', '-  redirect(session.next);'], ['', '   await save(session);'], ['bg-positive/10', '+  redirect(session.next);']])}
  <div className="rule-t flex shrink-0 items-center justify-between gap-2 p-2"><span className="ps-1 text-xs text-muted">1 selected</span><Button variant="primary">Commit</Button></div>
</Sheet>;

const terminal = <Sheet tab="Terminal">
  {code([['', 'mac-mini:web-app$ npm test -- auth'], ['text-muted', '  12 passing'], ['', 'mac-mini:web-app$ ']])}
  <div className="rule-t flex shrink-0 gap-1 p-2" role="group" aria-label="Terminal keys">
    {['Esc', 'Tab', 'Ctrl', '←', '↑', '↓', '→'].map((key) => <Button key={key} variant="secondary" className="min-w-0 flex-1 px-0 font-mono">{key}</Button>)}
  </div>
</Sheet>;

const settings = <>
  <Header title="General" />
  <div className="grid content-start gap-4 p-4">
    <h3 className="ui-page-title">General</h3>
    <p className="ui-group-label">Threads</p>
    <ul className="ui-list">
      <li className="ui-row min-h-11 justify-between gap-2"><span className="text-ui">Open on start</span>{chip(null, 'Last thread')}</li>
      <li className="ui-row min-h-11 justify-between gap-2"><span className="text-ui">Keep the Mac awake</span><Switch aria-label="Keep the Mac awake" checked onCheckedChange={() => {}} /></li>
    </ul>
  </div>
</>;

const folders = <>
  <Header title="Add project" />
  <p className="px-4 py-2 font-mono text-xs text-subtle">~/Developer</p>
  <div className="grid min-h-0 flex-1 content-start gap-1 overflow-auto px-2">{['web-app', 'api', 'docs'].map((name, index) => nav(<FolderIcon />, name, index === 0))}</div>
  <div className="rule-t flex shrink-0 justify-end gap-2 p-2"><Button variant="ghost">Cancel</Button><Button variant="primary">Add project</Button></div>
</>;

function Phone({ scene }: { scene: Scene }) {
  const screens: Record<Scene, ReactNode> = {
    thread: <Thread />, approval: <Thread approval />, sidebar, files: tree, file, changes, terminal, settings, folders,
    trust: <Thread />,
    fresh: <><Header title="New thread" /><div className="grid min-h-0 flex-1 place-content-center text-title font-semibold">Start a conversation</div><Composer fresh /></>,
  };
  return <div className="ui-squircle mx-auto flex h-170 w-full max-w-96 flex-col overflow-hidden rounded-window border border-solid border-line bg-canvas">{screens[scene]}</div>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('thread');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid min-h-screen content-start gap-4 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-title font-semibold">Phone client</h1>
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Segments label="Scene" value={scene} options={Object.entries(scenes).map(([value, label]) => ({ value: value as Scene, label }))} onChange={setScene} /></div>
      <span className="flex-1" />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={setTheme} /></div>
    <Phone scene={scene} />
    <Modal open={scene === 'trust'} onOpenChange={() => setScene('thread')} title="Trust this folder?">
      <p className="text-ui text-muted">Agents started in <span className="font-mono">web-app</span> run its own settings and commands on your Mac.</p>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setScene('thread')}>Cancel</Button><Button variant="primary" onClick={() => setScene('thread')}>Trust folder</Button></div>
    </Modal>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
