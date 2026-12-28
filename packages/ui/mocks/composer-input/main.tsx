import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Segments, Select } from '../../src';
import { Composer } from './composer';
import type { Look } from './composer';
import type { Config } from '../composer-one/composer';
import { groups as before, planFact } from '../composer-one/states';
import './style.css';

const folders = [
  { name: 'One folder', note: 'The button is the branch, and opens the branches at once.', config: { project: 'yokai' } },
  { name: 'Several folders', note: 'All on one branch, so it is named once. The button opens the folders, each with its own branch.', config: {} },
  { name: 'Different branches', note: 'No single name is true, so it says how many folders there are.', config: { branches: { web: 'fix/tax-rounding' } } },
  { name: 'Several, new worktree', note: 'The button opens which folders are copied and which are edited in place.', config: { place: 'worktree' as const } },
  { name: 'Several, in a thread', note: 'The same rule, in the row below.', config: { started: true, branches: { web: 'fix/tax-rounding' } } },
];
const groups = [{ name: 'Folders', states: folders }, ...before.map((group) => ({ ...group, states: group.states.map((state) => ({ ...state, note: state.note.replace('the footer', 'the row below') })) }))];
type Phase = 'new' | 'working' | 'asking' | 'finishing' | 'rest';
type Line = { mine: boolean; text: string };
/** One thread from first message to finished reply. */
function Live({ look }: { look: Look }) {
  const [phase, setPhase] = useState<Phase>('new');
  const [lines, setLines] = useState<Line[]>([]);
  const [queued, setQueued] = useState<string>();
  const say = (text: string, mine = false) => setLines((all) => [...all, { mine, text }]);
  useEffect(() => {
    if (phase !== 'working' && phase !== 'finishing') return;
    const timer = setTimeout(() => {
      if (phase === 'working') return setPhase('asking');
      say('Done. The tests pass.');
      if (queued) { say(queued, true); setQueued(undefined); setPhase('working'); } else setPhase('rest');
    }, phase === 'working' ? 6000 : 4000);
    return () => clearTimeout(timer);
  }, [phase, queued]);
  const running = phase !== 'new' && phase !== 'rest';
  const config: Config = { started: phase !== 'new', ...(running && { running: 'queue' as const }),
    facts: running ? [planFact, ...(queued ? [{ tone: 'queued' as const, name: 'Queued', text: queued, actions: ['Edit'], removable: true }] : [])] : [],
    ...(phase === 'asking' && { request: { kind: 'command' as const, command: 'pnpm test', folder: 'storefront/api' } }) };
  return <Stage lines={lines} empty="Send a message to see a whole reply: working, asking, finished.">
    <Composer look={look} config={config} onStop={() => { say('Stopped.'); setQueued(undefined); setPhase('rest'); }}
      onSend={(text) => { if (running) setQueued(text); else { say(text, true); setPhase('working'); } }}
      onAnswer={(yes) => { say(yes ? 'Running the tests.' : 'Going on without running it.'); setPhase('finishing'); }} />
  </Stage>;
}

function Stage({ lines, empty, children }: { lines: Line[]; empty?: string; children: React.ReactNode }) {
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [lines]);
  return <div className="flex h-full min-h-0 flex-col gap-4">
    <div ref={log} role="log" aria-label="Conversation" className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <span className="flex-1" />{!lines.length && empty && <p className="pb-4 text-center text-xs text-subtle">{empty}</p>}
      {lines.map(({ mine, text }, index) => <p key={index} className={`max-w-[80%] text-chat whitespace-pre-wrap wrap-anywhere ${mine ? 'self-end rounded-surface bg-raised px-4 py-2' : 'text-muted'}`}>{text}</p>)}
    </div>{children}
  </div>;
}

