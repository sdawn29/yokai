import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { agentProviderNames, changedFiles } from '@yokai/workbench-contract';
import type { AgentProvider, AgentSessionView, AgentTurnView, AgentUsage, WorkspaceEntry, WorkspaceScope } from '@yokai/workbench-contract';
import { ArrowRightIcon, BranchIcon, Button, ChevronDownIcon, CircleCheckIcon, CircleIcon, CircleXIcon, ClockIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger,
  DiffIcon, FileTextIcon, FileTypeIcon, FolderTypeIcon, GhostIcon, LaptopIcon, Notice, Spinner, SummaryIcon, IconButton, TriangleAlertIcon, WorktreeIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { remote, workbenchClient } from '../../../platform/client';
import { AgentLogo } from './agent-logo';
import { OpenFolders } from './editor-menu';
import { Doing, formatDuration, isWaiting, useElapsed } from './live-status';
import { useHint } from '../../shortcuts';
import { usePlanLimits } from '../data/use-plan-limits';
import { contextPercent, usageTone } from '../usage-left';
import { ContextLine, LimitRows, price } from './usage';
import { nameIn, splitName } from './workspace-names';

/** Rows past this many wait behind a button, so the card stays short. */
const shownRows = 3;
/** Files that tell an agent how to work in a project. They lead the sources. */
const instructionFiles = new Set(['agents.md', 'claude.md', 'gemini.md', 'copilot-instructions.md', '.cursorrules']);

type OpenActivity = (turnId: string, toolCallId: string, path: string) => void;

function Counts({ added, removed }: { added: number; removed: number }) {
  return <span className="flex shrink-0 gap-1 text-xs font-medium tabular-nums">
    <span className="text-positive">+{added}</span>{removed > 0 && <span className="text-danger">−{removed}</span>}
  </span>;
}

/* One grid for every row: an icon column, the text, then what hangs at the end. The shared Button sets its
   own padding, gap, height and weight, so a row that is a button has to insist on the row's. */
const rowClass = 'flex min-h-7 w-full min-w-0 items-center gap-2 px-2 py-1 text-start text-ui';
const buttonRowClass = 'h-auto min-h-7! w-full min-w-0 justify-start gap-2! rounded-control px-2! py-1! text-start text-ui font-normal! whitespace-normal! hover:bg-selected';

function RowIcon({ tone = 'text-subtle', children }: { tone?: string; children?: ReactNode }) {
  return <span data-row-icon="" aria-hidden="true" className={`grid size-4 shrink-0 place-items-center ${tone}`}>{children}</span>;
}

/** What the last turn edited, with the first edit telling whether the agent made the file. */
function turnChanges(turn: AgentTurnView) {
  const calls = turn.toolCalls ?? [];
  const firstDiff = (path: string) => calls.find((call) => call.kind === 'edit' && call.status === 'completed' &&
    call.diffs?.some((diff) => diff.path === path))?.diffs?.find((diff) => diff.path === path);
  return changedFiles(calls).map((file) => ({ ...file, added: file.added ?? 0, removed: file.removed ?? 0, made: firstDiff(file.path)?.created }));
}

/** What the last turn read and did not go on to change, project instructions first. */
function turnSources(turn: AgentTurnView, edited: Set<string>) {
  const found = new Map<string, string>();
  for (const call of turn.toolCalls ?? []) {
    if (call.kind !== 'read' || call.status !== 'completed') continue;
    for (const { path } of call.paths ?? []) if (!edited.has(path) && !found.has(path)) found.set(path, call.id);
  }
  const leads = (path: string) => instructionFiles.has(splitName(path.replaceAll('\\', '/')).base.toLowerCase()) ? 0 : 1;
  return [...found].map(([path, toolCallId]) => ({ path, toolCallId })).sort((a, b) => leads(a.path) - leads(b.path));
}

/** A list that shows its first rows, and the rest when asked. */
function Rows<T extends { path: string }>({ items, children }: { items: readonly T[]; children(item: T, index: number): ReactNode }) {
  const [all, setAll] = useState(false);
  const more = items.length - shownRows;
  return <ul>
    {(all ? items : items.slice(0, shownRows)).map(children)}
    {more > 0 && <li><Button className={`${buttonRowClass} text-xs! text-muted`} aria-expanded={all} onClick={() => setAll(!all)}>
      <RowIcon><ChevronDownIcon size={12} className={`motion-safe:transition-transform ${all ? 'rotate-180' : ''}`} /></RowIcon>{all ? 'Show fewer' : `${more} more`}
    </Button></li>}
  </ul>;
}

/** One row that opens what is under it. */
function Part({ icon, label, value, name, open, onOpenChange, children }: {
  icon: ReactNode; label: string; value?: ReactNode;
  /** Said in place of the label and value, where they would not be enough. */
  name?: string;
  open: boolean; onOpenChange(open: boolean): void; children: ReactNode;
}) {
  return <Collapsible open={open} onOpenChange={onOpenChange}>
    <CollapsibleTrigger type="button" aria-label={name} data-row="" className={`${rowClass} group cursor-pointer rounded-control border-0 bg-transparent text-ink hover:bg-selected`}>
      {icon}<span data-row-text="" className="shrink-0 font-medium">{label}</span>
      <span className="ms-auto flex min-w-0 items-center text-xs font-normal text-muted tabular-nums">{value}</span>
      <ChevronDownIcon size={12} className="shrink-0 text-subtle motion-safe:transition-transform group-aria-expanded:rotate-180" />
    </CollapsibleTrigger>
    <CollapsiblePanel>{children}</CollapsiblePanel>
  </Collapsible>;
}

/** The share used, as a ring that fills. */
function Ring({ used }: { used: number }) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 -rotate-90" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="8" cy="8" r="6" className="opacity-25" />
    {used > 0 && <circle cx="8" cy="8" r="6" pathLength="100" strokeDasharray={`${used} 100`} />}
  </svg>;
}

