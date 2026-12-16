import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, BaseButton, BlocksIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CircleDashedIcon, ComposeIcon, HouseIcon,
  HoverCard, HoverCardContent, HoverCardTrigger, PanelLeftCloseIcon, PanelLeftOpenIcon, SearchIcon, SegmentedControl, SegmentedControlItem,
  SettingsIcon, Tooltip, WrenchIcon,
} from '../../src';
import './style.css';

type Status = 'needs' | 'failed' | 'running';
type Thread = { id: string; title: string; project: string; status?: Status };
const threads: Thread[] = [
  { id: '1', project: 'yokai', title: 'Redesign the left sidebar', status: 'running' },
  { id: '2', project: 'yokai', title: 'Show approvals as readable requests', status: 'needs' },
  { id: '3', project: 'yokai', title: 'Add Cursor over ACP' },
  { id: '4', project: 'ui-sdk', title: 'Fix resizable handle focus ring', status: 'failed' },
  { id: '5', project: 'ui-sdk', title: 'Tree keyboard navigation' },
  { id: '6', project: 'website', title: 'Draft the launch page', status: 'needs' },
];
const projects = ['yokai', 'ui-sdk', 'website'];
const statuses = {
  needs: { label: 'Needs you', color: 'text-caution', mark: '▲' as ReactNode },
  failed: { label: 'Failed', color: 'text-danger', mark: '✕' as ReactNode },
  running: { label: 'Running', color: 'text-info', mark: <CircleDashedIcon size={12} /> as ReactNode },
};
const waiting = threads.filter((thread) => thread.status === 'needs' || thread.status === 'failed');
const running = threads.filter((thread) => thread.status === 'running');
const top = (list: Thread[]) => (['needs', 'failed', 'running'] as const).find((status) => list.some((thread) => thread.status === status));

function Mark({ status }: { status?: Status }) {
  if (!status) return null;
  const { mark, color, label } = statuses[status];
  return <span role="img" aria-label={label} className={`grid place-items-center ${color}`}>{mark}</span>;
}
function YokaiMark() {
  return <svg aria-hidden="true" width={20} height={20} viewBox="0 0 24 24" fill="currentColor" className="shrink-0"><path fillRule="evenodd" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2ZM9 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6ZM15 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6Z" /></svg>;
}
function Icon({ label, shortcut, current, side = 'bottom', children, onClick }: { label: string; shortcut?: string; current?: boolean; side?: 'bottom' | 'right'; children: ReactNode; onClick?: () => void }) {
  return <Tooltip text={label} shortcut={shortcut} side={side}><BaseButton type="button" className="icon" aria-label={label} aria-current={current ? 'page' : undefined} onClick={onClick}>{children}</BaseButton></Tooltip>;
}
const Lights = () => <span className="lights" aria-hidden="true"><i /><i /><i /></span>;

type Shared = { current: Thread; pick: (id: string) => void; open: () => void };
function Crumbs({ current }: { current: Thread }) {
  return <span className="flex min-w-0 items-center gap-1.5"><span className="shrink-0 text-subtle">{current.project}</span><ChevronRightIcon size={13} className="shrink-0 text-subtle" /><span className="truncate font-semibold">{current.title}</span></span>;
}
const Body = ({ children }: { children?: ReactNode }) => <div className="grid min-h-0 flex-1 place-items-center p-4 text-center text-xs text-subtle">{children ?? 'Thread workspace'}</div>;

function ThreadList({ list, current, pick, meta = true }: { list: Thread[]; current: Thread; pick: (id: string) => void; meta?: boolean }) {
  return <>{list.map((thread) => <BaseButton key={thread.id} type="button" className="row" aria-current={thread.id === current.id ? 'page' : undefined} onClick={() => pick(thread.id)}>
    <span className="lead text-xs"><Mark status={thread.status} /></span><span className="grow-title">{thread.title}</span>{meta && <span className="meta">{thread.project}</span>}
  </BaseButton>)}</>;
}
const sections = [['Home', HouseIcon], ['Extensions', BlocksIcon], ['Tools', WrenchIcon]] as const;

/** The open column, used when expanded and as the floating peek. */
function Column({ current, pick, toggle }: { current: Thread; pick: (id: string) => void; toggle?: () => void }) {
  return <div className="side w-60">
    {toggle && <div className="bar"><Lights /><Icon label="Collapse left sidebar" shortcut="⌘B" onClick={toggle}><PanelLeftCloseIcon size={16} /></Icon></div>}
    <div className="py-1">
      <BaseButton type="button" className="row"><span className="lead"><ComposeIcon size={16} /></span><span className="grow-title text-ink">New thread</span><span className="meta">⌘N</span></BaseButton>
      <BaseButton type="button" className="row"><span className="lead"><SearchIcon size={16} /></span><span className="grow-title text-ink">Search</span><span className="meta">⌘K</span></BaseButton>
    </div>
    <div className="scroll">
      <div className="group"><div className="label">Needs you</div><ThreadList list={waiting} current={current} pick={pick} /></div>
      {projects.map((name) => <div className="group" key={name}><div className="label">{name}</div><ThreadList list={threads.filter((t) => t.project === name && !waiting.includes(t))} current={current} pick={pick} meta={false} /></div>)}
    </div>
    <div className="bar rule-t">{sections.map(([name, Glyph], index) => <Icon key={name} label={name} current={index === 0}><Glyph size={16} /></Icon>)}<span className="flex-1" /><Icon label="Settings"><SettingsIcon size={16} /></Icon></div>
  </div>;
}

