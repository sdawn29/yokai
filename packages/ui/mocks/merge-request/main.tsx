// Merging a request from the Pull requests tab, design B: a dialog that repeats what is merged and asks how.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PullRequestIcon, Segments, Select } from '../../src';
import { Pane, states } from './pane';
import type { Host, State } from './pane';
import './style.css';

const hosts = [{ value: 'github', label: 'GitHub' }, { value: 'gitlab', label: 'GitLab' }] as const;
const widths = [{ value: '288', label: 'Narrow' }, { value: '384', label: 'Medium' }, { value: '640', label: 'Wide' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Of<T extends readonly { value: string }[]> = T[number]['value'];

function Mock() {
  const [state, setState] = useState<State>('ready');
  const [host, setHost] = useState<Host>('github');
  const [width, setWidth] = useState<Of<typeof widths>>('384');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid min-h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Merge a request</h1>
      <Select variant="filled" label="State" value={state} items={[...states]} onValueChange={(next) => setState(next as State)} />
      <Segments<Host> label="Host" value={host} options={hosts} onChange={setHost} />
      <Segments<Of<typeof widths>> label="Pane width" value={width} options={widths} onChange={setWidth} />
      <Segments<'dark' | 'light'> label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="flex justify-center p-4">
      <section aria-label="Side pane" style={{ width: Number(width) }} className="flex h-[46rem] max-w-full flex-col overflow-hidden rounded-overlay border border-solid border-line">
        <div className="rule-b flex items-center p-2"><span className="flex h-7 items-center gap-2 rounded-control bg-selected px-2 text-ui"><PullRequestIcon size={16} />Pull requests</span></div>
        <Pane key={`${state} ${host}`} state={state} host={host} />
      </section>
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
