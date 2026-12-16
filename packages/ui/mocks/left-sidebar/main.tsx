import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BaseButton, BlocksIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ComposeIcon, FolderAddIcon, FolderIcon, HouseIcon,
  PanelLeftCloseIcon, PlusIcon, SearchIcon, SegmentedControl, SegmentedControlItem, SettingsIcon, Tooltip, WrenchIcon, CircleDashedIcon,
} from '../../src';
import './style.css';

type Status = 'needs' | 'running' | 'failed';
type Thread = { id: string; title: string; status?: Status; age: string; agent: string };
type Project = { name: string; threads: Thread[] };

const projects: Project[] = [
  { name: 'yokai', threads: [
    { id: '1', title: 'Redesign the left sidebar', status: 'running', age: 'now', agent: 'Claude Code' },
    { id: '2', title: 'Show approvals as readable requests', status: 'needs', age: '4m', agent: 'Codex' },
    { id: '3', title: 'Add Cursor over ACP', age: '2h', agent: 'Cursor' },
    { id: '4', title: 'Activity labels with grouped summaries', age: '1d', agent: 'Claude Code' },
  ] },
  { name: 'ui-sdk', threads: [
    { id: '5', title: 'Fix resizable handle focus ring', status: 'failed', age: '35m', agent: 'Grok Build' },
    { id: '6', title: 'Tree keyboard navigation', age: '3d', agent: 'Codex' },
  ] },
  { name: 'website', threads: [{ id: '7', title: 'Draft the launch page', status: 'needs', age: '1h', agent: 'Claude Code' }] },
];
const loose: Thread[] = [
  { id: '8', title: 'Compare local models for titles', age: '5h', agent: 'Ollama' },
  { id: '9', title: 'Explain ACP session resume', age: '6d', agent: 'Codex' },
];
const all = [...projects.flatMap((project) => project.threads.map((thread) => ({ ...thread, project: project.name }))), ...loose.map((thread) => ({ ...thread, project: 'No project' }))];

const statuses = {
  needs: { glyph: '▲', label: 'Needs you', color: 'text-caution' },
  running: { glyph: '◌', label: 'Running', color: 'text-info' },
  failed: { glyph: '✕', label: 'Failed', color: 'text-danger' },
};
const rank: Status[] = ['needs', 'failed', 'running'];

function Mark({ status }: { status?: Status }) {
  if (!status) return null;
  const { glyph, label, color } = statuses[status];
  return <span className={`text-xs ${color}`} role="img" aria-label={label} title={label}>{status === 'running' ? <CircleDashedIcon size={13} /> : glyph}</span>;
}
const Words = ({ status }: { status?: Status }) => status
  ? <span className={`shrink-0 text-caption ${statuses[status].color}`}>{statuses[status].glyph} {statuses[status].label}</span> : null;

function YokaiMark() {
  return <svg aria-hidden="true" width={20} height={20} viewBox="0 0 24 24" fill="currentColor" className="shrink-0"><path fillRule="evenodd" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2ZM9 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6ZM15 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6Z" /></svg>;
}

function Icon({ label, shortcut, current, className = '', children, onClick }: { label: string; shortcut?: string; current?: boolean; className?: string; children: ReactNode; onClick?: () => void }) {
  return <Tooltip text={label} shortcut={shortcut} side="bottom"><BaseButton type="button" className={`icon ${className}`} aria-label={label} aria-current={current ? 'page' : undefined} onClick={onClick}>{children}</BaseButton></Tooltip>;
}
function Row({ lead, children, current, onClick, className = '' }: { lead?: ReactNode; children: ReactNode; current?: boolean; onClick?: () => void; className?: string }) {
  return <BaseButton type="button" className={`row ${className}`} aria-current={current ? 'page' : undefined} onClick={onClick}>
    {lead !== undefined && <span className="lead">{lead}</span>}{children}
  </BaseButton>;
}
const Lights = () => <span className="lights" aria-hidden="true"><i /><i /><i /></span>;
const History = () => <><Icon label="Back" shortcut="⌘["><ChevronLeftIcon size={16} /></Icon><Icon label="Forward" shortcut="⌘]"><ChevronRightIcon size={16} /></Icon></>;
const Collapse = () => <Icon label="Collapse left sidebar" shortcut="⌘B"><PanelLeftCloseIcon size={16} /></Icon>;

