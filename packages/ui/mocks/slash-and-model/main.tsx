import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuGroup, TriggerMenuGroupLabel,
  TriggerMenuInput, TriggerMenuItem, TriggerMenuItemIcon, TriggerMenuList, TriggerMenuStatus,
  createTriggerMenuController,
} from '@ui-sdk/react/trigger-menu';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import {
  ArrowDownIcon, ArrowUpIcon, Button, ChevronLeftIcon, ChevronRightIcon, CheckIcon, CircleXIcon, ComposeIcon, CornerDownLeftIcon,
  FileTextIcon, FolderIcon, GlobeIcon, SearchIcon, SlidersIcon, Switch, TerminalIcon, WrenchIcon,
} from '../../src';
import './style.css';

type Command = { name: string; detail: string; Icon: typeof ComposeIcon; source?: string; shortcut?: string };
type Group = { label: string; badge: string; commands: Command[] };

const groups: Group[] = [
  { label: 'Skills', badge: 'Skill', commands: [
    { name: 'release-notes', detail: 'Write notes for a release', source: 'yokai', Icon: FileTextIcon },
    { name: 'review-diff', detail: 'Review the working tree', source: 'yokai', Icon: FileTextIcon },
    { name: 'ui-sdk', detail: 'Build interfaces with ui-sdk', source: 'yokai', Icon: FileTextIcon },
  ] },
  { label: 'Agent commands', badge: 'Agent', commands: [
    { name: 'compact', detail: 'Summarize older messages', source: 'Claude Code', Icon: TerminalIcon },
    { name: 'init', detail: 'Create a CLAUDE.md file', source: 'Claude Code', Icon: TerminalIcon },
    { name: 'review', detail: 'Review a pull request', source: 'Claude Code', Icon: TerminalIcon },
  ] },
  { label: 'Thread', badge: 'Thread', commands: [
    { name: 'new', detail: 'Start a new thread', shortcut: '⌘N', Icon: ComposeIcon },
    { name: 'model', detail: 'Choose agent and model', shortcut: '⌘⇧M', Icon: WrenchIcon },
    { name: 'project', detail: 'Choose a project', shortcut: '⌘⇧P', Icon: FolderIcon },
    { name: 'delete', detail: 'Delete this thread', shortcut: '⌘⌫', Icon: CircleXIcon },
  ] },
  { label: 'Extensions', badge: 'Ext', commands: [
    { name: 'say-hello', detail: 'Hello Yokai', source: 'hello-extension', Icon: GlobeIcon },
  ] },
];
const all = groups.flatMap((group) => group.commands.map((command) => ({ ...command, group })));

type Slash = 'E' | 'F' | 'G';
const slashDesigns: Record<Slash, { title: string; note: string }> = {
  E: { title: 'Two-line rows', note: 'Like the Claude app: an icon tile, the command, and what it does underneath. Roomier, readable at a glance, still capped and scrollable.' },
  F: { title: 'Categories first', note: 'Opening / shows four categories with counts. Pick one to drill in (back arrow returns); typing searches everything at once.' },
  G: { title: 'Flat list with badges', note: 'No group headings. One ranked list, each row tagged Skill, Agent, Thread or Ext on the right, so typing finds the best match first.' },
};

function Keys() {
  return <div className="rule-t flex items-center justify-end gap-x-3 px-2.5 py-1 text-caption text-subtle">
    <span className="inline-flex items-center gap-1"><kbd className="ui-keycap"><ArrowUpIcon size={11} /></kbd><kbd className="ui-keycap"><ArrowDownIcon size={11} /></kbd> Navigate</span>
    <span className="inline-flex items-center gap-1"><kbd className="ui-keycap"><CornerDownLeftIcon size={11} /></kbd> Insert</span>
    <span className="inline-flex items-center gap-1"><kbd className="ui-keycap">esc</kbd> Close</span>
  </div>;
}

