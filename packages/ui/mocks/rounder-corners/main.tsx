// rounder-corners: rounder radii and a softer curve (A), rounder radii (B), a softer curve (C) and today, plus the
// areas that are square now (changed files, reply tables, tool diffs, settings groups) switched to rounded.
import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowUpIcon, Button, CodeIcon, ComposeIcon, CopyIcon, DiffIcon, EllipsisIcon, FileTextIcon, FolderIcon, IconButton, Keycaps,
  Checkbox, CheckboxIndicator, Chevron, FileTypeIcon, Modal, Notice, PaneTabs, PencilIcon, PlusIcon, SearchField, Segments, Select, SettingsIcon, StatusLabel, Switch, TextField, TrashIcon,
} from '../../src';
import './style.css';

const designs = [
  { value: 'a', label: 'A · Larger and softer' }, { value: 'b', label: 'B · Larger' }, { value: 'c', label: 'C · Softer' },
  { value: 'today', label: 'Today' }, { value: 'all', label: 'Compare' },
] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
const screens = [{ value: 'thread', label: 'Thread' }, { value: 'changes', label: 'Changes' }, { value: 'settings', label: 'Settings' }] as const;
const edges = [{ value: 'rounded', label: 'Rounded' }, { value: 'square', label: 'As today' }] as const;
type Page = (typeof screens)[number]['value'];

const facts: Record<Exclude<Design, 'all'>, string> = {
  today: 'Chip 6, control 10, field 14, surface 18, overlay 22. Squircle.',
  a: 'Chip 8, control 12, field 16, surface 22, overlay 28, with the softer curve: superellipse(1.5).',
  b: 'The sizes of A. Squircle, as today.',
  c: 'The sizes of today with the softer curve.',
};

const Chip = ({ children }: { children: ReactNode }) => <code className="rounded-md! bg-ink/8! px-1! py-px! font-mono">{children}</code>;

