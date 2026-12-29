// tool-context: tool calls that read the same from every agent. A is what the app has: a bare log on a thread line.
// C opens an outlined accordion card under the line. D outlines the line and its calls together as one card.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger, Segments } from '../../src';
import { call, callsFor, read } from './calls';
import type { Agent, Call, State } from './calls';
import { Items } from './card';
import { Chevron, Counts, Failed, Group, phaseIcons, row, Row, thread } from './rows';
import { byPhase, headline, phaseOf } from './words';
import './style.css';

const designs = [{ value: 'c', label: 'C · Card below' }, { value: 'd', label: 'D · One card' }, { value: 'a', label: 'A · Today' }] as const;
const agents = [{ value: 'claude', label: 'Claude Code' }, { value: 'codex', label: 'Codex' }, { value: 'cursor', label: 'Cursor' }, { value: 'grok', label: 'Grok Build' }, { value: 'local', label: 'Local model' }] as const;
const states = [{ value: 'finished', label: 'Finished' }, { value: 'running', label: 'Running' }, { value: 'failed', label: 'Failed' }, { value: 'long', label: 'Long text' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];

const edge = 'ui-squircle overflow-hidden rounded-field border border-solid';

function Work({ design, calls, open: startOpen = false }: { design: Design; calls: Call[]; open?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const live = calls.some(({ status }) => status === 'in_progress');
  const groups = byPhase(calls);
  // The line above has said what one group would say again.
  const rows = groups.length === 1 ? groups[0]!.map((item) => [item]) : groups;
  const Icon = phaseIcons[(['change', 'run', 'tool', 'agent', 'web', 'explore'] as const).find((phase) => calls.some((item) => phaseOf(item) === phase))!];
  // D always has its border, clear while closed, so opening moves nothing.
  const frame = design === 'd' ? `-mx-3 ${edge} ${open ? 'border-line' : 'border-transparent'}` : '-mx-2';
  const trigger = design === 'd' ? `px-3 ${open ? 'rounded-none' : ''}` : '';
  return <Collapsible open={open} onOpenChange={setOpen} className={`min-w-0 ${frame}`}>
    <CollapsibleTrigger className={`group ${row} ${trigger} hover:bg-raised hover:text-ink aria-expanded:text-ink after:hidden`}>
      <Icon size={16} className="shrink-0 text-subtle" />
      <span className={`min-w-0 truncate ${live ? 'activity-shimmer' : ''}`}>{live ? 'Working' : headline(calls)}</span>
      {live && <Counts calls={calls} />}<Failed calls={calls} /><Chevron />
      {live && <span className="ms-auto shrink-0 tabular-nums text-subtle">41s</span>}
    </CollapsibleTrigger>
    <CollapsiblePanel>
      {design === 'a' ? <ol className={thread}>{rows.map((group) => <li key={group[0]!.id} className="min-w-0">
        {group.length === 1 ? <Row call={group[0]!} /> : <Group calls={group} />}
      </li>)}</ol>
        : design === 'c' ? <div className={`mx-2 mt-1 ${edge} border-line`}><Items groups={rows} /></div>
          : <div className="rule-t"><Items groups={rows} /></div>}
    </CollapsiblePanel>
  </Collapsible>;
}

const earlier = [call({ action: 'search', subject: 'mkdtemp', place: 'apps/desktop', result: '3 matches' }, { title: 'Grep mkdtemp' }), read('helpers.ts', 48), read('setup.ts', 31)];

function App() {
  const [design, setDesign] = useState<Design>('c');
  const [agent, setAgent] = useState<Agent>('claude');
  const [state, setState] = useState<State>('finished');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const [calls, setCalls] = useState(() => callsFor('claude', 'finished'));
  const pick = (nextAgent: Agent, nextState: State) => { setAgent(nextAgent); setState(nextState); setCalls(callsFor(nextAgent, nextState)); };
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Tool calls</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <div className="max-w-full overflow-x-auto"><Segments label="Agent" value={agent} options={agents} onChange={(value) => pick(value, state)} /></div>
      <Segments label="State" value={state} options={states} onChange={(value) => pick(agent, value)} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="min-h-0 overflow-auto p-4">
      <div className="mx-auto grid max-w-3xl min-w-0 grid-cols-[minmax(0,1fr)] gap-3 text-ui">
        <Work key={`${design}-earlier`} design={design} calls={earlier} />
        <p>I’ll look at the ticket and find what the two tests share.</p>
        <Work key={`${design}-${calls[0]!.id}`} design={design} calls={calls} open />
        {state !== 'running' && <p>Each test now makes its own folder, so nothing is left behind for the next run.</p>}
      </div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