/* 1: nothing left behind. Controls join the header; pointing at the toggle floats the column over the page. */
function Peek({ current, pick, open }: Shared) {
  const [peek, setPeek] = useState(false);
  return <div className="window" onKeyDown={(event) => { if (event.key === 'Escape') setPeek(false); }}>
    <div className="bar"><Lights />
      <span className="relative" onPointerEnter={() => setPeek(true)}><Icon label="Expand left sidebar" shortcut="⌘B" onClick={open}><PanelLeftOpenIcon size={16} /></Icon>
        {waiting.length > 0 && <span aria-hidden="true" className="badge text-caution font-bold">{waiting.length}</span>}</span>
      <Icon label="New thread" shortcut="⌘N"><ComposeIcon size={16} /></Icon><span className="ms-2 min-w-0"><Crumbs current={current} /></span></div>
    <Body>Point at the sidebar button, or at the left edge, to peek.</Body>
    <div aria-hidden="true" className="absolute bottom-0 start-0 top-11 w-2" onPointerEnter={() => setPeek(true)} />
    {peek && <div className="peek" onPointerLeave={() => setPeek(false)}><Column current={current} pick={(id) => { pick(id); setPeek(false); }} /></div>}
  </div>;
}

/* 2: one title bar across the window, so the rail below no longer fights the window controls. */
function Rail({ current, pick, open }: Shared) {
  return <div className="window">
    <div className="bar"><Lights /><Icon label="Expand left sidebar" shortcut="⌘B" onClick={open}><PanelLeftOpenIcon size={16} /></Icon>
      <span className="me-3 flex items-center gap-1.5 font-bold"><YokaiMark />yokai</span><Crumbs current={current} /></div>
    <div className="flex min-h-0 flex-1">
      <nav aria-label="Sidebar, collapsed" className="flex w-12 shrink-0 flex-col items-center gap-1.5 bg-sidebar py-2" style={{ borderInlineEnd: '1px solid var(--color-line)' }}>
        <Icon side="right" label="New thread" shortcut="⌘N"><ComposeIcon size={16} /></Icon><Icon side="right" label="Search" shortcut="⌘K"><SearchIcon size={16} /></Icon>
        <span className="rule-t my-1 w-6" />
        {sections.map(([name, Glyph], index) => <Icon side="right" key={name} label={name} current={index === 0}><Glyph size={16} /></Icon>)}
        {waiting.length > 0 && <><span className="rule-t my-1 w-6" />{waiting.map((thread) => <Tooltip key={thread.id} side="right" text={`${thread.title} · ${statuses[thread.status!].label}`}>
          <BaseButton type="button" className="icon" aria-label={thread.title} aria-current={thread.id === current.id ? 'page' : undefined} onClick={() => pick(thread.id)}><Mark status={thread.status} /></BaseButton></Tooltip>)}</>}
        <span className="flex-1" /><Icon side="right" label="Settings"><SettingsIcon size={16} /></Icon>
      </nav>
      <Body />
    </div>
  </div>;
}

/* 3: the rail holds projects. Point at one to see its threads without opening the sidebar. */
function ProjectRail({ current, pick, open }: Shared) {
  return <div className="window">
    <div className="bar"><Lights /><Icon label="Expand left sidebar" shortcut="⌘B" onClick={open}><PanelLeftOpenIcon size={16} /></Icon><span className="ms-2 min-w-0"><Crumbs current={current} /></span></div>
    <div className="flex min-h-0 flex-1">
      <nav aria-label="Projects, collapsed" className="flex w-14 shrink-0 flex-col items-center gap-2 bg-sidebar py-2" style={{ borderInlineEnd: '1px solid var(--color-line)' }}>
        <Icon side="right" label="New thread" shortcut="⌘N"><ComposeIcon size={16} /></Icon>
        <span className="rule-t w-6" />
        {projects.map((name) => {
          const list = threads.filter((thread) => thread.project === name);
          const status = top(list);
          return <HoverCard key={name} delay={120} closeDelay={160}>
            <HoverCardTrigger render={<BaseButton type="button" className="tile" aria-label={status ? `${name}, ${statuses[status].label}` : name} aria-current={current.project === name ? 'page' : undefined} onClick={() => pick(list[0]!.id)}>
              {name.slice(0, 2)}{status && <span className="badge"><Mark status={status} /></span>}
            </BaseButton>} />
            <HoverCardContent><div className="py-1"><div className="label">{name}</div><ThreadList list={list} current={current} pick={pick} meta={false} /></div></HoverCardContent>
          </HoverCard>;
        })}
        <span className="flex-1" />
        <ActionMenu label="Sections" side="top" align="start" trigger={<BlocksIcon size={16} />} onAction={() => {}} items={[
          { value: 'ext', label: 'Extensions', icon: <BlocksIcon size={15} /> }, { value: 'tools', label: 'Tools', icon: <WrenchIcon size={15} /> },
          { value: 'settings', label: 'Settings', icon: <SettingsIcon size={15} />, separated: true }]} />
      </nav>
      <Body />
    </div>
  </div>;
}

