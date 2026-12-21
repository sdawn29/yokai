import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowDownIcon, ArrowRightIcon, BrainIcon, BranchIcon, Button, CheckIcon, ChevronLeftIcon, ChevronRightIcon, ComposeIcon, CopyButton,
  EmptyState, FileTextIcon, SearchIcon, StatusLabel, StopIcon, TerminalIcon, Tooltip, WrenchIcon } from '@yokai/ui';
import { groupWorkSteps, isCurrentStep, isWorkTool, summarizeWorkSteps } from '@yokai/workbench-contract';
import type { AgentWork, AgentWorkStep } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { UserMessage } from './conversation-bubbles';
import { MarkdownReply } from './markdown/markdown-reply';
import { DetailsBlock, Disclosure } from './tool-row';
import { useFollowEnd } from './use-follow-end';

const states = {
  running: 'Running', paused: 'Paused', stopping: 'Stopping', completed: 'Completed',
  failed: 'Failed', stopped: 'Stopped', disconnected: 'Disconnected',
};
const indicators = {
  running: 'running', stopping: 'running', paused: 'attention', completed: 'on', failed: 'failed', stopped: 'off', disconnected: 'off',
} as const;
const isActive = ({ status }: AgentWork) => status === 'running' || status === 'paused' || status === 'stopping';
const toolIcons = { read: FileTextIcon, edit: ComposeIcon, execute: TerminalIcon, search: SearchIcon };
const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
/** A long result is cut to this many lines until the reader asks for more. */
const resultLines = 4;

function StepIcon({ step }: { step: AgentWorkStep }) {
  const Icon = step.kind === 'thought' ? BrainIcon : step.kind === 'tool' && step.tool ? toolIcons[step.tool] : WrenchIcon;
  return <Icon size={14} className={`shrink-0 ${isWorkTool(step) && step.status === 'failed' ? 'text-danger' : 'text-subtle'}`} />;
}

/** One heading for a run: the call being made now, Thinking while it reasons, a summary once it is over. */
function StepsGroup({ steps, open, onOpenChange }: { steps: AgentWorkStep[]; open: boolean; onOpenChange(open: boolean): void }) {
  const current = [...steps].reverse().find(isCurrentStep);
  const calls = steps.filter(isWorkTool).length;
  const failed = !current && steps.some((step) => isWorkTool(step) && step.status === 'failed');
  const heading = current ? (isWorkTool(current) ? current.title : 'Thinking') : summarizeWorkSteps(steps);
  return <Disclosure open={open} onOpenChange={onOpenChange} variant="call"
    label={<>
      <StepIcon step={current ?? steps[0]!} />
      <span className={`min-w-0 text-ink wrap-anywhere ${current?.kind === 'thought' ? 'activity-shimmer' : ''}`}>{heading}</span>
    </>}
    summary={<span className="flex items-center gap-2">
      {calls > 0 && <span className="tabular-nums">{plural(calls, 'call')}</span>}
      {current ? <StatusLabel indicator="running">Running</StatusLabel> : failed ? <StatusLabel indicator="failed">Failed</StatusLabel> : null}
    </span>}>
    <ul className="grid min-w-0 gap-0.5 ps-5 pt-0.5">
      {steps.map((step, index) => <li key={index} className="flex min-w-0 items-start gap-2 px-2 py-1 text-xs text-muted wrap-anywhere">
        <span className="mt-0.5"><StepIcon step={step} /></span>
        <span className={`min-w-0 flex-1 ${step.kind === 'thought' ? 'text-subtle' : ''}`}>{isWorkTool(step) ? step.title : (step as { text: string }).text}</span>
        {isWorkTool(step) && step.status === 'failed' && <StatusLabel indicator="failed">Failed</StatusLabel>}
      </li>)}
    </ul>
  </Disclosure>;
}

function StopButton({ sessionId, item, focusAfter }: { sessionId: string; item: AgentWork; focusAfter(): void }) {
  const stop = useMutation({ mutationFn: workbenchClient.agents.stopWork });
  if (!item.canStop || !isActive(item)) return null;
  const label = `Stop ${item.name}`;
  return <>
    <Tooltip text={label} side="bottom">
      <Button variant="danger" aria-label={label} disabled={stop.isPending || item.status === 'stopping'}
        className="size-control min-h-control! shrink-0 p-0"
        onClick={() => {
          focusAfter();
          stop.mutate({ sessionId, workId: item.id });
        }}><StopIcon size={16} aria-hidden="true" /></Button>
    </Tooltip>
    {stop.error && <span role="alert" className="sr-only">{stop.error.message}</span>}
  </>;
}