function SlashComposer({ design }: { design: Slash }) {
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [value, setValue] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [menu] = useState(createTriggerMenuController);
  const drill = useRef(false);
  useEffect(() => { const id = setTimeout(() => void menu.open({ trigger: '/' }), 50); return () => clearTimeout(id); }, [menu]);
  const drilling = design === 'F' && !query;
  const shown = design === 'F' && category ? groups.filter((group) => group.label === category) : groups;
  const row = (command: Command, group: Group) => {
    const { name, detail, source, shortcut, Icon } = command;
    return <TriggerMenuItem key={name} value={name} label={name} keywords={[detail]} className={design === 'E' ? 'pop-row-2' : 'pop-row'}>
      {design === 'E'
        ? <TriggerMenuItemIcon className="grid size-7 shrink-0 place-items-center rounded-control bg-raised text-muted"><Icon size={14} /></TriggerMenuItemIcon>
        : <TriggerMenuItemIcon><Icon size={14} /></TriggerMenuItemIcon>}
      {design === 'E' ? <span className="min-w-0 flex-1">
        <span className="block truncate text-ui font-medium">/{name}</span>
        <span className="block truncate text-caption text-muted">{detail}</span>
      </span> : <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="shrink-0">{design === 'G' ? `/${name}` : name}</span>
        <span className="min-w-0 truncate text-caption text-subtle">{detail}</span>
      </span>}
      {design === 'E' && (shortcut ?? source) && <span className="shrink-0 text-caption text-subtle">{shortcut ?? source}</span>}
      {design === 'G' && <span className="shrink-0 rounded-control border border-solid border-line px-1.5 text-caption leading-4 text-subtle">{group.badge}</span>}
    </TriggerMenuItem>;
  };
  return <TriggerMenu controller={menu} triggers={[{ char: '/', boundary: 'start' }]}
    onQueryChange={(next) => setQuery(next)}
    onOpenChange={(open) => { if (!open && !drill.current) setCategory(null); }}
    onSelect={(picked, details) => {
      if (String(picked).startsWith('cat:')) { details.preventDefault(); drill.current = true; setCategory(String(picked).slice(4)); setTimeout(() => { drill.current = false; void menu.open({ trigger: '/' }); }, 30); }
    }}>
    <div ref={setAnchor} className="ui-input-shell ui-focus-proxy flex items-end gap-2 border border-solid border-line bg-sidebar p-2 ps-0">
      <TriggerMenuInput aria-label="Message" rows={1} placeholder="Type / for commands" value={value}
        onChange={(event) => setValue(event.currentTarget.value)}
        className="ui-input ui-input-embedded ui-focus-delegate block max-h-40 min-h-8 min-w-0 flex-1 resize-none px-4 py-1.5 text-ui leading-5 [field-sizing:content]" />
      <Button type="button" variant="action" aria-label="Send message" disabled={!value.trim()}><ArrowUpIcon size={16} /></Button>
    </div>
    <TriggerMenuStatus className="sr-only" />
    <TriggerMenuContent side="top" align="start" sideOffset={4} anchor={anchor ?? undefined}
      className={'pop ' + (design === 'F' ? 'pop-narrow' : 'pop-wide')}>
      {design === 'F' && category && !query && <div className="rule-b flex items-center gap-1 px-1 pb-1" onMouseDown={(event) => event.preventDefault()}>
        <Button variant="ghost" aria-label="Back to categories" onClick={() => setCategory(null)}><ChevronLeftIcon size={14} /> {category}</Button>
      </div>}
      <TriggerMenuEmpty className="px-2.5 py-2 text-ui text-muted empty:hidden">No matching command</TriggerMenuEmpty>
      <TriggerMenuList className="pop-list">
        {drilling && !category
          ? groups.map((group) => <TriggerMenuItem key={group.label} value={'cat:' + group.label} label={group.label} className="pop-row">
            <TriggerMenuItemIcon>{(() => { const Icon = group.commands[0].Icon; return <Icon size={14} />; })()}</TriggerMenuItemIcon>
            <span className="min-w-0 flex-1">{group.label}</span>
            <span className="text-caption text-subtle">{group.commands.length}</span>
            <ChevronRightIcon size={12} />
          </TriggerMenuItem>)
          : design === 'G'
            ? all.map((command) => row(command, command.group))
            : shown.map((group) => <TriggerMenuGroup key={group.label}>
              {(design === 'E' || !category) && <TriggerMenuGroupLabel className="pop-label px-2.5 pt-2 pb-1 text-caption font-semibold text-subtle">{group.label}</TriggerMenuGroupLabel>}
              {group.commands.map((command) => row(command, group))}
            </TriggerMenuGroup>)}
      </TriggerMenuList>
      {design !== 'F' && <Keys />}
    </TriggerMenuContent>
  </TriggerMenu>;
}

type Model = { id: string; name: string; note: string; efforts: string[] };
const providers: { id: string; name: string; models: Model[] }[] = [
  { id: 'claude', name: 'Claude Code', models: [
    { id: 'opus', name: 'Opus 5.5', note: 'Most capable for ambitious work', efforts: ['Low', 'Medium', 'High', 'Max'] },
    { id: 'sonnet', name: 'Sonnet 5.5', note: 'Most efficient for everyday tasks', efforts: ['Low', 'Medium', 'High'] },
    { id: 'haiku', name: 'Haiku 5.5', note: 'Fastest for quick answers', efforts: [] },
    { id: 'fable', name: 'Fable 5.2', note: 'Long context, deep reading', efforts: ['Low', 'Medium', 'High'] },
  ] },
  { id: 'codex', name: 'Codex', models: [
    { id: 'astra', name: 'GPT-6.3-Astra', note: 'Latest, balanced', efforts: ['Low', 'Medium', 'High'] },
    { id: 'sol', name: 'GPT-6.2-Sol', note: 'Faster, lighter', efforts: ['Low', 'Medium'] },
  ] },
  { id: 'cursor', name: 'Cursor', models: [
    { id: 'default', name: 'Cursor default', note: 'Chosen by Cursor', efforts: [] },
  ] },
];

