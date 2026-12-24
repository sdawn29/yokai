import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowDownIcon, ArrowRightIcon, BrainIcon, SubagentsIcon, Button, Card, ChevronLeftIcon, ChevronRightIcon, ComposeIcon, CopyButton,
  EmptyState, FileTextIcon, SearchIcon, StatusLabel, StopIcon, TerminalIcon, WrenchIcon, IconButton, Notice } from '@yokai/ui';
import { groupWorkSteps, isCurrentStep, isWorkTool, summarizeWorkSteps } from '@yokai/workbench-contract';
import type { AgentWork, AgentWorkStep } from '@yokai/workbench-contract';
import { onPhone, workbenchClient } from '../../../platform/client';
import { UserMessage } from './conversation-bubbles';
import { Spirit } from './live-status';
import { MarkdownReply } from './markdown/markdown-reply';
import { DetailsBlock, Disclosure, thread } from './tool-row';
import { useFollowEnd } from './use-follow-end';

const states = {
  running: 'Running', paused: 'Paused', stopping: 'Stopping', completed: 'Completed',
  failed: 'Failed', stopped: 'Stopped', disconnected: 'Disconnected',
};
const indicators = {
  running: 'running', stopping: 'running', paused: 'attention', completed: 'on', failed: 'failed', stopped: 'off', disconnected: 'off',
} as const;
/** A state as a phone's card shows it: a face, and the color of its words. */
const faces = {
  running: { face: { working: 'other' }, color: 'text-info' }, stopping: { face: { working: 'other' }, color: 'text-info' },
  paused: { face: { mood: 'needs' }, color: 'text-caution' }, completed: { face: { mood: 'completed' }, color: 'text-positive' },
  failed: { face: { mood: 'failed' }, color: 'text-danger' }, stopped: { face: { mood: 'asleep' }, color: 'text-muted' },
  disconnected: { face: { mood: 'asleep' }, color: 'text-muted' },
} satisfies Record<AgentWork['status'], { face: Parameters<typeof Spirit>[0]; color: string }>;
export const isActive = ({ status }: AgentWork) => status === 'running' || status === 'paused' || status === 'stopping';
const toolIcons = { read: FileTextIcon, edit: ComposeIcon, execute: TerminalIcon, search: SearchIcon };
const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
/** A long result is cut to this many lines until the reader asks for more. */
const resultLines = 4;

function StepIcon({ step }: { step: AgentWorkStep }) {
  const Icon = step.kind === 'thought' ? BrainIcon : step.kind === 'tool' && step.tool ? toolIcons[step.tool] : WrenchIcon;
  return <Icon size={16} className={`shrink-0 ${isWorkTool(step) && step.status === 'failed' ? 'text-danger' : 'text-subtle'}`} />;
}

