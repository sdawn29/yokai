// The phone client shaped like a native app: screens that push and go back, sheets from the bottom, the composer under the thumb.
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArchiveIcon, BaseButton, BellIcon, BlocksIcon, Button, ChevronRightIcon, ComposeIcon, CopyIcon, DiffIcon,
  EllipsisIcon, FileTextIcon, FolderOpenIcon, IconButton, InfoIcon, LaptopIcon, LockIcon, PaletteIcon, PencilIcon,
  PinIcon, PlugIcon, PlusIcon, SearchField, SettingsIcon, SlidersIcon, Switch, TerminalIcon, TrashIcon, TriangleAlertIcon,

} from '../../src';
import { Bar, Body, Composer, diff, fileList, Group, keys, Messages, approvalCard, Row, shell, source, Stage } from '../phone-parts';
import './style.css';

const scenes = {
  threads: 'Threads', thread: 'Thread', approval: 'Approval', actions: 'Actions', fresh: 'New thread', files: 'Files', file: 'One file',
  changes: 'Changes', terminal: 'Terminal', search: 'Search', settings: 'Settings', page: 'A setting',
} as const;
type Scene = keyof typeof scenes;
type Go = (scene: Scene) => void;

function Threads({ go }: { go: Go }) {
  return <>
    <header className="flex shrink-0 items-center gap-1 px-2 pt-2">
      <h2 className="ui-page-title min-w-0 flex-1 px-2">Threads</h2>
      <IconButton label="Extensions"><BlocksIcon /></IconButton>
      <IconButton label="Settings" onClick={() => go('settings')}><SettingsIcon /></IconButton>
    </header>
    <Body>
      <div onClick={() => go('search')}><SearchField label="Search threads" value="" onValueChange={() => {}} /></div>
      <Group label="Needs you">
        <Row icon={<TriangleAlertIcon className="text-caution" />} label="Fix login redirect" detail="web-app · Approval required" onClick={() => go('approval')} />
      </Group>
      <Group label="web-app">
        <Row label="Add export to CSV" detail="Mock agent · 2 hours ago" onClick={() => go('thread')} />
        <Row label="Rename the settings page" detail="Mock agent · Yesterday" onClick={() => go('thread')} />
      </Group>
      <Group label="api"><Row label="Rate limit the search route" detail="Mock agent · Monday" onClick={() => go('thread')} /></Group>
    </Body>
    <div className="flex shrink-0 justify-end px-4 pb-6">
      <Button variant="primary" className="h-12 gap-2 rounded-overlay px-4 text-chat" onClick={() => go('fresh')}><ComposeIcon />New thread</Button>
    </div>
  </>;
}

const tool = (icon: ReactNode, name: string, go: () => void) => <BaseButton onClick={go} className="ui-chip flex h-8 min-w-0 flex-1 items-center justify-center gap-2 rounded-control border-0 text-xs text-ink">{icon}{name}</BaseButton>;

function Thread({ go, approval }: { go: Go; approval?: boolean }) {
  return <>
    <Bar back={() => go('threads')} title="Fix login redirect" detail="web-app · main">
      <IconButton label="Thread actions" onClick={() => go('actions')}><EllipsisIcon /></IconButton>
    </Bar>
    <nav aria-label="Thread tools" className="rule-b flex shrink-0 gap-2 px-3 py-2">
      {tool(<FolderOpenIcon />, 'Files', () => go('files'))}{tool(<DiffIcon />, 'Changes 1', () => go('changes'))}{tool(<TerminalIcon />, 'Terminal', () => go('terminal'))}
    </nav>
    <Messages />
    {approval ? approvalCard : <Composer />}
  </>;
}

/** What a dropdown menu is on the desktop. */
function Actions({ go }: { go: Go }) {
  const close = () => go('thread');
  return <div className="relative flex min-h-0 flex-1 flex-col">
    <Thread go={go} />
    <button aria-label="Close" onClick={close} className="absolute inset-0 border-0 bg-black/50" />
    <div role="dialog" aria-label="Thread actions" className="rise ui-squircle absolute inset-x-0 bottom-0 grid gap-3 rounded-t-overlay bg-sidebar p-4 pb-8">
      <span aria-hidden="true" className="h-1 w-8 justify-self-center rounded-md bg-edge" />
      <Group>
        <Row icon={<PencilIcon />} label="Rename" end={<span />} onClick={close} />
        <Row icon={<PinIcon />} label="Pin" end={<span />} onClick={close} />
        <Row icon={<CopyIcon />} label="Copy last reply" end={<span />} onClick={close} />
        <Row icon={<ArchiveIcon />} label="Archive" end={<span />} onClick={close} />
      </Group>
      <Button variant="danger" className="h-12 gap-2" onClick={close}><TrashIcon />Delete thread</Button>
    </div>
  </div>;
}

