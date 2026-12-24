// C: opens in the conversation. Threads slide in from the side, and everything else comes up as a sheet without leaving the chat.
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArchiveIcon, BaseButton, BlocksIcon, Button, ChevronDownIcon, ChevronLeftIcon, ComposeIcon, CopyIcon, DiffIcon, FileTextIcon,
  FolderOpenIcon, IconButton, ListIcon, PencilIcon, PinIcon, PlusIcon, SearchField, SettingsIcon, Spinner, StopIcon, SubagentsIcon, SummaryIcon, Switch,
  TerminalIcon, TrashIcon, TriangleAlertIcon, XIcon,
} from '../../src';
import { Body, code, Composer, diff, fileList, Group, keys, Messages, Row, shell, Sheet, source, Stage } from '../phone-parts';
import './style.css';

const scenes = {
  chat: 'Chat', approval: 'Approval', fresh: 'New thread', history: 'Threads', files: 'Files', file: 'One file', changes: 'Changes',
  terminal: 'Terminal', second: 'Terminal 2', subagents: 'Subagents', extension: 'Extension view', add: 'Add a view', full: 'Full screen',
  summary: 'Summary', actions: 'Actions', settings: 'Settings',
} as const;
type Scene = keyof typeof scenes;
type Go = (scene: Scene) => void;

function Top({ go, title, detail }: { go: Go; title: string; detail: string }) {
  return <header className="flex h-14 shrink-0 items-center gap-2 px-2">
    <IconButton label="Threads" onClick={() => go('history')}><ListIcon /></IconButton>
    <BaseButton onClick={() => go('actions')} className="grid min-w-0 flex-1 justify-items-center border-0 bg-transparent text-ink">
      <span className="flex max-w-full items-center gap-1 text-chat font-semibold"><span className="truncate">{title}</span><ChevronDownIcon size={12} /></span>
      <span className="max-w-full truncate text-caption text-subtle">{detail}</span>
    </BaseButton>
    <IconButton label="New thread" onClick={() => go('fresh')}><ComposeIcon /></IconButton>
  </header>;
}

/** The conversation, with its workspace one tap above the composer. */
function Chat({ go, waiting }: { go: Go; waiting?: boolean }) {
  const pill = (icon: ReactNode, name: string, to: Scene) => <Button variant="secondary" className="h-8 gap-2 rounded-overlay px-3 text-xs" onClick={() => go(to)}>{icon}{name}</Button>;
  return <>
    <Top go={go} title="Fix login redirect" detail="web-app · main" />
    <Messages />
    {waiting && <div className="shrink-0 px-3 pb-2">
      <BaseButton onClick={() => go('approval')} className="ui-squircle flex min-h-12 w-full items-center gap-2 rounded-surface border border-solid border-line bg-sidebar px-3 text-start text-ui text-ink">
        <TriangleAlertIcon className="shrink-0 text-caution" /><span className="flex-1">Approval required</span><span className="text-subtle">Review</span>
      </BaseButton>
    </div>}
    <div className="flex shrink-0 flex-wrap justify-center gap-2 px-3">
      {pill(<FolderOpenIcon />, 'Files', 'files')}{pill(<DiffIcon />, 'Changes 1', 'changes')}{pill(<TerminalIcon />, 'Terminal', 'terminal')}
      {waiting && pill(<SubagentsIcon />, '2 running', 'subagents')}
    </div>
    <Composer />
  </>;
}

const views = [
  ['files', 'Files', <FolderOpenIcon />], ['changes', 'Changes', <DiffIcon />], ['terminal', 'Terminal', <TerminalIcon />],
  ['second', 'Terminal 2', <TerminalIcon />], ['subagents', 'Subagents', <SubagentsIcon />], ['extension', 'Hello Yokai', <BlocksIcon />],
] as const;
type View = typeof views[number][0];

/** The desktop's right sidebar: the same open views and the same add button, in a sheet that keeps the chat where it was. */
function Workspace({ go, on, full, children }: { go: Go; on: View; full?: boolean; children: ReactNode }) {
  return <><Chat go={go} /><Sheet label="Workspace" tall full={full} resize={() => go(full ? 'changes' : 'full')} close={() => go('chat')}>
    <div className="rule-b flex shrink-0 items-center gap-1 px-2 pb-2">
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
        {views.map(([id, name, icon]) => <Button key={id} variant={id === on ? 'secondary' : 'ghost'} aria-pressed={id === on} className="h-8 shrink-0 gap-2"
          ref={(node: HTMLButtonElement | null) => { if (id === on) node?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }} onClick={() => go(id)}>{icon}{name}</Button>)}
      </div>
      <IconButton label="Add a view" onClick={() => go('add')}><PlusIcon /></IconButton>
      <IconButton label="Close" onClick={() => go('chat')}><XIcon /></IconButton>
    </div>
    {children}
  </Sheet></>;
}

