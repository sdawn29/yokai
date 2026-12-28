// ux-friction: five usability fixes, each as Today, A (recommended) and B.
import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, CopyIcon, ArrowDownIcon, ArrowUpIcon, BlocksIcon, BranchIcon, Button, Checkbox, CheckboxIndicator, CheckIcon, Chevron, CopyButton,
  DiffIcon, EllipsisIcon, EmptyState, FilesPanelIcon, FoldAllIcon, FolderAddIcon, FolderIcon, FolderOpenIcon, ForkIcon, IconButton,
  Keycaps, LayersIcon, PanelRightCloseIcon, PanelRightOpenIcon, PlainButton, PlusIcon, RetryIcon, SearchIcon, Segments, SettingsIcon,
  SlidersIcon, ComposeIcon, WrapIcon, FileTypeIcon,
} from '../../src';
import './style.css';

const fixes = [
  { value: 'narrow', label: 'Narrow window' }, { value: 'changes', label: 'Changes header' }, { value: 'sidebar', label: 'Sidebar bar' },
  { value: 'empty', label: 'Empty pane' }, { value: 'reply', label: 'Reply actions' },
] as const;
type Fix = (typeof fixes)[number]['value'];
type Design = 'today' | 'a' | 'b';
type Width = '1280' | '960' | '760';

const names: Record<Fix, [string, string, string, string]> = {
  narrow: ['A · Pane closes', 'B · Sidebar gives way', 'The pane closes itself when the chat would fall under 480 px, and one button brings it back.', 'The pane stays open and the thread list folds away instead.'],
  changes: ['A · Two rows', 'B · Named actions', 'Source and branch above, one Commit row below. Layout, wrap and Git actions move into two menus with names.', 'Every control stays out, and Git actions gain names when the pane is wide enough.'],
  sidebar: ['A · Beside Projects', 'B · Named rows', 'View options move to the heading of the list they change.', 'View options move to the heading, and the bottom bar becomes named rows.'],
  empty: ['A · Closed until needed', 'B · Slim rail', 'A new thread has no right column. The header button opens it.', 'A 44 px rail keeps every tab one press away.'],
  reply: ['A · Latest stays', 'B · Latest, named', 'Copy and Retry stay on the latest reply. Older replies still show them on hover.', 'The latest reply also names its actions.'],
};

function Row({ icon, children, keys, active, indent }: { icon?: ReactNode; children: ReactNode; keys?: string; active?: boolean; indent?: boolean }) {
  return <PlainButton className={`flex h-row w-full items-center gap-2 rounded-control border-0 px-2 text-left text-ui ${active ? 'bg-raised text-ink' : 'bg-transparent text-muted hover:bg-raised'} ${indent ? 'ps-8' : ''}`}>
    {icon}<span className="min-w-0 flex-1 truncate">{children}</span>{keys && <Keycaps keys={keys} />}
  </PlainButton>;
}

const viewOptions = <ActionMenu label="Sidebar options" trigger={<SlidersIcon size={16} />} onAction={() => {}}
  items={[{ value: 'recent', label: 'Sort by recent', checked: false }, { value: 'collapse', label: 'Collapse all' }]} />;

function Sidebar({ design }: { design: Design }) {
  return <aside className="flex w-66 shrink-0 flex-col border-r border-line bg-sidebar">
    <div className="h-11 shrink-0" />
    <div className="grid gap-0.5 px-2">
      <Row icon={<ComposeIcon size={16} />} keys="⌘N">New thread</Row>
      <Row icon={<SearchIcon size={16} />} keys="⌘K">Search</Row>
    </div>
    <div className="min-h-0 flex-1 overflow-auto px-2 pt-4">
      <div className="flex items-center justify-between ps-2"><span className="ui-group-label">Projects</span>
        <span className="flex gap-1">{design !== 'today' && viewOptions}<IconButton label="Add project"><FolderAddIcon size={16} /></IconButton></span></div>
      <Row icon={<FolderOpenIcon size={16} />}>Storefront</Row>
      <Row indent active>Add discount codes</Row>
      <Row indent>Explain the checkout</Row>
      <Row indent>A much longer thread title that has to be cut short somewhere</Row>
    </div>
    {design === 'b' ? <div className="grid gap-0.5 border-t border-line p-2">
      <Row icon={<BlocksIcon size={16} />}>Extensions</Row>
      <Row icon={<SettingsIcon size={16} />} keys="⌘,">Settings</Row>
    </div> : <div className="flex h-11 shrink-0 items-center gap-1 border-t border-line px-3">
      <span className="me-auto text-ui font-semibold">yokai</span>
      {design === 'today' && viewOptions}
      <IconButton label="Extensions"><BlocksIcon size={16} /></IconButton>
      <IconButton label="Settings"><SettingsIcon size={16} /></IconButton>
    </div>}
  </aside>;
}

