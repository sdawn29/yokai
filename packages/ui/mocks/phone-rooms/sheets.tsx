import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArchiveIcon, ArrowDownIcon, BlocksIcon, BranchIcon, Button, ClockIcon, CollapseIcon, RetryIcon, CommandIcon, CopyIcon, DiffIcon, EyeIcon, FileTextIcon, FileTypeIcon, FilesPanelIcon, FolderIcon, ForkIcon, ImageIcon,
  ListChecksIcon, LaptopIcon, MessageIcon, PaperclipIcon, PencilIcon, PinIcon, SearchField, Spinner, SubagentsIcon, SummaryIcon, Switch, TerminalIcon, TextareaField, TextField, TrashIcon,
  UndoIcon, WrenchIcon, SearchIcon, ComposeIcon, PlusIcon,
} from '../../src';
import { PickerSlider } from '../tabbed-picker';
import { agents, Logo } from './agents';
import type { Agent } from './agents';
import { Face, Group, levels, more, Row, Sheet, useUi, Tap } from './kit';
import type { Access, SheetName } from './kit';
import { Extensions, Settings } from './settings';

const big = 'h-12 rounded-field';

function Model() {
  const { model, setModel, plan, setPlan } = useUi();
  const [agent, choose] = useState<Agent>('claude');
  const [effort, set] = useState('high');
  return <Sheet title="Model">
    <div role="group" aria-label="Agent" className="grid grid-cols-4 gap-2">{(Object.keys(agents) as Agent[]).map((id) => <Tap key={id} aria-pressed={agent === id} onClick={() => choose(id)}
      className="ui-press grid content-start justify-items-center gap-2 rounded-surface border-0 bg-transparent px-1 py-3 text-caption text-muted aria-pressed:bg-ink/8 aria-pressed:text-ink"><Logo agent={id} size={28} />{agents[id].name}</Tap>)}</div>
    <Group>{agents[agent].models.map((name) => <Row key={name} label={name} detail={name === 'Default' ? 'What Claude Code is set to use' : undefined} chosen={agent === 'claude' && model === name} onClick={() => { if (agent === 'claude') setModel(name); }} />)}</Group>
    <section className="grid gap-1 px-4"><span className="text-ui">Effort</span>
      <PickerSlider label="Effort" value={effort} onValueChange={set} items={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'max', label: 'Max' }]} /></section>
    <Group><Row icon={<ListChecksIcon size={20} />} label="Plan mode" detail="Plans first and changes nothing until you agree" end={<Switch aria-label="Plan mode" checked={plan} onCheckedChange={setPlan} />} /></Group>
  </Sheet>;
}

function AccessSheet() {
  const { access, setAccess, open } = useUi();
  return <Sheet title="What it may do"><div role="group" aria-label="Access" className="grid gap-1">{(Object.keys(levels) as Access[]).map((id) => { const { icon: Icon, label, detail, tone, fill } = levels[id]; return <Tap key={id} aria-pressed={access === id}
    onClick={() => { setAccess(id); open(); }} className={`flex min-h-16 items-start gap-4 rounded-surface border-0 px-4 py-3 text-start ${access === id ? fill : 'bg-transparent'}`}>
    <Icon size={22} className={`mt-px shrink-0 ${tone}`} /><span className="grid"><span className={`text-ui font-medium ${tone}`}>{label}</span><span className="text-xs text-muted">{detail}</span></span></Tap>; })}</div></Sheet>;
}

function Add() {
  const { open, access, plan, setPlan } = useUi();
  const tile = (icon: ReactNode, label: string) => <Tap key={label} onClick={() => open()} className="ui-press group-fill grid h-24 content-center justify-items-center gap-2 rounded-surface border-0 text-xs text-ink">{icon}{label}</Tap>;
  return <Sheet title="Add to message"><div className="grid grid-cols-3 gap-2">{tile(<ImageIcon size={26} />, 'Photos')}{tile(<PaperclipIcon size={26} />, 'Files')}{tile(<FileTextIcon size={26} />, 'Project file')}</div>
    <Group><Row icon={<CommandIcon size={20} />} label="Commands" end={more} onClick={() => open('search')} />
      <Row icon={<ListChecksIcon size={20} />} label="Plan mode" end={<Switch aria-label="Plan mode" checked={plan} onCheckedChange={setPlan} />} />
      <Row icon={<HandOr access={access} />} label="Access" end={<>{levels[access].label}{more}</>} onClick={() => open('access')} /></Group></Sheet>;
}
const HandOr = ({ access }: { access: Access }) => { const Icon = levels[access].icon; return <Icon size={20} />; };

