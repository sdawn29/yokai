import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowDownIcon, ArrowUpIcon, BaseButton, BlocksIcon, Button, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CircleDashedIcon,
  ComposeIcon, CopyIcon, EllipsisIcon, FileTextIcon, FolderAddIcon, FolderIcon, HouseIcon, HoverCard, HoverCardContent, HoverCardTrigger,
  Modal, PanelLeftCloseIcon, PanelLeftOpenIcon, PencilIcon, PlusIcon, SearchField, SearchIcon, SegmentedControl, SegmentedControlItem,
  SettingsIcon, SlidersIcon, TerminalIcon, Tooltip, TrashIcon, WrenchIcon, XIcon, BranchIcon,
} from '../../src';
import './style.css';

type Status = 'needs' | 'running' | 'failed' | 'unread';
type Thread = { id: string; title: string; project?: string; status?: Status; age: string; agent: string; detail?: string; pinned?: boolean; archived?: boolean };

const statuses = {
  needs: { label: 'Needs you', color: 'text-caution', mark: '▲' as ReactNode },
  failed: { label: 'Failed', color: 'text-danger', mark: '✕' as ReactNode },
  running: { label: 'Running', color: 'text-info', mark: <CircleDashedIcon size={13} /> as ReactNode },
  unread: { label: 'Finished, not read', color: 'text-ink', mark: '●' as ReactNode },
};
const rank: Status[] = ['needs', 'failed', 'running', 'unread'];

const sample: Thread[] = [
  { id: '1', project: 'yokai', title: 'Redesign the left sidebar', status: 'running', age: 'now', agent: 'Claude Code', detail: 'Editing main.tsx' },
  { id: '2', project: 'yokai', title: 'Show approvals as readable requests', status: 'needs', age: '4m', agent: 'Codex', detail: 'Wants to run pnpm test' },
  { id: '3', project: 'yokai', title: 'Add Cursor over ACP', age: '2h', agent: 'Cursor', pinned: true },
  { id: '4', project: 'yokai', title: 'Activity labels with grouped summaries', status: 'unread', age: '1d', agent: 'Claude Code', detail: 'Finished while you were away' },
  { id: '5', project: 'ui-sdk', title: 'Fix resizable handle focus ring', status: 'failed', age: '35m', agent: 'Grok Build', detail: 'The agent process exited' },
  { id: '6', project: 'ui-sdk', title: 'Tree keyboard navigation', age: '3d', agent: 'Codex' },
  { id: '7', project: 'website', title: 'Draft the launch page', status: 'needs', age: '1h', agent: 'Claude Code', detail: 'Asked which headline to use' },
  { id: '8', title: 'Compare local models for titles', age: '5h', agent: 'Ollama' },
  { id: '9', title: 'Explain ACP session resume', age: '6d', agent: 'Codex' },
  { id: '10', project: 'yokai', title: 'Try the old icon set', age: '9d', agent: 'Codex', archived: true },
];
const extra: Thread[] = ['Persist sidebar widths', 'Terminal tab restore', 'Usage meter colors', 'Trust folder dialog', 'Image attachments', 'Slash menu cards', 'Plan mode chip', 'Full view drag', 'Shortcut editor']
  .map((title, index) => ({ id: `x${index}`, project: 'yokai', title, age: `${index + 2}d`, agent: index % 2 ? 'Codex' : 'Claude Code' }));

type ScenarioId = 'daily' | 'triage' | 'organize' | 'busy' | 'first' | 'collapsed' | 'narrow';
const scenarios: Record<ScenarioId, { name: string; title: string; tries: string[] }> = {
  daily: { name: 'Everyday', title: 'Start and resume work', tries: ['Press New thread, or + on a project to start inside it.', 'Hover a thread to see its agent and what it is doing.', 'Use Up and Down to move between rows.', 'Switch to Extensions, Tools or Settings at the bottom.'] },
  triage: { name: 'Triage', title: 'Several agents are working at once', tries: ['Threads that wait on you gather at the top, from every project.', 'Opening a finished thread clears its unread dot.', 'Filter the list to Needs you, Running or Unread.', 'Approvals are answered in the thread, never from the sidebar.'] },
  organize: { name: 'Organize', title: 'Keep the list tidy', tries: ['Hover a thread and open ••• to pin, rename, move, fork or archive.', 'F2 renames the focused thread.', 'Archive one, then press Undo.', 'Open Archived at the end of the list to restore.', 'Delete asks first.'] },
  busy: { name: 'Big project', title: 'A project with many threads', tries: ['A project shows five threads, then Show more.', 'Collapse a project: its most urgent state stays on the header.', 'Type in Filter threads to find one by title.'] },
  first: { name: 'First run', title: 'Nothing yet', tries: ['Add a project, or start without one.', 'Groups appear only once they have something in them.'] },
  collapsed: { name: 'Collapsed', title: 'Sidebar shut', tries: ['A 48 px strip keeps the sections and New thread.', 'The count on Home says how many threads need you.', 'Press the toggle to open it again.'] },
  narrow: { name: 'Narrow window', title: 'Below the docking width', tries: ['The column lies over the conversation.', 'Choosing a thread or pressing the scrim shuts it.'] },
};