function CardHeader({ sessionId, item, focusAfter }: { sessionId: string; item: AgentWork; focusAfter(): void }) {
  const shell = item.kind === 'shell';
  const Icon = shell ? TerminalIcon : BranchIcon;
  return <div className="flex min-w-0 items-center gap-2">
    <Icon size={14} className={`shrink-0 ${item.status === 'failed' ? 'text-danger' : 'text-subtle'}`} />
    <span className={`min-w-0 flex-1 font-semibold text-ink wrap-anywhere ${shell ? 'font-mono' : ''}`}>{item.name}</span>
    <span className="shrink-0"><StatusLabel indicator={indicators[item.status]}>{states[item.status]}</StatusLabel></span>
    <StopButton sessionId={sessionId} item={item} focusAfter={focusAfter} />
  </div>;
}

/** The result of a finished subagent, cut to a few lines until the reader asks for the rest. */
function Result({ text, expanded, onToggle }: { text: string; expanded: boolean; onToggle(): void }) {
  const long = text.length > 280 || text.split('\n').length > resultLines;
  return <div className="grid min-w-0 gap-1">
    <div className={expanded || !long ? '' : 'line-clamp-4 overflow-hidden'}><MarkdownReply text={text} /></div>
    {long && <button type="button" onClick={onToggle} aria-expanded={expanded}
      className="justify-self-start rounded-control px-1 text-info hover:bg-raised">{expanded ? 'Show less' : 'Show more'}</button>}
  </div>;
}

interface Disclosures { has(key: string): boolean; toggle(key: string, open?: boolean): void }

function WorkCard({ sessionId, item, ui, openTranscript }: { sessionId: string; item: AgentWork; ui: Disclosures; openTranscript(id: string): void }) {
  const card = useRef<HTMLLIElement>(null);
  const shell = item.kind === 'shell';
  const focusAfter = () => card.current?.querySelector<HTMLButtonElement>('[data-transcript], [aria-expanded]')?.focus();
  const failed = item.status === 'failed';
  const steps = item.steps ?? [];
  let body: ReactNode = null;
  if (shell) {
    body = item.output ? <DetailsBlock label={`Output from ${item.name}`} text={item.output} />
      : <p className="rounded-field bg-inset px-3 py-2 text-subtle">{isActive(item) ? 'No output yet' : 'No output reported'}</p>;
  } else if (failed && item.output) {
    body = <p className="whitespace-pre-wrap rounded-field bg-danger-soft px-3 py-2 text-danger wrap-anywhere">{item.output}</p>;
  } else if (item.status === 'completed' && item.output) {
    body = <Result text={item.output} expanded={ui.has(`more:${item.id}`)} onToggle={() => ui.toggle(`more:${item.id}`)} />;
  } else if (isActive(item) && !steps.length && item.output) {
    // An agent that reports no steps still streams what the subagent says.
    body = <Result text={item.output} expanded={ui.has(`more:${item.id}`)} onToggle={() => ui.toggle(`more:${item.id}`)} />;
  } else if (isActive(item) && !steps.length) {
    body = <div className="grid gap-0.5 rounded-field bg-inset px-3 py-2">
      <span className="text-subtle">Latest progress</span>
      <p className="wrap-anywhere">{item.progress ?? 'No progress reported yet'}</p>
    </div>;
  }
  const all = steps.filter(({ kind }) => kind !== 'message');
  return <li ref={card} className="grid min-w-0 gap-2 rounded-field border border-solid border-line bg-sidebar px-3 py-2 text-xs leading-5">
    <CardHeader sessionId={sessionId} item={item} focusAfter={focusAfter} />
    {item.owner && <p className="text-subtle">Started by {item.owner}</p>}
    {!shell && item.task && <p className="line-clamp-2 text-subtle wrap-anywhere"><span className="font-semibold text-muted">Task </span>{item.task}</p>}
    {!shell && all.length > 0 && <StepsGroup steps={all} open={ui.has(`steps:${item.id}`)} onOpenChange={(open) => ui.toggle(`steps:${item.id}`, open)} />}
    {body}
    {!shell && (item.status === 'completed' && item.output || item.steps) && <div className="flex items-center gap-2">
      {item.status === 'completed' && item.output && <CopyButton label={`Copy result of ${item.name}`} onCopy={() => workbenchClient.agents.copyReplyCode(item.output!)} />}
      {item.steps && <Button variant="secondary" data-transcript={item.id} className="min-h-control! gap-1 px-2 text-xs"
        onClick={() => openTranscript(item.id)}><ArrowRightIcon size={12} aria-hidden="true" />Transcript</Button>}
    </div>}
    {!shell && !item.steps && <p className="text-subtle">This agent reports no transcript for subagents</p>}
  </li>;
}

