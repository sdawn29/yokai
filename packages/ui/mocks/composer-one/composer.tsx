import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Command, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import {
  ActionMenu, ArrowLeftIcon, ArrowUpIcon, BranchIcon, Button, CheckIcon, ChevronDownIcon, ChevronRightIcon, CircleXIcon, ClockIcon, CornerDownLeftIcon,
  FileTypeIcon, FolderAddIcon, FolderIcon, FolderOpenIcon, HandIcon, IconButton, InfoIcon, Input, Keycaps, LaptopIcon, LightningIcon, ListChecksIcon, MessageIcon, MoveIcon,
  PaperclipIcon, PencilIcon, PlusIcon, QuestionIcon, Radio, RadioGroup, RadioIndicator, SearchIcon, Segments, ShieldWarningIcon, Spinner,
  StopIcon, SubagentsIcon, Tooltip, TriangleAlertIcon, WorktreeIcon, XIcon,
} from '../../src';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import grok from '../../../../apps/web/src/features/sessions/assets/grok.svg';

/* What the composer is told. Everything it can say is one of these. */

export type Tone = 'busy' | 'info' | 'caution' | 'danger' | 'plan' | 'queued' | 'agents' | 'history';
export type Fact = { tone: Tone; text: string; name?: string; actions?: string[]; steps?: Step[]; removable?: boolean };
export type Step = { text: string; state: 'done' | 'now' | 'next' };
export type File = { name: string; size: string; picture?: string };
export type Place = 'local' | 'worktree' | 'mac-mini';
export type Request =
  | { kind: 'command'; command: string; folder: string }
  | { kind: 'edit'; path: string; lines: string[] }
  | { kind: 'plan'; steps: string[] }
  | { kind: 'question'; prompt: string; options: { label: string; detail?: string }[] };
export type Config = {
  started?: boolean; running?: 'steer' | 'queue'; sending?: boolean; blocked?: boolean; readOnly?: boolean;
  draft?: string; placeholder?: string; files?: File[]; facts?: Fact[]; request?: Request; mode?: 'plan' | 'ask'; access?: Access; place?: Place;
  project?: string; drop?: boolean; count?: string; noAgent?: boolean;
  /** Folders on a branch of their own. */
  branches?: Record<string, string>;
};

/* A panel that opens from the footer */

const popup = 'ui-overlay-surface ui-popup-motion ui-edge z-50 flex max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-overlay p-0 shadow-overlay';

