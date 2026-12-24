// B: a tab bar for the places, and a thread whose conversation, files, changes and terminal are pages side by side.
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArchiveIcon, BaseButton, BellIcon, BlocksIcon, Button, ComposeIcon, CopyIcon, EllipsisIcon, FileTextIcon, IconButton, InfoIcon,
  LaptopIcon, LockIcon, MessageIcon, PaletteIcon, PencilIcon, PinIcon, PlugIcon, PlusIcon, SearchField, SettingsIcon, SlidersIcon, Switch,
  TrashIcon, TriangleAlertIcon,
} from '../../src';
import { approvalCard, Bar, Body, Composer, diff, fileList, Group, keys, Messages, Row, shell, Sheet, source, Stage } from '../phone-parts';
import './style.css';

const scenes = {
  threads: 'Threads', inbox: 'Inbox', thread: 'Chat', approval: 'Approval', files: 'Files', file: 'One file', changes: 'Changes',
  terminal: 'Terminal', actions: 'Actions', fresh: 'New thread', settings: 'Settings', page: 'A setting',
} as const;
type Scene = keyof typeof scenes;
type Go = (scene: Scene) => void;

function TabBar({ go, on }: { go: Go; on: 'threads' | 'inbox' | 'settings' }) {
  const tabs = [['threads', 'Threads', <MessageIcon />], ['inbox', 'Inbox', <BellIcon />], ['extensions', 'Extensions', <BlocksIcon />], ['settings', 'Settings', <SettingsIcon />]] as const;
  return <nav aria-label="Places" className="rule-t grid shrink-0 grid-cols-4 bg-sidebar pb-4">
    {tabs.map(([id, name, icon]) => <BaseButton key={id} aria-current={id === on ? 'page' : undefined} onClick={() => id !== 'extensions' && go(id)}
      className={`grid min-h-14 justify-items-center gap-1 border-0 bg-transparent pt-2 text-caption ${id === on ? 'text-ink' : 'text-subtle'}`}>
      <span className="relative">{icon}{id === 'inbox' && <span aria-label="1 waiting" className="absolute -end-1 -top-1 size-2 rounded-md bg-caution" />}</span>{name}
    </BaseButton>)}
  </nav>;
}

const Title = ({ children, action }: { children: string; action?: ReactNode }) => <header className="flex shrink-0 items-center gap-1 px-4 pt-4">
  <h2 className="ui-page-title min-w-0 flex-1">{children}</h2>{action}
</header>;

/** The pages of one thread, one tap apart. */
function Thread({ go, page, children }: { go: Go; page: 'thread' | 'files' | 'changes' | 'terminal'; children: ReactNode }) {
  return <>
    <Bar back={() => go('threads')} title="Fix login redirect" detail="web-app · main">
      <IconButton label="Thread actions" onClick={() => go('actions')}><EllipsisIcon /></IconButton>
    </Bar>
    <div role="tablist" className="rule-b grid shrink-0 grid-cols-4">
      {([['thread', 'Chat'], ['files', 'Files'], ['changes', 'Changes'], ['terminal', 'Terminal']] as const).map(([id, name]) =>
        <BaseButton key={id} role="tab" aria-selected={id === page} onClick={() => go(id)}
          className={`min-h-11 border-0 border-b-2 border-solid bg-transparent text-ui ${id === page ? 'border-ink text-ink' : 'border-transparent text-subtle'}`}>{name}</BaseButton>)}
    </div>
    {children}
  </>;
}