/** A table in a reply: rules only today, or in one rounded hairline group. */
function CodesTable({ rounded }: { rounded: boolean }) {
  return <div className={rounded ? 'ui-edge overflow-hidden rounded-surface border-line' : ''}>
    <table className="w-full border-collapse text-ui">
      <thead><tr className="rule-b">{['Code', 'Amount', 'Expires'].map((head) => <th key={head}
        className={`py-2 text-start text-xs font-semibold ${rounded ? 'px-4' : ''}`}>{head}</th>)}</tr></thead>
      <tbody>{[['WELCOME', '10', 'Never'], ['SPRING', '15', '31 March'], ['STAFF', '30', 'Never']].map((row, at) => <tr key={row[0]} className={at < 2 ? 'rule-b' : ''}>
        {row.map((cell) => <td key={cell} className={`py-2 ${rounded ? 'px-4' : ''}`}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function DiffLines() {
  return <div className="font-mono text-xs leading-5">
    {[['1', '-', 'export const total = (items) => sum(items);'], ['1', '+', 'export const total = (items, off = 0) =>'], ['2', '+', '  Math.max(0, sum(items) - off);']].map(([line, mark, code]) =>
      <div key={line + mark} className={`flex gap-2 px-2 ${mark === '+' ? 'bg-positive/10' : 'bg-danger/10'}`}>
        <span className="w-4 shrink-0 text-end text-subtle">{line}</span><span className="shrink-0 text-muted">{mark}</span><span className="whitespace-pre-wrap wrap-anywhere">{code}</span>
      </div>)}
  </div>;
}

/** One changed file: a full-width row today, or an inset card that clips its diff. */
function ChangedFile({ name, counts, rounded, startOpen = false }: { name: string; counts: string; rounded: boolean; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [picked, setPicked] = useState(true);
  return <div className={rounded ? 'overflow-hidden rounded-field bg-ink/4' : 'rule-b'}>
    <div className={`flex items-center gap-2 px-2 py-1 ${rounded ? '' : 'bg-sidebar'}`}>
      <Checkbox aria-label={`Include ${name}`} checked={picked} onCheckedChange={(next) => setPicked(next === true)}><CheckboxIndicator /></Checkbox>
      <Button aria-expanded={open} onClick={() => setOpen(!open)} className="h-row min-w-0 flex-1 justify-start px-1 text-start">
        <span aria-hidden="true" className={open ? '' : '-rotate-90'}><Chevron /></span><FileTypeIcon path={name} />{name}
        <span className="ms-auto text-xs text-muted">{counts}</span>
      </Button>
      <IconButton label={`More for ${name}`}><EllipsisIcon size={16} /></IconButton>
    </div>
    {open && <DiffLines />}
  </div>;
}

function Changes({ rounded }: { rounded: boolean }) {
  return <section aria-label="Changes" className="mx-auto w-full max-w-xl">
    <div className="rule-b flex items-center gap-2 px-2 py-2"><span className="px-2 text-ui font-semibold">Uncommitted</span>
      <Button variant="primary" className="ms-auto">Commit 3 files</Button></div>
    <div className={rounded ? 'grid gap-2 p-2' : ''}>
      <ChangedFile name="total.ts" counts="+3 −2" rounded={rounded} startOpen />
      <ChangedFile name="discount.ts" counts="+1" rounded={rounded} />
      <ChangedFile name="checkout.css" counts="+12 −4" rounded={rounded} />
    </div>
  </section>;
}

function Settings({ rounded }: { rounded: boolean }) {
  const [on, setOn] = useState({ awake: false, quit: true, sound: false, badge: true });
  const sections = [
    { id: 'work', label: 'While an agent works', rows: [['awake', 'Keep computer awake'], ['quit', 'Confirm before quitting']] },
    { id: 'notify', label: 'Notifications', rows: [['sound', 'Play a sound'], ['badge', 'Dock badge']] },
  ] as const;
  return <div className="mx-auto grid w-full max-w-3xl content-start gap-6 p-8">
    <h2 className="ui-page-title m-0">General</h2>
    {sections.map((section) => <section key={section.id} aria-labelledby={section.id} className={`grid gap-2 @2xl:grid-cols-[12rem_minmax(0,1fr)] ${rounded ? '' : 'rule-t pt-3'}`}>
      <h3 id={section.id} className="m-0 py-3 text-ui font-semibold">{section.label}</h3>
      <ul className={`m-0 list-none p-0 ${rounded ? 'ui-list' : 'ui-dividers border-line'}`}>
        {section.rows.map(([key, label]) => <li key={key} className={`flex min-h-12 items-center justify-between gap-4 text-ui ${rounded ? 'px-4' : ''}`}>
          {label}<Switch aria-label={label} checked={on[key]} onCheckedChange={(next) => setOn({ ...on, [key]: next })} />
        </li>)}
      </ul>
    </section>)}
  </div>;
}

function Screen({ rounded }: { rounded: boolean }) {
  const [tab, setTab] = useState<'diff' | 'file'>('diff');
  const [dialog, setDialog] = useState(false);
  const [on, setOn] = useState(true);
  const [access, setAccess] = useState('ask');
  const [view, setView] = useState<'code' | 'preview'>('code');
  return <div className="grid min-h-full grid-cols-1 @3xl:grid-cols-[13rem_minmax(0,1fr)] @6xl:grid-cols-[13rem_minmax(0,1fr)_22rem]">
    <nav aria-label="Threads" className="rule-b grid content-start gap-0.5 bg-sidebar p-2">
      <SearchField label="Search" shortcut="Meta+K" />
      {['Add discount codes', 'Fix the cart total', 'Tidy checkout styles'].map((name, at) => <Button key={name}
        className={`h-row justify-start px-2 text-start font-normal ${at === 0 ? 'bg-selected' : ''}`}><ComposeIcon size={16} />{name}</Button>)}
      <Button className="h-row justify-start px-2 text-start font-normal"><SettingsIcon size={16} />Settings</Button>
    </nav>

    <section aria-label="Conversation" className="flex min-w-0 flex-col gap-4 p-4">
      <p className="m-0 max-w-md self-end rounded-surface bg-raised px-4 py-2 text-ui">Add discount codes to checkout and keep the total right.</p>
      <p className="m-0 text-ui">The total now comes from <Chip>cartTotal()</Chip>, so a code is applied once. Press <Keycaps keys="Meta+Enter" /> to send a follow-up.</p>
      <div className="rounded-field bg-ink/3 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs text-muted">ts</span>
          <div className="flex items-center gap-1">
            <Segments label="Code view" value={view} options={[{ value: 'code', label: 'Code' }, { value: 'preview', label: 'Preview' }]} onChange={setView} />
            <IconButton label="Copy"><CopyIcon size={16} /></IconButton>
          </div>
        </div>
        <pre className="m-0 overflow-x-auto font-mono text-xs">const total = cartTotal(items, code);</pre>
      </div>
      <CodesTable rounded={rounded} />
      <div className={rounded ? 'ui-edge overflow-hidden rounded-field border-line' : 'rule-t rule-b'}>
        <Button aria-expanded className="h-row w-full justify-start rounded-none px-3 text-start font-normal"><PencilIcon size={16} />Edited total.ts<span className="ms-auto text-xs text-muted">+2 −1</span></Button>
        <DiffLines />
      </div>
      <Notice tone="caution" title="One test is skipped" actions={<><Button variant="secondary">Show the test</Button><Button>Dismiss</Button></>}>
        The expired code case needs a fixed clock.
      </Notice>
      <div className="mt-auto grid gap-2 rounded-surface bg-raised p-2">
        <p className="m-0 px-2 py-1 text-ui text-muted">Ask for a change</p>
        <div className="flex items-center justify-between">
          <IconButton label="Add"><PlusIcon size={16} /></IconButton>
          <Button variant="action" aria-label="Send" className="rounded-field bg-selected"><ArrowUpIcon size={16} /></Button>
        </div>
      </div>
    </section>

    <aside aria-label="Side pane" className="rule-t grid min-w-0 content-start @3xl:col-start-2 @6xl:col-start-auto">
      <div className="h-32">
        <PaneTabs label="Side pane" value={tab} onChange={setTab} onClose={() => {}} onAdd={() => {}} additions={[]} tabs={[
          { value: 'diff', label: 'Changes', icon: <DiffIcon size={16} />, content: <p className="m-0 p-4 text-xs text-muted">2 files changed</p> },
          { value: 'file', label: 'Files', icon: <FileTextIcon size={16} />, content: <p className="m-0 p-4 text-xs text-muted">Storefront</p> },
        ]} />
      </div>
      <div className="grid gap-4 p-4">
        <TextField label="Project name" defaultValue="Storefront" />
        <div className="flex flex-wrap items-center gap-2">
          <Select variant="filled" label="Access" value={access} onValueChange={setAccess}
            items={[{ value: 'ask', label: 'Ask first' }, { value: 'edit', label: 'Edit files' }, { value: 'full', label: 'Full access' }]} />
          <ActionMenu label="More" trigger={<EllipsisIcon size={16} />} onAction={() => {}} items={[
            { value: 'rename', label: 'Rename', icon: <PencilIcon size={16} /> },
            { value: 'open', label: 'Open folder', icon: <FolderIcon size={16} /> },
            { value: 'delete', label: 'Delete thread', icon: <TrashIcon size={16} />, danger: true, separated: true },
          ]} />
          <StatusLabel indicator="on" tint>Connected</StatusLabel>
          <span className="ms-auto"><Switch aria-label="Notify when done" checked={on} onCheckedChange={setOn} /></span>
        </div>
        <ul className="ui-list m-0 list-none p-0">
          {['GitHub', 'Jira', 'GitLab'].map((name) => <li key={name}><a href="#" className="ui-list-link px-3"><CodeIcon size={16} />{name}</a></li>)}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setDialog(true)}>Open dialog</Button>
          <Button variant="secondary">Edit JSON</Button>
          <Button variant="danger">Delete thread</Button>
        </div>
      </div>
    </aside>
    <Modal open={dialog} onOpenChange={setDialog} title="New project">
      <div className="grid gap-4 pt-3">
        <TextField label="Name" defaultValue="Storefront" />
        <div className="flex justify-end gap-2"><Button onClick={() => setDialog(false)}>Cancel</Button><Button variant="primary" onClick={() => setDialog(false)}>Create</Button></div>
      </div>
    </Modal>
  </div>;
}

/** The pieces that change most, one column per option. */
function Compare() {
  return <div className="grid grid-cols-1 @xl:grid-cols-2 @5xl:grid-cols-4">
    {(['today', 'c', 'b', 'a'] as const).map((name) => <section key={name} data-corners={name} className="rule-b grid content-start gap-3 p-4">
      <h2 className="m-0 text-sm font-semibold">{designs.find((item) => item.value === name)?.label}</h2>
      <p className="m-0 min-h-10 text-xs text-muted">{facts[name]}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary">Install</Button><Button variant="secondary">Choose</Button>
        <IconButton label="Copy" className="bg-selected!"><CopyIcon size={16} /></IconButton>
        <Keycaps keys="Meta+K" />
      </div>
      <TextField label="Field" defaultValue="Storefront" />
      <Notice tone="info" title="Notice">Fields, menus and code share this radius.</Notice>
      <p className="m-0 rounded-surface bg-raised px-4 py-3 text-ui">A message bubble or panel</p>
      <div className="ui-overlay-surface ui-edge rounded-overlay p-4 shadow-overlay">
        <p className="m-0 mb-3 text-sm font-semibold">Dialog</p>
        <div className="flex justify-end gap-2"><Button>Cancel</Button><Button variant="secondary">Done</Button></div>
      </div>
    </section>)}
  </div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [page, setPage] = useState<Page>('thread');
  const [edge, setEdge] = useState<'rounded' | 'square'>('rounded');
  const rounded = edge === 'rounded';
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  // On the root, so menus and dialogs, which open outside the screen, follow too.
  useEffect(() => { document.documentElement.dataset.corners = design === 'all' ? 'today' : design; }, [design]);
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Rounder corners</h1>
      <div className="flex max-w-full flex-wrap gap-2">
        {design !== 'all' && <><Segments label="Screen" value={page} options={screens} onChange={setPage} />
          <Segments label="Sharp areas" value={edge} options={edges} onChange={setEdge} /></>}
        <Segments label="Design" value={design} options={designs} onChange={setDesign} />
        <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
      </div>
      {design !== 'all' && <p className="m-0 w-full text-xs text-muted">{facts[design]}</p>}
    </header>
    <div className="@container min-h-0 overflow-auto">{design === 'all' ? <Compare />
      : page === 'thread' ? <Screen rounded={rounded} /> : page === 'changes' ? <Changes rounded={rounded} /> : <Settings rounded={rounded} />}</div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