function Panel({ label, hint, face, width = 'w-80', align = 'start', disabled, children }: {
  label: string; hint: string; face: ReactNode; width?: string; align?: 'start' | 'end'; disabled?: boolean; children(close: () => void): ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return <Popover presentation="auto" open={open} onOpenChange={setOpen}>
    <Tooltip text={hint}><PopoverTrigger type="button" aria-label={label} disabled={disabled} className="quiet">{face}</PopoverTrigger></Tooltip>
    <PopoverContent side="top" align={align} sideOffset={12} collisionPadding={12} className={`${popup} ${width}`}>
      <PopoverTitle className="sr-only">{label}</PopoverTitle>{open && children(() => setOpen(false))}
    </PopoverContent>
  </Popover>;
}
const Mark = ({ children, tone = 'text-muted' }: { children?: ReactNode; tone?: string }) => <span aria-hidden="true" className={`grid w-4 shrink-0 place-items-center ${tone}`}>{children}</span>;
const Label = ({ children }: { children: string }) => <h3 className="ui-group-label px-2 py-1">{children}</h3>;

function Row({ icon, tone, label, detail, end, on, more, onClick, disabled }: {
  icon: ReactNode; tone?: string; label: string; detail?: string; end?: ReactNode; on?: boolean; more?: boolean; onClick?(): void; disabled?: boolean;
}) {
  return <button type="button" className={`row ${detail ? 'items-start' : ''}`} disabled={disabled} onClick={onClick} {...(on !== undefined && { 'aria-pressed': on })}>
    <span className="grid h-5 place-items-center"><Mark tone={tone}>{icon}</Mark></span>
    <span className="grid min-w-0 flex-1"><span className="truncate">{label}</span>{detail && <span className="text-caption text-subtle">{detail}</span>}</span>
    {end && <span className="flex h-5 min-w-0 items-center text-xs text-subtle">{end}</span>}
    {(on !== undefined || more) && <span className="grid h-5 place-items-center"><Mark tone={more ? 'text-subtle' : 'text-ink'}>{more ? <ChevronRightIcon size={12} /> : on && <CheckIcon size={16} />}</Mark></span>}
  </button>;
}

/** A searchable list one step inside a panel. */
function Inside({ title, find, items, value, onChoose, onBack, foot }: {
  title: string; find: string; items: { value: string; end?: string; disabled?: boolean }[]; value?: string; onChoose(value: string): void; onBack?(): void; foot?: { value: string; icon: ReactNode; end?: string }[];
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [query, setQuery] = useState('');
  useEffect(() => { document.getElementById(id)?.focus(); }, [id]);
  const found = items.filter((item) => item.value.toLowerCase().includes(query.trim().toLowerCase()));
  return <Command filter={false} query={query} onQueryChange={setQuery} className="flex w-full flex-col border-0 bg-transparent">
    <div className={`rule-b flex h-9 items-center gap-1 pe-3 ${onBack ? 'ps-1' : 'ps-4'}`}>
      {onBack && <IconButton label={`Back from ${title}`} hint="Back" onClick={onBack}><ArrowLeftIcon size={16} /></IconButton>}
      <CommandInput id={id} aria-label={find} placeholder={find} autoComplete="off" className="ui-focus-delegate h-control min-w-0 flex-1 border-0 bg-transparent p-0 text-ui text-ink placeholder:text-subtle" />
      <SearchIcon size={16} className="text-subtle" aria-hidden="true" />
    </div>
    <CommandList aria-label={title} className="max-h-none overflow-visible p-0">
      <div role="presentation" className="max-h-56 overflow-auto p-2">
        {found.map((item) => <CommandItem key={item.value} value={item.value} label={item.value} disabled={item.disabled} className="row cursor-pointer" onSelect={() => onChoose(item.value)}>
          <span className="min-w-0 flex-1 truncate">{item.value}</span>{item.end && <span className="text-xs text-subtle">{item.end}</span>}<Mark tone="text-ink">{item.value === value && <CheckIcon size={16} />}</Mark>
        </CommandItem>)}
        {!found.length && <p className="px-2 py-1 text-xs text-muted">Nothing matches</p>}
      </div>
      {foot && <div role="presentation" className="rule-t p-2">{foot.map((item) => <CommandItem key={item.value} value={item.value} label={item.value} className="row cursor-pointer" onSelect={() => onChoose(item.value)}>
        <Mark>{item.icon}</Mark><span className="min-w-0 flex-1">{item.value}</span>{item.end && <span className="text-xs text-subtle">{item.end}</span>}</CommandItem>)}</div>}
    </CommandList>
  </Command>;
}

/* Where it runs */

type Folder = { name: string; branch?: string; changes?: number };
export const projects: Record<string, Folder[]> = {
  storefront: [{ name: 'api', branch: 'main', changes: 3 }, { name: 'web', branch: 'main', changes: 1 }, { name: 'design-notes' }],
  yokai: [{ name: 'yokai', branch: 'main' }], billing: [{ name: 'billing', branch: 'release/4.2' }],
};
const worktreeName = 'discount-codes';

/** `part` is a button for one choice alone, which opens straight to it. */
export function Where({ config, place, project, part, onPlace, onProject }: { config: Config; part?: 'project' | 'place' | 'branch'; place: Place; project?: string; onPlace(place: Place): void; onProject(project?: string): void }) {
  const [view, setView] = useState(part === 'project' ? 'project' : part === 'branch' && projects[project!]!.length === 1 ? projects[project!]![0]!.name : 'home');
  const [branches, setBranches] = useState<Record<string, string>>(config.branches ?? {});
  const folders = (project ? projects[project] : undefined) ?? [];
  const copied = config.started && place === 'worktree';
  const branchOf = (folder: Folder) => folder.branch && (branches[folder.name] ?? (copied ? `yokai/${worktreeName}` : folder.branch));
  const first = folders[0];
  // One name when every folder is on it, and otherwise how many there are.
  const names = new Set(folders.map(branchOf).filter(Boolean));
  const several = folders.length > 1;
  const count = `${folders.length} folders`;
  const copying = !config.started && place === 'worktree';
  const branch = names.size > 1 ? count : first && branchOf(first);
  const icon = part === 'project' ? <FolderIcon size={16} /> : part === 'branch' ? several && copying ? <FolderIcon size={16} /> : <BranchIcon size={16} /> : part && place === 'local' ? <LaptopIcon size={16} /> : place === 'worktree' ? <WorktreeIcon size={16} /> : place === 'mac-mini' ? <LaptopIcon size={16} /> : config.started && branch ? <BranchIcon size={16} /> : <FolderIcon size={16} />;
  // In a thread the header names the project, so the footer does not.
  const [main, aside] = part === 'project' ? [project ?? 'No project'] : part === 'branch' ? several && (names.size > 1 || copying) ? [count] : [branch ?? 'No Git', several ? count : undefined] : part ? [{ local: 'Local', worktree: 'New worktree', 'mac-mini': 'mac-mini' }[place]] : config.started
    ? place === 'worktree' ? [worktreeName] : place === 'mac-mini' ? ['mac-mini', branch] : [branch ?? 'No Git']
    : [project ?? 'No project', project && (place === 'worktree' ? 'New worktree' : place === 'mac-mini' ? 'mac-mini' : branch)];
  const says = config.started ? place === 'worktree' ? `Worktree ${worktreeName}` : place === 'mac-mini' ? 'On mac-mini' : `Local, on ${branch}` : `${main}${aside ? `, ${aside}` : ''}`;
  const uncommitted = folders.reduce((total, { changes = 0 }) => total + changes, 0);

  return <Panel label={part ? `${{ project: 'Project', place: 'Run in', branch: several ? 'Folders' : 'Branch' }[part]}: ${main}${part === 'branch' && several && main !== count ? `, ${count}` : ''}` : `Where it runs: ${says}`} hint={part ? { project: 'Project', place: 'Run in', branch: several ? 'Folders and branches' : 'Branch' }[part] : 'Where it runs'} face={<>
    <span className="grid shrink-0 place-items-center" aria-hidden="true">{icon}</span>
    <span className="min-w-0 max-w-40 truncate">{main}</span>{aside && <span className={`font-normal text-subtle ${!config.started && place !== 'local' ? 'shrink-0' : 'min-w-0 max-w-32 truncate @max-md:hidden'}`}>
      {aside === 'New worktree' ? <><span className="@max-md:hidden">New worktree</span><span className="@md:hidden">Worktree</span></> : aside}</span>}
  </>}>{(close) => view === 'project'
    ? <Inside title="Projects" find="Find a project" value={project} onBack={part ? undefined : () => setView('home')} items={Object.entries(projects).map(([value, list]) => ({ value, ...(list.length > 1 && { end: `${list.length} folders` }) }))}
      foot={[{ value: 'No project', icon: <FolderIcon size={16} />, end: 'Starts in an empty folder' }, { value: 'New project', icon: <FolderAddIcon size={16} /> }]}
      onChoose={(value) => { if (part) close(); else setView('home'); if (value !== 'New project') onProject(value === 'No project' ? undefined : value); }} />
    : view !== 'home' ? <Inside title={`Branches of ${view}`} find="Find or create a branch" value={branchOf(folders.find(({ name }) => name === view)!)} onBack={part && !several ? undefined : () => setView('home')}
      items={[...(copied ? [{ value: `yokai/${worktreeName}` }] : []), { value: 'main', ...(copied && { end: 'In use', disabled: true }) }, { value: 'fix/tax-rounding', end: '2 days' }, { value: 'release/4.2', end: '6 days' }]}
      onChoose={(value) => { setBranches({ ...branches, [view]: value }); if (part && !several) close(); else setView('home'); }} />
    : <div className="max-h-[60dvh] overflow-auto">
      {!config.started && !part && <div className="rule-b p-2"><Row icon={<FolderIcon size={16} />} label={project ?? 'No project'} end="Project" more onClick={() => setView('project')} /></div>}
      {config.started ? <div className="p-2"><Label>Runs in</Label>
        <Row disabled icon={icon} label={place === 'worktree' ? `Worktree ${worktreeName}` : place === 'mac-mini' ? 'mac-mini' : 'Local'} detail={place === 'worktree' ? 'A copy on its own branch. A thread stays where it started.' : place === 'mac-mini' ? 'Connected. A thread stays where it started.' : 'Edits your files. A thread stays where it started.'} />
        <Row icon={<MoveIcon size={16} />} label={place === 'mac-mini' ? 'Continue on Local' : 'Continue on mac-mini'} disabled={Boolean(config.running)} end={config.running && 'After this reply'} onClick={close} /></div>
      : project && part !== 'branch' && <div className="p-2"><Label>Run in</Label>
        <Row icon={<LaptopIcon size={16} />} label="Local" detail="Edits your files" on={place === 'local'} onClick={() => onPlace('local')} />
        <Row icon={<WorktreeIcon size={16} />} label="New worktree" detail={uncommitted ? `A copy on its own branch, without your ${uncommitted} uncommitted files` : 'A copy on its own branch'} on={place === 'worktree'} onClick={() => onPlace('worktree')} />
        <Row icon={<LaptopIcon size={16} />} label="mac-mini" detail="Connected" on={place === 'mac-mini'} onClick={() => onPlace('mac-mini')} />
        <Row icon={<PlusIcon size={16} />} label="Add machine" /></div>}
      {folders.length > 0 && (!part || part === 'branch') && <div className={part ? 'p-2' : 'rule-t p-2'}><Label>{folders.length > 1 ? 'Folders' : 'Branch'}</Label>{folders.map((folder, index) => <Row key={folder.name}
        icon={index ? <FolderIcon size={16} /> : <FolderOpenIcon size={16} />} label={folder.name} more={Boolean(folder.branch) && !copying} disabled={!folder.branch || copying || Boolean(config.running)} onClick={() => setView(folder.name)}
        end={folder.branch ? <span className="flex min-w-0 items-center gap-1"><BranchIcon size={12} className="shrink-0" /><span className="truncate font-mono text-caption">{branchOf(folder)}</span></span>
          : <span className={place === 'worktree' ? 'text-caution' : ''}>{place === 'worktree' ? 'Edited in place' : 'No Git'}</span>} />)}</div>}
    </div>}</Panel>;
}

/* What the agent may do */

export type Access = 'ask' | 'edit' | 'auto' | 'full';
const levels: Record<Access, { name: string; detail: string; tone: string; Icon: typeof HandIcon }> = {
  ask: { name: 'Ask', detail: 'Asks before editing or running', tone: 'text-muted', Icon: HandIcon },
  edit: { name: 'Accept edits', detail: 'Edits project files without asking', tone: 'text-violet', Icon: PencilIcon },
  auto: { name: 'Auto', detail: 'The agent decides what to ask', tone: 'text-caution', Icon: LightningIcon },
  full: { name: 'Full access', detail: 'Edits and runs anything without asking', tone: 'text-danger', Icon: ShieldWarningIcon },
};
export function AccessPanel({ value, onChange }: { value: Access; onChange(value: Access): void }) {
  const { name, tone, Icon } = levels[value];
  return <Panel label={`Access: ${name}`} hint={`Access: ${name}`} align="end" width="w-72" face={<><Icon size={16} className={`shrink-0 ${tone}`} />
    {/* Asking is the default, so only a level that loosens it is spelled out. */}
    {value !== 'ask' && <span className={`truncate @max-sm:hidden ${tone}`}>{name}</span>}</>}>{(close) => <div className="p-2"><Label>Access</Label>
      {(Object.keys(levels) as Access[]).map((level) => { const { name, detail, tone, Icon } = levels[level];
        return <Row key={level} icon={<Icon size={16} />} tone={tone} label={name} detail={detail} on={level === value} onClick={() => { onChange(level); close(); }} />; })}</div>}</Panel>;
}

/* Who answers */

const agents = { Claude: { logo: claude, tone: '', models: ['Opus', 'Sonnet', 'Haiku'] }, Codex: { logo: codex, tone: 'logo-dark', models: ['GPT Codex', 'GPT Codex Mini'] }, 'Grok Build': { logo: grok, tone: 'logo-light', models: ['Grok Build'] } } as const;
type AgentName = keyof typeof agents;
const Logo = ({ agent }: { agent: AgentName }) => <img src={agents[agent].logo} alt="" className={`size-4 shrink-0 object-contain ${agents[agent].tone}`} />;
export function WhoPanel({ started, none, running }: { started?: boolean; none?: boolean; running?: boolean }) {
  const [agent, setAgent] = useState<AgentName>('Claude');
  const [model, setModel] = useState('Opus');
  const [effort, setEffort] = useState('High');
  if (none) return <span className="px-2 text-xs text-subtle">No agent</span>;
  return <Panel label={`Model: ${agent} ${model}, ${effort} effort`} hint={running ? 'The model can change after this reply' : `${agent} ${model}`} align="end" width="w-72" disabled={running} face={<>
    <Logo agent={agent} /><span className="truncate text-ink">{model}</span><span className="shrink-0 font-normal text-subtle @max-md:hidden">{effort}</span></>}>{() => <>
      <div className="max-h-72 overflow-auto p-2">{(Object.keys(agents) as AgentName[]).map((name) => <section key={name}><Label>{name}</Label>{agents[name].models.map((item) => <Row key={item} icon={<Logo agent={name} />} label={item} on={item === model}
        onClick={() => { setAgent(name); setModel(item); }} />)}</section>)}</div>
      <div className="rule-t flex items-center justify-between gap-2 p-2 ps-4"><span className="text-xs text-muted">Effort</span><Segments label="Effort" value={effort} options={['Low', 'Medium', 'High'].map((value) => ({ value, label: value }))} onChange={setEffort} /></div>
      {started && agent !== 'Claude' && <p className="rule-t px-4 py-2 text-xs text-muted">Switching agent starts a fresh session.</p>}
    </>}</Panel>;
}

/* The one line about what is going on */

const order: Tone[] = ['danger', 'caution', 'busy', 'history', 'queued', 'plan', 'agents', 'info'];
const glyph: Record<Tone, ReactNode> = {
  busy: <Spinner />, info: <InfoIcon size={16} className="text-info" />, caution: <TriangleAlertIcon size={16} className="text-caution" />, danger: <CircleXIcon size={16} className="text-danger" />,
  plan: <ListChecksIcon size={16} className="text-subtle" />, queued: <ClockIcon size={16} className="text-subtle" />, agents: <SubagentsIcon size={16} className="text-subtle" />, history: <MessageIcon size={16} className="text-subtle" />,
};

export function Shelf({ facts, onAction, alone }: { facts: Fact[]; onAction(action: string, fact: Fact): void; alone?: boolean }) {
  const [open, setOpen] = useState(false);
  const sorted = [...facts].sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));
  const more = sorted.length - 1;
  const folds = more > 0 || Boolean(sorted[0]?.steps);
  return <div className={`p-1 text-xs ${alone ? '' : 'rule-b'}`}>{(open ? sorted : sorted.slice(0, 1)).map((fact, index) => <div key={fact.tone + fact.text}>
    <div role={fact.tone === 'danger' ? 'alert' : 'status'} className="flex min-h-control min-w-0 flex-wrap items-center gap-x-2 ps-3 pe-1">
      <span className="grid size-4 shrink-0 place-items-center" aria-hidden="true">{glyph[fact.tone]}</span>
      <p className={`min-w-0 flex-1 basis-40 py-1 ${open || fact.tone === 'danger' || fact.tone === 'caution' ? 'wrap-anywhere' : 'truncate'}`} title={fact.text}>
        {fact.name && <span className="text-subtle">{fact.name} </span>}{fact.text}</p>
      <span className="ms-auto flex shrink-0 items-center gap-1">
        {fact.actions?.map((action, at) => <Button key={action} variant={at ? 'ghost' : 'secondary'} className="min-h-6! text-xs" onClick={() => onAction(action, fact)}>{action}</Button>)}
        {fact.removable && <IconButton label="Remove queued message" onClick={() => onAction('Remove', fact)}><XIcon size={16} /></IconButton>}
        {fact.steps && !open && <span aria-hidden="true" className="flex gap-1 px-1 @max-md:hidden">{fact.steps.map(({ text, state }) => <span key={text} className={`h-1 w-3 rounded-sm ${state === 'done' ? 'bg-muted' : state === 'now' ? 'bg-ink' : 'bg-selected'}`} />)}</span>}
        {index === 0 && folds && <button type="button" aria-expanded={open} aria-label={open ? 'Show less' : more ? `Show ${more} more` : 'Show steps'} className="quiet px-2!" onClick={() => setOpen(!open)}>
          {more > 0 && !open && <span className="tabular-nums">{more} more</span>}<ChevronDownIcon size={12} className={`motion-safe:transition-transform ${open ? '' : 'rotate-180'}`} /></button>}
      </span>
    </div>
    {open && fact.steps && <ol className="pb-1">{fact.steps.map(({ text, state }) => <li key={text} className="flex min-h-6 items-center gap-2 ps-9 pe-3">
      <span className="grid size-4 shrink-0 place-items-center" aria-hidden="true">{state === 'done' ? <CheckIcon size={12} className="text-positive" /> : state === 'now' ? <Spinner /> : <span className="size-1 rounded-sm bg-subtle" />}</span>
      <span className={state === 'next' ? 'text-muted' : ''}>{text}</span><span className="sr-only">{state === 'done' ? 'Done' : state === 'now' ? 'In progress' : 'Pending'}</span></li>)}</ol>}
  </div>)}</div>;
}

