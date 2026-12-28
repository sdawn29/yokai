// MOCK_NAME: say in one line what is being designed, and how A and B differ.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EmptyState, Segments } from '../../src';
import './style.css';

const designs = [{ value: 'a', label: 'A · Name' }, { value: 'b', label: 'B · Name' }] as const;
const states = [{ value: 'normal', label: 'Normal' }, { value: 'empty', label: 'Empty' }, { value: 'long', label: 'Long text' }, { value: 'failed', label: 'Failed' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];

function Subject({ design, state }: { design: Design; state: State }) {
  return <EmptyState title={`Design ${design.toUpperCase()}, ${state}`} />;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('normal');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">MOCK_NAME</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Segments label="State" value={state} options={states} onChange={setState} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="min-h-0 overflow-auto p-4">
      <div className="@container h-full max-w-full min-w-80 resize-x overflow-auto"><Subject design={design} state={state} /></div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
