import { Fragment } from 'react';
import type { AgentToolCallView, AgentTurnView } from '@yokai/workbench-contract';
import { StatusLabel } from '@yokai/ui';
import { MarkdownReply } from './markdown/markdown-reply';
import { ToolRow } from './tool-row';
import type { OpenToolFile, SetDisclosure, TurnScope } from './tool-row';

export function summarizeCalls(calls: AgentToolCallView[]) {
  const of = (kind: AgentToolCallView['kind']) => calls.filter((call) => call.kind === kind);
  const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
  // A file touched twice counts once; a call that names no file counts by itself.
  const files = (kind: AgentToolCallView['kind']) => new Set(of(kind).flatMap((call) => {
    const paths = [...call.paths ?? [], ...call.diffs ?? []].map(({ path }) => path);
    return paths.length ? paths : [call.id];
  })).size;
  const [reads, edits, commands] = [files('read'), files('edit'), of('execute').length];
  const unclassified = of(undefined);
  const searches = unclassified.filter((call) => call.title.startsWith('Search')).length;
  // Yokai's own page tool arrives under each agent's own title, such as Show HTML or mcp__yokai__show_html.
  const pages = unclassified.filter((call) => /show[_ ]html/i.test(call.title)).length;
  const others = unclassified.length - searches - pages;
  const text = [
    searches && (searches === 1 ? 'searched once' : `searched ${searches} times`),
    reads && `read ${plural(reads, 'file')}`, edits && `edited ${plural(edits, 'file')}`,
    commands && `ran ${plural(commands, 'command')}`, pages && `built ${pages === 1 ? 'a visual' : `${pages} visuals`}`, others && `used ${plural(others, 'tool')}`,
  ].filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function CallOutcome({ calls }: { calls: AgentToolCallView[] }) {
  const having = (status: AgentToolCallView['status']) => calls.filter((call) => call.status === status).length;
  const failed = having('failed');
  const unconfirmed = having('unconfirmed');
  if (failed) return <span className="shrink-0"><StatusLabel indicator="failed">{failed} failed</StatusLabel></span>;
  if (unconfirmed) return <span className="shrink-0"><StatusLabel indicator="attention">{unconfirmed} unconfirmed</StatusLabel></span>;
  return null;
}

/** Every call in one flat list, with reasoning where the agent reported it. */
export function Timeline({ calls, thoughts, scope, openFile, setDisclosure, streaming = false }: {
  calls: AgentToolCallView[]; thoughts: NonNullable<AgentTurnView['thoughts']>;
  scope: TurnScope; openFile: OpenToolFile; setDisclosure: SetDisclosure; streaming?: boolean;
}) {
  const latestThought = thoughts.at(-1);
  const reasoning = (items: typeof thoughts) => items.map((thought) => <li key={`thought:${thought.after ?? ''}`} className="activity-step min-w-0">
    <div className="px-2 py-1 text-ui text-muted">
      <span className="sr-only">Reasoning: </span><MarkdownReply text={thought.text} streaming={streaming && thought === latestThought} />
    </div>
  </li>);

  return <ol className={`grid min-w-0 grid-cols-[minmax(0,1fr)] [&>li+li]:rule-t ${calls.length ? 'overflow-hidden rounded-field border border-solid border-line' : ''}`}>
    {reasoning(thoughts.filter(({ after }) => !calls.some(({ id }) => id === after)))}
    {calls.map((call) => <Fragment key={call.id}>
      <li className="activity-step min-w-0">
        <ToolRow call={call} scope={scope} openFile={openFile} setDisclosure={setDisclosure} />
      </li>
      {reasoning(thoughts.filter(({ after }) => after === call.id))}
    </Fragment>)}
  </ol>;
}
