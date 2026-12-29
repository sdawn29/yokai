// tool-context: tool calls that read the same from every agent. A groups them by what the agent was doing, B keeps one row per call.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, FileTextIcon, FileTypeIcon, FolderIcon, GlobeIcon, SearchIcon, Segments, StatusLabel, TerminalIcon, WrenchIcon,
} from '../../src';
import { callKind, groupCalls, summarizeCalls } from './before';
import { callsFor } from './calls';
import type { Agent, Call, State } from './calls';
import { Chevron, Counts, Detail, Failed, Fold, Group, phaseIcons, row, Row, thread } from './rows';
import { byPhase, headline, phaseOf } from './words';
import './style.css';

const designs = [{ value: 'a', label: 'A · Phases' }, { value: 'b', label: 'B · Rows' }, { value: 'today', label: 'Today' }] as const;
const agents = [{ value: 'claude', label: 'Claude Code' }, { value: 'codex', label: 'Codex' }, { value: 'cursor', label: 'Cursor' }, { value: 'grok', label: 'Grok Build' }, { value: 'local', label: 'Local model' }] as const;
const states = [{ value: 'finished', label: 'Finished' }, { value: 'running', label: 'Running' }, { value: 'failed', label: 'Failed' }, { value: 'long', label: 'Long text' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];

const oldIcons = { read: FileTextIcon, edit: ComposeIcon, execute: TerminalIcon, browse: GlobeIcon, search: SearchIcon, list: FolderIcon, other: WrenchIcon };
const oldName = (call: Call) => (call.kind === 'execute' ? call.command : call.kind && call.paths?.[0]?.path.split('/').pop()) ?? call.title;
function OldIcon({ call }: { call: Call }) {
  const Icon = oldIcons[callKind(call)];
  return <Icon size={16} className="shrink-0 text-subtle" />;
}

function OldRow({ call }: { call: Call }) {
  const Icon = oldIcons[callKind(call)];
  const target = call.kind === 'execute' ? call.command : call.kind && call.paths?.[0]?.path.split('/').pop();
  const [active, done, other] = call.kind === 'read' ? ['Reading', 'Read', 'Read'] : call.kind === 'edit' ? ['Editing', 'Edited', 'Edit'] : ['Running', 'Ran', 'Run'];
  const failed = call.status === 'failed';
  return <Fold open={failed || (call.status === 'in_progress' && call.kind === 'execute')} label={<>
    <Icon size={16} className={`shrink-0 ${failed ? 'text-danger' : 'text-subtle'}`} />
    {target ? <><span className={`shrink-0 ${call.status === 'in_progress' ? 'activity-shimmer' : ''}`}>{call.status === 'in_progress' ? active : failed ? other : done}</span>
      {call.kind !== 'execute' && <FileTypeIcon path={target} />}<span className="min-w-0 truncate font-mono text-subtle">{target}</span></>
      : <span className={`min-w-0 truncate ${call.status === 'in_progress' ? 'activity-shimmer' : ''}`}>{call.title}</span>}
    <Counts calls={[call]} />{failed && <StatusLabel indicator="failed">Failed</StatusLabel>}
  </>}>{call.say.detail && <Detail text={call.say.detail} />}</Fold>;
}

function Work({ design, calls }: { design: Design; calls: Call[] }) {
  const live = calls.find(({ status }) => status === 'in_progress');
  const today = design === 'today';
  const groups = today ? groupCalls(calls, [], new Set(calls.map(({ id }) => id))) as Call[][] : design === 'a' ? byPhase(calls) : calls.map((call) => [call]);
  // The line above has said what one group would say again.
  const rows = groups.length === 1 ? groups[0]!.map((call) => [call]) : groups;
  const Icon = today ? (calls.some(({ kind }) => kind === 'edit') ? ComposeIcon : WrenchIcon) : phaseIcons[(['change', 'run', 'tool'] as const).find((phase) => calls.some((call) => phaseOf(call) === phase))!];
  return <Collapsible defaultOpen className="-mx-2 min-w-0">
    <CollapsibleTrigger className={`group ${row} hover:bg-raised hover:text-ink aria-expanded:text-ink after:hidden`}>
      <Icon size={16} className="shrink-0 text-subtle" />
      <span className={`min-w-0 truncate ${live ? 'activity-shimmer' : ''}`}>{live ? 'Working' : today ? summarizeCalls(calls) : headline(calls)}</span>
      {live && <Counts calls={calls} />}<Failed calls={calls} /><Chevron />
      {live && <span className="ms-auto shrink-0 tabular-nums text-subtle">41s</span>}
    </CollapsibleTrigger>
    <CollapsiblePanel><ol className={thread}>{rows.map((group) => <li key={group[0]!.id} className="min-w-0">
      {group.length === 1 ? today ? <OldRow call={group[0]!} /> : <Row call={group[0]!} />
        : today ? <Fold label={<><OldIcon call={group[0]!} /><span className="shrink-0">{summarizeCalls(group)}</span>
          <span className="min-w-0 truncate font-mono text-subtle">{group.slice(0, 2).map(oldName).join(', ')}</span>{group.length > 2 && <span className="shrink-0 text-caption text-subtle">+{group.length - 2} more</span>}<Counts calls={group} /></>}>
          <ul className={thread}>{group.map((call) => <li key={call.id}><OldRow call={call} /></li>)}</ul></Fold>
          : <Group calls={group} />}
    </li>)}</ol></CollapsiblePanel>
  </Collapsible>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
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
        <p>I’ll look at the ticket and find what the two tests share.</p>
        <Work key={`${design}-${calls[0]!.id}`} design={design} calls={calls} />
        {state !== 'running' && <p>Each test now makes its own folder, so nothing is left behind for the next run.</p>}
      </div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