type ModelDesign = 'M1' | 'M2' | 'M3';
const modelDesigns: Record<ModelDesign, { title: string; note: string }> = {
  M1: { title: 'Claude-style list', note: 'One short list: name, one line about it, a check on the current model. Effort sits in a row underneath with a switch for deeper thinking, and "More models" opens the rest.' },
  M2: { title: 'Provider tabs, settings below', note: 'Provider segments on top, models under them, and the chosen model\'s effort in a strip at the bottom. One screen, no second step.' },
  M3: { title: 'List with settings card', note: 'Matches the new slash menu: models on the left, the highlighted model\'s settings on a card to the right. Applying is a single button.' },
};

function Check({ on }: { on: boolean }) { return <span className="grid w-3.5 place-items-center">{on && <CheckIcon size={14} />}</span>; }

function ModelRow({ model, on, onPick, onHover }: { model: Model; on: boolean; onPick(): void; onHover?(): void }) {
  return <button type="button" onClick={onPick} onMouseEnter={onHover}
    className="ui-control flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-field border-0 bg-transparent px-2 py-1 text-start text-ink hover:bg-raised">
    <span className="min-w-0 flex-1">
      <span className="block truncate text-ui font-medium">{model.name}</span>
      <span className="block truncate text-caption text-muted">{model.note}</span>
    </span>
    <Check on={on} />
  </button>;
}

function Effort({ model, value, onChange }: { model: Model; value: string; onChange(value: string): void }) {
  if (model.efforts.length === 0) return <p className="m-0 text-caption text-subtle">No settings for this model.</p>;
  return <SegmentedControl value={value} onValueChange={(next) => onChange(String(next))} aria-label="Effort">
    <SegmentedControlIndicator />
    {model.efforts.map((effort) => <SegmentedControlItem key={effort} value={effort}>{effort}</SegmentedControlItem>)}
  </SegmentedControl>;
}

