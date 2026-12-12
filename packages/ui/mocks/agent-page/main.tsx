import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger,
  SegmentedControl, SegmentedControlItem, StatusLabel, Switch,
} from '../../src';
import claude from './claude.svg';
import today from './today.png';
import './style.css';

const steps = [
  { title: 'Claude Code ACP bridge', detail: 'Connects Yokai to Claude Code.', command: 'npm install --global --prefix ~/.local @agentclientprotocol/claude-agent-acp@0.116.0', action: 'Install' },
  { title: 'Claude Code CLI', detail: 'Used to sign in. Run Anthropic’s installer in a terminal.', command: 'curl -fsSL https://claude.ai/install.sh | bash' },
  { title: 'Sign in', detail: 'Run this in a terminal. Yokai does not read your account.', command: 'claude auth login' },
];
const path = '~/.local/bin/claude-agent-acp';

function Tile({ size = 'size-10' }: { size?: string }) {
  return <span className={'grid shrink-0 place-items-center rounded-field bg-raised ' + size}><img src={claude} alt="" className="size-5" /></span>;
}
function Back() {
  return <Button className="-ms-2 w-fit gap-1 px-2 text-xs text-muted hover:bg-raised hover:text-ink"><ChevronLeftIcon size={13} />All providers</Button>;
}
function Command({ text }: { text: string }) {
  return <div className="flex min-w-0 items-start gap-2 rounded-field bg-inset px-3 py-2 font-mono text-xs leading-5">
    <span aria-hidden="true" className="text-subtle">$</span><code className="min-w-0 flex-1 wrap-anywhere text-ink">{text}</code>
    <Button className="shrink-0 rounded-md px-1.5 font-sans text-caption text-subtle hover:bg-raised hover:text-ink">Copy</Button>
  </div>;
}
function Enable({ label = false }: { label?: boolean }) {
  const [on, setOn] = useState(true);
  return <span className="flex items-center gap-2 text-xs text-muted">{label && (on ? 'Enabled' : 'Disabled')}<Switch aria-label="Enable Claude Code" checked={on} onCheckedChange={setOn} /></span>;
}
function Label({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="flex min-h-control items-center justify-between gap-2"><h3 className="m-0 text-caption font-semibold text-subtle">{children}</h3>{action}</div>;
}
function Again() {
  return <Button variant="ghost" className="text-xs text-muted">Check again</Button>;
}
function Fact({ name, children, action }: { name: string; children: ReactNode; action?: ReactNode }) {
  return <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-1.5 text-xs">
    <span className="w-24 shrink-0 text-subtle">{name}</span><span className="min-w-0 flex-1 wrap-anywhere text-ink">{children}</span>{action}
  </div>;
}
function Step({ index, done, next }: { index: number; done: boolean; next: boolean }) {
  return done ? <CircleCheckIcon size={18} className="shrink-0 text-positive" />
    : <span className={'grid size-4.5 shrink-0 place-items-center rounded-full text-caption tabular-nums ' + (next ? 'bg-ink text-canvas font-semibold' : 'bg-raised text-subtle')}>{index + 1}</span>;
}

/** A: identity and switch in the header; a checklist that opens only the step you are on. */
function Checklist({ ready }: { ready: boolean }) {
  return <div className="grid gap-5">
    <Back />
    <header className="flex items-center gap-3">
      <Tile />
      <div className="min-w-0 flex-1">
        <h1 className="m-0 text-xl leading-7 font-semibold">Claude Code</h1>
        <StatusLabel indicator={ready ? 'on' : 'attention'}>{ready ? 'Ready' : 'Not installed'}</StatusLabel>
      </div>
      <Enable label />
    </header>
    <section className="grid gap-1.5">
      <Label action={<Again />}>{ready ? 'Setup' : 'Setup · 0 of 3 done'}</Label>
      <ol className="m-0 list-none overflow-hidden rounded-field border border-solid border-line p-0">
        {steps.map((step, index) => <li key={step.title} className={index ? 'rule-t' : undefined}>
          <Collapsible defaultOpen={!ready && index === 0}>
            <CollapsibleTrigger className="group ui-focus-inside flex min-h-11 w-full items-center gap-3 px-3.5 text-start hover:bg-raised/50 after:hidden">
              <Step index={index} done={ready} next={index === 0} />
              <span className="min-w-0 flex-1 text-ui font-medium">{step.title}</span>
              <ChevronRightIcon size={12} className="text-subtle group-aria-expanded:rotate-90" />
            </CollapsibleTrigger>
            <CollapsiblePanel><div className="grid gap-2 pe-3.5 pb-3 ps-11.5">
              <p className="m-0 text-xs text-muted">{step.detail}</p>
              <Command text={step.command} />
              <div className="flex justify-end gap-1.5"><Button variant="ghost" className="text-xs">Guide</Button>{step.action && <Button variant="primary">{step.action}</Button>}</div>
            </div></CollapsiblePanel>
          </Collapsible>
        </li>)}
      </ol>
    </section>
    <section className="grid gap-1.5">
      <Label>Details</Label>
      <div className="overflow-hidden rounded-field border border-solid border-line">
        <Fact name="Executable" action={<Button variant="secondary" className="text-xs">Choose file</Button>}><code className="font-mono">{path}</code></Fact>
        <div className="rule-t"><Fact name="Runs">Through its own command-line tool on this computer.</Fact></div>
      </div>
    </section>
  </div>;
}

/** B: one thing to do next, large; everything else is a quiet line. */
function NextStep({ ready }: { ready: boolean }) {
  return <div className="grid gap-5">
    <Back />
    <header className="grid justify-items-center gap-2 text-center">
      <Tile size="size-14" />
      <h1 className="m-0 text-xl leading-7 font-semibold">Claude Code</h1>
      <StatusLabel tint indicator={ready ? 'on' : 'attention'}>{ready ? 'Ready' : 'Not installed'}</StatusLabel>
    </header>
    {ready ? <div className="flex items-center gap-3 rounded-surface bg-sidebar p-4">
      <CheckIcon size={16} className="text-positive" />
      <p className="m-0 flex-1 text-ui">Claude Code is set up and offered in the model picker.</p>
      <Button variant="primary">New thread</Button>
    </div> : <div className="grid gap-3 rounded-surface bg-sidebar p-4">
      <div className="flex items-baseline justify-between gap-2"><h2 className="m-0 text-sm font-semibold">Install the ACP bridge</h2><span className="text-caption text-subtle">Step 1 of 3</span></div>
      <div className="grid grid-cols-3 gap-1" aria-hidden="true"><span className="h-1 rounded-sm bg-ink" /><span className="h-1 rounded-sm bg-raised" /><span className="h-1 rounded-sm bg-raised" /></div>
      <p className="m-0 text-ui text-muted">{steps[0]!.detail}</p>
      <Command text={steps[0]!.command} />
      <div className="flex justify-end gap-1.5"><Again /><Button variant="secondary">Guide</Button><Button variant="primary">Install</Button></div>
    </div>}
    <div className="overflow-hidden rounded-field border border-solid border-line">
      {!ready && steps.slice(1).map((step, index) => <div key={step.title} className={index ? 'rule-t' : undefined}>
        <Fact name={'Step ' + (index + 2)}>{step.title}</Fact></div>)}
      <div className={ready ? undefined : 'rule-t'}><Fact name="Enabled" action={<Enable />}>Offered in the model picker</Fact></div>
      <div className="rule-t"><Fact name="Executable" action={<Button variant="secondary" className="text-xs">Choose file</Button>}><code className="font-mono">{path}</code></Fact></div>
    </div>
  </div>;
}

/** C: the work on the left, the facts in a column beside it. */
function TwoColumns({ ready }: { ready: boolean }) {
  return <div className="grid gap-5">
    <Back />
    <header className="flex items-center gap-3"><Tile /><div><h1 className="m-0 text-xl leading-7 font-semibold">Claude Code</h1>
      <p className="m-0 text-xs text-muted">Runs through its own command-line tool on this computer.</p></div></header>
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_13rem]">
      <section className="grid min-w-0 gap-4">
        <Label action={<Again />}>Setup</Label>
        {steps.map((step, index) => <div key={step.title} className="flex gap-3">
          <Step index={index} done={ready} next={index === 0} />
          <div className="grid min-w-0 flex-1 gap-1.5">
            <p className="m-0 text-ui font-medium">{step.title}</p>
            {!ready && <><p className="m-0 text-xs text-muted">{step.detail}</p><Command text={step.command} />
              {step.action && <div><Button variant="primary">{step.action}</Button></div>}</>}
          </div>
        </div>)}
      </section>
      <aside className="grid gap-3 rounded-surface bg-sidebar p-3.5 text-xs">
        <div className="flex items-center justify-between gap-2"><span className="text-subtle">Status</span><StatusLabel indicator={ready ? 'on' : 'attention'}>{ready ? 'Ready' : 'Not installed'}</StatusLabel></div>
        <div className="flex items-center justify-between gap-2"><span className="text-subtle">Enabled</span><Enable /></div>
        <div className="rule-t grid gap-1.5 pt-3"><span className="text-subtle">Executable</span><code className="wrap-anywhere font-mono text-ink">{path}</code>
          <Button variant="secondary" className="justify-center text-xs">Choose file</Button></div>
      </aside>
    </div>
  </div>;
}