type SideProps = { current: string; pick: (id: string) => void };
function useClosed() {
  const [closed, setClosed] = useState<string[]>(['website']);
  return [closed, (name: string) => setClosed((list) => list.includes(name) ? list.filter((item) => item !== name) : [...list, name])] as const;
}
const rollup = (threads: Thread[]) => rank.find((status) => threads.some((thread) => thread.status === status));

function Today({ current, pick }: SideProps) {
  const [closed, toggle] = useClosed();
  return <div className="side w-[17rem]">
    <div className="bar"><Lights /><Collapse /><span className="flex items-center gap-1.5 font-bold"><YokaiMark />yokai</span><span className="flex-1" /><History /></div>
    <div className="flex min-h-0 flex-1">
      <div className="flex w-12 shrink-0 flex-col items-center gap-1.5 py-2" style={{ borderInlineEnd: '1px solid var(--color-line)' }}>
        <Icon label="Home" current><HouseIcon size={16} /></Icon><Icon label="Extensions"><BlocksIcon size={16} /></Icon><Icon label="Tools"><WrenchIcon size={16} /></Icon>
        <span className="flex-1" /><Icon label="Settings"><SettingsIcon size={16} /></Icon>
      </div>
      <div className="scroll inset-rows px-2 py-3">
        <Row lead={<ComposeIcon size={16} />}><span className="grow-title text-ink">New thread</span><span className="meta">⌘N</span></Row>
        <Row lead={<SearchIcon size={16} />}><span className="grow-title text-ink">Search</span><span className="meta">⌘K</span></Row>
        <div className="label px-2 pt-3">Projects<FolderAddIcon size={15} /></div>
        {projects.map((project) => <div key={project.name}>
          <Row lead={<FolderIcon size={16} />} onClick={() => toggle(project.name)}><span className="grow-title text-ink">{project.name}</span></Row>
          {!closed.includes(project.name) && project.threads.map((thread) => <Row key={thread.id} className="ps-8.5!" current={current === thread.id} onClick={() => pick(thread.id)}>
            <span className="grow-title">{thread.title}</span><Words status={thread.status} /></Row>)}
        </div>)}
        <div className="label px-2 pt-3">Threads</div>
        {loose.map((thread) => <Row key={thread.id} current={current === thread.id} onClick={() => pick(thread.id)}><span className="grow-title">{thread.title}</span></Row>)}
      </div>
    </div>
  </div>;
}

/* A: one column. The rail becomes a footer, status moves to a leading gutter. */
function OneColumn({ current, pick }: SideProps) {
  const [closed, toggle] = useClosed();
  const thread = (item: Thread) => <Row key={item.id} current={current === item.id} onClick={() => pick(item.id)} lead={<Mark status={item.status} />}>
    <span className={`grow-title ${item.status ? 'text-ink' : ''}`}>{item.title}</span><span className="meta">{item.age}</span></Row>;
  return <div className="side w-64">
    <div className="bar"><Lights /><Collapse /><span className="flex-1" /><History /></div>
    <div className="py-1">
      <Row lead={<ComposeIcon size={16} />}><span className="grow-title text-ink">New thread</span><span className="meta">⌘N</span></Row>
      <Row lead={<SearchIcon size={16} />}><span className="grow-title text-ink">Search</span><span className="meta">⌘K</span></Row>
    </div>
    <div className="scroll">
      <div className="group">
        <div className="label">Projects<Icon label="New project"><FolderAddIcon size={15} /></Icon></div>
        {projects.map((project) => {
          const shut = closed.includes(project.name);
          return <div key={project.name}>
            <div className="project relative flex">
              <Row lead={shut ? <ChevronRightIcon size={13} /> : <ChevronDownIcon size={13} />} onClick={() => toggle(project.name)}>
                <span className="grow-title font-semibold text-ink">{project.name}</span>
                {shut && <Mark status={rollup(project.threads)} />}
              </Row>
              <Icon label={`New thread in ${project.name}`} className="hover-action absolute end-1 top-0 bg-raised"><PlusIcon size={14} /></Icon>
            </div>
            {!shut && project.threads.map(thread)}
          </div>;
        })}
      </div>
      <div className="group"><div className="label">Threads</div>{loose.map(thread)}</div>
    </div>
    <nav aria-label="App sections" className="bar rule-t">
      <Icon label="Home" current><HouseIcon size={16} /></Icon><Icon label="Extensions"><BlocksIcon size={16} /></Icon><Icon label="Tools"><WrenchIcon size={16} /></Icon>
      <span className="flex-1" /><Icon label="Settings" shortcut="⌘,"><SettingsIcon size={16} /></Icon>
    </nav>
  </div>;
}

