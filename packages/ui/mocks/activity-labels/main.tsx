import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  CheckIcon, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ComposeIcon, FileTextIcon,
  SegmentedControl, SegmentedControlItem, TerminalIcon,
} from '../../src';
import './style.css';

function Chevron({ size }: { size: number }) {
  return <span aria-hidden="true" className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none">
    <ChevronRightIcon size={size} />
  </span>;
}

/** The line that stands for a finished turn's work. */
function Summary({ chevron, label, detail, time, children }: {
  chevron?: boolean; label: string; detail?: ReactNode; time?: string; children: ReactNode;
}) {
  return <Collapsible className="-mx-2 min-w-0">
    <CollapsibleTrigger className="group ui-focus-inside after:hidden flex min-h-control w-full min-w-0 items-center gap-x-2 rounded-control px-2 py-1 text-start text-xs text-muted hover:bg-white/4 hover:text-ink aria-expanded:text-ink">
      {chevron && <Chevron size={14} />}
      <span className="min-w-0 truncate">{label}</span>
      {detail}
      {time && <span className="ms-auto shrink-0 tabular-nums text-subtle">{time}</span>}
    </CollapsibleTrigger>
    <CollapsiblePanel><div className="px-2 pt-1 pb-2 text-xs text-muted">{children}</div></CollapsiblePanel>
  </Collapsible>;
}

function Row({ icon, title, meta, chevron, outlined, proposed, solo, open, details, children }: {
  icon: ReactNode; title: ReactNode; meta?: ReactNode; chevron?: boolean; outlined?: boolean; proposed?: boolean; solo?: boolean; open?: boolean; details?: ReactNode; children?: ReactNode;
}) {
  const call = proposed && !children;
  const frame = outlined || (call && solo) ? 'overflow-hidden rounded-field border border-solid border-line' : '';
  return <Collapsible defaultOpen={open} className={`min-w-0 ${frame}`}>
    <CollapsibleTrigger className={`group ui-focus-inside after:hidden flex min-h-7.5 w-full min-w-0 items-center gap-2 px-2 py-1 text-start text-xs text-muted hover:bg-raised ${outlined ? 'min-h-8' : call && solo ? 'min-h-8 aria-expanded:bg-selected aria-expanded:text-ink' : call ? 'aria-expanded:bg-selected aria-expanded:text-ink' : 'rounded-control aria-expanded:bg-panel'}`}>
      <span className="shrink-0 text-subtle">{icon}</span>
      <span className="min-w-0 truncate text-ink">{title}</span>
      {meta && <span className="ms-auto shrink-0 text-subtle">{meta}</span>}
      {chevron && <span className={meta ? '' : 'ms-auto'}><Chevron size={12} /></span>}
    </CollapsibleTrigger>
    <CollapsiblePanel>{children ?? <div className={call ? 'border-0 border-t border-solid border-line bg-inset font-mono text-xs leading-5'
      : 'mx-2 my-1 overflow-hidden rounded-field bg-inset font-mono text-xs leading-5'}>
      {details ?? <p className="m-0 px-3 py-2 text-muted">Output of this call</p>}
    </div>}</CollapsiblePanel>
  </Collapsible>;
}

const done = <CheckIcon size={13} className="text-positive" />;

/** The calls inside a group: a filled block today, rows split by rules when outlined. */
function Calls({ outlined, children }: { outlined: boolean; children: ReactNode }) {
  return <div className={outlined ? 'border-0 border-t border-solid border-line [&>*+*]:border-0 [&>*+*]:border-t [&>*+*]:border-solid [&>*+*]:border-line'
    : 'rounded-control bg-panel'}>{children}</div>;
}

function Group({ groupChevron, rowChevron, outlined = false }: { groupChevron: boolean; rowChevron: boolean; outlined?: boolean }) {
  return <Summary chevron={groupChevron} label="Read 3 files, edited 1, ran 2 commands" time="48s">
    <div className={outlined ? 'grid gap-1.5' : 'grid gap-0.5'}>
      <Row outlined={outlined} chevron={groupChevron} icon={<FileTextIcon size={14} />} title="Read 3 files">
        <Calls outlined={outlined}>
          {['session-composer.tsx', 'access-select.tsx', 'turn-activity.tsx'].map((file) =>
            <Row key={file} proposed={outlined} chevron={rowChevron} icon={<FileTextIcon size={14} />} title={<>Read <code className="font-mono">{file}</code></>} meta={done} />)}
        </Calls>
      </Row>
      <Row solo proposed={outlined} open details={diff} chevron={rowChevron} icon={<ComposeIcon size={14} />} title={<>Edited <code className="font-mono">turn-activity.tsx</code></>}
        meta={<span className="flex items-center gap-2"><span><span className="text-positive">+12</span> <span className="text-danger">−3</span></span>{done}</span>} />
      <Row solo proposed={outlined} chevron={rowChevron} icon={<FileTextIcon size={14} />} title={<>Read <code className="font-mono">activity-timeline.tsx</code></>} meta={done} />
      <Row outlined={outlined} chevron={groupChevron} icon={<TerminalIcon size={14} />} title="Ran 2 commands">
        <Calls outlined={outlined}>
          {['pnpm typecheck', 'pnpm lint'].map((command) =>
            <Row key={command} proposed={outlined} open={command === 'pnpm typecheck'} details={command === 'pnpm typecheck' ? output : undefined} chevron={rowChevron} icon={<TerminalIcon size={14} />} title={<>Ran <code className="font-mono">{command}</code></>} meta={done} />)}
        </Calls>
      </Row>
    </div>
  </Summary>;
}