const options = [
  { key: 'A', name: 'Checklist', note: 'Switch in the header; only the step you are on is open.', Body: Checklist },
  { key: 'B', name: 'Next step', note: 'One thing to do, shown large; the rest stays quiet.', Body: NextStep },
  { key: 'C', name: 'Two columns', note: 'Setup on the left, status and executable beside it.', Body: TwoColumns },
];

function Mock() {
  const [state, setState] = useState('setup');
  return <main className="mx-auto grid max-w-3xl gap-10 px-5 py-6">
    <header className="grid gap-2">
      <h1 className="m-0 text-xl font-semibold">Agent detail page</h1>
      <p className="m-0 text-ui text-muted">Claude Code is the example. Switch the state to see each design before and after setup.</p>
      <SegmentedControl aria-label="Provider state" value={state} onValueChange={(value) => setState(String(value))} className="ui-inset inline-flex w-fit gap-0.5 p-0.5">
        {[['setup', 'Needs setup'], ['ready', 'Ready']].map(([value, label]) => <SegmentedControlItem key={value} value={value!}
          className="ui-control min-h-control rounded-control px-3 text-xs text-muted aria-checked:bg-selected aria-checked:text-ink">{label}</SegmentedControlItem>)}
      </SegmentedControl>
    </header>
    {options.map(({ key, name, note, Body }) => <section key={key} id={key} aria-label={name} className="grid gap-4">
      <h2 className="rule-b m-0 pb-2 text-ui font-semibold">{key}. {name} <span className="font-normal text-subtle">· {note}</span></h2>
      <div className="mx-auto w-full max-w-2xl"><Body key={state} ready={state === 'ready'} /></div>
    </section>)}
    <section aria-label="Today" className="grid gap-2">
      <h2 className="rule-b m-0 pb-2 text-ui font-semibold">Today, for comparison</h2>
      <img src={today} alt="The current Claude Code settings page" className="w-full rounded-field" />
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
