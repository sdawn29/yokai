import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { BranchIcon, Button, TerminalIcon } from '@yokai/ui';
import type { AgentWork } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { DetailsBlock, Disclosure } from './tool-row';

const states = {
  running: 'Running', paused: 'Paused', stopping: 'Stopping…', completed: 'Completed',
  failed: 'Failed', stopped: 'Stopped', disconnected: 'Disconnected',
};

function WorkRow({ sessionId, item }: { sessionId: string; item: AgentWork }) {
  const [open, setOpen] = useState(false);
  const stop = useMutation({ mutationFn: workbenchClient.agents.stopWork });
  const shell = item.kind === 'shell';
  const Icon = shell ? TerminalIcon : BranchIcon;
  const summary = <span className={item.status === 'failed' ? 'text-danger' : undefined}>{states[item.status]}</span>;
  return <li>
    <div className="flex min-w-0 items-start gap-1">
      <div className="min-w-0 flex-1">
        <Disclosure open={open} onOpenChange={setOpen} summary={summary} label={<>
          <Icon size={14} className="shrink-0" />
          <span className="min-w-0 truncate text-ink">{item.name}</span>
          {!open && item.progress && <span className="min-w-0 flex-1 truncate text-subtle">{item.progress}</span>}
        </>}>
          <div className="grid min-w-0 gap-1.5 px-2 pb-2 leading-5 wrap-anywhere">
            {shell && <code className="whitespace-pre-wrap">{item.name}</code>}
            {item.owner && <p className="text-muted">Started by {item.owner}</p>}
            {item.task && <p className="whitespace-pre-wrap">{item.task}</p>}
            {item.progress && <p className="text-muted">{item.progress}</p>}
            {item.output ? shell ? <DetailsBlock label={`Output from ${item.name}`} text={item.output} />
              : <p className="whitespace-pre-wrap">{item.output}</p>
              : <p className="text-subtle">No output reported</p>}
          </div>
        </Disclosure>
      </div>
      {item.canStop && <Button className="shrink-0 text-xs" aria-label={`Stop ${item.name}`} disabled={stop.isPending}
        onClick={(event) => {
          event.currentTarget.closest('li')?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus();
          stop.mutate({ sessionId, workId: item.id });
        }}>Stop</Button>}
    </div>
    {stop.error && item.canStop && <p role="alert" className="px-2 text-danger">{stop.error.message}</p>}
  </li>;
}

export function AgentWorkDock({ sessionId, work }: { sessionId: string; work: AgentWork[] }) {
  const agents = work.filter((item) => item.kind === 'subagent').length;
  const tasks = work.length - agents;
  const active = work.filter(({ status }) => status === 'running' || status === 'paused' || status === 'stopping').length;
  const failed = work.filter(({ status }) => status === 'failed').length;
  const label = [agents && `${agents} subagent${agents === 1 ? '' : 's'}`, tasks && `${tasks} background task${tasks === 1 ? '' : 's'}`]
    .filter(Boolean).join(' · ');
  return <section aria-label="Agent activity" className="mx-auto w-full max-w-2xl shrink-0 px-4 pt-1 sm:px-5 md:px-8">
    <Disclosure label={<span className="min-w-0 truncate">{label}</span>}
      summary={<span role="status">{active ? `${active} active` : work.every(({ status }) => status === 'completed') ? 'Completed' : 'Inactive'}{failed > 0 && ` · ${failed} failed`}</span>}>
      <ul className="max-h-[min(28vh,16rem)] overflow-y-auto overscroll-contain text-xs">
        {work.map((item) => <WorkRow key={item.id} sessionId={sessionId} item={item} />)}
      </ul>
    </Disclosure>
  </section>;
}
