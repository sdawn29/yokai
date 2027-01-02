// model-menu: the model picker as one list grouped by agent, with a search field on top and the model's effort in a submenu. This is B; A, without search, was not chosen.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpIcon, IconButton, PlusIcon, Segments } from '../../src';
import { agents, loading, type Agent } from './data';
import { find, SearchPicker, start, type Chosen } from './picker';
import './style.css';

const states = [{ value: 'claude', label: 'Every agent' }, { value: 'cursor', label: 'Effort and context' }, { value: 'none', label: 'No effort' },
  { value: 'one', label: 'One agent' }, { value: 'loading', label: 'Codex loading' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type State = (typeof states)[number]['value'];
const setups: Record<State, { agents: Agent[]; model: string }> = {
  claude: { agents, model: 'claude:Opus 5.6' }, cursor: { agents, model: 'cursor:Composer 3' }, none: { agents, model: 'claude:Haiku 4.5' },
  one: { agents: agents.slice(1, 2), model: 'codex:GPT-6.3-Astra' }, loading: { agents: loading, model: 'codex' },
};

function Composer({ state }: { state: State }) {
  const setup = setups[state];
  const [chosen, setChosen] = useState<Chosen>(() => start(find(setup.agents, setup.model).model));
  return <div className="@container mx-auto flex h-full w-full max-w-3xl flex-col justify-end">
    <div className="ui-squircle flex items-center gap-1 rounded-surface bg-raised p-2">
      <IconButton label="Add"><PlusIcon size={16} /></IconButton>
      <span className="min-w-0 flex-1 text-chat text-subtle">Ask a follow-up</span>
      <IconButton label="Send message"><ArrowUpIcon size={16} /></IconButton>
    </div>
    <div className="flex min-h-control justify-end px-2 pt-1"><SearchPicker agents={setup.agents} chosen={chosen} onChoose={setChosen} /></div>
  </div>;
}

function App() {
  const [state, setState] = useState<State>('claude');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">B · With search</h1>
      <div className="max-w-full overflow-x-auto"><Segments label="State" value={state} options={states} onChange={setState} /></div>
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="min-h-0 p-4"><Composer key={state} state={state} /></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
