import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { BranchIcon, Button, ChevronRightIcon, EmptyState, StatusLabel, StopIcon, TerminalIcon } from '@yokai/ui';
import type { AgentWork } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { AgentReply, UserMessage } from './conversation-bubbles';
import { MarkdownReply } from './markdown/markdown-reply';
import { DetailsBlock, Disclosure } from './tool-row';

const states = {
  running: 'Running', paused: 'Paused', stopping: 'Stopping', completed: 'Completed',
  failed: 'Failed', stopped: 'Stopped', disconnected: 'Disconnected',
};
const indicators = {
  running: 'running', stopping: 'running', paused: 'attention', completed: 'on', failed: 'failed', stopped: 'off', disconnected: 'off',
} as const;
const isActive = ({ status }: AgentWork) => status === 'running' || status === 'paused' || status === 'stopping';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid gap-1"><span className="px-1 text-xs font-semibold text-subtle">{label}</span>{children}</div>;
}

function WorkRow({ sessionId, item, open, onOpenChange }: { sessionId: string; item: AgentWork; open: boolean; onOpenChange(open: boolean): void }) {
  const stop = useMutation({ mutationFn: workbenchClient.agents.stopWork });
  const shell = item.kind === 'shell';
  const Icon = shell ? TerminalIcon : BranchIcon;
  const failed = item.status === 'failed';
  const summary = <span className={`min-w-0 ${failed ? "text-danger" : ""}`}>
    <StatusLabel indicator={indicators[item.status]}>{states[item.status]}</StatusLabel>
  </span>;
  const output = item.output
    ? shell ? <DetailsBlock label={`Output from ${item.name}`} text={item.output} />
      : <p className="whitespace-pre-wrap rounded-field bg-inset px-3 py-2 text-muted">{item.output}</p>
    : <p className="rounded-field bg-inset px-3 py-2 text-subtle">{isActive(item) ? 'No output yet' : 'No output reported'}</p>;
  return <li className="min-w-0">
    <div className="flex min-w-0 items-start gap-1">
      <div className="min-w-0 flex-1">
        <Disclosure open={open} onOpenChange={onOpenChange} summary={summary} label={<>
          <Icon size={14} className={`shrink-0 ${failed ? 'text-danger' : 'text-subtle'}`} />
          <span className="min-w-0 truncate text-ink">{item.name}</span>
        </>}>
          <div className="grid min-w-0 gap-3 px-2 pb-3 pt-2 leading-5 wrap-anywhere">
            {item.owner && <p className="text-xs text-subtle">Started by {item.owner}</p>}
            {shell ? <Field label="Command"><DetailsBlock label="Command" text={item.name} /></Field>
              : item.task && <UserMessage>{item.task}</UserMessage>}
            {shell ? <Field label="Output">{output}</Field>
              : <AgentReply>{item.output ? <MarkdownReply text={item.output} streaming={item.status === 'running'} /> : output}</AgentReply>}
          </div>
        </Disclosure>
        {item.progress && isActive(item) && <p className="px-2 pb-1.5 ps-8 text-xs text-subtle wrap-anywhere">{item.progress}</p>}
      </div>
      {item.canStop && <Button variant="danger" className="m-1 min-h-control! shrink-0 gap-1 px-2 text-xs" aria-label={`Stop ${item.name}`} disabled={stop.isPending}
        onClick={(event) => {
          event.currentTarget.closest('li')?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus();
          stop.mutate({ sessionId, workId: item.id });
        }}><StopIcon size={12} aria-hidden="true" />Stop</Button>}
    </div>
    {stop.error && item.canStop && <p role="alert" className="px-2 pb-2 text-danger">{stop.error.message}</p>}
  </li>;
}

function Group({ sessionId, title, work, opened, toggle }: { sessionId: string; title: string; work: AgentWork[]; opened: Set<string>; toggle(id: string, open: boolean): void }) {
  if (!work.length) return null;
  return <div className="min-w-0">
    <h3 className="flex h-6 items-center justify-between px-2 text-xs font-semibold text-subtle">{title}<span className="font-medium tabular-nums">{work.length}</span></h3>
    <ul className="min-w-0 divide-y divide-line overflow-hidden rounded-field bg-sidebar text-xs">
      {work.map((item) => <WorkRow key={item.id} sessionId={sessionId} item={item} open={opened.has(item.id)} onOpenChange={(open) => toggle(item.id, open)} />)}
    </ul>
  </div>;
}

/** The pane's Subagents tab: what the agent started, running first. */
export function AgentWorkPanel({ sessionId, work }: { sessionId: string; work: AgentWork[] }) {
  // Held here, so a row that finishes and moves to Done stays open.
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const toggle = (id: string, open: boolean) => setOpened((current) => {
    const next = new Set(current);
    if (open) next.add(id); else next.delete(id);
    return next;
  });
  return <section aria-label="Agent activity" className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2 overflow-y-auto overscroll-contain p-2">
    {work.length === 0 && <EmptyState icon={<BranchIcon size={16} />} title="No subagents yet" description="Subagents and background commands this thread starts are listed here." />}
    <Group sessionId={sessionId} title="Running" work={work.filter(isActive)} opened={opened} toggle={toggle} />
    <Group sessionId={sessionId} title="Done" work={work.filter((item) => !isActive(item))} opened={opened} toggle={toggle} />
  </section>;
}

/** The thread's card above the composer that opens the Subagents tab. */
export function AgentWorkLink({ work, onOpen }: { work: AgentWork[]; onOpen(): void }) {
  const agents = work.filter((item) => item.kind === 'subagent').length;
  const tasks = work.length - agents;
  const running = work.filter(isActive);
  const failed = work.filter(({ status }) => status === 'failed').length;
  const label = [agents && `${agents} subagent${agents === 1 ? '' : 's'}`, tasks && `${tasks} background task${tasks === 1 ? '' : 's'}`]
    .filter(Boolean).join(' · ');
  const latest = [...running].reverse().find((item) => item.progress) ?? running.at(-1);
  const status = running.length ? <StatusLabel indicator="running">{running.length} running</StatusLabel>
    : failed ? <StatusLabel indicator="failed">{failed} failed</StatusLabel>
      : work.every(({ status }) => status === 'completed') ? <StatusLabel indicator="on">Completed</StatusLabel>
        : <StatusLabel indicator="off">Inactive</StatusLabel>;
  return <div className="conversation-column shrink-0 pt-1">
    <button type="button" onClick={onOpen} aria-label={`Open ${label}`}
      className="grid w-full min-w-0 gap-0.5 rounded-field bg-sidebar px-3 py-2 text-start text-xs hover:bg-raised">
      <span className="flex min-w-0 items-center gap-2">
        <BranchIcon size={14} className="shrink-0 text-subtle" aria-hidden="true" />
        <span className="min-w-0 truncate font-semibold text-ink">{label}</span>
        <span role="status" className="ms-auto shrink-0">{status}</span>
        <ChevronRightIcon size={12} className="shrink-0 text-subtle" aria-hidden="true" />
      </span>
      {latest && <span className="truncate ps-6 text-subtle">{latest.name}{latest.progress && ` · ${latest.progress}`}</span>}
    </button>
  </div>;
}