function Thread() {
  const { open, setPhase } = useUi();
  const quick = (icon: ReactNode, label: string, to?: SheetName) => <Tap key={label} onClick={() => open(to)} className="ui-press group-fill grid h-20 content-center justify-items-center gap-2 rounded-surface border-0 text-caption text-ink">{icon}{label}</Tap>;
  return <Sheet title="Fix login redirect">
    <div className="grid grid-cols-4 gap-2">{quick(<SummaryIcon size={22} />, 'Summary', 'summary')}{quick(<SearchIcon size={22} />, 'Find', 'search')}{quick(<PinIcon size={22} />, 'Pin')}{quick(<ArchiveIcon size={22} />, 'Archive')}</div>
    <Group><Row icon={<ComposeIcon size={20} />} label="New thread in web-app" onClick={() => { setPhase('new'); open(); }} /><Row icon={<PencilIcon size={20} />} label="Rename" onClick={() => open()} /><Row icon={<ForkIcon size={20} />} label="Fork conversation" onClick={() => open()} /><Row icon={<MessageIcon size={20} />} label="Mark unread" onClick={() => open()} /></Group>
    <Group><Row icon={<CopyIcon size={20} />} label="Copy last reply" onClick={() => open()} /><Row icon={<CopyIcon size={20} />} label="Copy title" onClick={() => open()} /></Group>
    <Group><Row icon={<TrashIcon size={20} />} tone="text-danger" label="Delete thread" onClick={() => open('delete')} /></Group></Sheet>;
}

function Summary() {
  const { phase, show, go, open, model } = useUi();
  const working = phase === 'working', waits = ['approval', 'question', 'plan'].includes(phase);
  const visit = (view: 'changes' | 'files') => { show(view); open(); go('workspace'); };
  return <Sheet title="Summary">
    <div className="flex items-center gap-4 px-1"><Face size={56} mood={working ? 'working' : waits ? 'needs' : 'done'} /><div><p className="text-heading font-semibold">{working ? 'Working' : waits ? 'Needs you' : 'Finished'}</p><p className="text-xs text-muted">{phase === 'done' ? 'All 3 steps are done' : 'Step 3 of 3, run the tests'}</p></div></div>
    <div className="grid grid-cols-3 gap-1" role="img" aria-label="Plan progress">{[0, 1, 2].map((step) => <span key={step} className={`h-1.5 rounded-sm ${step < 2 || phase === 'done' ? 'bg-ink' : 'bg-edge'}`} />)}</div>
    <Group label="Changed"><Row icon={<FileTypeIcon path="session.ts" size={20} />} label="session.ts" detail="src/auth" end={<span className="text-positive">+9</span>} onClick={() => visit('changes')} /><Row icon={<FileTypeIcon path="session.test.ts" size={20} />} label="session.test.ts" detail="test/auth" end={<span className="text-positive">+26</span>} onClick={() => visit('changes')} /></Group>
    <Group label="Read"><Row icon={<FileTypeIcon path="login.ts" size={20} />} label="login.ts" detail="src/routes" end={more} onClick={() => visit('files')} /></Group>
    <Group label="Running on"><Row icon={<Logo agent="claude" size={20} />} label="Claude Code" end={model} /><Row icon={<LaptopIcon size={20} />} label="Mac mini" end="web-app" /><Row icon={<BranchIcon size={20} />} label="main" end="3 not committed" onClick={() => visit('changes')} /></Group>
    <section className="grid gap-2 px-4"><div className="flex justify-between text-xs"><span>Context used</span><span className="text-subtle">36k of 200k</span></div><span className="h-1.5 overflow-hidden rounded-sm bg-edge"><span className="block h-full w-[18%] bg-ink" /></span><p className="text-caption text-subtle">$0.12 so far, by Claude Code’s count</p></section>
  </Sheet>;
}

function Commit() {
  const { open } = useUi();
  const [text, type] = useState('');
  return <Sheet title="Commit 2 files" foot={<><Button variant="primary" className={big} disabled={!text} onClick={() => open()}>Commit</Button><Button variant="secondary" className={big} disabled={!text} onClick={() => open()}>Commit and push</Button></>}>
    <TextareaField label="Message" value={text} rows={4} onChange={(event) => type(event.target.value)} />
    <Button variant="secondary" className={big} onClick={() => type('Save the session before redirecting')}><PencilIcon size={18} />Write message</Button>
    <Group label="To"><Row icon={<BranchIcon size={20} />} label="main" end={<>2 ahead{more}</>} onClick={() => open('branch')} /></Group></Sheet>;
}

