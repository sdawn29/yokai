import type { ReactNode } from 'react';
import { CircleXIcon, DiffIcon, PageGroup, PlainButton, PullRequestIcon, QuestionIcon } from '@yokai/ui';
import type { OpenItem } from '../data/open-work';

const icons: Record<OpenItem['kind'], ReactNode> = {
  thread: <QuestionIcon size={16} className="text-caution" />, server: <CircleXIcon size={16} className="text-danger" />,
  request: <PullRequestIcon size={16} />, changes: <DiffIcon size={16} />,
};

/** What was left open, under the message box of a new thread. */
export function OpenWork({ items, named, onPick }: {
  items: readonly OpenItem[];
  /** Says which project each is from. */
  named: boolean;
  onPick(item: OpenItem): void;
}) {
  return <PageGroup id="open-work" label="Pick up"><ul role="list" className="ui-list min-w-0 overflow-hidden">{items.map((item) =>
    <li key={item.id} className="flex min-w-0">
      <PlainButton data-open-work="" title={item.title} onClick={() => onPick(item)} className="ui-list-link min-h-9 flex-1 text-start text-ui">
        <span aria-hidden="true" className="grid shrink-0 text-muted">{icons[item.kind]}</span>
        <span className="min-w-0 truncate">{item.title}</span>
        {named && item.project && <span className="max-w-40 min-w-0 truncate text-xs text-subtle">{item.project.name}</span>}
        <span className="ms-auto shrink-0 text-xs text-subtle">{item.kind === 'thread' ? 'Needs you' : item.lines
          ? <span className="flex gap-1 tabular-nums"><span className="text-positive">+{item.lines.added}</span><span className="text-danger">−{item.lines.removed}</span></span> : item.fact}</span>
      </PlainButton>
    </li>)}</ul></PageGroup>;
}