const diff = <div className="py-1">
  {[['', "const running = turn.status === 'running';"], ['-', "<span>{calls.length ? summarizeCalls(calls) : 'Activity'}</span>"],
    ['+', '<span>{describeTurn(turn)}</span>']].map(([sign, text]) => <div key={text}
    className={`grid grid-cols-[2rem_minmax(0,1fr)] ${sign === '+' ? 'bg-positive/10' : sign === '-' ? 'bg-danger/10' : ''}`}>
    <span className={`text-center ${sign === '+' ? 'text-positive' : sign === '-' ? 'text-danger' : 'text-subtle'}`}>{sign === '-' ? '−' : sign}</span>
    <code className="pe-3 whitespace-pre-wrap wrap-anywhere text-ink">{text}</code>
  </div>)}
</div>;

const output = <>
  <p className="m-0 px-3 py-2 text-ink"><span className="text-subtle">$ </span>pnpm typecheck</p>
  <pre className="rule-t m-0 px-3 py-2 font-mono text-muted whitespace-pre-wrap">{'packages/sdk typecheck: Done\napps/web typecheck: Done'}</pre>
</>;

const cases = [
  { when: 'Only reasoning', label: 'Thought for 24s', body: 'The reasoning the agent reported.' },
  { when: 'Only reasoning, under 10s', label: 'Thought briefly', body: 'The reasoning the agent reported.' },
  { when: 'A plan, no tools', label: 'Planned 4 steps', time: '18s', body: 'The four plan steps.' },
  { when: 'A plan left unfinished', label: 'Completed 2 of 4 plan steps', time: '1m 5s', body: 'The four plan steps with their state.' },
  { when: 'One approval, no tools', label: 'Denied: Run rm -rf dist', body: 'The request and its details.' },
  { when: 'Several approvals, no tools', label: 'Answered 3 approval requests', time: '31s', body: 'Each request and what you chose.' },
];

function Label({ children }: { children: ReactNode }) {
  return <p className="m-0 mb-1 text-caption text-subtle">{children}</p>;
}

function App() {
  const [rows, setRows] = useState('keep');
  return <main className="mx-auto grid max-w-4xl gap-8 p-6 text-ui text-ink">
    <header className="grid gap-2">
      <h1 className="m-0 text-base font-medium">Turn activity: clearer labels, outlined groups, no group chevrons</h1>
      <p className="m-0 text-xs text-muted">Every line opens on click. Hover shows it can be pressed.</p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        Chevrons on single tool calls
        <SegmentedControl aria-label="Chevrons on single tool calls" value={rows} onValueChange={(value) => setRows(String(value))} className="inline-flex gap-0.5">
          {['keep', 'remove'].map((value) => <SegmentedControlItem key={value} value={value}
            className="ui-control h-6 rounded-md px-2 text-caption text-subtle capitalize hover:text-ink aria-checked:bg-selected aria-checked:text-ink">{value}</SegmentedControlItem>)}
        </SegmentedControl>
      </div>
    </header>

    <section aria-label="Label for each case" className="grid gap-3">
      {cases.map(({ when, label, time, body }) => <div key={when} className="rule-b grid gap-x-8 gap-y-1 pb-3 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)]">
        <p className="m-0 self-center text-xs text-muted">{when}</p>
        <div className="min-w-0 px-2"><Label>Today</Label><Summary chevron label="Activity" time={time ?? (label === 'Thought for 24s' ? '24s' : undefined)}>{body}</Summary></div>
        <div className="min-w-0 px-2"><Label>Proposed</Label><Summary label={label} time={time}>{body}</Summary></div>
      </div>)}
    </section>

    <section aria-label="Tool call groups" className="grid gap-6 sm:grid-cols-2">
      <div className="min-w-0 px-2"><Label>Today · open the lines</Label><Group groupChevron rowChevron /></div>
      <div className="min-w-0 px-2"><Label>Proposed · open the lines</Label><Group outlined groupChevron={false} rowChevron={rows === 'keep'} /></div>
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