function Actions({ latest, design }: { latest: boolean; design: Design }) {
  const stays = latest && design !== 'today';
  return <div className={`-ms-1.5 flex min-h-control items-center gap-1 ${stays ? '' : 'opacity-0 group-hover/message:opacity-100 group-has-[:focus-visible]/message:opacity-100'}`}>
    {stays && design === 'b'
      ? <><Button><CopyIcon size={16} />Copy</Button><Button><ForkIcon size={16} />Fork</Button><Button><RetryIcon size={16} />Retry</Button></>
      : <><CopyButton label="Copy reply" onCopy={async () => {}} /><IconButton label="Fork conversation"><ForkIcon size={16} /></IconButton>
        {latest && <IconButton label="Retry"><RetryIcon size={16} /></IconButton>}</>}
    <span className="px-1 text-caption text-subtle">2 min ago</span>
  </div>;
}

function Chat({ design, toggle, open, blank }: { design: Design; toggle(): void; open: boolean; blank?: boolean }) {
  return <section className="flex min-w-0 flex-1 flex-col">
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
      <span className="min-w-0 flex-1 truncate text-ui font-semibold">{blank ? 'New thread' : 'Add discount codes'}</span>
      {!open && <IconButton label="Open side pane" onClick={toggle}><PanelRightOpenIcon size={16} /></IconButton>}
    </div>
    <div className="mx-auto flex w-full max-w-3xl min-h-0 flex-1 flex-col gap-4 overflow-auto px-6 py-4">
      {blank ? <div className="m-auto text-lg font-semibold">Start a conversation</div> : <>
        <div className="group/message grid gap-2">
          <p className="m-0 text-sm leading-6">The checkout adds each line, then returns the total.</p>
          <Actions latest={false} design={design} />
        </div>
        <div className="ms-auto max-w-4/5 rounded-surface bg-raised px-4 py-2 text-sm">Add discount codes to checkout</div>
        <div className="group/message grid gap-2">
          <p className="m-0 text-sm leading-6">Codes are read from the cart, then taken off the total. The total never goes below zero, and the codes have a file of their own.</p>
          <Actions latest design={design} />
        </div>
      </>}
    </div>
    <div className="mx-auto w-full max-w-3xl px-6 pb-4">
      <div className="flex h-11 items-center rounded-surface bg-raised ps-4 pe-2 text-sm text-subtle"><span className="flex-1 truncate">{blank ? 'Describe a task' : 'Reply'}</span>
        <IconButton label="Send"><ArrowUpIcon size={16} /></IconButton></div>
    </div>
  </section>;
}

const tabs = [['Changes', <DiffIcon key="c" size={16} />, '⇧⌘D'], ['Files', <FolderIcon key="f" size={16} />, '⇧⌘E']] as const;

