import type { ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { agentProviderNames, changedFiles } from '@yokai/workbench-contract';
import type { AgentSessionView, AgentTurnView, AgentUsage, WorkspaceEntry, WorkspaceScope } from '@yokai/workbench-contract';
import { ArrowRightIcon, BranchIcon, Button, FileTypeIcon, FolderTypeIcon, GhostIcon, LaptopIcon, Progress, ProgressIndicator, ProgressTrack, StatusLabel, SummaryIcon, Tooltip } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { AgentLogo } from './agent-logo';
import { useHint } from '../../shortcuts';
import { nameIn, splitName } from './workspace-names';

/** Rows past this many are counted, not listed, so the card stays short. */
const shownRows = 3;
/** Files that tell an agent how to work in a project. They lead the sources. */
const instructionFiles = new Set(['agents.md', 'claude.md', 'gemini.md', 'copilot-instructions.md', '.cursorrules']);

type OpenActivity = (turnId: string, toolCallId: string, path: string) => void;

function Section({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return <section aria-label={label}>
    <h3 className="flex h-6 items-center gap-2 px-2 text-caption font-semibold text-subtle">
      <span>{label}</span>
      {aside !== undefined && <span className="ms-auto flex items-center gap-2 text-caption font-medium tracking-normal normal-case tabular-nums">{aside}</span>}
    </h3>
    {children}
  </section>;
}

function Counts({ added, removed }: { added: number; removed: number }) {
  return <span className="flex shrink-0 gap-1.5 tabular-nums">
    <span className="text-positive">+{added}</span>{removed > 0 && <span className="text-danger">−{removed}</span>}
  </span>;
}

/* One grid for every row: an icon column, the text, then what hangs at the end. The shared Button sets its
   own padding, gap, height and weight, so a row that is a button has to insist on the row's. */
const rowClass = 'flex min-h-7 w-full min-w-0 items-center gap-2 px-2 py-1 text-start text-ui';
const buttonRowClass = 'h-auto min-h-7! w-full min-w-0 justify-start gap-2! rounded-control px-2! py-1! text-start text-ui font-normal! hover:bg-selected';

function RowIcon({ children }: { children?: ReactNode }) {
  return <span data-row-icon="" aria-hidden="true" className="grid size-3.5 shrink-0 place-items-center text-subtle">{children}</span>;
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

function More({ count }: { count: number }) {
  // Indented to the text column: the icon's width and the gap after it.
  return count > 0 ? <p className="px-2 py-1 ps-8 text-xs text-subtle">{count} more</p> : null;
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

function price({ amount, currency }: NonNullable<AgentUsage['cost']>) {
  // An agent may count in something other than money, such as credits.
  if (!/^[A-Za-z]{3}$/.test(currency)) return `${compact.format(amount)} ${currency}`;
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  return amount > 0 && amount < 0.01 ? `<${format.format(0.01)}` : format.format(amount);
}

const contextPercent = ({ used, size }: AgentUsage) => Math.min(100, Math.round(used / size * 100));

/** The context window is amber from 80% in use and red from 95%. Below that it has no tone of its own. */
function contextTone(percent: number) {
  if (percent >= 95) return { text: 'text-danger', fill: 'bg-danger' };
  if (percent >= 80) return { text: 'text-caution', fill: 'bg-caution' };
  return undefined;
}

/** The share of the context window in use, and what the agent says its session has cost. */
function Usage({ usage, provider }: { usage: AgentUsage; provider: string }) {
  const { used, size, cost } = usage;
  const percent = contextPercent(usage);
  const tone = contextTone(percent);
  const row = 'flex flex-wrap justify-between gap-x-3';
  return <Section label="Usage" aside={<span className={tone?.text}>{percent}%</span>}>
    <div className="grid gap-1 px-2 pt-0.5 text-xs text-muted tabular-nums">
      <Progress aria-label="Context window used" value={percent} className="block min-w-0">
        <ProgressTrack className="block h-1 overflow-hidden rounded-sm bg-edge">
          <ProgressIndicator className={`block h-full rounded-sm ${tone?.fill ?? 'bg-muted'}`} style={{ width: `${percent}%` }} />
        </ProgressTrack>
      </Progress>
      <p className={row}><span>Context</span><span>{compact.format(used)} of {compact.format(size)} tokens</span></p>
      {cost && <p className={row} title={`By ${provider}’s count`}>
        <span>Cost, this agent session</span><span>{price(cost)}<span className="sr-only">, by {provider}’s count</span></span>
      </p>}
    </div>
  </Section>;
}

/** The state of the last turn as a shape and words, so color is never the only signal. */
function turnState(turn: AgentTurnView) {
  if (turn.approval?.status === 'pending') return { indicator: 'attention', text: 'Needs you' } as const;
  if (turn.status === 'running') return { indicator: 'running', text: 'Working' } as const;
  if (turn.status === 'completed') return { indicator: 'on', text: 'Finished' } as const;
  if (turn.status === 'failed') return { indicator: 'failed', text: 'Failed' } as const;
  return { indicator: 'off', text: 'Stopped' } as const;
}

/**
 * The thread at a glance: where the agent works, what state it is in and how far its plan has come,
 * what it changed and read, and how much of its context window is in use. It has no header of its own:
 * the toolbar button and Escape close it. Files are buttons that open the change or the file; the card never shows a diff.
 * It floats over the chat, and the chat makes room for it when the right sidebar is shut and there is space.
 */
export function SummaryPanel({ session, scope, onClose, onOpenActivity, onViewChanges, onReview }: {
  session: AgentSessionView;
  scope: WorkspaceScope;
  onClose(): void;
  onOpenActivity: OpenActivity;
  onViewChanges(turnId: string): void;
  onReview(): void;
}) {
  const turn = session.turns.at(-1);
  const roots = useQuery({
    queryKey: ['workspace-roots', scope],
    queryFn: ({ signal }) => workbenchClient.agents.listWorkspaceDirectory({ scope }, { signal }),
    retry: false,
  }).data?.entries;
  // Shared with the Changes tab, which asks the same question at the same moments.
  const git = useQuery({
    queryKey: ['workspace-changes', scope, turn?.id, turn?.status],
    queryFn: ({ signal }) => workbenchClient.agents.readWorkspaceChanges({ scope }, { signal }),
    gcTime: 0, placeholderData: keepPreviousData, retry: false,
  }).data;

  const patches = turn?.patches;
  const edits = turn && !patches ? turnChanges(turn) : [];
  // A patch has no tool call to open, so its row opens the turn's changes; a recorded edit opens its own file.
  const files = patches ? patches.map(({ path, added, removed, status }) => ({ path, added, removed, made: status === 'A', gone: status === 'D', toolCallId: undefined as string | undefined }))
    : edits.map(({ path, added, removed, made, toolCallId }) => ({ path, added, removed, made: Boolean(made), gone: false, toolCallId: toolCallId as string | undefined }));
  const sources = turn ? turnSources(turn, new Set(files.map(({ path }) => path))) : [];
  const plan = turn?.plan ?? [];
  const done = plan.filter(({ status }) => status === 'completed').length;
  const current = plan.find(({ status }) => status === 'in_progress') ?? plan.find(({ status }) => status === 'pending');
  const uncommitted = git?.repository ? git.files.length : undefined;
  const label = (path: string) => splitName(nameIn(roots ?? [], path));
  const state = turn && turnState(turn);

  return <section id="thread-summary" aria-label="Summary" className="summary-card"
    onKeyDown={(event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    }}>
    <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain">
      <Section label="Environment" aside={<><LaptopIcon size={12} />Local</>}>
        <ul>
          <li data-row="" className={rowClass}>
            <RowIcon>{session.provider === 'mock' ? <GhostIcon size={14} /> : <AgentLogo provider={session.provider} />}</RowIcon>
            <span data-row-text="" className="min-w-0 flex-1 font-medium wrap-anywhere">{agentProviderNames[session.provider]}</span>
            {session.model && <span className="shrink-0 text-xs text-subtle">{session.model.name}</span>}
          </li>
        </ul>
        <ul aria-label="Folders">
          {roots?.map((root: WorkspaceEntry) => {
            const branch = git?.branches.find(({ path }) => path === root.path);
            return <li key={root.path} data-row="" title={root.path} className={rowClass}>
              <RowIcon><FolderTypeIcon path={root.name} /></RowIcon>
              <span data-row-text="" className="min-w-0 flex-1 wrap-anywhere">{root.name}</span>
              <span className="flex min-w-0 max-w-[55%] shrink-0 items-center gap-1.5 text-xs text-subtle">
                {!git ? null : branch ? <>
                  <BranchIcon size={12} className="shrink-0" /><span className="sr-only">Branch </span>
                  <code className="min-w-0 truncate bg-transparent p-0 font-mono text-caption text-muted">{branch.branch ?? 'Detached'}</code>
                </> : 'Not in Git'}
              </span>
            </li>;
          })}
        </ul>
      </Section>

      {!turn && <p className="px-2 text-xs text-subtle">Progress, changes and sources appear once the agent starts.</p>}

      {state && <section aria-label="Progress" className="grid gap-2 px-2">
        <div className="flex items-center gap-2">
          <StatusLabel indicator={state.indicator} tint>{state.text}</StatusLabel>
          {plan.length > 0 && <span className="ms-auto text-xs text-subtle tabular-nums">{done === plan.length ? `${done} of ${plan.length} done` : `Step ${done + 1} of ${plan.length}`}</span>}
        </div>
        {plan.length > 0 && <>
          <p className="text-sm font-semibold wrap-anywhere">{current?.content ?? 'All steps done'}</p>
          <div aria-hidden="true" className="grid auto-cols-fr grid-flow-col gap-1">
            {plan.map(({ status }, index) => <i key={index} className={['h-1 rounded-sm',
              status === 'completed' ? 'bg-ink' : status === 'in_progress' ? 'bg-subtle' : 'bg-selected'].join(' ')} />)}
          </div>
        </>}
      </section>}

      {turn && (files.length > 0 || uncommitted !== undefined) && <Section label="Changes"
        aside={files.length > 0 && <Counts added={files.reduce((total, file) => total + (file.added ?? 0), 0)} removed={files.reduce((total, file) => total + (file.removed ?? 0), 0)} />}>
        {files.length > 0 && <ul>
          {files.slice(0, shownRows).map(({ path, added, removed, made, gone, toolCallId }) => <li key={path} className={turn.status === 'running' ? 'live-file rounded-control' : undefined}>
            <Button data-row="" title={`Open in Changes: ${path}`} className={buttonRowClass}
              onClick={() => toolCallId ? onOpenActivity(turn.id, toolCallId, path) : onViewChanges(turn.id)}>
              <RowIcon><FileTypeIcon path={path} /></RowIcon>
              <span data-row-text="" className="min-w-0 flex-1 wrap-anywhere">{label(path).base}</span>
              {(made || gone) && <span className={['shrink-0 text-caption', made ? 'text-positive' : 'text-subtle'].join(' ')}>{made ? 'New' : 'Deleted'}</span>}
              <span className="text-xs"><Counts added={added ?? 0} removed={removed ?? 0} /></span>
            </Button>
          </li>)}
        </ul>}
        <More count={files.length - shownRows} />
        {uncommitted !== undefined && <p data-row="" className="flex min-h-7 items-center gap-2 ps-2 text-xs text-muted">
          <RowIcon><span className={['size-2 rounded-full ui-round border-2', uncommitted ? 'border-caution' : 'border-positive'].join(' ')} /></RowIcon>
          <span data-row-text="" className="tabular-nums">{!uncommitted ? 'Everything is committed'
            : `${uncommitted}${git?.limited ? '+' : ''} ${uncommitted === 1 ? 'file' : 'files'} not committed`}</span>
          {uncommitted > 0 && <Button className="ms-auto h-7 min-h-7! gap-1 px-2! text-xs hover:bg-selected" onClick={onReview}>
            Review<ArrowRightIcon size={12} />
          </Button>}
        </p>}
      </Section>}

      {turn && sources.length > 0 && <Section label="Sources" aside={`${sources.length} read`}>
        <ul>
          {sources.slice(0, shownRows).map(({ path, toolCallId }) => {
            const { folder, base } = label(path);
            return <li key={path}>
              <Button data-row="" title={path} className={buttonRowClass} onClick={() => onOpenActivity(turn.id, toolCallId, path)}>
                <RowIcon><FileTypeIcon path={path} /></RowIcon>
                <span data-row-text="" className="min-w-0 flex-1 wrap-anywhere">{base}</span>
                {folder && <span className="min-w-0 max-w-[55%] shrink-0 text-xs text-subtle wrap-anywhere">{folder}</span>}
              </Button>
            </li>;
          })}
        </ul>
        <More count={sources.length - shownRows} />
      </Section>}

      {session.usage && <Usage usage={session.usage} provider={agentProviderNames[session.provider]} />}
    </div>
  </section>;
}

/**
 * Opens and closes the Summary card. A dot says the agent is waiting on an answer in the chat or, while the card
 * is shut, that the context window is nearly full.
 */
export function SummaryButton({ open, waiting, usage, onToggle }: { open: boolean; waiting: boolean; usage?: AgentUsage; onToggle(): void }) {
  const hint = useHint('view.summary');
  // The open card says it itself.
  const percent = !open && usage ? contextPercent(usage) : 0;
  const tone = contextTone(percent);
  const full = tone && `context ${percent}% full`;
  // An answer the agent waits for comes first, so it keeps its own color.
  const dot = waiting ? 'bg-caution' : tone?.fill;
  return <Tooltip text={full ? `Summary · ${full}` : 'Summary'} shortcut={hint.text} side="bottom">
    <Button id="thread-summary-toggle" aria-keyshortcuts={hint.aria} aria-label={['Summary', waiting && 'waiting for you', full].filter(Boolean).join(', ')}
      aria-expanded={open} aria-controls="thread-summary"
      className="relative size-7 shrink-0 justify-center rounded-control! p-0 text-muted aria-expanded:bg-selected aria-expanded:text-ink" onClick={onToggle}>
      <SummaryIcon size={16} />
      {dot && <span aria-hidden="true" className={`absolute end-1 top-1 size-1.5 rounded-full ui-round ${dot}`} />}
    </Button>
  </Tooltip>;
}