const changed = (go: Go) => <>
  <p className="rule-b flex min-h-12 shrink-0 items-center gap-2 px-4 text-ui"><FileTextIcon className="shrink-0 text-subtle" /><span className="min-w-0 flex-1 truncate">session.ts</span><span className="text-positive">+1</span><span className="text-danger">−1</span></p>
  {diff}<div className="rule-t shrink-0 px-4 pt-2"><Button variant="primary" className="h-12 w-full text-chat" onClick={() => go('chat')}>Commit 1 file</Button></div>
</>;

const agent = (name: string, task: string, running: boolean) => <div className="ui-inset grid gap-2 p-3">
  <p className="flex items-center gap-2 text-ui font-semibold"><span className="min-w-0 flex-1 truncate">{name}</span>
    <span className="flex items-center gap-2 text-xs font-normal text-muted">{running ? <><Spinner />Running</> : 'Done'}</span>
    {running && <IconButton label="Stop" variant="danger"><StopIcon /></IconButton>}</p>
  <p className="text-xs text-muted">{task}</p>
</div>;

function Screen({ scene, go }: { scene: Scene; go: Go }): ReactNode {
  switch (scene) {
    case 'chat': return <Chat go={go} waiting />;
    case 'approval': return <><Chat go={go} /><Sheet label="Approval required" close={() => go('chat')}><div className="grid gap-3 px-4 pb-4">
      <h3 className="flex items-center gap-2 text-title font-semibold"><TriangleAlertIcon className="text-caution" />Run this command?</h3>
      <p className="text-ui text-muted">Mock agent wants to run this in web-app.</p>
      <pre className="ui-inset overflow-auto px-3 py-2 font-mono text-xs leading-5">$ npm test -- auth</pre>
      <Button variant="primary" className="h-12 text-chat" onClick={() => go('chat')}>Allow once</Button>
      <Button variant="secondary" className="h-12 text-chat" onClick={() => go('chat')}>Allow all edits</Button>
      <Button variant="ghost" className="h-12 text-chat" onClick={() => go('chat')}>Deny</Button>
    </div></Sheet></>;
    case 'fresh': return <><Top go={go} title="New thread" detail="web-app" /><div className="grid min-h-0 flex-1 content-end gap-2 p-4">
      <h3 className="ui-page-title pb-2">Start a conversation</h3>
      {['Explain how sign-in works', 'Fix a failing test', 'Review my uncommitted changes'].map((text) => <Button key={text} variant="secondary" className="h-12 justify-start px-3 text-chat">{text}</Button>)}
    </div><Composer fresh /></>;
    case 'history': return <><Chat go={go} />
      <button aria-label="Close" onClick={() => go('chat')} className="absolute inset-0 border-0 bg-black/50" />
      <nav aria-label="Threads" className="push-start absolute inset-y-0 start-0 flex w-80 max-w-[85%] flex-col bg-sidebar pb-4">
        <div className="p-3"><SearchField label="Search threads" value="" onValueChange={() => {}} /></div>
        <Body>
          <Group label="Today"><Row label="Fix login redirect" detail="web-app · Approval required" end={<TriangleAlertIcon className="shrink-0 text-caution" />} onClick={() => go('chat')} /><Row label="Add export to CSV" detail="web-app" end={<span />} onClick={() => go('chat')} /></Group>
          <Group label="Earlier"><Row label="Rename the settings page" detail="web-app" end={<span />} /><Row label="Rate limit the search route" detail="api" end={<span />} /></Group>
        </Body>
        <div className="rule-t flex shrink-0 gap-2 p-3"><Button variant="secondary" className="h-12 flex-1 gap-2"><BlocksIcon />Extensions</Button><Button variant="secondary" className="h-12 flex-1 gap-2" onClick={() => go('settings')}><SettingsIcon />Settings</Button></div>
      </nav></>;
    case 'files': return <Workspace go={go} on="files"><Body><SearchField label="Search files" value="" onValueChange={() => {}} />{fileList(() => go('file'))}</Body></Workspace>;
    case 'file': return <Workspace go={go} on="files"><p className="rule-b flex min-h-12 shrink-0 items-center gap-2 px-2 text-ui"><IconButton label="Back to files" onClick={() => go('files')}><ChevronLeftIcon /></IconButton><span className="min-w-0 flex-1 truncate">session.ts <span className="text-subtle">src/auth</span></span><IconButton label="Copy path"><CopyIcon /></IconButton></p>{source}</Workspace>;
    case 'changes': return <Workspace go={go} on="changes">{changed(go)}</Workspace>;
    case 'full': return <Workspace go={go} on="changes" full>{changed(go)}</Workspace>;
    case 'terminal': return <Workspace go={go} on="terminal">{shell}{keys}</Workspace>;
    case 'second': return <Workspace go={go} on="second">{code([['', 'mac-mini:web-app$ npm run dev'], ['text-muted', '  ready on port 3000']])}{keys}</Workspace>;
    case 'subagents': return <Workspace go={go} on="subagents"><Body>
      {agent('Explorer', 'Find every place a session is saved', true)}{agent('npm test -- auth', 'Background command', true)}{agent('Reviewer', 'Check the redirect fix', false)}
    </Body></Workspace>;
    case 'extension': return <Workspace go={go} on="extension"><Body>
      <Group label="Hello Yokai"><Row label="Say hello" detail="Sample extension view" end={<span />} /></Group>
    </Body></Workspace>;
    case 'add': return <><Workspace go={go} on="files"><Body>{fileList(() => go('file'))}</Body></Workspace>
      <Sheet label="Add a view" close={() => go('files')}><div className="px-4 pb-4"><Group label="Open another">
        {([['Files', <FolderOpenIcon />, 'files'], ['Terminal', <TerminalIcon />, 'second'], ['Changes', <DiffIcon />, 'changes'], ['Subagents', <SubagentsIcon />, 'subagents'], ['Hello Yokai', <BlocksIcon />, 'extension']] as const)
          .map(([name, icon, to]) => <Row key={name} icon={icon} label={name} end={<span />} onClick={() => go(to)} />)}
      </Group></div></Sheet></>;
    case 'summary': return <><Chat go={go} /><Sheet label="Summary" close={() => go('chat')}><div className="grid gap-3 overflow-auto px-4 pb-4">
      <p className="text-ui"><span className="font-semibold">Mock agent</span> <span className="text-subtle">web-app · main</span></p>
      <div className="grid gap-2"><p className="flex items-center gap-2 text-ui"><Spinner />Working<span className="text-subtle">Step 2 of 3: run the tests</span></p>
        <span className="grid grid-cols-3 gap-1">{['bg-ink', 'bg-ink', 'bg-raised'].map((tone, index) => <span key={index} className={`h-1 rounded-md ${tone}`} />)}</span></div>
      <Group label="Changed"><Row icon={<FileTextIcon />} label="session.ts" detail="src/auth" onClick={() => go('changes')} /></Group>
      <Group label="Read"><Row icon={<FileTextIcon />} label="login.ts" detail="src/auth" onClick={() => go('file')} /></Group>
      <Group><Row icon={<DiffIcon />} label="1 file not committed" end={<span className="text-ui text-subtle">Review</span>} onClick={() => go('changes')} /></Group>
      <p className="text-xs text-subtle">Context 18% · $0.12</p>
    </div></Sheet></>;
    case 'actions': return <><Chat go={go} /><Sheet label="Thread actions" close={() => go('chat')}><div className="grid gap-3 px-4 pb-4">
      <Group><Row icon={<SummaryIcon />} label="Summary" end={<span />} onClick={() => go('summary')} />{([[<PencilIcon />, 'Rename'], [<PinIcon />, 'Pin'], [<CopyIcon />, 'Copy last reply'], [<ArchiveIcon />, 'Archive']] as const)
        .map(([icon, name]) => <Row key={name} icon={icon} label={name} end={<span />} onClick={() => go('chat')} />)}</Group>
      <Button variant="danger" className="h-12 gap-2"><TrashIcon />Delete thread</Button>
    </div></Sheet></>;
    case 'settings': return <><Chat go={go} /><Sheet label="Settings" tall close={() => go('chat')}>
      <div className="flex shrink-0 items-center gap-2 px-4"><h3 className="ui-page-title flex-1">Settings</h3><IconButton label="Close" onClick={() => go('chat')}><XIcon /></IconButton></div>
      <Body>
        <Group label="While an agent works"><li className="ui-row min-h-12 justify-between gap-2 px-3"><span className="text-chat">Keep the Mac awake</span><Switch aria-label="Keep the Mac awake" checked onCheckedChange={() => {}} /></li></Group>
        <Group label="More"><Row label="Appearance" /><Row label="Providers" /><Row label="Permissions" /><Row label="Devices" /><Row label="About" /></Group>
      </Body>
    </Sheet></>;
  }
}

createRoot(document.getElementById('root')!).render(<Stage title="C: Chat first" scenes={scenes} first="chat">
  {(scene, go) => <div className="flex min-h-0 flex-1 flex-col"><Screen scene={scene} go={go} /></div>}
</Stage>);