function ModelMock({ design }: { design: ModelDesign }) {
  const [providerId, setProviderId] = useState('claude');
  const [modelId, setModelId] = useState('opus');
  const [hover, setHover] = useState('opus');
  const [effort, setEffort] = useState('High');
  const [deep, setDeep] = useState(true);
  const [more, setMore] = useState(false);
  const provider = providers.find((item) => item.id === providerId)!;
  const model = provider.models.find((item) => item.id === modelId) ?? provider.models[0];
  const shownModel = design === 'M3' ? provider.models.find((item) => item.id === hover) ?? model : model;
  const pickProvider = (id: string) => { setProviderId(id); const first = providers.find((item) => item.id === id)!.models[0]; setModelId(first.id); setHover(first.id); setEffort(first.efforts[1] ?? first.efforts[0] ?? ''); };
  const summary = `${provider.name} · ${model.name}${effort && model.efforts.length ? ' · ' + effort : ''}`;
  const panel = design === 'M1'
    ? <div className="w-72 rounded-field border border-solid border-edge bg-panel p-1 shadow-lg">
      {provider.models.slice(0, more ? 99 : 3).map((item) => <ModelRow key={item.id} model={item} on={item.id === modelId}
        onPick={() => { setModelId(item.id); setEffort(item.efforts[1] ?? item.efforts[0] ?? ''); }} />)}
      <div className="rule-t mt-1 flex items-center justify-between gap-2 px-2 py-2">
        <span className="min-w-0"><span className="block text-ui font-medium">Extended thinking</span><span className="block text-caption text-muted">Think longer on hard problems</span></span>
        <Switch aria-label="Extended thinking" checked={deep} onCheckedChange={setDeep} />
      </div>
      {deep && model.efforts.length > 0 && <div className="px-2 pb-2"><Effort model={model} value={effort} onChange={setEffort} /></div>}
      <div className="rule-t mt-1"><Button variant="ghost" className="w-full justify-between" onClick={() => setMore(!more)}>{more ? 'Fewer models' : 'More models'}<ChevronRightIcon size={12} /></Button></div>
    </div>
    : design === 'M2'
      ? <div className="w-80 rounded-field border border-solid border-edge bg-panel shadow-lg">
        <div className="rule-b p-1.5">
          <SegmentedControl value={providerId} onValueChange={(next) => pickProvider(String(next))} aria-label="Agent">
            <SegmentedControlIndicator />
            {providers.map((item) => <SegmentedControlItem key={item.id} value={item.id}>{item.name}</SegmentedControlItem>)}
          </SegmentedControl>
        </div>
        <div className="p-1">{provider.models.map((item) => <ModelRow key={item.id} model={item} on={item.id === modelId}
          onPick={() => { setModelId(item.id); setEffort(item.efforts[1] ?? item.efforts[0] ?? ''); }} />)}</div>
        <div className="rule-t grid gap-1.5 p-2">
          <span className="text-caption font-semibold text-subtle">Effort</span>
          <Effort model={model} value={effort} onChange={setEffort} />
        </div>
      </div>
      : <div className="relative flex gap-1.5">
        <div className="w-60 rounded-field border border-solid border-edge bg-panel shadow-lg">
          <div className="rule-b flex items-center gap-2 px-2.5 py-1.5 text-ui text-subtle"><SearchIcon size={14} /> Search models</div>
          <div className="p-1">
            {providers.map((item) => <div key={item.id}>
              <div className="px-2 pt-1.5 pb-1 text-caption font-semibold text-subtle">{item.name}</div>
              {item.models.map((entry) => <ModelRow key={entry.id} model={entry} on={entry.id === modelId && item.id === providerId}
                onHover={() => { setHover(entry.id); if (item.id !== providerId) pickProvider(item.id); }} onPick={() => { setProviderId(item.id); setModelId(entry.id); }} />)}
            </div>)}
          </div>
        </div>
        <div className="grid h-fit w-56 gap-2 rounded-field border border-solid border-edge bg-panel p-3 shadow-lg">
          <span className="flex items-baseline justify-between"><span className="font-semibold">{shownModel.name}</span><span className="text-caption text-subtle">{provider.name}</span></span>
          <span className="text-caption text-muted">{shownModel.note}</span>
          <span className="rule-t pt-2 text-caption font-semibold text-subtle">Effort</span>
          <Effort model={shownModel} value={effort} onChange={setEffort} />
          <Button variant="secondary" className="mt-1" onClick={() => setModelId(shownModel.id)}>Use model</Button>
        </div>
      </div>;
  return <div className="grid gap-2">
    <div className="flex min-h-80 items-end">{panel}</div>
    <div className="flex items-center justify-end gap-2 border border-solid border-line bg-sidebar px-2 py-1.5 text-caption text-muted">
      <SlidersIcon size={14} /> {summary}
    </div>
  </div>;
}

function Mock() {
  const hash = location.hash.slice(1);
  const [area, setArea] = useState<'slash' | 'model'>(hash.startsWith('M') ? 'model' : 'slash');
  const [slash, setSlash] = useState<Slash>((hash in slashDesigns ? hash : 'E') as Slash);
  const [model, setModel] = useState<ModelDesign>((hash in modelDesigns ? hash : 'M1') as ModelDesign);
  const current = area === 'slash' ? slashDesigns[slash] : modelDesigns[model];
  const ids = area === 'slash' ? Object.keys(slashDesigns) : Object.keys(modelDesigns);
  const active = area === 'slash' ? slash : model;
  return <main className="mx-auto grid max-w-2xl gap-4 px-4 py-6">
    <header className="grid gap-1">
      <h1 className="m-0 text-xl font-semibold">Slash menu and model settings</h1>
      <p className="m-0 text-ui text-muted">More directions, grouped in one place. Slash menus open on their own; type to filter.</p>
    </header>
    <div className="flex flex-wrap gap-1">
      <Button variant={area === 'slash' ? 'secondary' : 'ghost'} onClick={() => setArea('slash')}>/ menu</Button>
      <Button variant={area === 'model' ? 'secondary' : 'ghost'} onClick={() => setArea('model')}>Model settings</Button>
    </div>
    <div className="flex flex-wrap gap-1 rule-b pb-2">
      {ids.map((id) => <Button key={id} variant={id === active ? 'secondary' : 'ghost'}
        onClick={() => area === 'slash' ? setSlash(id as Slash) : setModel(id as ModelDesign)}>
        {id}. {(area === 'slash' ? slashDesigns[id as Slash] : modelDesigns[id as ModelDesign]).title}</Button>)}
    </div>
    <section key={area + active} className={'grid gap-2 ' + (area === 'slash' ? 'pt-[26rem]' : '')}>
      <h2 className="m-0 text-ui font-semibold">{active}. {current.title}</h2>
      <p className="m-0 text-caption text-muted">{current.note}</p>
      {area === 'slash' ? <SlashComposer design={slash} /> : <ModelMock design={model} />}
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