/* 4: no rail. One status button in the header opens what needs you and what is running. */
function StatusButton({ current, pick, open }: Shared) {
  const active = [...waiting, ...running];
  return <div className="window">
    <div className="bar"><Lights /><Icon label="Expand left sidebar" shortcut="⌘B" onClick={open}><PanelLeftOpenIcon size={16} /></Icon>
      <Icon label="Back" shortcut="⌘["><ChevronLeftIcon size={16} /></Icon><Icon label="Forward" shortcut="⌘]"><ChevronRightIcon size={16} /></Icon>
      <span className="ms-2 min-w-0"><Crumbs current={current} /></span><span className="flex-1" />
      <ActionMenu label={`${waiting.length} need you, ${running.length} running`} onAction={pick}
        trigger={<span className="flex items-center gap-2 text-xs"><span className="text-caution">▲ {waiting.length}</span><span className="flex items-center gap-1 text-info"><CircleDashedIcon size={12} />{running.length}</span><ChevronDownIcon size={12} /></span>}
        items={active.map((thread, index) => ({ value: thread.id, label: thread.title, detail: `${thread.project} · ${statuses[thread.status!].label}`, icon: <Mark status={thread.status} />, separated: index === waiting.length }))} />
      <Icon label="New thread" shortcut="⌘N"><ComposeIcon size={16} /></Icon></div>
    <Body>Press the status button to jump to a thread that needs you.</Body>
  </div>;
}

const options = {
  peek: { name: '1 · Hidden with peek', View: Peek, note: 'Full width for the thread. The whole column is one hover away.' },
  rail: { name: '2 · Rail under title bar', View: Rail, note: 'Icons stay, plus one button per thread that needs you.' },
  projects: { name: '3 · Project rail', View: ProjectRail, note: 'Projects as tiles with status. Hover one to see its threads.' },
  status: { name: '4 · Status button', View: StatusButton, note: 'No rail. A header button counts and lists active threads.' },
};
type Key = keyof typeof options;

function Window({ id }: { id: Key }) {
  const [currentId, pick] = useState('1');
  const [expanded, setExpanded] = useState(false);
  const current = threads.find((thread) => thread.id === currentId)!;
  const { View } = options[id];
  if (!expanded) return <View current={current} pick={pick} open={() => setExpanded(true)} />;
  return <div className="window flex-row!"><div className="flex min-h-0" style={{ borderInlineEnd: '1px solid var(--color-line)' }}><Column current={current} pick={pick} toggle={() => setExpanded(false)} /></div>
    <div className="flex min-w-0 flex-1 flex-col"><div className="bar px-4"><Crumbs current={current} /></div><Body /></div></div>;
}

function Page() {
  const [view, setView] = useState('all');
  return <div className="flex h-dvh flex-col">
    <header className="rule-b flex shrink-0 flex-wrap items-center gap-3 bg-inset px-3 py-2"><strong>Collapsed sidebar</strong>
      <SegmentedControl aria-label="Variation" value={view} onValueChange={(value) => setView(String(value))}>
        <SegmentedControlItem value="all">Compare</SegmentedControlItem>
        {Object.entries(options).map(([id, option]) => <SegmentedControlItem key={id} value={id}>{option.name}</SegmentedControlItem>)}
      </SegmentedControl></header>
    <div className={`grid min-h-0 flex-1 gap-3 p-3 ${view === 'all' ? 'grid-cols-2 auto-rows-[26rem] overflow-y-auto' : ''}`}>
      {(view === 'all' ? Object.keys(options) as Key[] : [view as Key]).map((id) => <section key={id} className="flex min-h-0 min-w-0 flex-col gap-1.5">
        <h2 className="m-0 text-ui font-semibold">{options[id].name} <span className="text-caption font-normal text-muted">{options[id].note}</span></h2>
        <div className="flex min-h-0 flex-1" style={{ border: '1px solid var(--color-edge)' }}><Window id={id} /></div>
      </section>)}
    </div>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Page />);
