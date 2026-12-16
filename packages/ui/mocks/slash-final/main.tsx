import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpIcon, Button, ComposeIcon, FileTextIcon, FolderIcon, HandIcon, ListChecksIcon, PlusIcon, SlashMenu,
  SlashMenuChoices, SlashMenuInput, SlidersIcon, TerminalIcon, WrenchIcon,
} from '../../src';
import type { SlashMenuGroup, SlashMenuItem } from '../../src';
import './style.css';

const skills = [
  { name: 'ui-sdk', note: 'Builds interfaces with ui-sdk: choosing and composing components, and testing keyboard, focus and screen readers.' },
  { name: 'release-notes', note: 'Writes the notes for a release from the merged pull requests.' },
  { name: 'review-diff', note: 'Reviews the working tree for bugs before a commit.' },
  { name: 'animate', note: 'Builds an animation from scratch, in the order that decides whether it feels right.' },
  { name: 'pdf', note: 'Reads, merges and fills PDF files.' },
];
const commands = [
  { name: 'compact', note: 'Summarize older messages to free up context' }, { name: 'init', note: 'Create a CLAUDE.md file' },
  { name: 'review', note: 'Review a pull request' }, { name: 'security-review', note: 'Review pending changes for security issues' },
  { name: 'simplify', note: 'Clean up the changed code' },
];
const models = [
  { id: 'Claude Code default', group: 'Claude Code' }, { id: 'Opus 5.5', group: 'Claude Code' }, { id: 'Sonnet 5.5', group: 'Claude Code' },
  { id: 'Haiku 5.5', group: 'Claude Code' }, { id: 'GPT-6.3-Astra', group: 'Codex' }, { id: 'GPT-6.2-Sol', group: 'Codex' },
];
const efforts = ['Default', 'Low', 'Medium', 'High', 'Extra high', 'Max'];
const modes: [string, string][] = [
  ['Manual', 'Asks before acting'], ['Accept edits', 'Edits files without asking'], ['Plan', 'Plans first, changes nothing'], ['Auto', 'Claude decides what to ask'],
];

function Note({ children }: { children: string }) {
  return <p className="m-0 text-caption text-muted">{children}</p>;
}

