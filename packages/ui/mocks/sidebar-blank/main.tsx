// The right sidebar with no tabs open: today's list beside three directions for it.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { DiffIcon, EmptyState, FolderIcon, GitlabIcon, IconButton, Keycaps, PanelRightCloseIcon, PanelRightOpenIcon,
  PlusIcon, Segments, SubagentsIcon, TerminalIcon } from '../../src';
import './style.css';

const all = [
  { label: 'Subagents', icon: <SubagentsIcon size={16} />, hint: 'Work the agent started', keys: '' },
  { label: 'Changes', icon: <DiffIcon size={16} />, hint: 'Review and commit edits', keys: '⌘ G' },
  { label: 'Files', icon: <FolderIcon size={16} />, hint: 'Browse the workspace', keys: '⌘ P' },
  { label: 'Terminal', icon: <TerminalIcon size={16} />, hint: 'A shell for this thread', keys: '⌘ J' },
  { label: 'GitLab', icon: <GitlabIcon size={16} />, hint: 'Merge requests', keys: '' },
];
type Item = (typeof all)[number];
/** What each kind of workspace offers, as the app decides it. */
const offers = {
  thread: all.slice(0, 4),
  extension: all,
  draft: all.slice(1, 3),
};
type Offer = keyof typeof offers;

const choice = 'ui-press border-0 text-ink';
const Rows = ({ items }: { items: Item[] }) => <div className="grid w-full gap-0.5">{items.map((item) =>
  <button key={item.label} type="button" className={`${choice} flex h-7 items-center gap-2 rounded-control bg-transparent px-2 text-start text-ui hover:bg-raised`}>
    <span aria-hidden="true" className="shrink-0 text-muted">{item.icon}</span>{item.label}
    {item.keys && <Keycaps keys={item.keys} className="ms-auto" />}
  </button>)}</div>;

const directions: { title: string; note: string; body(items: Item[]): ReactNode }[] = [
  { title: 'Today', note: 'A plain list, centred.', body: (items) => <div className="m-auto w-full p-2"><Rows items={items} /></div> },
  { title: 'A. Tile grid', note: 'Two columns; the last tile spans both when the count is odd. One column when very narrow.',
    body: (items) => <div className="@container m-auto w-full max-w-md p-4">
      <div className="grid gap-2 @[12rem]:grid-cols-2">{items.map((item) =>
        <button key={item.label} type="button" aria-keyshortcuts={item.keys || undefined}
          className={`${choice} grid min-h-24 content-center justify-items-center gap-2 rounded-field bg-raised p-3 text-center text-ui hover:brightness-125 @[12rem]:last:odd:col-span-2`}>
          <span aria-hidden="true" className="text-muted">{item.icon}</span>
          <span className="font-medium">{item.label}</span>
          {/* The line is kept when there is no key, so icons and names line up across a row. */}
          <span className="flex min-h-5">{item.keys && <Keycaps keys={item.keys} />}</span>
        </button>)}</div>
    </div> },
  { title: 'B. Heading and rows (picked)', note: 'The same shape as other empty areas, with the compact rows.',
    body: (items) => <div className="m-auto grid w-full max-w-xs justify-items-center p-2">
      <EmptyState icon={<PanelRightOpenIcon size={16} />} title="Open a side tab" description="Work beside the conversation." />
      <Rows items={items} />
    </div> },
  { title: 'C. Rows with descriptions', note: 'Each choice says what it is for.',
    body: (items) => <div className="m-auto grid w-full max-w-md gap-1 p-2">{items.map((item) =>
      <button key={item.label} type="button" className={`${choice} flex items-start gap-2 rounded-control bg-transparent p-2 text-start hover:bg-raised`}>
        <span aria-hidden="true" className="flex h-lh shrink-0 items-center text-ui text-muted">{item.icon}</span>
        <span className="grid min-w-0 flex-1"><span className="text-ui">{item.label}</span><span className="text-xs text-subtle">{item.hint}</span></span>
        {item.keys && <Keycaps keys={item.keys} />}
      </button>)}</div> },
];

function Mock() {
  const [offer, setOffer] = useState<Offer>('thread');
  const [width, setWidth] = useState<'240' | '360' | '520'>('360');
  return <main className="grid gap-4 p-4">
    <header className="flex flex-wrap items-center gap-4">
      <h1 className="m-0 text-base font-semibold">Right sidebar blank state</h1>
      <Segments label="Offered" value={offer} onChange={setOffer}
        options={[{ value: 'thread', label: 'Thread' }, { value: 'extension', label: 'With an extension' }, { value: 'draft', label: 'New thread' }]} />
      <Segments label="Sidebar width" value={width} onChange={setWidth}
        options={[{ value: '240', label: 'Narrow' }, { value: '360', label: 'Default' }, { value: '520', label: 'Wide' }]} />
    </header>
    <div className="flex flex-wrap items-start gap-4">{directions.map((direction) =>
      <section key={direction.title} style={{ width: `${width}px` }} className="grid max-w-full gap-2">
        <div><h2 className="m-0 text-sm font-semibold">{direction.title}</h2><p className="m-0 min-h-10 text-xs text-muted">{direction.note}</p></div>
        <div className="ui-inset flex h-120 flex-col overflow-hidden">
          <div className="rule-b flex h-toolbar shrink-0 items-center px-2"><IconButton label="Add to the side pane"><PlusIcon size={16} /></IconButton>
            <span className="ms-auto"><IconButton label="Collapse right sidebar"><PanelRightCloseIcon size={16} /></IconButton></span></div>
          <div className="flex min-h-0 flex-1 overflow-y-auto">{direction.body(offers[offer])}</div>
        </div>
      </section>)}</div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
