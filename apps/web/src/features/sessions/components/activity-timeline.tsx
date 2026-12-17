import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import { continuesToolGroup } from '@yokai/workbench-contract';
import type { AgentToolCallView, AgentTurnView } from '@yokai/workbench-contract';
import { Button, StatusLabel } from '@yokai/ui';
import { MarkdownReply } from './markdown/markdown-reply';
import { Disclosure, ToolLabel, toolLabels, ToolRow, toolVerbs } from './tool-row';
import type { OpenToolFile, SetDisclosure, TurnScope } from './tool-row';

export function summarizeCalls(calls: AgentToolCallView[]) {
  const count = (kind: AgentToolCallView['kind']) => calls.filter((call) => call.kind === kind).length;
  const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
  const [reads, edits, commands] = [count('read'), count('edit'), count('execute')];
  const others = calls.length - reads - edits - commands;
  const text = [
    reads && `read ${plural(reads, 'file')}`, edits && `edited ${edits}`,
    commands && `ran ${plural(commands, 'command')}`, others && `used ${plural(others, 'tool')}`,
  ].filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function CallOutcome({ calls }: { calls: AgentToolCallView[] }) {
  const having = (...statuses: AgentToolCallView['status'][]) => calls.filter(({ status }) => statuses.includes(status)).length;
  const failed = having('failed');
  const unconfirmed = having('unconfirmed');
  const running = having('pending', 'in_progress');
  if (failed) return <StatusLabel indicator="failed">{failed} failed</StatusLabel>;
  if (unconfirmed) return <StatusLabel indicator="attention">{unconfirmed} unconfirmed</StatusLabel>;
  if (running) return <StatusLabel indicator="running">{running} running</StatusLabel>;
  return null;
}

/** A group says what it did, because agents do not all give their tools readable names. */
function describeGroup(group: [AgentToolCallView, ...AgentToolCallView[]]) {
  const [first] = group;
  if (!first.kind) {
    const title = group.every((call) => call.title === first.title) ? first.title : first.name ?? first.title;
    return { title, counted: false };
  }
  const verbs = toolVerbs[first.kind];
  const verb = group.some((call) => call.status === 'in_progress') ? verbs.active
    : group.every((call) => call.status === 'completed') ? verbs.done : verbs.other;
  if (first.kind === 'execute') return { title: `${verb} ${group.length} commands`, counted: true };
  const targets = group.map((call) => [...call.paths ?? [], ...call.diffs ?? []].map(({ path }) => path));
  if (targets.some((paths) => !paths.length)) return { title: 'Explored files', counted: false };
  const files = [...new Set(targets.flat())];
  return files.length === 1 ? { title: `${verb} ${files[0]!.split(/[\\/]/).pop()}`, counted: false }
    : { title: `${verb} ${files.length} files`, counted: files.length === group.length };
}

/** A call or a group of them is outlined; reasoning is plain text. */
function Step({ children, outlined }: { children: ReactNode; outlined?: boolean }) {
  return <li className={`activity-step min-w-0 ${outlined ? 'mx-2 overflow-hidden rounded-field border border-solid border-line' : ''}`}>{children}</li>;
}

/** The newest call, any you opened and any that is running or failed stay in view; the rest fold away. */
export function foldCalls(calls: AgentToolCallView[]) {
  const inView = (call: AgentToolCallView, index: number) =>
    index === calls.length - 1 || call.detailsOpen === true || call.status === 'in_progress' || call.status === 'failed';
  return { shown: calls.filter(inView), folded: calls.filter((call, index) => !inView(call, index)) };
}

/** Reasoning and tool calls in the order the agent reported them. */
export function Timeline({ calls, thoughts, scope, openFile, setDisclosure, compact = false }: {
  calls: AgentToolCallView[]; thoughts: NonNullable<AgentTurnView['thoughts']>;
  scope: TurnScope; openFile: OpenToolFile; setDisclosure: SetDisclosure; compact?: boolean;
}) {
  const [showEarlier, setShowEarlier] = useState(false);
  const { folded, shown } = compact ? foldCalls(calls) : { folded: [], shown: calls };
  // A call that stays in view never hides inside a closed group.
  const solo = new Set(compact ? shown : []);
  const hidden = new Set(showEarlier ? [] : folded);
  const latestThought = thoughts.at(-1);

  const groups: [AgentToolCallView, ...AgentToolCallView[]][] = [];
  for (const call of calls) {
    if (hidden.has(call)) continue;
    const group = groups.at(-1);
    const first = group?.[0];
    if (group && !solo.has(call) && !solo.has(group[0]) && continuesToolGroup(first, call)) group.push(call);
    else groups.push([call]);
  }
  const reasoning = (items: typeof thoughts) => items.map((thought) => <Step key={`thought:${thought.after ?? ''}`}>
    <div className="px-2 py-1 text-ui text-muted">
      <span className="sr-only">Reasoning: </span><MarkdownReply text={thought.text} streaming={compact && thought === latestThought} />
    </div>
  </Step>);

  // Reasoning folds with the call it followed; the latest thought stays in view.
  const inView = thoughts.filter((thought) => thought === latestThought || showEarlier || !folded.length ||
    shown.some(({ id }) => id === thought.after));
  const earlier = folded.length === 1 ? '1 earlier step' : `${folded.length} earlier steps`;
  const summary = summarizeCalls(folded);

  return <>
  {folded.length > 0 && <Button aria-expanded={showEarlier} onClick={() => setShowEarlier(!showEarlier)}
    className="w-fit max-w-full justify-start gap-2 px-2! text-start text-xs font-normal text-subtle">
    <span className="min-w-0 truncate">{earlier} · {summary.charAt(0).toLowerCase() + summary.slice(1)}</span>
  </Button>}
  <ol className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
    {reasoning(inView.filter(({ after }) => !groups.some((group) => group.some(({ id }) => id === after))))}
    {groups.map((group) => {
      const [first, ...rest] = group;
      const status = (['failed', 'in_progress', 'unconfirmed', 'pending'] as const)
        .find((value) => group.some((call) => call.status === value)) ?? 'completed';
      let row = <ToolRow call={first} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />;
      if (rest.length) {
        const { title, counted } = describeGroup(group);
        const counts = new Map<AgentToolCallView['status'], number>();
        for (const call of group) counts.set(call.status, (counts.get(call.status) ?? 0) + 1);
        const statuses = counts.size === 1 ? toolLabels[first.status]
          : [...counts].map(([value, count]) => `${count} ${toolLabels[value].toLowerCase()}`).join(' · ');
        row = <Disclosure variant="group" label={<ToolLabel title={title} kind={first.kind} failed={status === 'failed'} />}
          summary={status === 'completed' ? <>{!counted && `${group.length} calls`}<span className="sr-only"> {statuses}</span></>
            : `${group.length} calls · ${statuses}`}
          open={Boolean(first.groupOpen)} onOpenChange={(open) => setDisclosure({ kind: 'group', toolCallId: first.id }, open)}>
          <ul className="grid grid-cols-[minmax(0,1fr)] rule-t [&>li+li]:rule-t">
            {group.map((call) => <li key={call.id} className="min-w-0">
              <ToolRow call={call} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />
            </li>)}
          </ul>
        </Disclosure>;
      }
      return <Fragment key={first.id}>
        <Step outlined>{row}</Step>
        {reasoning(inView.filter(({ after }) => group.some(({ id }) => id === after)))}
      </Fragment>;
    })}
  </ol>
  </>;
}