const said: Line[] = [{ mine: true, text: 'Add discount codes to checkout' }, { mine: false, text: 'Codes are stored per shop, and checkout reads them from the cart. I will add them there.' }];
const looks: { value: Look; label: string; note: string }[] = [
  { value: 'chips', label: 'Choices', note: 'Project, place and branch are each one press, softly outlined, as is the status line. After the first message they fold into the row below.' },
  { value: 'calm', label: 'Settled', note: 'One button above. After the first message it moves to the row below.' },
  { value: 'split', label: 'Split', note: 'As before: always above, in an outlined box.' },
  { value: 'tray', label: 'Tray', note: 'In the app now.' },
];
const compared = ['One folder', 'Several folders', 'In a thread', 'Following a plan'];
const widths = { wide: 736, pane: 480, phone: 360 } as const;
const all = groups.flatMap(({ states }) => states);

function App() {
  const from = decodeURIComponent(location.hash.slice(1));
  const [chosen, setChosen] = useState(from || 'Compare');
  const [look, setLook] = useState<Look>('chips');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [width, setWidth] = useState<keyof typeof widths>('wide');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const choose = (name: string) => { setChosen(name); history.replaceState(null, '', `#${encodeURIComponent(name)}`); };
  const state = all.find(({ name }) => name === chosen);
  const size = { maxWidth: widths[width] };
  const item = (name: string) => <button key={name} type="button" className="state" aria-current={chosen === name} onClick={() => choose(name)}>{name}</button>;
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)]">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2 md:col-span-2"><h1 className="me-auto text-ui font-semibold">Composer</h1>
      <span className="md:hidden"><Select label="State" value={chosen} items={['Compare', 'All states', 'Try it', ...all.map(({ name }) => name)].map((value) => ({ value, label: value }))} onValueChange={choose} /></span>
      {chosen !== 'Compare' && <Segments label="Look" value={look} options={looks} onChange={(value) => setLook(value)} />}
      <Segments label="Width" value={width} options={[{ value: 'wide', label: 'Window' }, { value: 'pane', label: 'Narrow' }, { value: 'phone', label: 'Phone' }]} onChange={(value) => setWidth(value)} />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(value) => setTheme(value)} />
    </header>
    <nav aria-label="States" className="hidden min-h-0 overflow-auto p-2 md:block" style={{ borderInlineEnd: 'var(--ui-rule-width) solid var(--color-line)' }}>
      {item('Compare')}{item('All states')}{item('Try it')}
      {groups.map(({ name, states }) => <section key={name} className="mt-3"><h2 className="ui-group-label px-2 py-1">{name}</h2>{states.map((entry) => item(entry.name))}</section>)}
    </nav>
    {chosen === 'Compare' ? <div className="min-h-0 overflow-auto p-4 pb-12"><div className="mx-auto grid w-full gap-12" style={size}>
      {looks.map(({ value, label, note }) => <section key={value} className="grid min-w-0 gap-6"><h2 className="px-4 text-xs font-normal text-subtle"><span className="font-semibold text-ink">{label}</span> {note}</h2>
        {compared.map((name) => <Composer key={name} look={value} config={all.find((state) => state.name === name)!.config} />)}</section>)}
    </div></div> : chosen === 'Try it' ? <div className="min-h-0 p-4 pb-6"><div className="mx-auto h-full w-full" style={size}><Live look={look} /></div></div>
      : state ? <div key={state.name} className="flex min-h-0 flex-col p-4 pb-6"><p className="pb-2 text-center text-xs text-subtle">{state.note}</p>
        <div className="mx-auto min-h-0 w-full flex-1" style={size}><Stage lines={state.config.started ? said : []}><Composer look={look} config={state.config} /></Stage></div></div>
      : <div className="min-h-0 overflow-auto p-4 pb-12"><div className="mx-auto grid w-full gap-12" style={size}>
        {groups.map(({ name, states }) => <section key={name} className="grid min-w-0 gap-8"><h2 className="ui-page-title pt-4">{name}</h2>
          {states.map((entry) => <div key={entry.name} className="grid min-w-0 gap-2"><p className="px-4 text-xs text-subtle"><span className="font-semibold text-ink">{entry.name}</span> {entry.note}</p><Composer look={look} config={entry.config} /></div>)}
        </section>)}</div></div>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