function Changes({ design }: { design: Design }) {
  const [wrap, setWrap] = useState(true);
  const [picked, setPicked] = useState(true);
  const source = <ActionMenu label="Changes shown" trigger={<span className="flex items-center gap-2 px-1 text-ui font-semibold text-ink">Uncommitted<Chevron /></span>}
    onAction={() => {}} items={[{ value: 'u', label: 'Uncommitted' }, { value: 't', label: 'Last turn' }, { value: 'c', label: 'Commits' }]} />;
  const branch = <span className="flex items-center gap-2 px-2 text-xs text-muted"><BranchIcon size={16} />main</span>;
  const totals = <span className="text-xs whitespace-nowrap"><span className="text-positive">+4</span> <span className="text-danger">−2</span></span>;
  const tree = <IconButton label="Show file tree" shortcut="T"><FilesPanelIcon size={16} /></IconButton>;
  const include = <span className="grid size-control place-items-center"><Checkbox aria-label="Include all files" checked={picked} onCheckedChange={(next) => setPicked(next === true)}><CheckboxIndicator /></Checkbox></span>;
  const commit = <Button variant="primary" className="flex-1" disabled={!picked}><CheckIcon size={16} />Commit 1 file</Button>;
  const gitItems = [
    { value: 'push', label: 'Commit and push', icon: <ArrowUpIcon size={16} />, disabled: !picked },
    { value: 'branch', label: 'Commit to a new branch', icon: <ForkIcon size={16} />, disabled: !picked },
    { value: 'fetch', label: 'Fetch', icon: <ArrowDownIcon size={16} /> },
    { value: 'stash', label: 'Stash changes', icon: <LayersIcon size={16} /> },
  ];
  const more = <ActionMenu label="View options" trigger={<EllipsisIcon size={16} />} onAction={(v) => { if (v === 'wrap') setWrap(!wrap); }}
    items={[{ value: 'split', label: 'Side by side', checked: false }, { value: 'wrap', label: 'Wrap long lines', checked: wrap }, { value: 'read', label: 'Mark all read', separated: true }, { value: 'refresh', label: 'Refresh changes' }]} />;
  return <div className="@container flex min-h-0 flex-1 flex-col">
    <header className="grid gap-1 border-b border-line p-1">
      {design === 'a' ? <>
        <div className="flex items-center gap-1">{include}{source}{totals}<span className="ms-auto flex">{more}{tree}</span></div>
        <div className="flex items-center gap-2 ps-1">{branch}<span className="ms-auto flex min-w-0 items-center gap-1">{commit}
          <ActionMenu label="Git actions" trigger={<Chevron />} items={gitItems} onAction={() => {}} /></span></div>
      </> : <>
        <div className="flex items-center gap-1">{include}<IconButton label="Collapse all"><FoldAllIcon size={16} /></IconButton>{source}{totals}<span className="ms-auto">{design === 'b' && tree}</span></div>
        <div className="flex items-center gap-1">{branch}<span className="ms-auto flex gap-1">
          <IconButton label="Side by side"><DiffIcon size={16} /></IconButton>
          <IconButton label="Wrap long lines" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapIcon size={16} /></IconButton>
          {design === 'today' && <>{more}{tree}</>}
        </span></div>
        {design === 'b' ? <><div className="flex flex-wrap gap-1">
          <Button variant="secondary" aria-label="Stash changes"><LayersIcon size={16} /><span className="hidden @sm:inline">Stash</span></Button>
          <Button variant="secondary" aria-label="Commit to a new branch"><ForkIcon size={16} /><span className="hidden @sm:inline">New branch</span></Button>
          <Button variant="secondary" aria-label="Commit and push"><ArrowUpIcon size={16} /><span className="hidden @sm:inline">Commit and push</span></Button>
        </div><div className="flex">{commit}</div></> : <div className="flex items-center gap-1">
          <IconButton label="Stash changes"><LayersIcon size={16} /></IconButton><IconButton label="Commit to a new branch"><ForkIcon size={16} /></IconButton>
          <IconButton label="Commit and push"><ArrowUpIcon size={16} /></IconButton>{commit}</div>}
      </>}
    </header>
    {[['discount.ts', '+1', ''], ['total.ts', '+3', '−2']].map(([name, add, del]) => <div key={name} className="flex h-9 items-center gap-2 border-b border-line bg-sidebar px-2 text-ui font-semibold">
      <Checkbox aria-label={`Include ${name}`} checked={picked && name === 'total.ts'} onCheckedChange={(next) => setPicked(next === true)}><CheckboxIndicator /></Checkbox>
      <FileTypeIcon path={name!} /><span className="min-w-0 flex-1 truncate">{name}</span><span className="text-xs text-positive">{add}</span><span className="text-xs text-danger">{del}</span>
    </div>)}
  </div>;
}