function Screen({ scene, go }: { scene: Scene; go: Go }): ReactNode {
  switch (scene) {
    case 'threads': return <Threads go={go} />;
    case 'thread': return <Thread go={go} />;
    case 'approval': return <Thread go={go} approval />;
    case 'actions': return <Actions go={go} />;
    case 'fresh': return <><Bar back={() => go('threads')} title="New thread" /><div className="grid min-h-0 flex-1 place-content-center text-title font-semibold">Start a conversation</div><Composer fresh /></>;
    case 'files': return <><Bar back={() => go('thread')} title="Files" detail="web-app" /><Body>
      <SearchField label="Search files" value="" onValueChange={() => {}} />{fileList(() => go('file'))}
    </Body></>;
    case 'file': return <><Bar back={() => go('files')} title="session.ts" detail="src/auth"><IconButton label="Copy path"><CopyIcon /></IconButton></Bar>{source}</>;
    case 'changes': return <><Bar back={() => go('thread')} title="Changes" detail="main · 1 file"><IconButton label="View options"><SlidersIcon /></IconButton></Bar>
      <p className="rule-b flex min-h-12 shrink-0 items-center gap-2 px-4 text-ui"><FileTextIcon className="shrink-0 text-subtle" /><span className="min-w-0 flex-1 truncate">session.ts</span><span className="text-positive">+1</span><span className="text-danger">−1</span></p>
      {diff}
      <div className="rule-t shrink-0 px-4 pb-6 pt-2"><Button variant="primary" className="h-12 w-full text-chat">Commit 1 file</Button></div></>;
    case 'terminal': return <><Bar back={() => go('thread')} title="Terminal" detail="web-app"><IconButton label="New terminal"><PlusIcon /></IconButton></Bar>
      {shell}{keys}<div className="h-4 shrink-0" /></>;
    case 'search': return <><Bar back={() => go('threads')} title="Search" /><Body>
      <SearchField label="Search" value="" onValueChange={() => {}} />
      <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">{['All', 'Threads', 'Projects', 'Files', 'Actions'].map((name, index) =>
        <span key={name} className={`ui-squircle inline-flex h-8 shrink-0 items-center rounded-control px-3 text-xs ${index ? 'text-subtle' : 'bg-selected'}`}>{name}</span>)}</div>
      <Group label="Recent"><Row label="Fix login redirect" detail="web-app" onClick={() => go('thread')} /><Row label="Add export to CSV" detail="web-app" onClick={() => go('thread')} /></Group>
    </Body></>;
    case 'settings': return <><Bar back={() => go('threads')} title="Settings" /><Body>
      <SearchField label="Search settings" value="" onValueChange={() => {}} />
      <Group label="App"><Row icon={<SlidersIcon />} label="General" onClick={() => go('page')} /><Row icon={<PaletteIcon />} label="Appearance" /><Row icon={<BellIcon />} label="Notifications" /></Group>
      <Group label="Agents"><Row icon={<PlugIcon />} label="Providers" /><Row icon={<LockIcon />} label="Permissions" /></Group>
      <Group label="System"><Row icon={<LaptopIcon />} label="Devices" /><Row icon={<InfoIcon />} label="About" /></Group>
    </Body></>;
    case 'page': return <><Bar back={() => go('settings')} title="General" /><Body>
      <Group label="While an agent works">
        <li className="ui-row min-h-12 justify-between gap-2 px-3"><span className="text-chat">Keep the Mac awake</span><Switch aria-label="Keep the Mac awake" checked onCheckedChange={() => {}} /></li>
        <Row label="Open on launch" end={<span className="flex items-center gap-1 text-ui text-subtle">Last thread<ChevronRightIcon /></span>} />
      </Group>
    </Body></>;
  }
}

createRoot(document.getElementById('root')!).render(<Stage title="A: Stack" scenes={scenes} first="threads">
  {(scene, go) => <div key={scene} className={`flex min-h-0 flex-1 flex-col ${scene === 'actions' ? '' : 'push'}`}><Screen scene={scene} go={go} /></div>}
</Stage>);
