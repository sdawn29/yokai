import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuGroup, TriggerMenuGroupLabel,
  TriggerMenuInput, TriggerMenuItem, TriggerMenuItemIcon, TriggerMenuList, TriggerMenuStatus,
  createTriggerMenuController,
} from '@ui-sdk/react/trigger-menu';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import {
  ArrowUpIcon, Button, ChevronDownIcon, ChevronRightIcon, CheckIcon, CircleXIcon, ComposeIcon, FileTextIcon, FolderIcon,
  PlusIcon, TerminalIcon, WrenchIcon,
} from '../../src';
import './style.css';

const skills = [
  { name: 'release-notes', note: 'Write notes for a release' }, { name: 'review-diff', note: 'Review the working tree' },
  { name: 'ui-sdk', note: 'Build interfaces with ui-sdk' }, { name: 'animate', note: 'Build an animation from scratch' },
  { name: 'pdf', note: 'Read, merge and fill PDF files' }, { name: 'xlsx', note: 'Work with spreadsheets' },
];
const agentCommands = [
  { name: 'compact', note: 'Summarize older messages' }, { name: 'init', note: 'Create a CLAUDE.md file' },
  { name: 'review', note: 'Review a pull request' }, { name: 'security-review', note: 'Review pending changes for security' },
  { name: 'simplify', note: 'Clean up the changed code' },
];
const modes = [
  { id: 'Manual', note: 'Asks before edits and most commands' }, { id: 'Accept edits', note: 'Edits project files without asking' },
  { id: 'Plan', note: 'Explores and presents a plan before editing' },
];
const projects = [{ id: 'yokai', note: '/Users/you/Repositories/yokai' }, { id: 'example', note: '~/Repositories/example' }, { id: 'No project', note: 'Chat without files' }];

type Row = { id: string; label: string; value?: string; Icon: typeof ComposeIcon; options?: { id: string; note: string }[]; list?: { name: string; note: string }[]; set?(id: string): void; danger?: boolean };

const cardClass = 'cs-card flex-col gap-0.5 rounded-field border border-solid border-edge bg-panel p-1 text-start shadow-lg';

function CardOption({ name, note, on, onPick }: { name: string; note: string; on?: boolean; onPick?(): void }) {
  return <button type="button" className="ui-control flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-field border-0 bg-transparent px-2 py-1 text-start text-ink hover:bg-raised"
    onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }} onPointerDown={(event) => event.stopPropagation()}
    onClick={(event) => { event.stopPropagation(); onPick?.(); }}>
    <span className="min-w-0 flex-1"><span className="block truncate text-ui font-medium">{name}</span><span className="block truncate text-caption text-muted">{note}</span></span>
    <span className="grid w-3.5 place-items-center text-info">{on && <CheckIcon size={14} />}</span>
  </button>;
}

type Design = 'H' | 'I';
const designs: Record<Design, { title: string; note: string }> = {
  H: { title: 'Claude-style with side menus', note: 'A short menu: top skills, then settings with their current value, then agent commands. Rows with a chevron open a card on the right (hover or arrow key); All skills and All commands open the full lists. Typing flattens everything into search results.' },
  I: { title: 'Commands and Settings tabs', note: 'The same content split in two tabs, so each list stays short. Settings rows expand in place instead of opening a side card, which keeps it narrow-window friendly.' },
};