/* B: what needs you comes first; the project is metadata on the row. */
function Attention({ current, pick }: SideProps) {
  const [by, setBy] = useState('status');
  const groups = by === 'status'
    ? [
      { name: 'Needs you', items: all.filter((t) => t.status === 'needs' || t.status === 'failed'), tall: true },
      { name: 'Running', items: all.filter((t) => t.status === 'running'), tall: true },
      { name: 'Recent', items: all.filter((t) => !t.status), tall: false },
    ]
    : [...projects.map((p) => p.name), 'No project'].map((name) => ({ name, items: all.filter((t) => t.project === name), tall: false }));
  return <div className="side w-[17rem]">
    <div className="bar"><Lights /><Collapse /><span className="flex-1" /><History /><Icon label="New thread" shortcut="⌘N"><ComposeIcon size={16} /></Icon></div>
    <div className="py-1">
      <Row lead={<SearchIcon size={16} />}><span className="grow-title">Search</span><span className="meta">⌘K</span></Row>
      <Row lead={<BlocksIcon size={16} />}><span className="grow-title">Extensions</span></Row>
      <Row lead={<WrenchIcon size={16} />}><span className="grow-title">Tools</span></Row>
    </div>
    <div className="rule-t flex shrink-0 items-center justify-between py-1.5 ps-3 pe-2">
      <span className="text-caption font-semibold text-subtle">Threads</span>
      <SegmentedControl aria-label="Group threads" value={by} onValueChange={(value) => setBy(String(value))}>
        <SegmentedControlItem value="status">Status</SegmentedControlItem><SegmentedControlItem value="project">Project</SegmentedControlItem>
      </SegmentedControl>
    </div>
    <div className="scroll">
      {groups.filter((group) => group.items.length).map((group) => <div className="group" key={group.name}>
        <div className="label">{group.name}<span className="pe-2 font-normal">{group.items.length}</span></div>
        {group.items.map((item) => group.tall
          ? <Row key={item.id} className="h-auto! items-start py-1.5" current={current === item.id} onClick={() => pick(item.id)} lead={<Mark status={item.status} />}>
            <span className="min-w-0 flex-1"><span className="block truncate text-ink">{item.title}</span><span className="block truncate text-caption text-subtle">{item.project} · {item.agent}</span></span>
            <span className="meta">{item.age}</span></Row>
          : <Row key={item.id} current={current === item.id} onClick={() => pick(item.id)} lead={<Mark status={item.status} />}>
            <span className="grow-title">{item.title}</span><span className="meta max-w-18 truncate">{by === 'status' ? item.project : item.age}</span></Row>)}
      </div>)}
    </div>
    <div className="rule-t shrink-0 py-1"><Row lead={<SettingsIcon size={16} />}><span className="grow-title">Settings</span><span className="meta">⌘,</span></Row></div>
  </div>;
}

