import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuGroup, TriggerMenuGroupLabel,
  TriggerMenuInput, TriggerMenuItem, TriggerMenuItemIcon, TriggerMenuList, TriggerMenuStatus,
  createTriggerMenuController,
} from '@ui-sdk/react/trigger-menu';
import {
  ArrowDownIcon, ArrowUpIcon, Button, CircleXIcon, ComposeIcon, CornerDownLeftIcon, FileTextIcon, FolderIcon, GlobeIcon, TerminalIcon, WrenchIcon,
} from '../../src';
import './style.css';

type Command = { name: string; detail: string; preview: string; Icon: typeof ComposeIcon; source?: string; shortcut?: string };
type Group = { label: string; commands: Command[] };

const groups: Group[] = [
  { label: 'Skills', commands: [
    { name: 'release-notes', detail: 'Write notes for a release', source: 'yokai', Icon: FileTextIcon,
      preview: '# Release notes\n\nList what changed since the last tag. Group by feature and fix. End with the release date.' },
    { name: 'review-diff', detail: 'Review the working tree', source: 'yokai', Icon: FileTextIcon,
      preview: '# Review diff\n\nRead the uncommitted changes. Report bugs first, then anything that could be simpler.' },
  ] },
  { label: 'Agent commands', commands: [
    { name: 'compact', detail: 'Summarize older messages', source: 'Claude Code', Icon: TerminalIcon,
      preview: 'Sent to Claude Code. The agent summarizes this thread to free up context.' },
    { name: 'init', detail: 'Create a CLAUDE.md file', source: 'Claude Code', Icon: TerminalIcon,
      preview: 'Sent to Claude Code. The agent reads the project and writes its instructions file.' },
  ] },
  { label: 'Thread', commands: [
    { name: 'new', detail: 'Start a new thread', shortcut: '⌘N', Icon: ComposeIcon, preview: 'Opens an empty thread.' },
    { name: 'model', detail: 'Choose agent and model', shortcut: '⌘⇧M', Icon: WrenchIcon, preview: 'Opens the model picker.' },
    { name: 'project', detail: 'Choose a project', shortcut: '⌘⇧P', Icon: FolderIcon, preview: 'Opens the project picker.' },
    { name: 'delete', detail: 'Delete this thread', shortcut: '⌘⌫', Icon: CircleXIcon, preview: 'Asks before deleting saved messages.' },
  ] },
  { label: 'Extensions', commands: [
    { name: 'say-hello', detail: 'Hello Yokai', source: 'hello-extension', Icon: GlobeIcon, preview: 'Runs the extension command.' },
  ] },
];

type Design = 'A' | 'B' | 'C' | 'D';
const designs: Record<Design, { title: string; note: string }> = {
  A: { title: 'Flat list with key hints', note: 'Edge to edge rows on one hairline-ruled panel. Name, description, then shortcut or source on the right. A footer teaches the keys.' },
  B: { title: 'Source filter strip', note: 'One flat list with a strip of source filters on top and counts, so a project with many skills stays scannable.' },
  C: { title: 'Compact with detail card', note: 'Names only in a narrow popup at the caret. The highlighted command opens a separate card on its right with what it does and where it comes from.' },
  D: { title: 'List with detail pane', note: 'Names on the left. The highlighted command is explained on the right, with its source in a footer line.' },
};

function Keys() {
  return <div className="rule-t flex items-center justify-end gap-x-3 px-2.5 py-1 text-caption text-subtle">
    <span className="inline-flex items-center gap-1"><kbd className="ui-keycap"><ArrowUpIcon size={11} /></kbd><kbd className="ui-keycap"><ArrowDownIcon size={11} /></kbd> Navigate</span>
    <span className="inline-flex items-center gap-1"><kbd className="ui-keycap"><CornerDownLeftIcon size={11} /></kbd> Insert</span>
    <span className="inline-flex items-center gap-1"><kbd className="ui-keycap">esc</kbd> Close</span>
  </div>;
}

