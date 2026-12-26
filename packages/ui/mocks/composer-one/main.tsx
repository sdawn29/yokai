import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Segments, Select } from '../../src';
import { Composer } from './composer';
import type { Config } from './composer';
import { groups, planFact } from './states';
import './style.css';

type Phase = 'new' | 'working' | 'asking' | 'finishing' | 'rest';
type Line = { mine: boolean; text: string };
/** One thread from first message to finished reply. */
function Live() {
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
    <Composer config={config} onStop={() => { say('Stopped.'); setQueued(undefined); setPhase('rest'); }}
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
const widths = { wide: 736, pane: 480, phone: 360 } as const;
const all = groups.flatMap(({ states }) => states);

function App() {
  const from = decodeURIComponent(location.hash.slice(1));
  const [chosen, setChosen] = useState(from || 'All states');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [width, setWidth] = useState<keyof typeof widths>('wide');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const choose = (name: string) => { setChosen(name); history.replaceState(null, '', `#${encodeURIComponent(name)}`); };
  const state = all.find(({ name }) => name === chosen);
  const size = { maxWidth: widths[width] };
  const item = (name: string) => <button key={name} type="button" className="state" aria-current={chosen === name} onClick={() => choose(name)}>{name}</button>;
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)]">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2 md:col-span-2"><h1 className="me-auto text-ui font-semibold">Composer</h1>
      <span className="md:hidden"><Select label="State" value={chosen} items={['All states', 'Try it', ...all.map(({ name }) => name)].map((value) => ({ value, label: value }))} onValueChange={choose} /></span>
      <Segments label="Width" value={width} options={[{ value: 'wide', label: 'Window' }, { value: 'pane', label: 'Narrow' }, { value: 'phone', label: 'Phone' }]} onChange={(value) => setWidth(value)} />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(value) => setTheme(value)} />
    </header>
    <nav aria-label="States" className="hidden min-h-0 overflow-auto p-2 md:block" style={{ borderInlineEnd: 'var(--ui-rule-width) solid var(--color-line)' }}>
      {item('All states')}{item('Try it')}
      {groups.map(({ name, states }) => <section key={name} className="mt-3"><h2 className="ui-group-label px-2 py-1">{name}</h2>{states.map((entry) => item(entry.name))}</section>)}
    </nav>
    {chosen === 'Try it' ? <div className="min-h-0 p-4 pb-6"><div className="mx-auto h-full w-full" style={size}><Live /></div></div>
      : state ? <div key={state.name} className="flex min-h-0 flex-col p-4 pb-6"><p className="pb-2 text-center text-xs text-subtle">{state.note}</p>
        <div className="mx-auto min-h-0 w-full flex-1" style={size}><Stage lines={state.config.started ? said : []}><Composer config={state.config} /></Stage></div></div>
      : <div className="min-h-0 overflow-auto p-4 pb-12"><div className="mx-auto grid w-full gap-12" style={size}>
        {groups.map(({ name, states }) => <section key={name} className="grid min-w-0 gap-8"><h2 className="ui-page-title pt-4">{name}</h2>
          {states.map((entry) => <div key={entry.name} className="grid min-w-0 gap-2"><p className="px-4 text-xs text-subtle"><span className="font-semibold text-ink">{entry.name}</span> {entry.note}</p><Composer config={entry.config} /></div>)}
        </section>)}</div></div>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
