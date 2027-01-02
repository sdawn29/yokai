// Threads an agent suggests. B · Open, the chosen design,
// shows each message at once with its choices under it. The design is in DESIGN.md.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button, Card, ComposeIcon, IconButton, LaptopIcon, ListIcon, Loading, Notice, PencilIcon,
  SearchIcon, Segments, WorktreeIcon, XIcon,
} from '../../src';
import './style.css';

const views = [{ value: 'one', label: 'One' }, { value: 'three', label: 'Three' }, { value: 'long', label: 'Long text' }, { value: 'failed', label: 'Failed' },
  { value: 'changes', label: 'Uncommitted' }] as const;
const widths = [{ value: '48rem', label: 'Wide' }, { value: '24rem', label: 'Narrow' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type View = (typeof views)[number]['value'];
type State = 'open' | 'starting' | 'started' | 'failed' | 'dismissed';

interface Suggestion { id: string; title: string; message: string; worktree: boolean }
const refunds: Suggestion = { id: 'refunds', title: 'Cover refunds with the new rounding', worktree: true,
  message: 'Refunds in src/refund.ts still round once on the total. Orders now round each line, in src/rounding.ts.\n\nMake refunds use the same function, and add tests for a refund of one line and of a whole order.' };
const others: Suggestion[] = [
  { id: 'labels', title: 'Format price labels for each currency', worktree: true, message: 'Price labels in src/labels.ts always show two decimals. Yen has none. Read the number of decimals from the currency.' },
  { id: 'docs', title: 'Describe rounding in the README', worktree: false, message: 'Add a short section to README.md that says tax is rounded for each line, with one example.' },
];
const long: Suggestion = { id: 'long', worktree: true,
  title: 'Move every place that rounds money to the shared function, including exports, invoices and the nightly report',
  message: Array.from({ length: 9 }, (_, index) => `${index + 1}. Replace the rounding in src/reports/monthly/section-${index + 1}/totals-by-currency-and-region.ts with roundLine, and keep its tests passing.`).join('\n') };

const Place = ({ worktree }: { worktree: boolean }) => <span className="flex shrink-0 items-center gap-1 text-subtle">
  {worktree ? <WorktreeIcon size={16} /> : <LaptopIcon size={16} />}{worktree ? 'New worktree' : 'Local'}</span>;

const Message = ({ text }: { text: string }) => <p tabIndex={0} role="group" aria-label="Message" className="max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere text-ui text-muted">{text}</p>;

interface Handlers { state: State; start(): void; dismiss(): void; edit(): void; open(): void }

function Actions({ item, state, start, dismiss, edit, open }: Handlers & { item: Suggestion }) {
  if (state === 'starting') return <Loading size="line" className="min-h-control shrink-0 px-2">{item.worktree ? 'Setting up worktree' : 'Starting'}</Loading>;
  if (state === 'started') return <Button variant="secondary" className="shrink-0 text-xs" aria-label={`Open ${item.title}`} onClick={open}>Open</Button>;
  return <span className="flex shrink-0 items-center gap-1">
    <IconButton label="Edit" onClick={edit}><PencilIcon size={16} /></IconButton>
    <IconButton label="Dismiss" onClick={dismiss}><XIcon size={16} /></IconButton>
    <Button variant="secondary" className="text-xs" aria-label={`${state === 'failed' ? 'Try again' : 'Start'}: ${item.title}`} onClick={start}>{state === 'failed' ? 'Try again' : 'Start'}</Button>
  </span>;
}

/** What to know before starting, under the message it is about. */
function Notes({ item, state, view }: { item: Suggestion; state: State; view: View }) {
  if (state === 'failed') return <Notice form="line">The setup script failed with code 1. No thread was started.</Notice>;
  if (view === 'changes' && item.worktree && state === 'open') return <Notice form="line" tone="caution">Your uncommitted changes are not in a new worktree.</Notice>;
  return null;
}

function Suggestions({ view, say }: { view: View; say(text: string): void }) {
  const items = view === 'three' ? [refunds, ...others] : view === 'long' ? [long] : [refunds];
  const [states, setStates] = useState<Record<string, State>>(view === 'failed' ? { refunds: 'failed' } : {});
  const set = (id: string, state: State) => setStates((current) => ({ ...current, [id]: state }));
  const shown = items.filter(({ id }) => states[id] !== 'dismissed');
  const handlers = (item: Suggestion): Handlers => ({
    state: states[item.id] ?? 'open',
    start: () => { set(item.id, 'starting'); setTimeout(() => set(item.id, 'started'), 1600); },
    dismiss: () => { set(item.id, 'dismissed'); },
    edit: () => { say('Opens the new thread page with this filled in'); },
    open: () => { say(`Goes to “${item.title}”`); },
  });
  if (!shown.length) return null;
  return <div className="grid gap-2">{shown.map((item) => {
    const own = handlers(item);
    return <Card key={item.id} inset label={`Suggested thread: ${item.title}`} icon={<ComposeIcon size={16} className="shrink-0 text-muted" />} title={item.title}
      footer={<><span className="me-auto ps-1"><Place worktree={item.worktree} /></span><Actions item={item} {...own} /></>}>
      <div className="grid gap-2 px-3 pb-3"><Message text={item.message} /><Notes item={item} state={own.state} view={view} /></div>
    </Card>;
  })}</div>;
}

const Call = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => <p className="m-0 flex min-h-7.5 min-w-0 items-center gap-2 text-ui text-muted">{icon}<span className="min-w-0 wrap-anywhere">{children}</span></p>;

function App() {
  const [view, setView] = useState<View>('one');
  const [width, setWidth] = useState<(typeof widths)[number]['value']>('48rem');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [said, say] = useState('');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Thread tools · B · Open</h1>
      <Segments label="State" value={view} options={views} onChange={(next) => { setView(next); say(''); }} />
      <Segments label="Width" value={width} options={widths} onChange={setWidth} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="min-h-0 overflow-auto p-4">
      <div className="@container mx-auto grid max-w-full grid-cols-[minmax(0,1fr)] gap-4 text-chat" style={{ width }}>
        <p className="ui-squircle m-0 max-w-4/5 justify-self-end rounded-surface bg-raised px-4 py-2">Tax is off by a cent on some orders. Did we fix this before?</p>
                <div>
          <Call icon={<SearchIcon size={16} className="shrink-0" />}>Searched threads for <span className="text-ink">rounding</span></Call>
          <Call icon={<ListIcon size={16} className="shrink-0" />}>Read thread <span className="text-ink">Fix tax rounding</span></Call>
        </div>
        <p className="m-0">Yes, for the cart, in “Fix tax rounding”. Orders still rounded once on the total, so I made them round each line as the cart does. Refunds have the same fault. I left them alone, since they need tests of their own.</p>
        <Suggestions key={view} view={view} say={say} />
        <p role="status" className="m-0 min-h-control text-xs text-subtle">{said}</p>
      </div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