/**
 * What fills the context window, what is used of the plan, and what the agent says its session has cost. Shut, it is
 * the context, or whatever is nearly used up. It opens by itself when something first gets there.
 */
function Usage({ usage, agent }: { usage?: AgentUsage; agent: Pick<AgentSessionView, 'provider' | 'machine'> }) {
  const { readings, now } = usePlanLimits(agent);
  const chosen = useLayout((state) => state.usageOpen);
  const setChosen = useLayout((state) => state.setUsageOpen);
  const measures = [...(usage ? [{ name: 'Context', percent: contextPercent(usage) }] : []), ...readings];
  const tightest = [...measures].sort((a, b) => b.percent - a.percent)[0];
  const near = Boolean(tightest && usageTone(tightest.percent));
  const wasNear = useRef(near);
  useEffect(() => {
    if (near && !wasNear.current) setChosen(undefined);
    wasNear.current = near;
  }, [near, setChosen]);
  const shown = near ? tightest : measures[0];
  if (!shown) return null;
  const open = chosen ?? near;
  const tone = usageTone(shown.percent);
  const provider = agentProviderNames[agent.provider];
  return <section aria-label="Usage">
    <Part open={open} onOpenChange={setChosen} icon={<RowIcon tone={tone?.text ?? 'text-muted'}><Ring used={shown.percent} /></RowIcon>}
      label={open ? 'Usage' : shown.name} name={open ? undefined : `Usage: ${shown.name} ${shown.percent}% used`}
      value={!open && <span className={tone?.text}>{shown.percent}% used</span>}>
      <div className="grid gap-2 px-2 pt-1 pb-1 text-xs text-muted tabular-nums">
        {usage && <ContextLine usage={usage} />}
        <LimitRows limits={readings} now={now} />
        {usage?.cost && <p className="flex flex-wrap justify-between gap-x-3" title={`By ${provider}’s count`}>
          <span>Agent session cost</span><span>{price(usage.cost)}<span className="sr-only">, by {provider}’s count</span></span>
        </p>}
      </div>
    </Part>
  </section>;
}

/** The state of the last turn as a shape and words, so color is never the only signal. */
function turnState(turn: AgentTurnView) {
  if (isWaiting(turn)) return { text: 'Needs you', tone: 'text-caution', icon: <TriangleAlertIcon size={16} /> };
  if (turn.status === 'running') return { text: 'Working', tone: 'text-ink', icon: <Spinner /> };
  if (turn.status === 'completed') return { text: 'Finished', tone: 'text-positive', icon: <CircleCheckIcon size={16} /> };
  if (turn.status === 'failed') return { text: 'Failed', tone: 'text-danger', icon: <CircleXIcon size={16} /> };
  return { text: 'Stopped', tone: 'text-muted', icon: <CircleIcon size={16} /> };
}

