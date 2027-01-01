// What Yokai shows while it starts. A: the spirit and its name, alone on the canvas. B: the window's own outline, with the spirit where the page will be.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BlocksIcon, Button, ComposeIcon, IconButton, PanelLeftCloseIcon, RetryIcon, SearchIcon, Segments, SettingsIcon } from '../../src';
import { WorkingYokaiMark, YokaiMark } from '../../../../apps/web/src/app/yokai-mark';
import './style.css';

const designs = [{ value: 'a', label: 'A · Spirit' }, { value: 'b', label: 'B · Outline' }] as const;
const states = [{ value: 'starting', label: 'Starting' }, { value: 'slow', label: 'Slow start' }, { value: 'open', label: 'Open' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];

const threads = ['Add discount codes', 'Explain the checkout', 'Find the slow query'];

function Brand() {
  return <span role="img" aria-label="Yokai" className="sidebar-brand"><YokaiMark size={16} />yokai</span>;
}

/** The window as it opens, drawn only to show what the loading screen gives way to. */
function Workbench({ ready }: { ready: boolean }) {
  return <div className="window-grid h-full">
    <aside className="window-sidebar flex min-w-0 flex-col bg-sidebar">
      <div className="flex min-h-toolbar items-center justify-end px-2">{ready && <IconButton label="Collapse left sidebar" side="bottom"><PanelLeftCloseIcon size={16} /></IconButton>}</div>
      <div className="min-h-0 flex-1 p-2">{ready && <div className="grid gap-px">
        <span className="section-link"><ComposeIcon size={16} />New thread</span>
        <span className="section-link"><SearchIcon size={16} />Search</span>
        <span className="px-2 pt-4 pb-1 text-xs text-subtle">Storefront</span>
        {threads.map((name) => <span key={name} className="section-link"><span className="truncate">{name}</span></span>)}
      </div>}</div>
      <footer className="sidebar-footer"><span className="sidebar-home"><Brand /></span>
        {ready && <span className="flex gap-1"><IconButton label="Tools" side="top"><BlocksIcon size={16} /></IconButton><IconButton label="Settings" side="top"><SettingsIcon size={16} /></IconButton></span>}
      </footer>
    </aside>
    <section className="grid min-w-0 place-items-center p-8">{ready && <div className="grid justify-items-center gap-4 text-center">
      <YokaiMark size={40} /><h2 className="ui-page-title m-0">What should we work on?</h2>
    </div>}</section>
  </div>;
}

/** The words keep their place while they are not shown, so the spirit never moves. */
function Words({ shown }: { shown: boolean }) {
  return <span className="startup-words text-ui text-muted" data-shown={shown || undefined}>{shown && 'Opening your threads'}</span>;
}

function Subject({ design, state }: { design: Design; state: State }) {
  const open = state === 'open';
  const slow = state === 'slow';
  return <div className="relative h-full overflow-hidden bg-canvas">
    {(open || design === 'b') && <div className="absolute inset-0"><Workbench ready={open} /></div>}
    <div role="status" aria-label={open ? undefined : 'Starting Yokai'} data-design={design} data-leaving={open || undefined} className="startup absolute inset-0">
      <div className="grid justify-items-center gap-4">
        <WorkingYokaiMark size={design === 'a' ? 64 : 40} />
        {design === 'a' && <span aria-hidden="true" className="startup-name">yokai</span>}
        <Words shown={slow} />
      </div>
    </div>
  </div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('starting');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [run, setRun] = useState<{ id: number; slow: boolean }>();
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    if (!run) return;
    setState('starting');
    const steps = run.slow ? [setTimeout(() => setState('slow'), 2000), setTimeout(() => setState('open'), 5000)] : [setTimeout(() => setState('open'), 800)];
    return () => steps.forEach(clearTimeout);
  }, [run]);
  const play = (slow: boolean) => setRun({ id: (run?.id ?? 0) + 1, slow });
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Startup</h1>
      <Button onClick={() => play(false)}><RetryIcon size={16} />Play usual start</Button>
      <Button onClick={() => play(true)}><RetryIcon size={16} />Play slow start</Button>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Segments label="State" value={state} options={states} onChange={(next) => { setRun(undefined); setState(next); }} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="min-h-0"><Subject key={run?.id} design={design} state={state} /></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