function Composer({ design, initial }: { design: Design; initial: string }) {
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [value, setValue] = useState(initial);
  const [picked, setPicked] = useState('');
  const [filter, setFilter] = useState('All');
  const [menu] = useState(createTriggerMenuController);
  useEffect(() => { const id = setTimeout(() => void menu.open({ trigger: '/' }), 50); return () => clearTimeout(id); }, [menu]);
  const shown = design === 'B' && filter !== 'All' ? groups.filter((group) => group.label === filter) : groups;
  return <div className="grid gap-2">
    <TriggerMenu controller={menu} triggers={[{ char: '/', boundary: 'start' }]} onSelect={(_, details) => {
      setPicked(groups.flatMap((group) => group.commands).find((item) => item.name === details.value)?.name ?? '');
    }}>
      <div ref={setAnchor} className="ui-input-shell ui-focus-proxy flex items-end gap-2 border border-solid border-line bg-sidebar p-2 ps-0">
        <TriggerMenuInput aria-label="Message" rows={1} placeholder="Type / for commands" value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
          className="ui-input ui-input-embedded ui-focus-delegate block max-h-40 min-h-8 min-w-0 flex-1 resize-none px-4 py-1.5 text-ui leading-5 [field-sizing:content]" />
        <Button type="button" variant="action" aria-label="Send message" disabled={!value.trim()}><ArrowUpIcon size={16} /></Button>
      </div>
      <TriggerMenuStatus className="sr-only" />
      <TriggerMenuContent side="top" align="start" sideOffset={design === 'C' ? 8 : 4} anchor={design === 'C' ? undefined : anchor ?? undefined}
        className={'sm-popup ' + (design === 'C' ? 'sm-card' : design === 'D' ? 'sm-split' : 'sm-wide')}>
        {design === 'B' && <div className="rule-b sticky top-0 z-10 flex items-center gap-1 bg-panel px-1.5 py-1" onMouseDown={(event) => event.preventDefault()}>
          {['All', ...groups.map((group) => group.label)].map((label) => {
            const count = label === 'All' ? groups.flatMap((group) => group.commands).length : groups.find((group) => group.label === label)!.commands.length;
            return <Button key={label} variant={filter === label ? 'secondary' : 'ghost'} onClick={() => setFilter(label)}>
              {label} <span className="text-subtle">{count}</span></Button>;
          })}
        </div>}
        <TriggerMenuEmpty className="px-2.5 py-2 text-ui text-muted empty:hidden">No matching command</TriggerMenuEmpty>
        <TriggerMenuList className={design === 'D' ? 'sm-list' : design === 'C' ? 'sm-scroll' : undefined}>
          {shown.map((group) => <TriggerMenuGroup key={group.label}>
            {design !== 'B' && <TriggerMenuGroupLabel className="sm-label rule-b px-2.5 py-1 text-caption font-semibold text-subtle">{group.label}</TriggerMenuGroupLabel>}
            {group.commands.map(({ name, detail, preview, source, shortcut, Icon }) =>
              <TriggerMenuItem key={name} value={name} label={name} keywords={[detail]} className="sm-row">
                <TriggerMenuItemIcon><Icon size={14} /></TriggerMenuItemIcon>
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                  <span className="shrink-0">{design === 'C' ? name : `/${name}`}</span>
                  {(design === 'A' || design === 'B') && <span className="min-w-0 truncate text-caption text-subtle">{detail}</span>}
                  {(design === 'A' || design === 'B') && (shortcut || source) && <span className="ms-auto shrink-0 text-caption text-subtle">{shortcut ?? source}</span>}
                  {design === 'B' && <span aria-hidden="true" className="sr-only">{group.label}</span>}
                </span>
                {design === 'D' && <span aria-hidden="true" className="sm-preview absolute inset-y-0 end-0 w-[58%] flex-col gap-2 overflow-hidden border-0 border-s border-solid border-line bg-panel p-3 text-start">
                  <span className="font-semibold text-ink">/{name}</span>
                  <span className="text-caption whitespace-pre-wrap text-muted">{preview}</span>
                  <span className="rule-t mt-auto pt-1.5 text-caption text-subtle">{source ?? group.label}{shortcut && ` · ${shortcut}`}</span>
                </span>}
                {design === 'C' && <span aria-hidden="true" className="sm-preview absolute top-0 start-[calc(100%+6px)] w-64 flex-col gap-2 rounded-field border border-solid border-edge bg-panel p-3 text-start shadow-lg">
                  <span className="flex items-baseline justify-between gap-2"><span className="font-semibold text-ink">/{name}</span><span className="text-caption text-subtle">{shortcut ?? source ?? group.label}</span></span>
                  <span className="text-caption text-ink">{detail}</span>
                  <span className="rule-t pt-2 text-caption whitespace-pre-wrap text-muted">{preview}</span>
                </span>}
              </TriggerMenuItem>)}
          </TriggerMenuGroup>)}
        </TriggerMenuList>
        {(design === 'A' || design === 'B') && <Keys />}
      </TriggerMenuContent>
    </TriggerMenu>
    <p role="status" className="m-0 min-h-5 px-1 text-caption text-subtle">{picked && `Picked /${picked}`}</p>
  </div>;
}

function Mock() {
  const [design, setDesign] = useState<Design>(() => (location.hash.slice(1) as Design) in designs ? location.hash.slice(1) as Design : 'A');
  return <main className="mx-auto grid max-w-2xl gap-4 px-4 py-6">
    <header className="grid gap-1">
      <h1 className="m-0 text-xl font-semibold">Slash menu redesign</h1>
      <p className="m-0 text-ui text-muted">Pick a design. The menu opens on its own; type to filter. Arrows move, Enter picks, Escape closes (click the box and type <kbd>/</kbd> to reopen).</p>
    </header>
    <div className="flex flex-wrap gap-1" aria-label="Designs" role="group">
      {(Object.keys(designs) as Design[]).map((id) => <Button key={id} variant={id === design ? 'secondary' : 'ghost'}
        aria-pressed={id === design} onClick={() => { setDesign(id); history.replaceState(null, '', '#' + id); }}>{id}. {designs[id].title}</Button>)}
    </div>
    <section key={design} aria-label={`Design ${design}`} className="grid gap-2 pt-[26rem]">
      <h2 className="m-0 text-ui font-semibold">{design}. {designs[design].title}</h2>
      <p className="m-0 text-caption text-muted">{designs[design].note}</p>
      <Composer design={design} initial="" />
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
