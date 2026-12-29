import { Fragment, useState } from 'react';
import type { AgentToolCallView, AgentTurnView } from '@yokai/workbench-contract';
import { changedFiles } from '@yokai/workbench-contract';
import { StatusLabel } from '@yokai/ui';
import { callAction, callPhase, callSubject, groupCalls, summarizeCalls } from '../call-groups';
import { MarkdownReply } from './markdown/markdown-reply';
import { cardList, Disclosure, LineCounts, nestedCard, phaseIcons, ToolRow } from './tool-row';
import type { OpenToolFile, SetDisclosure, TurnScope } from './tool-row';

export function CallOutcome({ calls }: { calls: AgentToolCallView[] }) {
  const having = (status: AgentToolCallView['status']) => calls.filter((call) => call.status === status).length;
  const failed = having('failed');
  const unconfirmed = having('unconfirmed');
  if (failed) return <span className="shrink-0"><StatusLabel indicator="failed">{failed} failed</StatusLabel></span>;
  if (unconfirmed) return <span className="shrink-0"><StatusLabel indicator="attention">{unconfirmed} unconfirmed</StatusLabel></span>;
  return null;
}

type RowProps = { answers: Map<string, string>; scope: TurnScope; openFile: OpenToolFile; setDisclosure: SetDisclosure };

/** Finished calls with one purpose. It names the first two things they touched, so it often need not be opened. */
function CallGroup({ calls, answers, setDisclosure, ...row }: RowProps & { calls: AgentToolCallView[] }) {
  const first = calls[0]!;
  const phase = callPhase(first);
  const Icon = phaseIcons[phase];
  const open = Boolean(first.groupOpen);
  // The files that were read say more than the searches that found them.
  const reads = calls.filter((call) => callAction(call) === 'read');
  const targets = [...new Set((phase === 'explore' && reads.length ? reads : calls).map((call) => callSubject(call) ?? call.title))];
  const summary = summarizeCalls(calls);
  // A lone file is already named.
  const named = targets.length > 1 || !summary.includes(targets[0]!);
  const prose = phase === 'tool' || phase === 'agent' || phase === 'page' || phase === 'browse' || phase === 'other';
  return <Disclosure card open={open} onOpenChange={(next) => setDisclosure({ kind: 'group', toolCallId: first.id }, next)}
    label={<>
      <Icon size={16} className="shrink-0 text-subtle" />
      <span className="shrink-0">{summary}</span>
      {!open && named && <span className={`min-w-0 truncate text-subtle ${prose ? '' : 'font-mono'}`}>{targets.slice(0, 2).join(', ')}</span>}
      {!open && targets.length > 2 && <span className="shrink-0 text-caption text-subtle">+{targets.length - 2} more</span>}
    </>} summary={<LineCounts files={changedFiles(calls)} />}>
    <ul className={`${cardList} ${nestedCard}`}>{calls.map((call) => <li key={call.id} className="activity-step min-w-0">
      <ToolRow card call={call} answer={answers.get(call.id)} setDisclosure={setDisclosure} {...row} />
    </li>)}</ul>
  </Disclosure>;
}

/** Every call in order, with reasoning where the agent reported it. */
export function Timeline({ calls, thoughts, streaming = false, answers, ...row }: RowProps & {
  calls: AgentToolCallView[]; thoughts: NonNullable<AgentTurnView['thoughts']>; streaming?: boolean;
}) {
  const latestThought = thoughts.at(-1);
  // Fixed while the log is open, so no row leaves it under the pointer or the keyboard.
  const [settled] = useState(() => new Set(calls.filter(({ status }) => status === 'completed').map(({ id }) => id)));
  const reasoning = (items: typeof thoughts) => items.map((thought) => <li key={`thought:${thought.after ?? ''}`} className="activity-step min-w-0 px-3 py-2 text-muted">
    <span className="sr-only">Reasoning: </span><MarkdownReply text={thought.text} streaming={streaming && thought === latestThought} />
  </li>);

  const groups = groupCalls(calls, thoughts, settled);
  // The line above has said what one group would say again.
  const rows = groups.length === 1 && !thoughts.length ? groups[0]!.map((call) => [call]) : groups;

  return <ol className={cardList}>
    {reasoning(thoughts.filter(({ after }) => !calls.some(({ id }) => id === after)))}
    {rows.map((group) => <Fragment key={group[0]!.id}>
      <li className="activity-step min-w-0">
        {group.length > 1 ? <CallGroup calls={group} answers={answers} {...row} />
          : <ToolRow card call={group[0]!} answer={answers.get(group[0]!.id)} {...row} />}
      </li>
      {reasoning(thoughts.filter(({ after }) => after === group.at(-1)!.id))}
    </Fragment>)}
  </ol>;
}