function Mock() {
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState('');
  const [model, setModel] = useState('Sonnet 5.5');
  const [effort, setEffort] = useState('Default');
  const [mode, setMode] = useState('Manual');
  const [plan, setPlan] = useState(false);
  const project = 'yokai';
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.focus(); }, []);

  const skill = (name: string, note: string): SlashMenuItem => ({
    id: 'skill:' + name, name, source: 'yokai', icon: <FileTextIcon size={14} />,
    card: <div className="w-56 p-2"><p className="m-0 text-ui font-medium">/{name}</p><p className="m-0 text-caption text-subtle">yokai · Repositories</p><p className="mt-1.5 mb-0 text-caption text-muted">{note}</p></div>,
    run: () => setDraft((value) => (value.trim() ? value.trim() + '\n\n' : '') + `Use the ${name} skill.`),
  });
  const setting = (id: string, title: string, current: string, options: string[], pick: (value: string) => void, icon: SlashMenuItem['icon']): SlashMenuItem => ({
    id, name: id, title, icon, current, run: () => {},
    card: <SlashMenuChoices choices={options.map((option) => ({ id: option, name: option, selected: option === current, run: () => pick(option) }))} />,
  });
  const overview: SlashMenuGroup[] = [
    { label: 'Skills', items: [...skills.slice(0, 3).map(({ name, note }) => skill(name, note)), {
      id: 'all-skills', name: 'all-skills', title: 'All skills', browse: 'Skills', icon: <FileTextIcon size={14} />,
      card: <SlashMenuChoices choices={skills.map(({ name }) => ({ id: name, name, run: () => setDraft(`Use the ${name} skill.`) }))}
        detail={({ id }) => <Note>{skills.find((item) => item.name === id)?.note ?? ''}</Note>} />,
    }] },
    { items: [
      { id: 'model', name: 'model', title: 'Model', current: model, icon: <WrenchIcon size={14} />, run: () => {},
        card: <SlashMenuChoices footer="Enter opens the full model picker"
          choices={models.map(({ id, group }) => ({ id, name: id, group, selected: id === model, run: () => setModel(id) }))} /> },
      setting('effort', 'Effort', effort, efforts, setEffort, <SlidersIcon size={14} />),
      { id: 'mode', name: 'mode', title: 'Permission mode', current: mode, icon: <HandIcon size={14} />, run: () => {},
        card: <SlashMenuChoices choices={modes.map(([id]) => ({ id, name: id, selected: id === mode, run: () => setMode(id) }))}
          detail={({ id }) => <Note>{modes.find(([name]) => name === id)?.[1] ?? ''}</Note>} /> },
      setting('plan', 'Plan mode', plan ? 'On' : 'Off', ['Off', 'On'], (value) => setPlan(value === 'On'), <ListChecksIcon size={14} />),
      { id: 'project', name: 'project', title: 'Project', shortcut: '⇧⌘O', icon: <FolderIcon size={14} />, run: () => {} },
      { id: 'new', name: 'new', title: 'New thread', shortcut: '⌘N', icon: <ComposeIcon size={14} />, run: () => {} },
    ] },
    { items: [{
      id: 'all-commands', name: 'all-commands', title: 'All commands', browse: 'Agent commands', icon: <TerminalIcon size={14} />,
      card: <SlashMenuChoices choices={commands.map(({ name, note }) => ({ id: name, name, description: note }))}
        detail={({ description }) => <Note>{description ?? ''}</Note>} />,
    }] },
  ];
  const groups: SlashMenuGroup[] = [
    { label: 'Skills', items: skills.map(({ name, note }) => skill(name, note)) },
    { label: 'Agent commands', items: commands.map(({ name, note }) => ({ id: 'agent:' + name, name, description: note, icon: <TerminalIcon size={14} /> })) },
    { label: 'Thread', items: overview[1]!.items },
  ];

  return <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-end gap-3 px-6 pt-10 pb-4">
    <header className="mb-auto">
      <h1 className="m-0 text-lg font-semibold">The slash menu</h1>
      <p className="mt-1 mb-0 max-w-xl text-ui text-muted">
        Built from the app's own <code>SlashMenu</code>. Point at a row with a chevron, or press Right, to open its card. Choices apply straight away.
        Type after <code>/</code> to search; the menu also opens after any space in the message.
      </p>
      <div className="rule-t mt-4 grid gap-2 pt-4 text-ui text-muted">
        <p className="m-0"><span className="text-ink">You</span> Make the sidebar collapse on narrow windows.</p>
        <p className="m-0"><span className="text-ink">Claude Code</span> I'll look at the layout first and then change the breakpoint.</p>
      </div>
    </header>
    <section className="rounded-panel border border-solid border-edge bg-panel">
      <div ref={setAnchor} className="px-2 pt-2">
        <SlashMenu groups={groups} overview={overview} anchor={anchor}>
          <div className="flex items-start gap-1">
            <Button variant="ghost" aria-label="Attach files"><PlusIcon size={16} /></Button>
            <SlashMenuInput ref={field} rows={1} aria-label="Message" placeholder="Describe a task…" value={draft} onChange={(event) => setDraft(event.target.value)} className="min-h-8 flex-1 bg-transparent py-1 text-ui" />
            <Button variant="primary" aria-label="Send"><ArrowUpIcon size={16} /></Button>
          </div>
        </SlashMenu>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-2">
        <button type="button" className="ui-chip"><FolderIcon size={14} />{project}</button>
        <span className="flex-1" />
        <button type="button" className="ui-chip"><HandIcon size={14} />{mode}</button>
        <button type="button" className="ui-chip">Claude Code · {model}{effort !== 'Default' && ` ${effort}`}</button>
      </div>
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