function Group({ sessionId, title, work, ui, openTranscript }: {
  sessionId: string; title: string; work: AgentWork[]; ui: Disclosures; openTranscript(id: string): void;
}) {
  if (!work.length) return null;
  return <div className="min-w-0">
    <h3 className="flex h-6 items-center justify-between px-2 text-xs font-semibold text-subtle">{title}<span className="font-medium tabular-nums">{work.length}</span></h3>
    <ul className="grid min-w-0 gap-2">
      {work.map((item) => <WorkCard key={item.id} sessionId={sessionId} item={item} ui={ui} openTranscript={openTranscript} />)}
    </ul>
  </div>;
}

/** A subagent's own thread: what it was asked, what it did and said, and how it ended. */
function Transcript({ sessionId, item, ui, onBack }: { sessionId: string; item: AgentWork; ui: Disclosures; onBack(): void }) {
  const log = useRef<HTMLDivElement>(null);
  const { away, follow, onScroll, onClickCapture } = useFollowEnd(log, `${sessionId}:${item.id}`);
  const steps = item.steps ?? [];
  const groups = groupWorkSteps(steps);
  const said = steps.some((step) => step.kind === 'message');
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) onBack(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onBack]);
  return <section aria-label={`${item.name} transcript`} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="flex h-11 shrink-0 items-center gap-2 px-2">
      <Tooltip text="Back to subagents" side="bottom">
        <Button aria-label="Back to subagents" autoFocus className="size-control min-h-control! shrink-0 p-0 text-muted" onClick={onBack}>
          <ChevronLeftIcon size={16} aria-hidden="true" />
        </Button>
      </Tooltip>
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1 text-xs text-subtle">
        <span>Subagents</span><ChevronRightIcon size={12} aria-hidden="true" /><h2 className="min-w-0 font-semibold text-ink wrap-anywhere">{item.name}</h2>
      </nav>
      <span className="shrink-0"><StatusLabel indicator={indicators[item.status]}>{states[item.status]}</StatusLabel></span>
      {item.status === 'completed' && item.output && <CopyButton label={`Copy result of ${item.name}`} onCopy={() => workbenchClient.agents.copyReplyCode(item.output!)} />}
      <StopButton sessionId={sessionId} item={item} focusAfter={() => undefined} />
    </div>
    <div ref={log} onScroll={onScroll} onClickCapture={onClickCapture} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="grid min-w-0 content-start gap-3 p-2 text-ui">
        {item.task && <UserMessage>{item.task}</UserMessage>}
        {groups.map((group, index) => 'run' in group
          ? <StepsGroup key={`run:${group.start}`} steps={group.run} open={ui.has(`run:${item.id}:${group.start}`)}
            onOpenChange={(open) => ui.toggle(`run:${item.id}:${group.start}`, open)} />
          : <div key={index} className="min-w-0 px-1"><MarkdownReply text={group.message} streaming={isActive(item) && index === groups.length - 1} /></div>)}
        {!said && item.output && (item.status === 'failed'
          ? <p className="whitespace-pre-wrap rounded-field bg-danger-soft px-3 py-2 text-danger wrap-anywhere">{item.output}</p>
          : <div className="min-w-0 px-1"><MarkdownReply text={item.output} /></div>)}
        {isActive(item) && <p role="status" className="flex min-h-control items-center gap-2 px-2 text-xs"><StatusLabel indicator="running">Working</StatusLabel></p>}
      </div>
    </div>
    {away && <Button variant="secondary" onClick={() => follow(true)} className="absolute bottom-3 left-1/2 min-h-control! -translate-x-1/2 gap-1 px-2 text-xs shadow-overlay">
      <ArrowDownIcon size={12} aria-hidden="true" />Latest
    </Button>}
  </section>;
}