/** One heading for a run: the call being made now, Thinking while it reasons, a summary once it is over. */
function StepsGroup({ steps, open, onOpenChange }: { steps: AgentWorkStep[]; open: boolean; onOpenChange(open: boolean): void }) {
  const current = [...steps].reverse().find(isCurrentStep);
  const calls = steps.filter(isWorkTool).length;
  const failed = !current && steps.some((step) => isWorkTool(step) && step.status === 'failed');
  const heading = current ? (isWorkTool(current) ? current.title : 'Thinking') : summarizeWorkSteps(steps);
  return <Disclosure open={open} onOpenChange={onOpenChange}
    label={<>
      <StepIcon step={current ?? steps[0]!} />
      <span className={`min-w-0 wrap-anywhere ${current?.kind === 'thought' ? 'activity-shimmer' : ''}`}>{heading}</span>
    </>}
    summary={<span className="flex items-center gap-2">
      {calls > 0 && <span className="text-caption tabular-nums">{plural(calls, 'call')}</span>}
      {current ? <StatusLabel indicator="running">Running</StatusLabel> : failed ? <StatusLabel indicator="failed">Failed</StatusLabel> : null}
    </span>}>
    <ul className={`${thread} grid`}>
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
    <IconButton danger label={label} side="bottom" disabled={stop.isPending || item.status === 'stopping'}
        onClick={() => {
          focusAfter();
          stop.mutate({ sessionId, workId: item.id });
        }}><StopIcon size={16} /></IconButton>
    {stop.error && <span role="alert" className="sr-only">{stop.error.message}</span>}
  </>;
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
      : <p className="text-subtle">{isActive(item) ? 'No output yet' : 'No output reported'}</p>;
  } else if (failed && item.output) {
    body = <Notice role="status" form="line"><span className="whitespace-pre-wrap">{item.output}</span></Notice>;
  } else if (item.status === 'completed' && item.output) {
    body = <Result text={item.output} expanded={ui.has(`more:${item.id}`)} onToggle={() => ui.toggle(`more:${item.id}`)} />;
  } else if (isActive(item) && !steps.length && item.output) {
    // An agent that reports no steps still streams what the subagent says.
    body = <Result text={item.output} expanded={ui.has(`more:${item.id}`)} onToggle={() => ui.toggle(`more:${item.id}`)} />;
  } else if (isActive(item) && !steps.length) {
    body = <p className="wrap-anywhere">{item.progress ?? 'No progress reported yet'}</p>;
  }
  const all = steps.filter(({ kind }) => kind !== 'message');
  const Icon = shell ? TerminalIcon : SubagentsIcon;
  const details = <>
    {item.owner && <p className="text-subtle">Started by {item.owner}</p>}
    {!shell && item.task && <p className="line-clamp-2 text-subtle wrap-anywhere"><span className="font-semibold text-muted">Task </span>{item.task}</p>}
    {!shell && all.length > 0 && <div className="-mx-2"><StepsGroup steps={all} open={ui.has(`steps:${item.id}`)} onOpenChange={(open) => ui.toggle(`steps:${item.id}`, open)} /></div>}
    {body}
    {!shell && !item.steps && <p className="text-subtle">This agent reports no transcript for subagents</p>}
  </>;
  const copy = !shell && item.status === 'completed' && item.output
    && <CopyButton label={`Copy result of ${item.name}`} onCopy={() => workbenchClient.agents.copyReplyCode(item.output!)} />;
  if (onPhone()) return <li ref={card} className="phone-card">
    <div className="flex items-center gap-3">
      <Spirit size={32} {...faces[item.status].face} />
      <div className="min-w-0 flex-1"><h4 className={`truncate text-ui font-semibold text-ink ${shell ? 'font-mono' : ''}`}>{item.name}</h4>
        <p className={faces[item.status].color}>{states[item.status]}</p></div>
      <StopButton sessionId={sessionId} item={item} focusAfter={focusAfter} />
      {copy}
    </div>
    {details}
    {!shell && item.steps && <Button variant="secondary" data-transcript={item.id} aria-label={`Open ${item.name} transcript`} onClick={() => openTranscript(item.id)}>Open transcript</Button>}
  </li>;
  return <li ref={card} className="min-w-0">
    <Card icon={<Icon size={16} className={`shrink-0 ${failed ? 'text-danger' : 'text-subtle'}`} />}
      title={<span className={shell ? 'font-mono' : ''}>{item.name}</span>}
      actions={<>
        <StatusLabel indicator={indicators[item.status]}>{states[item.status]}</StatusLabel>
        <StopButton sessionId={sessionId} item={item} focusAfter={focusAfter} />
        {copy}
        {!shell && item.steps && <IconButton data-transcript={item.id} label={`Open ${item.name} transcript`} hint="Open transcript"
          onClick={() => openTranscript(item.id)}><ArrowRightIcon size={16} /></IconButton>}
      </>}>
      <div className="rule-t grid min-w-0 gap-2 px-3 py-2 leading-5 empty:hidden">{details}</div>
    </Card>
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
    <div className="flex h-toolbar shrink-0 items-center gap-2 px-2">
      <IconButton label="Back to subagents" side="bottom" autoFocus onClick={onBack}><ChevronLeftIcon size={16} /></IconButton>
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1 text-xs text-subtle">
        {!onPhone() && <><span>Subagents</span><ChevronRightIcon size={12} aria-hidden="true" /></>}<h2 className="min-w-0 font-semibold text-ink wrap-anywhere">{item.name}</h2>
      </nav>
      <span className="shrink-0"><StatusLabel indicator={indicators[item.status]}>{states[item.status]}</StatusLabel></span>
      {item.status === 'completed' && item.output && <CopyButton label={`Copy result of ${item.name}`} onCopy={() => workbenchClient.agents.copyReplyCode(item.output!)} />}
      <StopButton sessionId={sessionId} item={item} focusAfter={() => undefined} />
    </div>
    <div ref={log} onScroll={onScroll} onClickCapture={onClickCapture} className="dock-space min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="grid min-w-0 content-start gap-3 p-2 text-ui">
        {item.task && <UserMessage>{item.task}</UserMessage>}
        {groups.map((group, index) => 'run' in group
          ? <StepsGroup key={`run:${group.start}`} steps={group.run} open={ui.has(`run:${item.id}:${group.start}`)}
            onOpenChange={(open) => ui.toggle(`run:${item.id}:${group.start}`, open)} />
          : <div key={index} className="min-w-0 px-1"><MarkdownReply text={group.message} streaming={isActive(item) && index === groups.length - 1} /></div>)}
        {!said && item.output && (item.status === 'failed'
          ? <Notice role="status"><p className="whitespace-pre-wrap">{item.output}</p></Notice>
          : <div className="min-w-0 px-1"><MarkdownReply text={item.output} /></div>)}
        {isActive(item) && <p role="status" className="flex min-h-control items-center gap-2 px-2 text-xs"><StatusLabel indicator="running">Working</StatusLabel></p>}
      </div>
    </div>
    {away && <Button variant="secondary" onClick={() => follow(true)} className="transcript-latest absolute bottom-3 left-1/2 min-h-control! -translate-x-1/2 gap-2 px-3 text-xs shadow-overlay">
      <ArrowDownIcon size={16} aria-hidden="true" />Latest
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
  return <section ref={panel} aria-label="Agent activity" className={onPhone() ? 'phone-scroll gap-3 px-4' : 'grid h-full min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2 overflow-y-auto overscroll-contain p-2'}>
    {work.length === 0 && <EmptyState icon={<SubagentsIcon size={16} />} title="No subagents yet" description="Subagents and background commands this thread starts are listed here." />}
    <Group sessionId={sessionId} title="Running" work={work.filter(isActive)} ui={ui} openTranscript={setTranscript} />
    <Group sessionId={sessionId} title="Done" work={work.filter((entry) => !isActive(entry))} ui={ui} openTranscript={setTranscript} />
  </section>;
}

/** The thread's subagents and background commands as rows at the top of the message box. A row opens the Subagents tab. */
export function AgentWorkLink({ work, onOpen }: { work: AgentWork[]; onOpen(): void }) {
  return <ul aria-label="Subagents and background tasks" className="max-h-30 min-w-0 overflow-auto">
    {work.map((item) => {
      const calls = item.steps?.filter(isWorkTool).length ?? 0;
      const Icon = item.kind === 'shell' ? TerminalIcon : SubagentsIcon;
      return <li key={item.id} className="min-w-0">
        <button type="button" onClick={onOpen} aria-label={`Open ${item.name}, ${states[item.status]}`}
          className="flex min-h-7.5 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start hover:bg-raised">
          <Icon size={16} className={`shrink-0 ${item.status === 'failed' ? 'text-danger' : 'text-subtle'}`} />
          <span className="min-w-0 truncate">{item.name}</span>
          <span className="ms-auto flex shrink-0 items-center gap-2">
            {calls > 0 && <span className="tabular-nums text-subtle">{plural(calls, 'call')}</span>}
            <StatusLabel indicator={indicators[item.status]}>{states[item.status]}</StatusLabel>
          </span>
        </button>
      </li>;
    })}
  </ul>;
}