function Pane({ design, fix, close, width }: { design: Design; fix: Fix; close(): void; width: number }) {
  return <aside className="flex shrink-0 flex-col border-l border-line bg-canvas" style={{ width }}>
    <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-2">
      {fix === 'changes' && <span className="flex h-control items-center gap-2 rounded-control bg-selected px-2 text-ui"><DiffIcon size={16} />Changes</span>}
      <IconButton label="New tab"><PlusIcon size={16} /></IconButton>
      <IconButton label="Close side pane" className="ms-auto" onClick={close}><PanelRightCloseIcon size={16} /></IconButton>
    </div>
    {fix === 'changes' ? <Changes design={design} /> : <div className="flex flex-1 flex-col justify-center gap-1 px-3 [&>section]:m-0">
      <EmptyState icon={<PanelRightOpenIcon size={16} />} title="Open a side tab" description="Work beside the conversation." />
      {tabs.map(([name, icon, keys]) => <Row key={name} icon={icon} keys={keys}>{name}</Row>)}
    </div>}
  </aside>;
}

function Window({ fix, design, width }: { fix: Fix; design: Design; width: Width }) {
  const narrow = width !== '1280';
  const startsOpen = fix === 'empty' ? design === 'today' : fix === 'narrow' ? !(design === 'a' && width === '760') : true;
  const [open, setOpen] = useState(startsOpen);
  const rail = fix === 'empty' && design === 'b' && !open;
  const sidebar = !(fix === 'narrow' && design === 'b' && width === '760');
  const paneWidth = fix === 'changes' ? (width === '1280' ? 420 : 352) : narrow && fix === 'narrow' && design === 'today' ? 352 : 288;
  // Today the pane lies over the chat once the window is narrow.
  const overlays = fix === 'narrow' && design === 'today' && width === '760';
  return <div className="relative mx-auto flex h-160 max-w-full overflow-hidden rounded-surface border border-edge bg-canvas" style={{ width: Number(width) }}>
    {sidebar && <Sidebar design={fix === 'sidebar' ? design : 'today'} />}
    <Chat design={fix === 'reply' ? design : 'today'} open={open} toggle={() => setOpen(true)} blank={fix === 'empty' || fix === 'sidebar'} />
    {open && <div className={overlays ? 'absolute inset-y-0 end-0 flex shadow-overlay' : 'flex'}><Pane fix={fix} design={design} width={paneWidth} close={() => setOpen(false)} /></div>}
    {rail && <nav aria-label="Side tabs" className="flex w-11 shrink-0 flex-col items-center gap-1 border-l border-line pt-12">
      {tabs.map(([name, icon, keys]) => <IconButton key={name} label={name} shortcut={keys} side="left" onClick={() => setOpen(true)}>{icon}</IconButton>)}
    </nav>}
  </div>;
}

const fromHash = <T extends string>(at: number, fallback: T) => (location.hash.slice(1).split(',')[at] || fallback) as T;

function App() {
  const [fix, setFix] = useState<Fix>(() => fromHash(0, 'narrow'));
  const [design, setDesign] = useState<Design>(() => fromHash(1, 'a'));
  const [width, setWidth] = useState<Width>(() => fromHash(2, '1280'));
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const [a, b, aWhy, bWhy] = names[fix];
  return <main className="flex h-dvh flex-col bg-canvas text-ink">
    <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
      <Segments label="Fix" value={fix} options={fixes} onChange={(next) => setFix(next as Fix)} />
      <span className="ms-auto" />
      <Segments label="Design" value={design} options={[{ value: 'today', label: 'Today' }, { value: 'a', label: a }, { value: 'b', label: b }]} onChange={(next) => setDesign(next as Design)} />
      <Segments label="Window width" value={width} options={[{ value: '1280', label: '1280' }, { value: '960', label: '960' }, { value: '760', label: '760' }]} onChange={(next) => setWidth(next as Width)} />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next as 'dark' | 'light')} />
    </header>
    <p className="m-0 px-4 pt-3 text-ui text-muted">{design === 'today' ? 'How the app behaves now.' : design === 'a' ? aWhy : bWhy}</p>
    <div className="min-h-0 flex-1 overflow-auto p-4"><Window key={`${fix}${design}${width}`} fix={fix} design={design} width={width} /></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