/** The pane's Subagents tab: what the agent started, running first. A card opens the subagent's transcript. */
export function AgentWorkPanel({ sessionId, work }: { sessionId: string; work: AgentWork[] }) {
  // Held here, so a card that finishes and moves to Done stays as it was left.
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [transcript, setTranscript] = useState<string>();
  const panel = useRef<HTMLElement>(null);
  const returning = useRef<string | undefined>(undefined);
  const ui: Disclosures = {
    has: (key) => opened.has(key),
    toggle: (key, open) => setOpened((current) => {
      const next = new Set(current);
      if (open ?? !next.has(key)) next.add(key); else next.delete(key);
      return next;
    }),
  };
  const item = transcript ? work.find(({ id }) => id === transcript) : undefined;
  const back = () => {
    returning.current = transcript;
    setTranscript(undefined);
  };
  useEffect(() => {
    if (transcript || !returning.current) return;
    panel.current?.querySelector<HTMLButtonElement>(`[data-transcript="${returning.current}"]`)?.focus();
    returning.current = undefined;
  }, [transcript]);
  if (transcript && item) return <div className="flex h-full min-h-0 min-w-0 flex-col">
    <Transcript sessionId={sessionId} item={item} ui={ui} onBack={back} />
  </div>;
  return <section ref={panel} aria-label="Agent activity" className="grid h-full min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2 overflow-y-auto overscroll-contain p-2">
    {work.length === 0 && <EmptyState icon={<BranchIcon size={16} />} title="No subagents yet" description="Subagents and background commands this thread starts are listed here." />}
    <Group sessionId={sessionId} title="Running" work={work.filter(isActive)} ui={ui} openTranscript={setTranscript} />
    <Group sessionId={sessionId} title="Done" work={work.filter((entry) => !isActive(entry))} ui={ui} openTranscript={setTranscript} />
  </section>;
}

/** The thread's subagents above the composer: one outlined pill each, with progress. A pill opens the Subagents tab. */
export function AgentWorkLink({ work, onOpen }: { work: AgentWork[]; onOpen(): void }) {
  return <div className="conversation-column shrink-0 pb-2 pt-1">
    <ul aria-label="Subagents and background tasks" className="flex min-w-0 flex-wrap gap-2">
      {work.map((item) => {
        const calls = item.steps?.filter(isWorkTool).length ?? 0;
        const Icon = item.kind === 'shell' ? TerminalIcon : BranchIcon;
        const failed = item.status === 'failed';
        return <li key={item.id} className="min-w-0 max-w-full">
          <button type="button" onClick={onOpen} aria-label={`Open ${item.name}, ${states[item.status]}`}
            className="flex h-control max-w-full min-w-0 items-center gap-2 rounded-field border border-line ps-2 pe-3 text-xs text-muted hover:bg-raised hover:text-ink">
            <Icon size={14} className={`shrink-0 ${failed ? 'text-danger' : 'text-subtle'}`} aria-hidden="true" />
            <span className="min-w-0 max-w-48 truncate text-ink">{item.name}</span>
            {isActive(item) ? <>
              {calls > 0 && <span className="shrink-0 tabular-nums text-subtle">{plural(calls, 'call')}</span>}
              <span role="status" aria-label="Running" className="command-progress size-3 shrink-0 rounded-full ui-round border border-info border-t-transparent" />
            </> : failed ? <span className="shrink-0 text-danger">Failed</span>
              : item.status === 'completed' ? <><span className="shrink-0 text-subtle">Done</span><CheckIcon size={12} className="shrink-0 text-positive" aria-hidden="true" /></>
                : <span className="shrink-0 text-subtle">{states[item.status]}</span>}
          </button>
        </li>;
      })}
    </ul>
  </div>;
}