function Branch() {
  const { open } = useUi();
  const [on, pick] = useState('main');
  return <Sheet title="Branch"><SearchField page label="Find or create a branch" /><Group>{[['main', '2 to push'], ['fix/login-redirect', 'Yesterday'], ['release/1.4', '18 Dec']].map(([name, when]) => <Row key={name} icon={<BranchIcon size={20} />} label={name!} detail={when} chosen={on === name} onClick={() => pick(name!)} />)}</Group>
    <Group><Row icon={<PlusIcon size={20} />} label="New branch" onClick={() => open()} /><Row icon={<ArrowDownIcon size={20} />} label="Pull" onClick={() => open()} /></Group></Sheet>;
}

function Project() {
  const { project, setProject, open } = useUi();
  return <Sheet title="Project"><Group>{[['web-app', '~/Developer/web-app'], ['api', '~/Developer/api'], ['No project', 'Works in a folder you choose']].map(([name, where]) => <Row key={name} icon={<FolderIcon size={20} />} label={name!} detail={where} chosen={project === name} onClick={() => { setProject(name!); open(); }} />)}</Group>
    <Group><Row icon={<PlusIcon size={20} />} label="Add project" end={more} onClick={() => open('folder')} /></Group></Sheet>;
}

function Folder() {
  const { open } = useUi();
  const [folder, pick] = useState('docs-site');
  return <Sheet tall title="Add project" foot={<Button variant="primary" className={big} onClick={() => open('trust')}>Add {folder}</Button>}>
    <TextField label="Name" defaultValue={folder} key={folder} />
    <Group label="On Mac mini, in ~/Developer">{['api', 'docs-site', 'extensions', 'playground', 'web-app'].map((name) => <Row key={name} icon={<FolderIcon size={20} />} label={name} chosen={folder === name} onClick={() => pick(name)} />)}</Group></Sheet>;
}

function Trust() {
  const { open } = useUi();
  return <Sheet title="Trust this folder?" foot={<><Button variant="primary" className={big} onClick={() => open()}>Trust folder</Button><Button variant="secondary" className={big} onClick={() => open()}>Cancel</Button></>}>
    <p className="px-1 text-ui text-muted">Agents that start in <span className="text-ink">docs-site</span> can run what this folder sets up on your Mac.</p>
    <Group label="Claude Code settings"><Row icon={<TerminalIcon size={20} />} label="1 command" detail="Can run after every edit, from .claude/settings.json" /><Row icon={<WrenchIcon size={20} />} label="1 tool server" detail="Can run when an agent starts, from .mcp.json" /></Group></Sheet>;
}

function Search() {
  const { open, go, setPhase, show } = useUi();
  const [kind, pick] = useState('All');
  const [query, type] = useState('');
  const to = (then: () => void) => () => { open(); then(); };
  const all: [string, string, ReactNode, string, () => void][] = [
    ['Threads', 'Fix login redirect', <Face key="a" mood="needs" size={20} />, 'Needs you', () => { setPhase('approval'); go('chat'); }], ['Threads', 'Release checklist', <MessageIcon key="b" size={20} />, 'web-app', () => { setPhase('done'); go('chat'); }],
    ['Files', 'session.ts', <FileTypeIcon key="c" path="session.ts" size={20} />, 'src/auth', () => { show('files'); go('workspace'); }], ['Projects', 'api', <FolderIcon key="d" size={20} />, '~/Developer/api', () => go('threads')],
    ['Actions', 'New thread', <ComposeIcon key="e" size={20} />, 'Action', () => { setPhase('new'); go('chat'); }], ['Actions', 'Open terminal', <TerminalIcon key="f" size={20} />, 'Action', () => { show('terminal'); go('workspace'); }], ['Extensions', 'Hello Yokai', <BlocksIcon key="g" size={20} />, 'Extension', () => open('extensions')],
  ];
  const found = all.filter(([group, name]) => (kind === 'All' || group === kind) && name.toLowerCase().includes(query.toLowerCase()));
  return <Sheet tall title="Search"><SearchField page autoFocus label="Search everything" value={query} onValueChange={type} />
    <div className="sideways -mx-4 flex gap-2 px-4">{['All', 'Threads', 'Projects', 'Files', 'Actions', 'Extensions'].map((name) => <Tap key={name} aria-pressed={kind === name} onClick={() => pick(name)} className={`h-9 shrink-0 rounded-control border-0 px-3 text-xs ${kind === name ? 'bg-ink font-semibold text-canvas' : 'bg-ink/6 text-muted'}`}>{name}</Tap>)}</div>
    {found.length ? <Group>{found.map(([, name, icon, detail, act]) => <Row key={name} icon={icon} label={name} detail={detail} onClick={to(act)} />)}</Group> : <p className="px-4 text-xs text-muted">Nothing matches. Try fewer letters.</p>}</Sheet>;
}