/* Something to answer first */

const Hint = ({ keys }: { keys: string }) => <Keycaps keys={keys} className="opacity-60 @max-md:hidden" />;
export function Answer({ request, kept, onAnswer }: { request: Request; kept: boolean; onAnswer(yes: boolean): void }) {
  const [pick, setPick] = useState('');
  const [other, setOther] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const question = request.kind === 'question';
  const title = request.kind === 'command' ? 'Run this command?' : request.kind === 'edit' ? 'Edit this file?' : request.kind === 'plan' ? 'Start on this plan?' : request.prompt;
  const ready = !question || Boolean(pick || other.trim());
  function keys(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); onAnswer(false); }
    else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); if (ready) onAnswer(true); }
    else if (request.kind === 'question' && (event.target as HTMLElement).tagName !== 'INPUT' && request.options[Number(event.key) - 1]) { setPick(request.options[Number(event.key) - 1]!.label); setOther(''); }
  }
  return <div ref={box} role="group" aria-label={question ? 'Question' : 'Approval required'} tabIndex={-1} onKeyDown={keys} className="ui-focus-delegate">
    <div className="flex items-start gap-2 p-2 ps-4">
      <span className="grid h-control place-items-center">{question ? <QuestionIcon size={16} className="text-caution" /> : <TriangleAlertIcon size={16} className="text-caution" />}</span>
      <h2 className="min-w-0 flex-1 py-1 text-ui font-semibold">{title}</h2>
      {request.kind === 'command' && <span className="hidden h-control min-w-0 items-center truncate text-xs text-subtle @md:flex">in {request.folder}</span>}
      <IconButton label="Stop response"><StopIcon size={16} className="text-danger" /></IconButton>
    </div>
    <div className="max-h-52 overflow-auto px-2">
      {request.kind === 'command' && <pre className="px-2 pb-2 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere"><span aria-hidden="true" className="text-subtle">$ </span>{request.command}</pre>}
      {request.kind === 'edit' && <><p className="flex items-center gap-2 px-2 pb-2 font-mono text-xs"><FileTypeIcon path={request.path} />{request.path}</p>
        <pre className="overflow-hidden rounded-control bg-inset py-1 font-mono text-xs leading-5">{request.lines.map((line) => <div key={line} className={`flex px-2 ${line[0] === '+' ? 'bg-positive-soft' : line[0] === '-' ? 'bg-danger-soft' : ''}`}>
          <span className={`w-4 shrink-0 ${line[0] === '+' ? 'text-positive' : 'text-danger'}`}>{line[0]}</span><span className="whitespace-pre-wrap wrap-anywhere">{line.slice(1)}</span></div>)}</pre></>}
      {request.kind === 'plan' && <ol className="grid gap-1 px-2 pb-2">{request.steps.map((step, index) => <li key={step} className="flex gap-2"><span className="w-4 shrink-0 text-center tabular-nums text-subtle">{index + 1}</span>{step}</li>)}</ol>}
      {request.kind === 'question' && <RadioGroup aria-label={request.prompt} value={pick} className="grid gap-0" onValueChange={(value) => { setPick(String(value)); setOther(''); }}>
        {request.options.map(({ label, detail }, index) => <label key={label} className="row cursor-pointer has-data-checked:bg-selected"><Radio value={label} className="shrink-0 [corner-shape:round]!"><RadioIndicator className="[corner-shape:round]!" /></Radio>
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">{label}{detail && <span className="text-caption text-subtle">{detail}</span>}</span><Hint keys={String(index + 1)} /></label>)}
        <div className="row"><Mark tone="text-subtle"><PencilIcon size={16} /></Mark><Input aria-label="Something else" placeholder="Something else" value={other} className="ui-focus-delegate min-w-0 flex-1 border-0 bg-transparent p-0 text-ui placeholder:text-subtle" onChange={(event) => { setOther(event.currentTarget.value); setPick(''); }} /></div>
      </RadioGroup>}
    </div>
    <div className="flex items-center gap-1 p-2">
      {kept && <span className="flex min-w-0 items-center gap-2 px-2 text-xs text-subtle"><PencilIcon size={16} className="shrink-0" /><span className="truncate">Draft kept</span></span>}
      <span className="flex-1" />
      <Button onClick={() => onAnswer(false)}>{question ? 'Skip' : request.kind === 'plan' ? 'Keep planning' : 'Deny'}<Hint keys="Esc" /></Button>
      {request.kind === 'edit' && <Button variant="secondary" className="@max-sm:hidden" onClick={() => onAnswer(true)}>Allow all edits</Button>}
      <Button variant="primary" disabled={!ready} onClick={() => onAnswer(true)}>{question ? 'Answer' : request.kind === 'plan' ? 'Start' : 'Allow once'}<CornerDownLeftIcon size={12} className="opacity-60" /></Button>
    </div>
  </div>;
}

/* The box */

/** Grows and shrinks into what it holds next. */
export function useGrowth() {
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const next = element.offsetHeight;
    const before = last.current;
    last.current = next;
    if (!before || Math.abs(before - next) < 8 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate([{ height: `${before}px` }, { height: `${next}px` }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  });
  return box;
}

export function Composer({ config, onSend, onStop, onAnswer }: { config: Config; onSend?(text: string): void; onStop?(): void; onAnswer?(yes: boolean): void }) {
  const [draft, setDraft] = useState(config.draft ?? '');
  const [mode, setMode] = useState(config.mode);
  const [access, setAccess] = useState<Access>(config.access ?? 'ask');
  const [place, setPlace] = useState<Place>(config.place ?? 'local');
  const [project, setProject] = useState<string | undefined>(config.project === '' ? undefined : config.project ?? 'storefront');
  const [files, setFiles] = useState(config.files ?? []);
  const [gone, setGone] = useState<string[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  // Words that go on below the field fade out, so they do not look cut off.
  const [below, setBelow] = useState(false);
  const measure = () => { const field = input.current; setBelow(Boolean(field && field.scrollHeight - field.scrollTop - field.clientHeight > 4)); };
  useEffect(() => {
    if (!input.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(input.current);
    return () => observer.disconnect();
  }, [config.request, config.readOnly]);
  const box = useGrowth();
  const loose = !config.started && place === 'worktree' && project ? projects[project]!.filter(({ branch }) => !branch) : [];
  const facts = [...(config.facts ?? []), ...(loose.length ? [{ tone: 'caution' as const, text: `${loose.map(({ name }) => name).join(' and ')} ${loose.length > 1 ? 'have no Git, so they are' : 'has no Git, so it is'} edited in place.` }] : [])]
    .filter(({ text }) => !gone.includes(text));
  const running = config.running;
  const ready = Boolean(draft.trim() || files.length) && !config.blocked && !config.sending;
  const send = () => { if (!ready) return; onSend?.(draft.trim()); setDraft(''); setFiles([]); input.current?.focus(); };
  const act = (action: string, fact: Fact) => { if (action === 'Edit') { setDraft(fact.text); input.current?.focus(); } setGone([...gone, fact.text]); };
  const verb = running === 'steer' ? 'Steer' : 'Queue';

  return <section aria-label="Message composer" className="@container min-w-0"><div ref={box}
    onClick={(event) => { if (!(event.target as Element).closest('button, a, input, textarea, [role=status], [role=menu], [data-slot=popover-content]') && event.currentTarget.contains(event.target as Node)) input.current?.focus(); }}
    className={`ui-focus-proxy relative min-w-0 overflow-hidden rounded-surface border border-solid bg-sidebar motion-safe:transition-colors ${config.request ? 'border-caution-edge' : 'border-line'}`}>
    {config.request ? <Answer key={config.request.kind} request={config.request} kept={Boolean(draft.trim())} onAnswer={(yes) => onAnswer?.(yes)} /> : <>
      {facts.length > 0 && <Shelf facts={facts} alone={config.readOnly} onAction={act} />}
      {!config.readOnly && <>
        {files.length > 0 && <ul aria-label="Attachments" className="flex flex-wrap gap-2 px-4 pt-3">{files.map((file) => <li key={file.name} title={`${file.name} · ${file.size}`} className={file.picture ? 'relative' : 'flex h-8 max-w-64 min-w-0 items-center gap-2 rounded-control bg-raised ps-2 pe-0.5 text-xs'}>
          {file.picture ? <span role="img" aria-label={file.name} className="block h-14 w-20 rounded-control" style={{ background: file.picture }} /> : <><FileTypeIcon path={file.name} /><span className="truncate">{file.name}</span><span className="shrink-0 text-subtle">{file.size}</span></>}
          <span className={file.picture ? 'absolute end-1 top-1 rounded-control bg-panel' : ''}><IconButton label={`Remove ${file.name}`} onClick={() => { setFiles(files.filter((item) => item !== file)); input.current?.focus(); }}><XIcon size={12} /></IconButton></span>
        </li>)}</ul>}
        <textarea ref={input} aria-label="Message" rows={1} value={draft} placeholder={config.placeholder ?? (running ? 'Add to this while it works' : mode === 'plan' ? 'Describe what to plan' : mode === 'ask' ? 'Ask about the code' : config.started ? 'Reply' : 'Describe a task')}
          data-below={below} onScroll={measure}
          className="message ui-focus-delegate block max-h-48 w-full overflow-y-auto border-0 bg-transparent px-4 pt-3 pb-1 font-sans text-chat text-ink placeholder:text-subtle"
          onChange={(event) => { setDraft(event.currentTarget.value); measure(); }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} />
        <div className="flex min-w-0 items-center gap-1 p-2">
          <ActionMenu label="Add" hint="Files and modes" side="top" align="start" trigger={<PlusIcon size={16} />} items={[
            { value: 'attach', label: 'Attach files', icon: <PaperclipIcon size={16} /> },
            { value: 'plan', label: 'Plan mode', icon: <ListChecksIcon size={16} />, checked: mode === 'plan', separated: true }, { value: 'ask', label: 'Q&A mode', icon: <QuestionIcon size={16} />, checked: mode === 'ask' }]}
            onAction={(value) => { if (value === 'attach') setFiles([...files, { name: `notes-${files.length + 1}.md`, size: '4 KB' }]); else setMode(mode === value ? undefined : value as 'plan'); }} />
          {mode && <Tooltip text={mode === 'plan' ? 'Turn off Plan mode' : 'Turn off Q&A mode'}><button type="button" aria-label={mode === 'plan' ? 'Turn off Plan mode' : 'Turn off Q&A mode'} className="quiet w-auto! shrink-0 bg-info-soft! text-info!" onClick={() => { setMode(undefined); input.current?.focus(); }}>
            {mode === 'plan' ? 'Plan' : 'Q&A'}<XIcon size={12} /></button></Tooltip>}
          <Where config={config} place={place} project={project} onPlace={setPlace} onProject={(next) => { setProject(next); setPlace('local'); }} />
          <span className="flex-1" />
          {config.count && <span className="shrink-0 px-2 text-xs tabular-nums text-caution">{config.count}</span>}
          <span className="flex shrink-0 items-center">{!config.noAgent && <AccessPanel value={access} onChange={setAccess} />}<WhoPanel started={config.started} none={config.noAgent} running={Boolean(running)} /></span>
          {running && <IconButton label="Stop response" shortcut="Esc" danger onClick={onStop}><StopIcon size={16} /></IconButton>}
          {/* While a reply runs, the button says what sending does to it. */}
          {running && (ready || config.sending) ? <Button variant="primary" className="ui-feedback shrink-0 text-xs" disabled={config.sending} onClick={send}>{config.sending ? <><Spinner />{running === 'steer' ? 'Steering' : 'Queueing'}</> : <>{verb}<CornerDownLeftIcon size={12} className="opacity-60" /></>}</Button>
            : !running && <Tooltip text="Send" shortcut="↵"><Button aria-label="Send message" variant={ready ? 'primary' : 'secondary'} className="size-control shrink-0 p-0!" disabled={!ready} onClick={send}>{config.sending ? <Spinner /> : <ArrowUpIcon size={16} />}</Button></Tooltip>}
        </div>
      </>}
    </>}
    {config.drop && <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] bg-sidebar/95 font-medium"><PaperclipIcon size={16} />Drop to attach</div>}
  </div></section>;
}
