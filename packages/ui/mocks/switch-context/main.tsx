// Taking the conversation along when a thread changes agent. A offers it in the status line after the switch,
// B asks in the model picker as part of the switch, and C puts it in the message box, where it can be removed.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BranchIcon, Button, CircleXIcon, CornerDownLeftIcon, HandIcon, IconButton, InfoIcon, MessageIcon, PlusIcon,
  Popover, PopoverContent, PopoverTitle, PopoverTrigger, Segments, Spinner, Textarea, XIcon,
} from '../../src';
import { PickerChoices, PickerSlider, TabbedPicker } from '../tabbed-picker';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg?inline';
import codexLogo from '../../../../apps/web/src/features/sessions/assets/codex.svg?inline';
import cursorLogo from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg?inline';
import grokLogo from '../../../../apps/web/src/features/sessions/assets/grok.svg?inline';
import './style.css';

const designs = [{ value: 'a', label: 'A · Offer after' }, { value: 'b', label: 'B · Ask in picker' }, { value: 'c', label: 'C · In the message' }] as const;
const states = [{ value: 'switched', label: 'Switched' }, { value: 'long', label: 'Long thread' }, { value: 'preparing', label: 'Preparing' },
  { value: 'failed', label: 'Failed' }, { value: 'sent', label: 'Sent' }] as const;