function Subagent() {
  return <Sheet tall title="Explorer"><div className="flex items-center gap-3"><Face mood="working" size={40} /><div><p className="text-ui font-semibold">Running</p><p className="text-xs text-muted">Started by Claude Code</p></div></div>
    <p className="ms-10 justify-self-end rounded-[1.25rem] rounded-ee-md bg-raised px-4 py-2 text-chat">Find every place that saves a session.</p><p className="text-chat">Two places so far: signing in, and refreshing an old session.</p><p className="flex items-center gap-2 text-xs text-muted"><Spinner />Searching src for save(</p></Sheet>;
}

function Delete() {
  const { open, go } = useUi();
  return <Sheet title="Delete thread?" foot={<><Button variant="danger" className={big} onClick={() => { open(); go('threads'); }}>Delete</Button><Button variant="secondary" className={big} onClick={() => open()}>Cancel</Button></>}><p className="px-1 text-ui text-muted">Fix login redirect and its replies are removed from your Mac. Changed files stay as they are.</p></Sheet>;
}

function More() {
  const { open, show, view } = useUi();
  return <Sheet title="Open a view"><Group label="From extensions"><Row icon={<BlocksIcon size={20} />} label="Hello Yokai" chosen={view === 'extension'} onClick={() => { show('extension'); open(); }} /></Group>
    <Group label="Another of"><Row icon={<FilesPanelIcon size={20} />} label="Files" onClick={() => { show('files'); open(); }} /><Row icon={<TerminalIcon size={20} />} label="Terminal" onClick={() => { show('terminal'); open(); }} /></Group>
    <Group><Row icon={<SubagentsIcon size={20} />} label="Subagents" onClick={() => { show('subagents'); open(); }} /></Group></Sheet>;
}

function Options() {
  const [wrap, setWrap] = useState(false);
  const [tree, setTree] = useState(true);
  return <Sheet title="View options"><Group label="Changes"><Row icon={<DiffIcon size={20} />} label="Wrap long lines" end={<Switch aria-label="Wrap long lines" checked={wrap} onCheckedChange={setWrap} />} /><Row icon={<FolderIcon size={20} />} label="Group by folder" end={<Switch aria-label="Group by folder" checked={tree} onCheckedChange={setTree} />} /></Group>
    <Group><Row icon={<CollapseIcon size={20} />} label="Collapse all files" onClick={() => {}} /><Row icon={<RetryIcon size={20} />} label="Refresh changes" onClick={() => {}} /></Group></Sheet>;
}

function FileMenu() {
  const { open, show } = useUi();
  return <Sheet title="session.ts"><Group><Row icon={<EyeIcon size={20} />} label="Mark as viewed" onClick={() => open()} /><Row icon={<FilesPanelIcon size={20} />} label="Open in Files" onClick={() => { show('files'); open(); }} /><Row icon={<CopyIcon size={20} />} label="Copy path" onClick={() => open()} /></Group>
    <Group><Row icon={<UndoIcon size={20} />} tone="text-danger" label="Discard changes" onClick={() => open()} /></Group></Sheet>;
}

function Mac() {
  return <Sheet title="Mac mini"><div className="grid justify-items-center gap-3 py-2 text-center"><Face size={64} /><p className="text-ui text-muted">Your agents run on this Mac. This iPhone shows them and answers for you.</p></div>
    <Group><Row icon={<LaptopIcon size={20} />} label="Address" end="192.168.1.20" /><Row icon={<ClockIcon size={20} />} label="Paired" end="Today" /><Row icon={<EyeIcon size={20} />} label="Keep the Mac awake" end={<Switch aria-label="Keep the Mac awake" checked onCheckedChange={() => {}} />} /></Group></Sheet>;
}

const sheets: Record<SheetName, () => ReactNode> = { model: Model, access: AccessSheet, add: Add, thread: Thread, summary: Summary, commit: Commit, branch: Branch, project: Project, folder: Folder, trust: Trust, search: Search,
  settings: Settings, extensions: Extensions, subagent: Subagent, delete: Delete, more: More, options: Options, mac: Mac, fileMenu: FileMenu };
export const tallSheets: SheetName[] = ['settings', 'extensions', 'search', 'folder', 'subagent'];
export function Sheets() {
  const { sheet } = useUi();
  if (!sheet) return null;
  const Shown = sheets[sheet];
  return <Shown key={sheet} />;
}