function Composer({ design }: { design: Design }) {
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [value, setValue] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('Commands');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [mode, setMode] = useState('Manual');
  const [project, setProject] = useState('yokai');
  const [menu] = useState(createTriggerMenuController);
  const keep = useRef(false);
  useEffect(() => { const id = setTimeout(() => void menu.open({ trigger: '/' }), 50); return () => clearTimeout(id); }, [menu]);

  const settings: Row[] = [
    { id: 'model', label: 'Model', value: 'Sonnet 5.5', Icon: WrenchIcon },
    { id: 'mode', label: 'Permission mode', value: mode, Icon: WrenchIcon, options: modes, set: setMode },
    { id: 'project', label: 'Project', value: project, Icon: FolderIcon, options: projects, set: setProject },
  ];
  const threadRows: Row[] = [
    { id: 'new', label: 'New thread', Icon: ComposeIcon }, { id: 'compact', label: 'Compact session', Icon: TerminalIcon },
    { id: 'delete', label: 'Delete thread', Icon: CircleXIcon, danger: true },
  ];

  const stay = (id: string) => id.startsWith('more:') || id.startsWith('set:');
  const rowEl = (row: Row, prefix: string) => {
    const { id, label, value: current, Icon, options, list, danger } = row;
    const hasCard = Boolean(options || list);
    return <TriggerMenuItem key={prefix + id} value={prefix + id} label={label} className="cs-row">
      <TriggerMenuItemIcon><Icon size={14} /></TriggerMenuItemIcon>
      <span className={'min-w-0 flex-1 truncate' + (danger ? ' text-danger' : '')}>{label}</span>
      {current && <span className="shrink-0 text-caption text-subtle">{current}</span>}
      {(hasCard && design === 'H') && <ChevronRightIcon size={12} />}
      {(options && design === 'I') && <ChevronDownIcon size={12} />}
      {design === 'H' && options && <div className={cardClass}>
        {options.map((option) => <CardOption key={option.id} name={option.id} note={option.note} on={option.id === current} onPick={() => row.set?.(option.id)} />)}
      </div>}
      {design === 'H' && list && <div className={cardClass}>
        {list.map((item) => <CardOption key={item.name} name={item.name} note={item.note} />)}
      </div>}
    </TriggerMenuItem>;
  };
  const label = (text: string) => <TriggerMenuGroupLabel className="px-2.5 pt-2 pb-1 text-caption font-semibold text-subtle">{text}</TriggerMenuGroupLabel>;
  const rule = <div className="rule-t my-1" />;
  const skillRows = skills.slice(0, 3).map((skill) => <TriggerMenuItem key={skill.name} value={'skill:' + skill.name} label={skill.name} keywords={[skill.note]} className="cs-row">
    <TriggerMenuItemIcon><FileTextIcon size={14} /></TriggerMenuItemIcon><span className="min-w-0 flex-1 truncate">{skill.name}</span></TriggerMenuItem>);

  const flat = [...skills.map((s) => ({ ...s, kind: 'skill:', Icon: FileTextIcon })), ...agentCommands.map((c) => ({ ...c, kind: 'agent:', Icon: TerminalIcon }))];
  const searching = query.length > 0;

  let body;
  if (searching) {
    body = <TriggerMenuGroup>{flat.map((item) => <TriggerMenuItem key={item.kind + item.name} value={item.kind + item.name} label={item.name} keywords={[item.note]} className="cs-row">
      <TriggerMenuItemIcon><item.Icon size={14} /></TriggerMenuItemIcon>
      <span className="flex min-w-0 flex-1 items-baseline gap-2"><span className="shrink-0">{item.name}</span><span className="min-w-0 truncate text-caption text-subtle">{item.note}</span></span>
    </TriggerMenuItem>)}</TriggerMenuGroup>;
  } else if (design === 'H') {
    body = <>
      <TriggerMenuGroup>{label('Skills')}{skillRows}
        {rowEl({ id: 'skills', label: 'All skills', Icon: FileTextIcon, list: skills }, 'more:')}</TriggerMenuGroup>
      {rule}
      <TriggerMenuGroup>{settings.map((row) => rowEl(row, row.options ? 'set:' : 'x:'))}
        {threadRows.map((row) => rowEl(row, 'cmd:'))}</TriggerMenuGroup>
      {rule}
      <TriggerMenuGroup>{rowEl({ id: 'commands', label: 'All commands', Icon: TerminalIcon, list: agentCommands }, 'more:')}</TriggerMenuGroup>
    </>;
  } else if (tab === 'Commands') {
    body = <>
      <TriggerMenuGroup>{label('Skills')}{skills.slice(0, 3).map((skill) => <TriggerMenuItem key={skill.name} value={'skill:' + skill.name} label={skill.name} keywords={[skill.note]} className="cs-row">
        <TriggerMenuItemIcon><FileTextIcon size={14} /></TriggerMenuItemIcon>
        <span className="flex min-w-0 flex-1 items-baseline gap-2"><span className="shrink-0">{skill.name}</span><span className="min-w-0 truncate text-caption text-subtle">{skill.note}</span></span></TriggerMenuItem>)}</TriggerMenuGroup>
      <TriggerMenuGroup>{label('Agent commands')}{agentCommands.slice(0, 3).map((item) => <TriggerMenuItem key={item.name} value={'agent:' + item.name} label={item.name} keywords={[item.note]} className="cs-row">
        <TriggerMenuItemIcon><TerminalIcon size={14} /></TriggerMenuItemIcon>
        <span className="flex min-w-0 flex-1 items-baseline gap-2"><span className="shrink-0">{item.name}</span><span className="min-w-0 truncate text-caption text-subtle">{item.note}</span></span></TriggerMenuItem>)}</TriggerMenuGroup>
      <TriggerMenuGroup>{label('Thread')}{threadRows.map((row) => rowEl(row, 'cmd:'))}</TriggerMenuGroup>
    </>;
  } else {
    body = <TriggerMenuGroup>{settings.map((row) => <div key={row.id}>
      {rowEl(row, row.options ? 'set:' : 'x:')}
      {expanded === row.id && row.options && <div className="grid gap-0.5 ps-5">{row.options.map((option) =>
        <CardOption key={option.id} name={option.id} note={option.note} on={option.id === row.value} onPick={() => row.set?.(option.id)} />)}</div>}
    </div>)}</TriggerMenuGroup>;
  }

  return <TriggerMenu controller={menu} triggers={[{ char: '/', boundary: 'start' }]}
    onQueryChange={(next) => setQuery(next)}
    onOpenChange={(open) => { if (!open && !keep.current) { setExpanded(null); } }}
    onSelect={(picked, details) => {
      const id = String(picked);
      if (!stay(id)) return;
      details.preventDefault();
      if (design === 'I' && id.startsWith('set:')) setExpanded(expanded === id.slice(4) ? null : id.slice(4));
      keep.current = true;
      setTimeout(() => { keep.current = false; void menu.open({ trigger: '/' }); }, 30);
    }}>
    <div ref={setAnchor} className="ui-input-shell ui-focus-proxy flex items-end gap-2 border border-solid border-line bg-sidebar p-2">
      <Button type="button" variant="ghost" aria-label="Add" onMouseDown={(event) => event.preventDefault()}><PlusIcon size={16} /></Button>
      <TriggerMenuInput aria-label="Message" rows={1} placeholder="Type / for commands" value={value}
        onChange={(event) => setValue(event.currentTarget.value)}
        className="ui-input ui-input-embedded ui-focus-delegate block max-h-40 min-h-8 min-w-0 flex-1 resize-none px-1 py-1.5 text-ui leading-5 [field-sizing:content]" />
      <Button type="button" variant="action" aria-label="Send message" disabled={!value.trim()}><ArrowUpIcon size={16} /></Button>
    </div>
    <TriggerMenuStatus className="sr-only" />
    <TriggerMenuContent side="top" align="start" sideOffset={4} anchor={anchor ?? undefined} className="cs-pop">
      {design === 'I' && !searching && <div className="p-1" onMouseDown={(event) => event.preventDefault()}>
        <SegmentedControl value={tab} onValueChange={(next) => setTab(String(next))} aria-label="Menu section">
          <SegmentedControlIndicator />
          <SegmentedControlItem value="Commands">Commands</SegmentedControlItem>
          <SegmentedControlItem value="Settings">Settings</SegmentedControlItem>
        </SegmentedControl>
      </div>}
      <TriggerMenuEmpty className="px-2.5 py-2 text-ui text-muted empty:hidden">No matching command</TriggerMenuEmpty>
      <TriggerMenuList className="cs-list">{body}</TriggerMenuList>
    </TriggerMenuContent>
  </TriggerMenu>;
}

function Mock() {
  const [design, setDesign] = useState<Design>(location.hash === '#I' ? 'I' : 'H');
  return <main className="mx-auto grid max-w-3xl gap-4 px-4 py-6">
    <header className="grid gap-1">
      <h1 className="m-0 text-xl font-semibold">Slash menu, Claude-style</h1>
      <p className="m-0 text-ui text-muted">Inspired by the Claude desktop menu. The model selector is not part of this: the Model row only opens the picker as it is today.</p>
    </header>
    <div className="flex flex-wrap gap-1">
      {(Object.keys(designs) as Design[]).map((id) => <Button key={id} variant={id === design ? 'secondary' : 'ghost'} onClick={() => setDesign(id)}>{id}. {designs[id].title}</Button>)}
    </div>
    <section key={design} className="grid gap-2 pt-[30rem]">
      <h2 className="m-0 text-ui font-semibold">{design}. {designs[design].title}</h2>
      <p className="m-0 text-caption text-muted">{designs[design].note}</p>
      <Composer design={design} />
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