/* C: keep the rail, tighten the column: one title bar, projects as headings, rows edge to edge. */
function SlimRail({ current, pick }: SideProps) {
  const [closed, toggle] = useClosed();
  const thread = (item: Thread) => <Row key={item.id} current={current === item.id} onClick={() => pick(item.id)}>
    <span className={`grow-title ${item.status ? 'text-ink' : ''}`}>{item.title}</span><Mark status={item.status} /></Row>;
  return <div className="side w-[17rem]">
    <div className="flex min-h-0 flex-1">
      <nav aria-label="App sections" className="flex w-11 shrink-0 flex-col items-center gap-1 bg-canvas pb-2" style={{ borderInlineEnd: '1px solid var(--color-line)' }}>
        <span className="grid h-toolbar shrink-0 place-items-center" aria-label="Yokai" role="img"><YokaiMark /></span>
        <Icon label="Home" current><HouseIcon size={16} /></Icon><Icon label="Extensions"><BlocksIcon size={16} /></Icon><Icon label="Tools"><WrenchIcon size={16} /></Icon>
        <span className="flex-1" /><Icon label="Settings" shortcut="⌘,"><SettingsIcon size={16} /></Icon>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="bar"><span className="grow-title ps-1 font-semibold">Home</span><Icon label="Search" shortcut="⌘K"><SearchIcon size={16} /></Icon><Icon label="New thread" shortcut="⌘N"><ComposeIcon size={16} /></Icon><Collapse /></div>
        <div className="scroll">
          {projects.map((project) => {
            const shut = closed.includes(project.name);
            return <div className="rule-b py-1" key={project.name}>
              <div className="project label">
                <BaseButton type="button" className="ui-focus-inside flex min-w-0 flex-1 items-center justify-start gap-1 border-0 bg-transparent p-0 text-caption font-semibold text-subtle hover:text-ink" aria-expanded={!shut} onClick={() => toggle(project.name)}>
                  <span className="truncate">{project.name}</span>{shut ? <ChevronRightIcon size={12} /> : <ChevronDownIcon size={12} />}
                </BaseButton>
                {shut && <Mark status={rollup(project.threads)} />}
                <Icon label={`New thread in ${project.name}`} className="hover-action"><PlusIcon size={14} /></Icon>
              </div>
              {!shut && project.threads.map(thread)}
            </div>;
          })}
          <div className="py-1"><div className="label">No project</div>{loose.map(thread)}</div>
        </div>
        <div className="rule-t shrink-0 py-1"><Row lead={<FolderAddIcon size={16} />}><span className="grow-title">New project</span></Row></div>
      </div>
    </div>
  </div>;
}

const options = {
  today: { name: 'Today', Side: Today, note: 'Rail plus column. Status words cut titles short, and a closed project hides what needs you.' },
  a: { name: 'A · One column', Side: OneColumn, note: 'Rail moves to a footer, freeing width. Status sits in a leading gutter; closed projects roll it up.' },
  b: { name: 'B · Attention first', Side: Attention, note: 'Threads that need you come first, whatever project they are in. Switch to group by project.' },
  c: { name: 'C · Slim rail', Side: SlimRail, note: 'Smallest change. Keeps the rail, folds the header into the column, projects become headings.' },
};
type Key = keyof typeof options;

function Mock() {
  const [view, setView] = useState('all');
  const [current, pick] = useState('1');
  const thread = all.find((item) => item.id === current)!;
  return <div className="flex h-dvh flex-col">
    <header className="rule-b flex shrink-0 flex-wrap items-center gap-3 bg-canvas px-3 py-2">
      <strong>Left sidebar</strong>
      <SegmentedControl aria-label="View" value={view} onValueChange={(value) => setView(String(value))}>
        <SegmentedControlItem value="all">Compare</SegmentedControlItem>
        {Object.entries(options).map(([key, option]) => <SegmentedControlItem key={key} value={key}>{option.name}</SegmentedControlItem>)}
      </SegmentedControl>
      {view !== 'all' && <span className="text-xs text-muted">{options[view as Key].note}</span>}
    </header>
    {view === 'all'
      ? <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto p-4">
        {Object.entries(options).map(([key, { name, Side, note }]) => <section key={key} className="flex w-[17rem] shrink-0 flex-col gap-2">
          <div className="h-16"><h2 className="m-0 text-ui font-semibold">{name}</h2><p className="m-0 text-caption text-muted">{note}</p></div>
          <div className="min-h-0 flex-1 overflow-hidden" style={{ border: '1px solid var(--color-line)' }}><Side current={current} pick={pick} /></div>
        </section>)}
      </div>
      : (() => {
        const { Side } = options[view as Key];
        return <div className="flex min-h-0 flex-1">
          <div className="flex" style={{ borderInlineEnd: '1px solid var(--color-line)' }}><Side current={current} pick={pick} /></div>
          <main className="flex min-w-0 flex-1 flex-col bg-canvas">
            <div className="bar px-4"><span className="truncate text-subtle">{thread.project}</span><ChevronRightIcon size={13} className="shrink-0 text-subtle" /><span className="truncate font-semibold">{thread.title}</span></div>
            <div className="grid flex-1 place-items-center text-xs text-subtle">Thread workspace (unchanged)</div>
          </main>
        </div>;
      })()}
  </div>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