function YokaiMark() {
  return <svg aria-hidden="true" width={20} height={20} viewBox="0 0 24 24" fill="currentColor" className="shrink-0"><path fillRule="evenodd" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2ZM9 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6ZM15 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6Z" /></svg>;
}
function Mark({ status }: { status?: Status }) {
  if (!status) return null;
  const { mark, label, color } = statuses[status];
  return <span className={`grid place-items-center text-xs ${color}`} role="img" aria-label={label} title={label}>{mark}</span>;
}
function Icon({ label, shortcut, current, className = '', children, onClick }: { label: string; shortcut?: string; current?: boolean; className?: string; children: ReactNode; onClick?: () => void }) {
  return <Tooltip text={label} shortcut={shortcut} side="bottom"><BaseButton type="button" className={`icon ${className}`} aria-label={label} aria-current={current ? 'page' : undefined} onClick={onClick}>{children}</BaseButton></Tooltip>;
}
function Row({ lead, children, current, onClick }: { lead?: ReactNode; children: ReactNode; current?: boolean; onClick?: () => void }) {
  return <BaseButton type="button" data-row="" className="row" aria-current={current ? 'page' : undefined} onClick={onClick}>
    {lead !== undefined && <span className="lead">{lead}</span>}{children}
  </BaseButton>;
}
function arrows(event: KeyboardEvent<HTMLElement>) {
  if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || (event.target as HTMLElement).closest('[role="menu"], input')) return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')];
  const at = rows.indexOf(event.target as HTMLElement);
  if (at < 0) return;
  event.preventDefault();
  rows[(at + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus();
}

const sections = [
  { id: 'home', name: 'Home', Icon: HouseIcon }, { id: 'ext', name: 'Extensions', Icon: BlocksIcon },
  { id: 'tools', name: 'Tools', Icon: WrenchIcon }, { id: 'settings', name: 'Settings', Icon: SettingsIcon },
] as const;
type Section = typeof sections[number]['id'];

function Mock({ scenario }: { scenario: ScenarioId }) {
  const first = scenario === 'first';
  const [threads, setThreads] = useState<Thread[]>(first ? [] : scenario === 'busy' ? [...sample, ...extra] : sample);
  const [projects, setProjects] = useState(first ? [] : ['yokai', 'ui-sdk', 'website']);
  const [current, setCurrent] = useState(first ? 'new' : scenario === 'triage' ? '2' : '1');
  const [newIn, setNewIn] = useState<string>();
  const [section, setSection] = useState<Section>('home');
  const [open, setOpen] = useState(scenario !== 'collapsed');
  const [closed, setClosed] = useState<string[]>(['website']);
  const [more, setMore] = useState<string[]>([]);
  const [filter, setFilter] = useState<'all' | 'needs' | 'running' | 'unread'>('all');
  const [query, setQuery] = useState('');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [renaming, setRenaming] = useState<string>();
  const [undo, setUndo] = useState<Thread>();
  const [deleting, setDeleting] = useState<Thread>();
  const [sub, setSub] = useState('');

  const narrow = scenario === 'narrow';
  const live = threads.filter((thread) => !thread.archived);
  const waiting = live.filter((thread) => thread.status === 'needs' || thread.status === 'failed');
  const archived = threads.filter((thread) => thread.archived);
  const selected = threads.find((thread) => thread.id === current);
  const change = (id: string, patch: Partial<Thread>) => setThreads((list) => list.map((item) => item.id === id ? { ...item, ...patch } : item));
  const pick = (thread: Thread) => { setCurrent(thread.id); if (thread.status === 'unread') change(thread.id, { status: undefined }); if (narrow) setOpen(false); };
  const start = (project?: string) => { setSection('home'); setCurrent('new'); setNewIn(project); if (narrow) setOpen(false); };
  const addProject = () => setProjects((list) => list.includes('new-project') ? list : [...list, 'new-project']);

  const act = (thread: Thread, value: string) => {
    if (value === 'pin') change(thread.id, { pinned: !thread.pinned });
    else if (value === 'rename') setRenaming(thread.id);
    else if (value === 'unread') change(thread.id, { status: 'unread' });
    else if (value === 'fork') setThreads((list) => [{ ...thread, id: `${thread.id}f${list.length}`, title: `Fork · ${thread.title}`, age: 'now', status: undefined, pinned: false }, ...list]);
    else if (value === 'archive') { change(thread.id, { archived: true }); setUndo(thread); }
    else if (value === 'delete') setDeleting(thread);
  };

  function threadRow(thread: Thread, where?: boolean) {
    if (renaming === thread.id) return <form key={thread.id} className="px-2 py-0.5" onSubmit={(event) => {
      event.preventDefault();
      const title = String(new FormData(event.currentTarget).get('title')).trim();
      if (title) change(thread.id, { title });
      setRenaming(undefined);
    }}><SearchField autoFocus type="text" name="title" label="Thread title" defaultValue={thread.title} onBlur={(event) => event.currentTarget.form?.requestSubmit()}
      onKeyDown={(event) => { if (event.key === 'Escape') setRenaming(undefined); }} /></form>;
    const busy = thread.status === 'running' || thread.status === 'needs';
    return <div className="item" key={thread.id} onKeyDown={(event) => { if (event.key === 'F2') setRenaming(thread.id); }}>
      <HoverCard delay={500} closeDelay={120}>
        <HoverCardTrigger render={<BaseButton type="button" data-row="" className="row" aria-current={section === 'home' && current === thread.id ? 'page' : undefined} onClick={() => pick(thread)}>
          <span className="lead"><Mark status={thread.status} /></span>
          <span className={`grow-title ${thread.status ? 'text-ink' : ''} ${thread.status === 'unread' ? 'font-semibold' : ''}`}>{thread.title}</span>
          <span className="meta item-end max-w-20 truncate">{where ? thread.project ?? 'No project' : thread.age}</span>
        </BaseButton>} />
        <HoverCardContent>
          <div className="px-3 py-2 text-xs">
            <p className="m-0 font-semibold wrap-anywhere">{thread.title}</p>
            <p className="m-0 mt-1 text-muted">{thread.agent} · {thread.age === 'now' ? 'active now' : `${thread.age} ago`}</p>
            <p className="m-0 flex items-center gap-1 text-muted"><BranchIcon size={12} />{thread.project ? `${thread.project} · main` : 'No project'}</p>
            {thread.status && <p className={`rule-t m-0 mt-2 pt-1.5 ${statuses[thread.status].color}`}>{statuses[thread.status].label}{thread.detail && <span className="block text-muted">{thread.detail}</span>}</p>}
          </div>
        </HoverCardContent>
      </HoverCard>
      <span className="item-action">
        <ActionMenu label={`Actions for ${thread.title}`} trigger={<EllipsisIcon size={15} />} onAction={(value) => act(thread, value)} items={[
          { value: 'pin', label: thread.pinned ? 'Unpin' : 'Pin', icon: <ArrowUpIcon size={15} /> },
          { value: 'rename', label: 'Rename', icon: <PencilIcon size={15} />, shortcut: 'F2' },
          { value: 'unread', label: 'Mark unread', icon: <FileTextIcon size={15} /> },
          { value: 'move', label: 'Move to', icon: <FolderIcon size={15} />, choices: {
            value: thread.project ?? 'none',
            options: [...projects, 'none'].map((name) => ({ value: name, label: name === 'none' ? 'No project' : name, icon: <FolderIcon size={15} />, tone: 'neutral' as const })),
            onChoose: (name) => change(thread.id, { project: name === 'none' ? undefined : name }),
          } },
          { value: 'fork', label: 'Fork conversation', icon: <CopyIcon size={15} />, disabled: busy, detail: busy ? 'Available when the turn ends' : undefined },
          { value: 'archive', label: 'Archive', icon: <ArrowDownIcon size={15} />, separated: true, disabled: busy },
          { value: 'delete', label: 'Delete…', icon: <TrashIcon size={15} />, danger: true, disabled: thread.status === 'running' },
        ]} />
      </span>
    </div>;
  }

  function group(name: string, items: Thread[], where = false, action?: ReactNode) {
    if (!items.length) return null;
    return <div className="group"><div className="label">{name}{action ?? <span className="pe-2 font-normal">{items.length}</span>}</div>{items.map((thread) => threadRow(thread, where))}</div>;
  }

  function projectBlock(name: string) {
    const items = live.filter((thread) => thread.project === name && !thread.pinned && !waiting.includes(thread));
    const shut = closed.includes(name);
    const all = more.includes(name);
    const top = rank.find((status) => live.filter((thread) => thread.project === name).some((thread) => thread.status === status));
    return <div key={name}>
      <div className="item">
        <Row lead={shut ? <ChevronRightIcon size={13} /> : <ChevronDownIcon size={13} />} onClick={() => setClosed((list) => shut ? list.filter((item) => item !== name) : [...list, name])}>
          <span className="grow-title font-semibold text-ink">{name}</span>
          <span className="item-end">{shut && <Mark status={top} />}</span>
        </Row>
        <span className="item-action flex">
          <Icon label={`New thread in ${name}`} onClick={() => start(name)}><PlusIcon size={14} /></Icon>
          <ActionMenu label={`Actions for ${name}`} trigger={<EllipsisIcon size={15} />} onAction={(value) => { if (value === 'remove') { setProjects((list) => list.filter((item) => item !== name)); setThreads((list) => list.map((item) => item.project === name ? { ...item, project: undefined } : item)); } }} items={[
            { value: 'overview', label: 'Project overview', icon: <FileTextIcon size={15} /> },
            { value: 'folders', label: 'Source folders…', icon: <FolderIcon size={15} /> },
            { value: 'path', label: 'Copy folder path', icon: <CopyIcon size={15} /> },
            { value: 'remove', label: 'Remove project', detail: 'Threads move to No project', icon: <TrashIcon size={15} />, separated: true, danger: true },
          ]} />
        </span>
      </div>
      {!shut && (items.length === 0 ? <p className="m-0 py-1 ps-9 text-caption text-subtle">No other threads.</p> : <>
        {(all ? items : items.slice(0, 5)).map((thread) => threadRow(thread))}
        {items.length > 5 && <Row lead="" onClick={() => setMore((list) => all ? list.filter((item) => item !== name) : [...list, name])}><span className="text-caption text-subtle">{all ? 'Show less' : `Show ${items.length - 5} more`}</span></Row>}
      </>)}
    </div>;
  }

  const found = live.filter((thread) => thread.title.toLowerCase().includes(query.toLowerCase()) && (filter === 'all' || (filter === 'needs' ? thread.status === 'needs' || thread.status === 'failed' : thread.status === filter)));
  const narrowed = query !== '' || filter !== 'all';
  const lists: Record<Exclude<Section, 'home'>, { label: string; rows: [string, string?][] }[]> = {
    ext: [{ label: 'Extensions', rows: [['Installed'], ['Hello Yokai', 'On'], ['GitHub review', 'Off']] }],
    tools: [{ label: 'Hello Yokai', rows: [['Echo'], ['Word count']] }],
    settings: [{ label: 'App', rows: [['General'], ['Appearance'], ['Shortcuts']] }, { label: 'Agents', rows: [['Providers'], ['Defaults'], ['Permissions']] }],
  };
  const needsCount = waiting.length;
  const toggle = <Icon label={open ? 'Collapse left sidebar' : 'Expand left sidebar'} shortcut="⌘B" onClick={() => setOpen(!open)}>{open ? <PanelLeftCloseIcon size={16} /> : <PanelLeftOpenIcon size={16} />}</Icon>;
  const sectionButtons = sections.map(({ id, name, Icon: Glyph }) => <span key={id} className={`relative ${id === 'settings' && open ? 'ms-auto' : ''}`}>
    <Icon label={id === 'home' && needsCount ? `Home, ${needsCount} need you` : name} current={section === id} onClick={() => setSection(id)}><Glyph size={16} /></Icon>
    {id === 'home' && needsCount > 0 && (!open || section !== 'home') && <span aria-hidden="true" className="pointer-events-none absolute -end-1 -top-1 rounded-md bg-caution px-1 text-[10px] leading-3 font-bold text-canvas">{needsCount}</span>}
  </span>);

  const column = <aside aria-label="Sidebar" className={`side w-64 ${narrow ? 'absolute inset-y-0 start-0 z-20 shadow-overlay' : ''}`} style={{ borderInlineEnd: '1px solid var(--color-line)' }} onKeyDown={arrows}>
    <div className="bar">{!narrow && <span className="lights" aria-hidden="true"><i /><i /><i /></span>}{toggle}<span className="flex items-center gap-1.5 font-bold"><YokaiMark />yokai</span><span className="flex-1" />
      <Icon label="Back" shortcut="⌘["><ChevronLeftIcon size={16} /></Icon><Icon label="Forward" shortcut="⌘]"><ChevronRightIcon size={16} /></Icon></div>
    {section === 'home' ? <>
      <div className="py-1">
        <div className="item">
          <Row lead={<ComposeIcon size={16} />} onClick={() => start(selected?.project)}><span className="grow-title text-ink">New thread</span><span className="meta item-end">⌘N</span></Row>
          {projects.length > 0 && <span className="item-action"><ActionMenu label="New thread in" trigger={<ChevronDownIcon size={14} />} onAction={(value) => start(value === 'none' ? undefined : value)}
            items={[...projects, 'none'].map((name) => ({ value: name, label: name === 'none' ? 'No project' : name, icon: <FolderIcon size={15} /> }))} /></span>}
        </div>
        <Row lead={<SearchIcon size={16} />}><span className="grow-title text-ink">Search</span><span className="meta">⌘K</span></Row>
      </div>
      {!first && <div className="rule-t shrink-0 px-2 py-2">
        <SearchField label="Filter threads" value={query} onValueChange={setQuery} />
        <div className="mt-1.5 flex gap-0.5" role="group" aria-label="Show">
          {([['all', 'All'], ['needs', 'Needs you'], ['running', 'Running'], ['unread', 'Unread']] as const).map(([id, name]) => <BaseButton key={id} type="button" className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>{name}</BaseButton>)}
        </div>
      </div>}
      <div className="scroll">
        {narrowed ? <div className="group">{found.length ? found.map((thread) => threadRow(thread, true)) : <p className="m-0 px-3 py-2 text-xs text-subtle">No threads match. <Button className="h-6! px-1.5!" onClick={() => { setQuery(''); setFilter('all'); }}>Clear</Button></p>}</div> : <>
          {group('Needs you', waiting.filter((thread) => !thread.pinned), true)}
          {group('Pinned', live.filter((thread) => thread.pinned), true)}
          {first ? <div className="group px-3 py-3 text-xs text-muted">
            <p className="m-0 mb-2">A project keeps threads beside the folders they work in.</p>
            {projects.length === 0 && <Button onClick={addProject}><FolderAddIcon size={15} />Add project</Button>}
          </div> : null}
          {projects.length > 0 && <div className="group"><div className="label">Projects<Icon label="New project" onClick={addProject}><FolderAddIcon size={15} /></Icon></div>{projects.map(projectBlock)}</div>}
          {group('Threads', live.filter((thread) => !thread.project && !thread.pinned && !waiting.includes(thread)))}
          {archived.length > 0 && <div className="group">
            <Row lead={archiveOpen ? <ChevronDownIcon size={13} /> : <ChevronRightIcon size={13} />} onClick={() => setArchiveOpen(!archiveOpen)}><span className="grow-title text-caption">Archived</span><span className="meta">{archived.length}</span></Row>
            {archiveOpen && archived.map((thread) => <div className="item" key={thread.id}><Row lead=""><span className="grow-title text-subtle">{thread.title}</span></Row>
              <span className="item-action"><Button className="h-control! px-2! text-caption!" onClick={() => change(thread.id, { archived: false })}>Restore</Button></span></div>)}
          </div>}
        </>}
      </div>
      {undo && <div role="status" className="rule-t flex shrink-0 items-center gap-2 py-1 ps-3 pe-1 text-xs"><span className="grow-title">Archived {undo.title}</span>
        <Button className="h-6! px-2!" onClick={() => { change(undo.id, { archived: false }); setUndo(undefined); }}>Undo</Button>
        <Icon label="Dismiss" onClick={() => setUndo(undefined)}><XIcon size={13} /></Icon></div>}
    </> : <>
      <div className="py-1">
        {section === 'ext' && <Row lead={<FolderIcon size={16} />}><span className="grow-title text-ink">Add folder</span></Row>}
        <Row lead={<SearchIcon size={16} />}><span className="grow-title text-ink">{section === 'settings' ? 'Search settings' : 'Search'}</span><span className="meta">{section === 'settings' ? '/' : '⌘K'}</span></Row>
      </div>
      <div className="scroll">{lists[section].map((list) => <div className="group" key={list.label}><div className="label">{list.label}</div>
        {list.rows.map(([name, state]) => <Row key={name} current={sub === name} onClick={() => setSub(name)} lead={section === 'tools' ? <TerminalIcon size={16} /> : section === 'ext' ? <BlocksIcon size={16} /> : <SlidersIcon size={16} />}><span className="grow-title">{name}</span>{state && <span className="meta">{state}</span>}</Row>)}
      </div>)}</div>
    </>}
    {!first && section !== 'settings' && <BaseButton type="button" className="row rule-t h-8!" onClick={() => setSection('settings')}><span className="lead">↑</span><span className="grow-title text-caption">1 provider update</span></BaseButton>}
    <nav aria-label="App sections" className="bar rule-t">{sectionButtons}</nav>
  </aside>;

  const strip = <aside aria-label="Collapsed sidebar" className="side w-12 items-center gap-1.5 pb-2" style={{ borderInlineEnd: '1px solid var(--color-line)' }}>
    <span className="grid h-toolbar shrink-0 place-items-center">{toggle}</span>
    <Icon label="New thread" shortcut="⌘N" onClick={() => start(selected?.project)}><ComposeIcon size={16} /></Icon>
    <Icon label="Search" shortcut="⌘K"><SearchIcon size={16} /></Icon>
    <span className="rule-t my-1 w-6" />
    {sectionButtons.slice(0, 3)}<span className="flex-1" />{sectionButtons[3]}
  </aside>;

  const heading = section !== 'home' ? [sections.find((item) => item.id === section)!.name, sub || 'Overview'] : current === 'new' ? [newIn ?? 'No project', 'New thread'] : [selected?.project ?? 'Threads', selected?.title ?? ''];
  return <div className="frame">
    {open ? column : narrow ? null : strip}
    {narrow && open && <BaseButton type="button" aria-label="Close sidebar" className="absolute inset-0 z-10 border-0 bg-black/50" onClick={() => setOpen(false)} />}
    <main className="flex min-w-0 flex-1 flex-col bg-canvas">
      <div className="bar px-4!">{narrow && !open && toggle}<span className="truncate text-subtle">{heading[0]}</span><ChevronRightIcon size={13} className="shrink-0 text-subtle" /><span className="truncate font-semibold">{heading[1]}</span></div>
      <div className="grid flex-1 place-content-center gap-2 p-8 text-xs text-muted">
        <h2 className="m-0 text-sm font-semibold text-ink">{scenarios[scenario].title}</h2>
        <ul className="m-0 grid max-w-md gap-1.5 ps-4">{scenarios[scenario].tries.map((line) => <li key={line}>{line}</li>)}</ul>
      </div>
    </main>
    <Modal open={Boolean(deleting)} onOpenChange={() => setDeleting(undefined)} title="Delete thread?">
      <p className="text-ui text-muted">“{deleting?.title}” and its transcript are removed. This cannot be undone.</p>
      <div className="flex justify-end gap-2"><Button onClick={() => setDeleting(undefined)}>Cancel</Button>
        <Button variant="danger" onClick={() => { setThreads((list) => list.filter((item) => item.id !== deleting?.id)); setDeleting(undefined); }}>Delete thread</Button></div>
    </Modal>
  </div>;
}

function Page() {
  const [scenario, setScenario] = useState<ScenarioId>('daily');
  const [run, setRun] = useState(0);
  return <div className="flex h-dvh flex-col">
    <header className="rule-b flex shrink-0 flex-wrap items-center gap-3 bg-inset px-3 py-2">
      <strong>One column</strong>
      <SegmentedControl aria-label="Use case" value={scenario} onValueChange={(value) => setScenario(value as ScenarioId)}>
        {Object.entries(scenarios).map(([id, item]) => <SegmentedControlItem key={id} value={id}>{item.name}</SegmentedControlItem>)}
      </SegmentedControl>
      <Button onClick={() => setRun(run + 1)}>Reset</Button>
    </header>
    <div className={`flex min-h-0 flex-1 ${scenario === 'narrow' ? 'mx-auto w-[40rem] max-w-full' : ''}`}><Mock key={scenario + run} scenario={scenario} /></div>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Page />);
