// The opened group as an outlined accordion. Rows run edge to edge with hairlines between them. What a row opens, its
// output or its nested calls, is a smaller outlined card that starts at the row's icon.
import type { ReactNode } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '../../src';
import type { Call } from './calls';
import { Chevron, Counts, GroupLabel, RowLabel, RowResult, startsOpen } from './rows';

const line = 'flex min-h-7.5 w-full min-w-0 items-center gap-2 px-3 py-1 text-start text-xs text-muted';
const inner = 'mx-3 mt-1 mb-3 ui-squircle rounded-control border border-solid border-line';
const list = 'list-none grid-cols-[minmax(0,1fr)] p-0 [&>li+li]:rule-t';

function Item({ label, end, open = false, children }: { label: ReactNode; end: ReactNode; open?: boolean; children?: ReactNode }) {
  // Rows that do not open keep the chevron's place, so results share one right edge.
  const content = (chevron: ReactNode) => <>{label}<span className="ms-auto" />{end}<span className="grid w-3 shrink-0 place-items-center">{chevron}</span></>;
  if (!children) return <div className={line}>{content(null)}</div>;
  return <Collapsible defaultOpen={open} className="min-w-0">
    <CollapsibleTrigger className={`group ${line} rounded-none hover:bg-raised hover:text-ink aria-expanded:text-ink after:hidden`}>{content(<Chevron />)}</CollapsibleTrigger>
    <CollapsiblePanel>{children}</CollapsiblePanel>
  </Collapsible>;
}

function CallItem({ call }: { call: Call }) {
  return <Item open={startsOpen(call)} label={<RowLabel call={call} />} end={<RowResult call={call} />}>
    {call.say.detail && <pre tabIndex={0} aria-label="Details" className={`${inner} max-h-48 overflow-auto bg-ink/3 px-3 py-2 font-mono text-xs leading-5.5 whitespace-pre-wrap wrap-anywhere text-muted`}>{call.say.detail}</pre>}
  </Item>;
}

export function Items({ groups }: { groups: Call[][] }) {
  return <ol className={`m-0 grid ${list}`}>
    {groups.map((calls) => <li key={calls[0]!.id} className="min-w-0">
      {calls.length === 1 ? <CallItem call={calls[0]!} />
        : <Item label={<GroupLabel calls={calls} />} end={<Counts calls={calls} />}>
          <ul className={`${inner} ${list} grid overflow-hidden`}>{calls.map((call) => <li key={call.id} className="min-w-0"><CallItem call={call} /></li>)}</ul>
        </Item>}
    </li>)}
  </ol>;
}