/** What the last turn is doing, asks or ended with. The answer itself is given in the chat. */
function Progress({ turn, onShow }: { turn: AgentTurnView; onShow(): void }) {
  const running = turn.status === 'running';
  const elapsed = useElapsed(turn.startedAt, running);
  const state = turnState(turn);
  const waiting = isWaiting(turn);
  const time = running ? turn.startedAt !== undefined && elapsed : turn.elapsedMs;
  const approval = turn.approval?.status === 'pending' ? turn.approval : undefined;
  const asked = approval ? approval.kind === 'plan' ? 'Start on this plan?' : approval.view?.command ?? approval.description
    : turn.questions?.find(({ status }) => status === 'pending')?.questions[0]?.prompt;
  const said = waiting ? asked : turn.status === 'failed' ? turn.error : undefined;
  return <section aria-label="Progress" className="rule-t mt-2 pt-2">
    <p data-row="" className={rowClass}>
      <RowIcon tone={state.tone}>{state.icon}</RowIcon>
      <span key={state.text} data-row-text="" className={`summary-swap font-semibold ${state.tone}`}>{state.text}</span>
      {typeof time === 'number' && <span className="ms-auto flex shrink-0 items-center gap-1 text-xs text-subtle tabular-nums"><ClockIcon size={12} />{formatDuration(time)}</span>}
    </p>
    {running && !waiting && <p className="min-w-0 px-2 pb-1 ps-8 text-xs text-muted"><Doing turn={turn} /></p>}
    {said && <Button className={`${buttonRowClass} items-start!`} onClick={onShow}>
      <span className="line-clamp-3 min-w-0 flex-1 ps-6 wrap-anywhere">{said}</span>
      <span className="flex h-5 shrink-0 items-center gap-1 text-xs text-muted">{waiting ? 'Answer' : 'Show'}<ArrowRightIcon size={12} /></span>
    </Button>}
  </section>;
}

function Review({ count, limited, onReview }: { count: number; limited?: boolean; onReview(): void }) {
  const files = `${count}${limited ? '+' : ''} uncommitted ${count === 1 ? 'file' : 'files'}`;
  return count ? <Button data-row="" className={buttonRowClass} onClick={onReview}>
    <RowIcon tone="text-caution"><DiffIcon size={16} /></RowIcon><span data-row-text="" className="min-w-0 flex-1 tabular-nums">Review {files}</span>
    <ArrowRightIcon size={12} className="shrink-0 text-subtle" />
  </Button> : <p data-row="" className={rowClass}>
    <RowIcon tone="text-positive"><CircleCheckIcon size={16} /></RowIcon><span data-row-text="" className="text-muted">Everything is committed</span>
  </p>;
}

/** What the agent changed. While it works the newest edit is on top. */
function Changes({ turn, files, label, onOpenActivity, onViewChanges, children }: {
  turn: AgentTurnView; files: ReturnType<typeof turnFiles>; label(path: string): { base: string };
  onOpenActivity: OpenActivity; onViewChanges(turnId: string): void; children?: ReactNode;
}) {
  const running = turn.status === 'running';
  return <section aria-label="Changes" className="rule-t mt-2 pt-2">
    <h3 className="flex h-6 items-center px-2 text-caption font-semibold text-subtle"><span>Changes</span><span className="ms-auto">
      <Counts added={files.reduce((total, file) => total + file.added, 0)} removed={files.reduce((total, file) => total + file.removed, 0)} /></span></h3>
    <Rows key={turn.id} items={files}>{({ path, added, removed, made, gone, toolCallId }, index) =>
      <li key={path} className={running && !index ? 'live-file rounded-control' : undefined}>
        <Button data-row="" title={`Open in Changes: ${path}`} className={buttonRowClass}
          onClick={() => toolCallId ? onOpenActivity(turn.id, toolCallId, path) : onViewChanges(turn.id)}>
          <RowIcon><FileTypeIcon path={path} /></RowIcon>
          <span data-row-text="" className="min-w-0 flex-1 wrap-anywhere">{label(path).base}</span>
          {(made || gone) && <span className={['shrink-0 text-caption', made ? 'text-positive' : 'text-subtle'].join(' ')}>{made ? 'New' : 'Deleted'}</span>}
          <Counts added={added} removed={removed} />
        </Button>
      </li>}</Rows>
    {children}
  </section>;
}

