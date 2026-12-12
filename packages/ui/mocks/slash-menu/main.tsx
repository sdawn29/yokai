import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuGroup, TriggerMenuGroupLabel,
  TriggerMenuInput, TriggerMenuItem, TriggerMenuItemIcon, TriggerMenuList, TriggerMenuStatus,
} from '@ui-sdk/react/trigger-menu';
import {
  ArrowUpIcon, Button, CircleXIcon, ComposeIcon, FileTextIcon, FolderIcon, GlobeIcon, TerminalIcon, WrenchIcon,
} from '../../src';
import './style.css';

type Command = { name: string; detail: string; preview: string; Icon: typeof ComposeIcon; source?: string };

const groups: { label: string; commands: Command[] }[] = [
  { label: 'Skills', commands: [
    { name: 'release-notes', detail: 'Write notes for a release', source: 'yokai', Icon: FileTextIcon,
      preview: '# Release notes\n\nList what changed since the last tag. Group by feature and fix. End with the release date.' },
    { name: 'review-diff', detail: 'Review the working tree', source: 'yokai', Icon: FileTextIcon,
      preview: '# Review diff\n\nRead the uncommitted changes. Report bugs first, then anything that could be simpler.' },
  ] },
  { label: 'Agent commands', commands: [
    { name: 'compact', detail: 'Summarize older messages', Icon: TerminalIcon,
      preview: 'Sent to Claude Code. The agent summarizes this thread to free up context.' },
    { name: 'init', detail: 'Create a CLAUDE.md file', Icon: TerminalIcon,
      preview: 'Sent to Claude Code. The agent reads the project and writes its instructions file.' },
  ] },
  { label: 'Thread', commands: [
    { name: 'new', detail: 'Start a new thread', Icon: ComposeIcon, preview: 'Opens an empty thread.' },
    { name: 'model', detail: 'Choose agent and model', Icon: WrenchIcon, preview: 'Opens the model picker.' },
    { name: 'project', detail: 'Choose a project', Icon: FolderIcon, preview: 'Opens the project picker.' },
    { name: 'delete', detail: 'Delete this thread', Icon: CircleXIcon, preview: 'Asks before deleting saved messages.' },
  ] },
  { label: 'Extensions', commands: [
    { name: 'say-hello', detail: 'Hello Yokai', Icon: GlobeIcon, preview: 'Runs the extension command.' },
  ] },
];

type Design = 'A' | 'B' | 'C';
const designs: Record<Design, { title: string; note: string }> = {
  A: { title: 'Full-width list', note: 'As wide as the composer. Each row shows what the command does and where a skill comes from.' },
  B: { title: 'Compact at the caret', note: 'A small list beside the cursor. Names only, so it covers little of the conversation.' },
  C: { title: 'List with preview', note: 'The highlighted command is explained on the right, so you can read a skill before inserting it.' },
};

function Composer({ design }: { design: Design }) {
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [value, setValue] = useState('');
  const [picked, setPicked] = useState('');
  return <div className="grid gap-2">
    <TriggerMenu triggers={[{ char: '/', boundary: 'start' }]} onSelect={(_, details) => {
      const command = groups.flatMap((group) => group.commands).find((item) => item.name === details.value);
      setPicked(command?.name ?? '');
    }}>
      <div ref={setAnchor} className="ui-input-shell ui-focus-proxy flex items-end gap-2 border border-solid border-line bg-sidebar p-2 ps-0">
        <TriggerMenuInput aria-label="Message" rows={1} placeholder="Type / for commands" value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
          className="ui-input ui-input-embedded ui-focus-delegate block max-h-40 min-h-8 min-w-0 flex-1 resize-none px-4 py-1.5 text-ui leading-5 [field-sizing:content]" />
        <Button type="button" variant="action" aria-label="Send message" disabled={!value.trim()}><ArrowUpIcon size={16} /></Button>
      </div>
      <TriggerMenuStatus className="sr-only" />
      <TriggerMenuContent side="top" align="start" sideOffset={design === 'B' ? 8 : 6}
        anchor={design === 'B' ? undefined : anchor ?? undefined}
        className={'slash-popup ' + (design === 'A' ? 'slash-wide' : design === 'B' ? 'slash-narrow' : 'slash-split')}>
        <TriggerMenuEmpty>No matching command</TriggerMenuEmpty>
        <TriggerMenuList className={design === 'C' ? 'slash-list' : undefined}>
          {groups.map((group) => <TriggerMenuGroup key={group.label}>
            <TriggerMenuGroupLabel className="px-2.5 pt-2 pb-1 text-caption font-semibold text-subtle">{group.label}</TriggerMenuGroupLabel>
            {group.commands.map(({ name, detail, preview, source, Icon }) =>
              <TriggerMenuItem key={name} value={name} label={name} keywords={[detail]}>
                <TriggerMenuItemIcon><Icon size={14} /></TriggerMenuItemIcon>
                <span className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="shrink-0">/{name}</span>
                  {design === 'A' && <span className="truncate text-caption text-subtle">{detail}</span>}
                  {design === 'A' && source && <span className="ms-auto text-caption text-subtle">{source}</span>}
                </span>
                {design === 'C' && <span aria-hidden="true" className="slash-preview absolute inset-y-0 end-0 w-[55%] flex-col gap-2 overflow-hidden border-0 border-s border-solid border-line p-3 text-start">
                  <span className="font-semibold text-ink">{detail}</span>
                  <span className="text-caption whitespace-pre-wrap text-muted">{preview}</span>
                  {source && <span className="mt-auto text-caption text-subtle">.agents/skills in {source}</span>}
                </span>}
              </TriggerMenuItem>)}
          </TriggerMenuGroup>)}
        </TriggerMenuList>
      </TriggerMenuContent>
    </TriggerMenu>
    <p role="status" className="m-0 min-h-5 px-1 text-caption text-subtle">{picked && `Picked /${picked}`}</p>
  </div>;
}

function Mock() {
  return <main className="mx-auto grid max-w-2xl gap-6 px-4 py-6">
    <header className="grid gap-1">
      <h1 className="m-0 text-xl font-semibold">Slash menu</h1>
      <p className="m-0 text-ui text-muted">Type <kbd>/</kbd> at the start of a box. Arrows move, Enter picks, Escape closes.</p>
    </header>
    {(Object.keys(designs) as Design[]).map((design) => <section key={design} id={design} aria-label={`Design ${design}`} className="grid gap-2 pt-64">
      <h2 className="m-0 text-ui font-semibold">{design}. {designs[design].title}</h2>
      <p className="m-0 text-caption text-muted">{designs[design].note}</p>
      <Composer design={design} />
    </section>)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