function Screen({ scene, go }: { scene: Scene; go: Go }): ReactNode {
  switch (scene) {
    case 'threads': return <>
      <Title action={<IconButton label="New thread" onClick={() => go('fresh')}><ComposeIcon /></IconButton>}>Threads</Title>
      <Body>
        <SearchField label="Search threads" value="" onValueChange={() => {}} />
        <Group label="web-app">
          <Row label="Fix login redirect" detail="Approval required" end={<TriangleAlertIcon className="shrink-0 text-caution" />} onClick={() => go('thread')} />
          <Row label="Add export to CSV" detail="2 hours ago" onClick={() => go('thread')} />
          <Row label="Rename the settings page" detail="Yesterday" onClick={() => go('thread')} />
        </Group>
        <Group label="api"><Row label="Rate limit the search route" detail="Monday" onClick={() => go('thread')} /></Group>
      </Body>
      <TabBar go={go} on="threads" /></>;
    case 'inbox': return <><Title>Inbox</Title><Body>
      <Group label="Needs you"><Row icon={<TriangleAlertIcon className="text-caution" />} label="Run this command?" detail="Fix login redirect · web-app" onClick={() => go('approval')} /></Group>
      <Group label="Finished"><Row icon={<FileTextIcon />} label="Add export to CSV" detail="3 files changed · 2 hours ago" onClick={() => go('changes')} /></Group>
    </Body><TabBar go={go} on="inbox" /></>;
    case 'thread': return <Thread go={go} page="thread"><Messages /><Composer /></Thread>;
    case 'approval': return <Thread go={go} page="thread"><Messages />{approvalCard}</Thread>;
    case 'actions': return <><Thread go={go} page="thread"><Messages /><Composer /></Thread>
      <Sheet label="Thread actions" close={() => go('thread')}><div className="grid gap-3 px-4 pb-4">
        <Group>{([[<PencilIcon />, 'Rename'], [<PinIcon />, 'Pin'], [<CopyIcon />, 'Copy last reply'], [<ArchiveIcon />, 'Archive']] as const)
          .map(([icon, name]) => <Row key={name} icon={icon} label={name} end={<span />} onClick={() => go('thread')} />)}</Group>
        <Button variant="danger" className="h-12 gap-2"><TrashIcon />Delete thread</Button>
      </div></Sheet></>;
    case 'files': return <Thread go={go} page="files"><Body><SearchField label="Search files" value="" onValueChange={() => {}} />{fileList(() => go('file'))}</Body></Thread>;
    case 'file': return <><Bar back={() => go('files')} title="session.ts" detail="src/auth"><IconButton label="Copy path"><CopyIcon /></IconButton></Bar>{source}</>;
    case 'changes': return <Thread go={go} page="changes">
      <p className="rule-b flex min-h-12 shrink-0 items-center gap-2 px-4 text-ui"><FileTextIcon className="shrink-0 text-subtle" /><span className="min-w-0 flex-1 truncate">session.ts</span><span className="text-positive">+1</span><span className="text-danger">−1</span></p>
      {diff}<div className="rule-t shrink-0 px-4 pb-6 pt-2"><Button variant="primary" className="h-12 w-full text-chat">Commit 1 file</Button></div></Thread>;
    case 'terminal': return <Thread go={go} page="terminal">{shell}{keys}<div className="h-4 shrink-0" /></Thread>;
    case 'fresh': return <><Bar back={() => go('threads')} title="New thread" /><div className="grid min-h-0 flex-1 place-content-center text-title font-semibold">Start a conversation</div><Composer fresh /></>;
    case 'settings': return <><Title>Settings</Title><Body>
      <Group label="App"><Row icon={<SlidersIcon />} label="General" onClick={() => go('page')} /><Row icon={<PaletteIcon />} label="Appearance" /><Row icon={<BellIcon />} label="Notifications" /></Group>
      <Group label="Agents"><Row icon={<PlugIcon />} label="Providers" /><Row icon={<LockIcon />} label="Permissions" /></Group>
      <Group label="System"><Row icon={<LaptopIcon />} label="Devices" /><Row icon={<InfoIcon />} label="About" /></Group>
    </Body><TabBar go={go} on="settings" /></>;
    case 'page': return <><Bar back={() => go('settings')} title="General" /><Body>
      <Group label="While an agent works">
        <li className="ui-row min-h-12 justify-between gap-2 px-3"><span className="text-chat">Keep the Mac awake</span><Switch aria-label="Keep the Mac awake" checked onCheckedChange={() => {}} /></li>
        <Row icon={<PlusIcon />} label="Open on launch" end={<span className="text-ui text-subtle">Last thread</span>} />
      </Group>
    </Body></>;
  }
}

createRoot(document.getElementById('root')!).render(<Stage title="B: Tabs" scenes={scenes} first="threads">
  {(scene, go) => <div key={scene} className={`flex min-h-0 flex-1 flex-col ${['file', 'page', 'fresh'].includes(scene) ? 'push' : ''}`}><Screen scene={scene} go={go} /></div>}
</Stage>);