/** The files of a turn. A patch has no tool call to open, so its row opens the turn's changes; a recorded edit opens its own file. */
function turnFiles(turn: AgentTurnView) {
  if (turn.patches) return turn.patches.map(({ path, added, removed, status }) =>
    ({ path, added: added ?? 0, removed: removed ?? 0, made: status === 'A', gone: status === 'D', toolCallId: undefined as string | undefined }));
  const files = turnChanges(turn).map(({ path, added, removed, made, toolCallId }) =>
    ({ path, added, removed, made: Boolean(made), gone: false, toolCallId: toolCallId as string | undefined }));
  if (turn.status !== 'running') return files;
  const order = new Map(turn.toolCalls?.map(({ id }, index) => [id, index]));
  return files.sort((a, b) => (order.get(b.toolCallId!) ?? 0) - (order.get(a.toolCallId!) ?? 0));
}

/** Read but not changed. Open while there is nothing else to show for the work yet. */
function Sources({ turn, sources, follow, label, onOpenActivity }: {
  turn: AgentTurnView; sources: ReturnType<typeof turnSources>; follow: boolean; label(path: string): { folder?: string; base: string }; onOpenActivity: OpenActivity;
}) {
  const [chosen, setChosen] = useState<boolean>();
  return <section aria-label="Sources">
    <Part open={chosen ?? follow} onOpenChange={setChosen} icon={<RowIcon><FileTextIcon size={16} /></RowIcon>} label="Sources" value={`${sources.length} read`}>
      <Rows items={sources}>{({ path, toolCallId }) => {
        const { folder, base } = label(path);
        return <li key={path}><Button data-row="" title={path} className={buttonRowClass} onClick={() => onOpenActivity(turn.id, toolCallId, path)}>
          <RowIcon><FileTypeIcon path={path} /></RowIcon>
          <span data-row-text="" className="min-w-0 flex-1 wrap-anywhere">{base}</span>
          {folder && <span className="min-w-0 max-w-[55%] shrink-0 text-xs text-subtle wrap-anywhere">{folder}</span>}
        </Button></li>;
      }}</Rows>
    </Part>
  </section>;
}

/** The agent and place a thread has, or would start with. */
export interface SummaryStart { provider?: AgentProvider; model?: string; machine?: AgentSessionView['machine']; scope?: WorkspaceScope }

/**
 * The thread at a glance: where the agent works, what it is doing, what it changed and read, and what is used. Before a
 * thread starts it is where the agent would work. It has no header of its own: the toolbar button and Escape close it.
 * Files are buttons that open the change or the file; the card never shows a diff.
 * It floats over the chat, and the chat makes room for it when the right sidebar is shut and there is space.
 */