const widths = [{ value: '100%', label: 'Wide' }, { value: '30rem', label: 'Narrow' }, { value: '24rem', label: 'Phone' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];
type Agent = 'claude' | 'codex' | 'grok' | 'cursor';

const agents: Record<Agent, { name: string; logo: string; tone: string; models: string[] }> = {
  claude: { name: 'Claude Code', logo: claudeLogo, tone: '', models: ['Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'] },
  codex: { name: 'Codex', logo: codexLogo, tone: 'logo-dark', models: ['GPT-6.3 Astra', 'GPT-6.2 Sol'] },
  grok: { name: 'Grok Build', logo: grokLogo, tone: 'logo-light', models: ['Grok 5 Code'] },
  cursor: { name: 'Cursor', logo: cursorLogo, tone: 'logo-light', models: ['Composer 3'] },
};
const home = 'claude/Opus 5.6';
const switched = 'codex/GPT-6.3 Astra';
const agentOf = (model: string) => model.split('/')[0] as Agent;
const modelOf = (model: string) => model.split('/')[1]!;

function Logo({ agent }: { agent: Agent }) {
  return <img src={agents[agent].logo} alt="" className={`size-3.5 object-contain ${agents[agent].tone}`} />;
}

const effort = ['Low', 'Medium', 'High', 'Max'].map((label) => ({ value: label, label }));
const carry = [{ value: 'include', label: 'Include' }, { value: 'fresh', label: 'Start fresh' }];

function Settings({ model, asks, onUse }: { model: string; asks: boolean; onUse(include: boolean): void }) {
  const [level, setLevel] = useState('High');
  const [choice, setChoice] = useState('include');
  return <div role="group" aria-label="Model settings" className="flex min-h-full flex-col justify-between gap-4 p-3">
    <div className="grid min-w-0 gap-3 text-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-2 font-semibold"><Logo agent={agentOf(model)} /><span>{modelOf(model)}</span>
        <span className="font-normal text-subtle">{agents[agentOf(model)].name}</span></div>
      <div className="grid min-w-0 gap-2"><span aria-hidden="true" className="text-muted">Effort</span>
        <PickerSlider label="Effort" value={level} items={effort} onValueChange={setLevel} /></div>
      {asks && <div className="grid min-w-0 gap-2"><span aria-hidden="true" className="text-muted">Conversation so far</span>
        <PickerChoices label="Conversation so far" value={choice} items={carry} onValueChange={setChoice} /></div>}
    </div>
    <Button type="button" variant="primary" onClick={() => onUse(asks && choice === 'include')}>Use model</Button>
  </div>;
}

function Picker({ design, value, from, disabled, onChange }: { design: Design; value: string; from: Agent; disabled: boolean; onChange(model: string, include: boolean): void }) {
  return <TabbedPicker label="Model" groupLabel="Agents" searchLabel="Search agents or models" value={value} disabled={disabled}
    groups={(Object.keys(agents) as Agent[]).map((id) => ({ id, label: agents[id].name, icon: <Logo agent={id} />,
      items: agents[id].models.map((name) => ({ value: `${id}/${name}`, label: name, hasOptions: true })) }))}
    triggerDetail="High" onValueChange={(next) => onChange(next, false)}
    groupChangeNotice={design === 'a' ? 'Switching agent starts a fresh session.' : undefined}
    settings={{ showForSelection: true, required: () => true, render: (model, { close }) =>
      <Settings key={model} model={model} asks={design === 'b' && agentOf(model) !== from} onUse={(include) => { close(); onChange(model, include); }} /> }} />;
}

/** Exactly what the agent is given, one press away. */
function WhatIsSent({ agent, long, children }: { agent: Agent; long: boolean; children: ReactNode }) {
  const rows = long ? [['Newest 6 messages', 'As written'], ['Older 90 messages', `Summarized by ${agents[agent].name}`]]
    : [['14 messages', 'As written']];
  return <Popover presentation="auto">
    {children}
    <PopoverContent side="top" align="end" sideOffset={8} collisionPadding={12}
      className="ui-overlay-surface ui-popup-motion ui-edge z-50 grid w-80 max-w-[calc(100vw-1.5rem)] gap-2 rounded-overlay p-3 text-xs shadow-overlay">
      <PopoverTitle className="m-0 text-ui font-semibold text-ink">Sent to {agents[agent].name}</PopoverTitle>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
        {[...rows, ['Attached files', 'Names only'], ['Commands and tool output', 'Left out']].map(([name, how]) => <div key={name} className="contents">
          <dt className="text-ink">{name}</dt><dd className="m-0 text-end text-muted">{how}</dd></div>)}
      </dl>
    </PopoverContent>
  </Popover>;
}

const small = 'min-h-6! text-xs';

function Line({ icon, alert, text, children }: { icon: ReactNode; alert?: boolean; text: string; children?: ReactNode }) {
  return <div className="composer-status ui-squircle mb-2 rounded-field border border-solid border-line p-1 text-xs">
    <div role={alert ? 'alert' : 'status'} className="flex min-h-control min-w-0 flex-wrap items-center gap-x-2 ps-3 pe-1">
      <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">{icon}</span>
      <p className="min-w-0 flex-1 basis-40 py-1 wrap-anywhere">{text}</p>
      <span className="ms-auto flex shrink-0 items-center gap-1">{children}</span>
    </div>
  </div>;
}

function Turn({ prompt, reply, agent, model, included }: { prompt: string; reply?: ReactNode; agent?: Agent; model?: string; included?: boolean }) {
  return <article aria-label="Conversation turn" className="flex min-w-0 flex-col gap-4">
    <div className="flex w-full min-w-0 flex-col items-end"><div role="group" aria-label="You" className="flex min-w-0 max-w-[80%] flex-col items-end">
      <p className="conversation-message">{prompt}</p>
      {included && <span className="mt-1 flex items-center gap-1 pe-2 text-xs text-muted"><MessageIcon size={12} />Conversation included</span>}
    </div></div>
    {reply && <div className="grid min-w-0 gap-2">
      {agent && <p className="flex flex-wrap items-center gap-2 text-xs text-subtle"><Logo agent={agent} /><span>{agents[agent].name}</span><span>{model}</span></p>}
      <div>{reply}</div>
    </div>}
  </article>;
}

function Thread({ design, state, onState }: { design: Design; state: State; onState(state: State): void }) {
  // B is asked during the switch, so it opens on the agent the thread still has.
  const [model, setModel] = useState(design === 'b' && (state === 'switched' || state === 'long') ? home : switched);
  const [include, setInclude] = useState(design !== 'a' || state !== 'switched' && state !== 'long');
  const [draft, setDraft] = useState(state === 'sent' ? '' : 'Now cover refunds with the same rounding.');
  const [sent, setSent] = useState<{ prompt: string; included: boolean; model: string } | undefined>(
    state === 'sent' ? { prompt: 'Now cover refunds with the same rounding.', included: true, model: switched } : undefined);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sent) log.current?.scrollTo({ top: log.current.scrollHeight }); }, [sent]);
  const [working, setWorking] = useState(false);
  const [long] = useState(state !== 'switched' && state !== 'sent');
  const agent = agentOf(model);
  const { name } = agents[agent];
  const from = sent ? agentOf(sent.model) : 'claude';
  const fresh = agent !== from;
  const busy = state === 'preparing';
  const failed = state === 'failed';

  function deliver(included: boolean) {
    setSent({ prompt: draft, included, model });
    setDraft('');
    setInclude(design !== 'a');
    onState('sent');
  }
  const prepare = () => { setWorking(true); onState('preparing'); };
  // The Preparing state picked above stays put to be looked at. One that was started here ends by itself.
  useEffect(() => {
    if (!working || !busy) return;
    const timer = window.setTimeout(() => { setWorking(false); deliver(true); }, 2500);
    return () => window.clearTimeout(timer);
  });
  const send = () => {
    if (!draft.trim() || busy) return;
    if (fresh && include && long) prepare();
    else deliver(fresh && include);
  };

  const sentButton = <PopoverTrigger render={<Button variant="ghost" className={small}>What is sent</Button>} />;
  const status = !fresh ? undefined
    : busy ? <Line icon={<Spinner />} text={`Summarizing older messages for ${name}`}>
      <Button variant="secondary" className={small} onClick={() => { setWorking(false); onState('long'); }}>Cancel</Button></Line>
    : failed ? <Line alert icon={<CircleXIcon size={16} className="text-danger" />} text={`${name} could not summarize the older messages. Nothing was sent.`}>
      <Button variant="secondary" className={small} onClick={prepare}>Try again</Button>
      <Button variant="ghost" className={small} onClick={() => deliver(false)}>Send without it</Button></Line>
    : design === 'c' ? undefined
    : include ? <Line icon={<MessageIcon size={16} className="text-subtle" />} text={`${name} gets this conversation with your next message.`}>
      <WhatIsSent agent={agent} long={long}>{sentButton}</WhatIsSent>
      <IconButton label="Leave conversation out" onClick={() => setInclude(false)}><XIcon size={16} /></IconButton></Line>
    : <Line icon={<InfoIcon size={16} className="text-info" />} text={`${name} has not seen this conversation.`}>
      <Button variant="secondary" className={small} onClick={() => setInclude(true)}>Include it</Button></Line>;

  return <div className="workspace-main h-full">
    <div className="workspace-header"><h2 className="min-w-0 truncate text-ui font-semibold">Round tax per line</h2></div>
    <div ref={log} className="conversation-scroll min-h-0 flex-1 overflow-auto"><div className="conversation-column flex flex-col gap-8 py-6 text-chat">
      <Turn prompt="Tax is off by a cent on some orders. Fix it." agent="claude" model="Opus 5.6"
        reply="Tax was rounded once on the order total. It is now rounded for each line in tax.ts, and the 42 checkout tests pass." />
      <Turn prompt="Keep half-even rounding, finance asked for it." reply="Done. Every line uses half-even rounding, and I added a test for the 0.005 case." />
      {sent && <Turn prompt={sent.prompt} included={sent.included} agent={agentOf(sent.model)} model={modelOf(sent.model)}
        reply={sent.included ? 'Refunds now round each line half-even, as orders do. I reused the rounding in tax.ts and added three refund tests.'
          : 'Which rounding should refunds use? I can see tax.ts rounds each line half-even. I can follow that if it is what you mean.'} />}
    </div></div>
    <div className="conversation-column shrink-0 pb-3"><section aria-label="Message composer" className="@container">
      {status}
      <form className="composer-box ui-squircle ui-focus-proxy rounded-surface bg-raised" onSubmit={(event) => { event.preventDefault(); send(); }}>
        {design === 'c' && fresh && include && <div className="flex flex-wrap gap-2 px-2 pt-2">
          <span className="attachment-chip flex h-8 min-w-0 items-center rounded-control bg-selected pe-0.5 text-xs">
            <WhatIsSent agent={agent} long={long}><PopoverTrigger render={<Button variant="ghost" className="gap-2 px-2! text-xs font-normal">
              <MessageIcon size={16} />Conversation<span className="text-subtle">{long ? 96 : 14} messages</span></Button>} /></WhatIsSent>
            <IconButton label="Remove conversation" className="hover:bg-raised!" disabled={busy} onClick={() => setInclude(false)}><XIcon size={12} /></IconButton>
          </span></div>}
        <div className="flex min-w-0 items-end gap-1 p-2">
          <IconButton label="Add"><PlusIcon size={16} /></IconButton>
          <Textarea aria-label="Message" rows={1} value={draft} placeholder="Reply" readOnly={busy} onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } }}
            className="ui-focus-delegate field-sizing-content max-h-40 min-h-control! min-w-0 flex-1 resize-none border-0 bg-transparent px-1! py-1! text-ui text-ink placeholder:text-subtle" />
          <Button type="submit" aria-label="Send message" variant={draft.trim() && !busy ? 'primary' : 'secondary'} disabled={!draft.trim() || busy}
            className="size-control shrink-0 p-0!"><CornerDownLeftIcon size={16} /></Button>
        </div>
      </form>
      <div className="flex min-w-0 items-center gap-1 px-2 pt-1">
        <IconButton label="Access: Ask"><HandIcon size={16} /></IconButton>
        <button type="button" className="ui-chip ui-press"><BranchIcon size={16} />main</button>
        {design === 'c' && fresh && !include && !busy && <Button variant="ghost" aria-label="Include conversation" title="Include conversation" className="gap-2 px-2! text-xs text-muted" onClick={() => setInclude(true)}>
          <MessageIcon size={16} /><span className="@max-md:hidden">Include conversation</span></Button>}
        <span className="flex-1" />
        <Picker design={design} value={model} from={from} disabled={busy} onChange={(next, included) => {
          setModel(next);
          if (agentOf(next) !== agent) setInclude(design === 'c' || included);
          if (failed) onState('long');
        }} />
      </div>
    </section></div>
  </div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('switched');
  const [run, setRun] = useState(0);
  const [width, setWidth] = useState<(typeof widths)[number]['value']>('100%');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex min-w-0 flex-wrap overflow-x-auto items-center gap-2 px-4 py-2">
      <Segments label="Design" value={design} options={designs} onChange={(next) => { setDesign(next); setRun(run + 1); }} />
      <Segments label="State" value={state} options={states} onChange={(next) => { setState(next); setRun(run + 1); }} />
      <Segments label="Width" value={width} options={widths} onChange={(next) => setWidth(next)} />
      <Segments label="Theme" value={theme} options={themes} onChange={(next) => setTheme(next)} />
    </header>
    <div className="mx-auto min-h-0 w-full" style={{ maxWidth: width }}><Thread key={run} design={design} state={state} onState={setState} /></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
