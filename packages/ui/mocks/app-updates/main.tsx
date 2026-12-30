// Updating Yokai itself. The rows in Settings are the same in each design; they differ in how a new version is told of elsewhere.
// A is a row at the foot of the sidebar that updates in place. B is a chip that opens a dialog with the release notes. C is only a dot on Settings.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { YokaiMark } from '../../../../apps/web/src/app/yokai-mark';
import { SettingGroups, SettingSections, Toggle } from '../../../../apps/web/src/features/settings/components/rows';
import type { SettingGroup } from '../../../../apps/web/src/features/settings/components/rows';
import { pages, pageSections } from '../../../../apps/web/src/features/settings/model/pages';
import {
  ArrowLeftIcon, ArrowUpIcon, BlocksIcon, Button, ChevronRightIcon, ComposeIcon, ConfirmDialog, CopyButton, ExportIcon, FolderIcon, FolderOpenIcon, GlobeIcon, IconButton, Modal,
  Notice, PageHeading, PlainButton, RestartIcon, RetryIcon, SearchField, SearchIcon, Segments, Select, SettingsIcon, Spinner, Tooltip, TrashIcon, TriangleAlertIcon, UndoIcon, XIcon,
} from '../../src';
import './style.css';

const designs = [{ value: 'a', label: 'A · Sidebar row' }, { value: 'b', label: 'B · Dialog' }, { value: 'c', label: 'C · Settings only' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
const states = [
  { value: 'current', label: 'Up to date' }, { value: 'checking', label: 'Checking' }, { value: 'available', label: 'Available' },
  { value: 'downloading', label: 'Downloading' }, { value: 'preparing', label: 'Preparing' }, { value: 'ready', label: 'Ready to restart' },
  { value: 'offline', label: 'Offline' }, { value: 'failed', label: 'Update failed' }, { value: 'place', label: 'Not in Applications' }, { value: 'source', label: 'Built from source' },
] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];

const now = '0.1.1';
const next = '0.2.0';
const size = 163;
const notes = ['Update Yokai from inside the app', 'Merge pull requests, and see each thread’s own in the sidebar', 'Ask about a terminal error and send its output to a message'];
const threads = ['Add discount codes', 'Explain the checkout', 'A much longer thread title that needs cutting'];

interface Update { state: State; done: number; check(): void; start(): void; cancel(): void; restart(): void }

/** What the page says and offers for each state. */
function versionRow({ state, done, check, start, cancel, restart }: Update, review?: () => void) {
  const again = <Button variant="secondary" onClick={check}><RetryIcon size={16} />Check for updates</Button>;
  const notesButton = <IconButton label="Release notes"><GlobeIcon size={16} /></IconButton>;
  const update = <Button variant="primary" onClick={review ?? start}><ArrowUpIcon size={16} />Update</Button>;
  const shown: Record<State, { text: ReactNode; control?: ReactNode; notice?: string }> = {
    current: { text: 'Up to date. Checked 2 minutes ago.', control: again },
    checking: { text: 'Checking for updates', control: <Button variant="secondary" disabled><Spinner />Checking</Button> },
    available: { text: `${next} is available, ${size} MB.`, control: <>{notesButton}{update}</> },
    downloading: { text: <span className="tabular-nums">Downloading {next}, {done} of {size} MB</span>, control: <Button variant="secondary" onClick={cancel}>Cancel</Button> },
    preparing: { text: `Checking the signature of ${next}`, control: <Button variant="secondary" disabled><Spinner />Preparing</Button> },
    ready: { text: `${next} is ready. It also installs when you quit.`, control: <>{notesButton}<Button variant="primary" onClick={restart}><RestartIcon />Restart</Button></> },
    offline: { text: 'Last checked yesterday.', control: again, notice: 'Yokai could not reach GitHub. Check your connection and try again.' },
    failed: { text: `${next} is available, ${size} MB.`, control: <>{notesButton}<Button variant="secondary" onClick={start}><RetryIcon size={16} />Try again</Button></>, notice: 'The download stopped before it was complete. Yokai was not changed.' },
    place: { text: `${next} is available, ${size} MB.`, control: <Button variant="secondary"><GlobeIcon size={16} />Open download page</Button>, notice: 'Yokai can only update itself from the Applications folder. Move it there and open it again.' },
    source: { text: 'Built from source. Only released copies update themselves.' },
  };
  return shown[state];
}

function settingGroups(update: Update, auto: boolean, setAuto: (value: boolean) => void, review?: () => void): SettingGroup[] {
  const { text, control, notice } = versionRow(update, review);
  return [
    { label: 'Version', rows: [
      { id: 'version', label: `Yokai ${update.state === 'source' ? '0.0.0' : now}`, description: <span role="status">{text}</span>,
        control: <>{control}<CopyButton label="Copy version" onCopy={async () => {}} /></>, below: notice && <Notice form="line" tone={update.state === 'place' ? 'caution' : 'danger'}>{notice}</Notice> },
      ...(update.state === 'source' ? [] : [{ id: 'auto', label: 'Check for updates automatically', description: 'When Yokai starts and once a day. Nothing is downloaded until you choose Update.',
        control: <Toggle label="Check for updates automatically" checked={auto} onChange={setAuto} /> }]),
    ] },
    { label: 'Your data', rows: [
      { id: 'data', label: 'Threads and settings', description: '62 KB of readable text: prompts, replies, commands and diffs.', control: <Button variant="secondary"><FolderIcon size={16} />Show folder</Button> },
      { id: 'export', label: 'Export threads', description: 'One Markdown file per thread, in a new folder.', control: <Button variant="secondary"><ExportIcon size={16} />Export</Button> },
    ] },
    { label: 'Support', rows: [
      { id: 'diagnostics', label: 'Diagnostics', description: 'Versions and provider status. No paths, prompts or tokens.', control: <CopyButton label="Copy diagnostics" onCopy={async () => {}} /> },
      { id: 'logs', label: 'Logs', description: 'Starts and failures, for bug reports.', control: <Button variant="secondary"><FolderIcon size={16} />Show folder</Button> },
    ] },
    { label: 'Reset and delete', rows: [
      { id: 'reset', label: 'Reset all settings', description: 'Keeps threads, projects, provider setup and tokens.', control: <Button variant="danger"><UndoIcon size={16} />Reset</Button> },
      { id: 'wipe', label: 'Delete all threads', description: 'Cannot be undone.', control: <Button variant="danger"><TrashIcon size={16} />Delete</Button> },
    ] },
  ];
}

const waits = (state: State) => ['available', 'downloading', 'preparing', 'ready', 'failed', 'place'].includes(state);

/** Design A: one row above the sidebar's footer, there only while a newer version is. */
function UpdateRow({ update, onOpen }: { update: Update; onOpen(): void }) {
  const { state, done, start, cancel, restart } = update;
  if (!waits(state)) return null;
  const row = (icon: ReactNode, label: string, run: (() => void) | undefined, tone = '', end?: ReactNode, action?: ReactNode) =>
    <div className="relative flex min-w-0 px-2 py-1">
      {run ? <PlainButton data-row="" onClick={run} className={`section-link w-full justify-start text-start ${tone}`}><span className="grid size-4 shrink-0 place-items-center">{icon}</span><span className="min-w-0 flex-1">{label}</span>{end}</PlainButton>
        : <div role="status" className={`section-link w-full ${action ? 'pe-9' : ''}`}><span className="grid size-4 shrink-0 place-items-center">{icon}</span><span className="min-w-0 flex-1">{label}</span>{end}</div>}
      {action && <span className="absolute end-2 top-1.5">{action}</span>}
    </div>;
  if (state === 'available') return row(<ArrowUpIcon size={16} />, `Update to ${next}`, start, 'text-info!');
  if (state === 'downloading') return row(<Spinner />, `Downloading ${next}`, undefined, '', <span className="text-xs tabular-nums text-muted">{Math.round(done / size * 100)}%</span>,
    <IconButton label="Cancel download" onClick={cancel}><XIcon size={16} /></IconButton>);
  if (state === 'preparing') return row(<Spinner />, `Preparing ${next}`, undefined);
  if (state === 'ready') return row(<RestartIcon />, 'Restart to update', restart, 'text-info!');
  if (state === 'place') return row(<ArrowUpIcon size={16} />, `Update to ${next}`, onOpen, 'text-info!');
  return row(<TriangleAlertIcon size={16} />, 'Update failed', onOpen, 'text-danger!');
}

/** Design B: the notes come first, and the dialog follows the update to its end. */
function UpdateDialog({ update, open, onClose }: { update: Update; open: boolean; onClose(): void }) {
  const { state, done, start, cancel, restart } = update;
  const { notice } = versionRow(update);
  return <Modal open={open} onOpenChange={(value) => { if (!value) onClose(); }} title={`Yokai ${next}`} initialFocus="#later">
    <div className="grid gap-4 pt-2">
      <p className="text-xs tabular-nums text-muted">You have {now}. The download is {size} MB.</p>
      <div className="grid gap-2"><h3 className="text-ui font-semibold">What’s new</h3>
        <ul className="grid gap-1 ps-4 text-ui list-disc">{notes.map((note) => <li key={note}>{note}</li>)}</ul></div>
      {notice && <Notice tone={state === 'place' ? 'caution' : 'danger'}>{notice}</Notice>}
      <div className="flex min-h-control flex-wrap items-center justify-end gap-2">
        <span role="status" className="me-auto flex items-center gap-2 text-xs tabular-nums text-muted">
          {state === 'downloading' && <><Spinner />{done} of {size} MB</>}{state === 'preparing' && <><Spinner />Checking the signature</>}{state === 'ready' && 'Also installs when you quit'}</span>
        {state === 'downloading' && <Button variant="secondary" onClick={cancel}>Cancel download</Button>}
        <Button id="later" variant="secondary" onClick={onClose}>{state === 'downloading' || state === 'preparing' ? 'Close' : 'Later'}</Button>
        {(state === 'available' || state === 'failed') && <Button variant="primary" onClick={start}>{state === 'failed' ? 'Try again' : 'Update'}</Button>}
        {state === 'ready' && <Button variant="primary" onClick={restart}>Restart</Button>}
        {state === 'place' && <Button variant="primary">Open download page</Button>}
      </div>
    </div>
  </Modal>;
}

function Window({ design, update }: { design: Design; update: Update }) {
  const [page, setPage] = useState<'home' | 'settings'>('home');
  const [auto, setAuto] = useState(true);
  const [dialog, setDialog] = useState(false);
  const [asking, setAsking] = useState(false);
  const own: Update = { ...update, restart: () => setAsking(true) };
  const waiting = waits(own.state);
  const review = design === 'b' ? () => setDialog(true) : undefined;
  const settingsLabel = design === 'c' && waiting ? `Settings, Yokai ${next} is available` : 'Settings';

  return <div className="stage-window">
    <aside className="stage-sidebar" aria-label="Sidebar">
      <div className="stage-list grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto px-2 pt-2 pb-3">
        {page === 'home' ? <>
          <PlainButton className="section-link w-full justify-start text-start"><ComposeIcon size={16} />New thread</PlainButton>
          <PlainButton className="section-link w-full justify-start text-start"><SearchIcon size={16} />Search</PlainButton>
          <div className="section-heading"><h2 className="ui-group-label">Projects</h2></div>
          <PlainButton className="section-link w-full justify-start text-start text-ink!"><FolderOpenIcon size={16} />Storefront</PlainButton>
          {threads.map((title, index) => <PlainButton key={title} aria-current={index === 0 ? 'page' : undefined} className="section-link w-full justify-start ps-8! text-start"><span className="min-w-0 truncate">{title}</span></PlainButton>)}
        </> : <>
          <PlainButton className="section-link w-full justify-start text-start" onClick={() => setPage('home')}><ArrowLeftIcon size={16} />Back to app</PlainButton>
          <SearchField className="mt-2 mb-1" label="Search settings" shortcut="/" />
          {pageSections.map(({ label, ids }) => <div key={label} className="grid gap-0.5"><div className="section-heading"><h2 className="ui-group-label">{label}</h2></div>
            {ids.map((id) => { const Icon = pages[id].icon; return <PlainButton key={id} aria-current={id === 'data' ? 'page' : undefined} className="section-link section-item w-full justify-start text-start">
              <Icon size={16} className="shrink-0" /><span className="min-w-0 flex-1">{pages[id].title}</span>
              {design === 'c' && id === 'data' && waiting && <span className="text-info"><ArrowUpIcon size={12} /></span>}</PlainButton>; })}
          </div>)}
        </>}
      </div>
      {design === 'a' && <UpdateRow update={own} onOpen={() => setPage('settings')} />}
      <div className="sidebar-footer">
        <span className="flex items-center gap-2 px-2"><span className="sidebar-brand flex items-center gap-2"><YokaiMark size={16} />yokai</span>
          {design === 'b' && waiting && <Tooltip text={`Yokai ${next} is available`} side="top"><PlainButton aria-haspopup="dialog" onClick={() => setDialog(true)}
            className="ui-press flex h-5.5 items-center gap-1 rounded-control border-0 bg-info-soft px-2 text-xs font-semibold text-info">
            {own.state === 'downloading' || own.state === 'preparing' ? <Spinner /> : own.state === 'ready' ? <RestartIcon size={12} /> : <ArrowUpIcon size={12} />}
            <span className="tabular-nums">{own.state === 'downloading' ? `${Math.round(own.done / size * 100)}%` : own.state === 'ready' ? 'Restart' : 'Update'}</span></PlainButton></Tooltip>}</span>
        <span className="flex gap-1"><IconButton label="Tools" side="top"><BlocksIcon size={16} /></IconButton>
          <IconButton label={settingsLabel} side="top" aria-pressed={page === 'settings'} dot={design === 'c' && waiting ? 'info' : undefined} onClick={() => setPage('settings')}><SettingsIcon size={16} /></IconButton></span>
      </div>
    </aside>
    <div className="stage-main">
      <header className="rule-b flex min-h-toolbar items-center gap-2 px-4 text-ui">
        {page === 'home' ? <span className="font-semibold">Add discount codes</span>
          : <><span className="text-subtle">Settings</span><ChevronRightIcon size={12} className="text-subtle" /><span className="font-semibold">Data and support</span></>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {page === 'settings' ? <section className="page-content @container"><PageHeading title={pages.data.title} description={pages.data.description} />
          <SettingSections><SettingGroups groups={settingGroups(own, auto, setAuto, review)} /></SettingSections></section>
          : <section className="page-content"><p className="text-chat">Discount codes are checked at the cart now. Percentage and fixed codes both work, and an expired code says so.</p></section>}
      </div>
    </div>
    {design === 'b' && <UpdateDialog update={own} open={dialog} onClose={() => setDialog(false)} />}
    <ConfirmDialog open={asking} title="Restart Yokai?" description="A turn is still running. Restarting stops it." confirm="Restart" onCancel={() => setAsking(false)}
      onConfirm={() => { setAsking(false); setDialog(false); update.restart(); }} />
  </div>;
}

function App() {
  const start = new URLSearchParams(location.hash.slice(1));
  const [design, setDesign] = useState<Design>((start.get('design') as Design | null) ?? 'a');
  const [state, setState] = useState<State>((start.get('state') as State | null) ?? 'available');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [done, setDone] = useState(62);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  // A state picked above holds still. One reached by a button goes on by itself.
  useEffect(() => {
    if (!playing) return;
    if (state === 'downloading') {
      const timer = setTimeout(() => { if (done + 9 >= size) setState('preparing'); else setDone(done + 9); }, 160);
      return () => clearTimeout(timer);
    }
    const next = ({ preparing: 'ready', checking: 'available' } as const)[state as 'preparing' | 'checking'];
    if (!next) return;
    const timer = setTimeout(() => setState(next), 1200);
    return () => clearTimeout(timer);
  }, [playing, state, done]);
  const go = (to: State) => { setPlaying(true); setState(to); };
  const update: Update = { state, done, check: () => go('checking'), start: () => { setDone(0); go('downloading'); }, cancel: () => go('available'), restart: () => go('current') };

  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">App updates</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Select label="State" variant="filled" align="end" value={state} items={[...states]} onValueChange={(value) => { setPlaying(false); setDone(62); setState(value as State); }} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="min-h-0 overflow-hidden"><div className="stage h-full max-w-full min-w-80 resize-x overflow-hidden"><Window design={design} update={update} /></div></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