export function SummaryPanel({ session, start, leaving, onClose, onOpenActivity, onViewChanges, onReview, onShow }: {
  session?: AgentSessionView;
  start: SummaryStart;
  /** Closed, and fading out. */
  leaving?: boolean;
  onClose(): void;
  onOpenActivity: OpenActivity;
  onViewChanges(turnId: string): void;
  onReview(): void;
  /** Goes to what the agent asks, or to how the turn failed. */
  onShow(): void;
}) {
  const { provider, model, machine, scope } = start;
  const turn = session?.turns.at(-1);
  const roots = useQuery({
    queryKey: ['workspace-roots', scope],
    queryFn: ({ signal }) => workbenchClient.agents.listWorkspaceDirectory({ scope: scope! }, { signal }),
    enabled: Boolean(scope), retry: false,
  }).data?.entries;
  // Shared with the Changes tab, which asks the same question at the same moments.
  const git = useQuery({
    queryKey: ['workspace-changes', scope, turn?.id, turn?.status],
    queryFn: ({ signal }) => workbenchClient.agents.readWorkspaceChanges({ scope: scope! }, { signal }),
    enabled: Boolean(scope), gcTime: 0, placeholderData: keepPreviousData, retry: false,
  }).data;
  const [editorError, setEditorError] = useState<string>();
  // What is there when the card opens comes with it. Only what arrives later moves.
  const [settled, setSettled] = useState(false);
  useEffect(() => setSettled(true), []);

  const files = turn ? turnFiles(turn) : [];
  const sources = turn ? turnSources(turn, new Set(files.map(({ path }) => path))) : [];
  const uncommitted = git?.repository ? git.files.length : undefined;
  const label = (path: string) => splitName(nameIn(roots ?? [], path));
  const review = uncommitted !== undefined && <Review count={uncommitted} limited={git?.limited} onReview={onReview} />;

  return <section id="thread-summary" aria-label="Summary" className="summary-card" data-settled={settled || undefined} hidden={leaving} inert={leaving}
    onKeyDown={(event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    }}>
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      <section aria-label="Environment">
        {provider && <p data-row="" className={rowClass}>
          <RowIcon>{provider === 'mock' ? <GhostIcon size={16} /> : <AgentLogo provider={provider} size={16} />}</RowIcon>
          <span data-row-text="" className="min-w-0 flex-1 wrap-anywhere">{agentProviderNames[provider]}</span>
          {model && <span className="min-w-0 max-w-[60%] shrink-0 text-end text-xs text-subtle wrap-anywhere">{model}</span>}
        </p>}
        {machine && <p data-row="" className={rowClass}><RowIcon><LaptopIcon size={16} /></RowIcon><span data-row-text="" className="min-w-0 wrap-anywhere">{machine.name}</span></p>}
        {roots && roots.length > 0 && <ul aria-label="Folders">
          {roots.map((root: WorkspaceEntry) => {
            const branch = git?.branches.find(({ path }) => path === root.path);
            const Icon = session?.worktree ? WorktreeIcon : BranchIcon;
            return <li key={root.path} data-row="" title={root.path} className={rowClass}>
              <RowIcon><FolderTypeIcon path={root.name} /></RowIcon>
              <span data-row-text="" className="min-w-0 flex-1 wrap-anywhere">{root.name}</span>
              <span className="flex min-w-0 max-w-[60%] shrink-0 items-center gap-1 text-xs text-subtle" title={branch ? `${session?.worktree ? 'Worktree' : 'Branch'} ${branch.branch ?? 'Detached'}` : undefined}>
                {!git ? null : branch ? <>
                  <Icon size={12} className="shrink-0" /><span className="sr-only">{session?.worktree ? 'Worktree ' : 'Branch '}</span>
                  <code className="min-w-0 truncate bg-transparent p-0 font-mono text-caption text-muted">{branch.branch ?? 'Detached'}</code>
                </> : 'Not in Git'}
              </span>
            </li>;
          })}
        </ul>}
        {!files.length && Boolean(uncommitted) && review}
        {scope && !remote && Boolean(roots?.length) && <OpenFolders scope={scope} count={roots!.length} rowClass={buttonRowClass} onError={setEditorError} />}
        {editorError && <Notice form="line" className="px-2 py-1">{editorError}</Notice>}
      </section>

      {turn && <div className="summary-part"><Progress turn={turn} onShow={onShow} /></div>}
      {turn && files.length > 0 && <div className="summary-part">
        <Changes turn={turn} files={files} label={label} onOpenActivity={onOpenActivity} onViewChanges={onViewChanges}>{turn.status !== 'running' && review}</Changes>
      </div>}
      <div className="rule-t mt-2 pt-2 empty:hidden">
        {turn && sources.length > 0 && <Sources key={turn.id} turn={turn} sources={sources} follow={turn.status === 'running' && !files.length} label={label} onOpenActivity={onOpenActivity} />}
        {provider && <Usage usage={session?.usage} agent={{ provider, machine }} />}
      </div>
    </div>
  </section>;
}

/**
 * Opens and closes the Summary card. A dot says the agent is waiting on an answer in the chat or, while the card
 * is shut, that a plan limit is nearly used. The composer's circle speaks for the context window.
 */
export function SummaryButton({ agent, open, waiting, onToggle }: { agent?: Pick<AgentSessionView, 'provider' | 'machine'>; open: boolean; waiting: boolean; onToggle(): void }) {
  const hint = useHint('view.summary');
  const { readings } = usePlanLimits(agent);
  // The open card says it itself.
  const tightest = open ? undefined : [...readings].sort((a, b) => b.percent - a.percent)[0];
  const tone = tightest && usageTone(tightest.percent);
  const nearly = tone && `${tightest.name.toLowerCase()} ${tightest.percent}% used`;
  // An answer the agent waits for comes first, so it keeps its own color.
  return <IconButton id="thread-summary-toggle" label={['Summary', waiting && 'waiting for you', nearly].filter(Boolean).join(', ')}
    hint={nearly ? `Summary · ${nearly}` : 'Summary'} shortcut={hint.text} side="bottom" dot={waiting ? 'caution' : tone?.dot}
    aria-keyshortcuts={hint.aria} aria-expanded={open} aria-controls="thread-summary" data-open={open || undefined} onClick={onToggle}>
    <SummaryIcon size={16} />
  </IconButton>;
}
