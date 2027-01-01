import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { agentLimits, agentProviderNames, isExternalAgent, isNativeAgent, mockScenario, offeredNativeAgents, replyParts, YokaiError } from '@yokai/workbench-contract';
import type { AccessLevel, AgentModelSettings, AgentSessionView, MockScenario, NativeModels, AgentAttachment } from '@yokai/workbench-contract';
import { ArrowDownIcon, Button, IconButton, LaptopIcon, Loading, MoveIcon, Notice, Select, SlidersIcon, Spinner, StopIcon, Widget, WorktreeIcon } from '@yokai/ui';
import type { WhereView } from '@yokai/ui';
import { useAgentSnapshot } from '../data/agent-queries';
import { movesTo } from '../thread-moves';
import { paths } from '../../../config/constants';
import { usePhone, remote as fromDevice, workbenchClient } from '../../../platform/client';
import { useHint, useShortcut } from '../../shortcuts';
import { YokaiMark } from '../../../app/yokai-mark';
import { cancelPreparing, isPreparing, useAgentAction, useForkAgentSession } from '../data/agent-mutations';
import { approvalAnswers } from '../data/approval-answers';
import { promptHistory } from '../data/prompt-history';
import { findModelChoice, modelChoiceValue, useModelChoices } from '../data/model-choices';
import { useSessionPreview } from '../preview-state';
import { usePreferences } from '../../../app/preferences';
import { ProposedPlan } from './plan-mode';
import { catalogAsks } from './access-select';
import { ModelPicker } from './model-picker';
import { catalogFacts, handoffFact, machineFacts, planFact, undoneFact, workFact } from './composer-status';
import type { Fact } from './composer-status';
import { useMcpSignIn } from '../data/use-mcp-sign-in';
import { useBackgroundFetch } from './git/use-git';
import { WhereControl } from './git/where-control';
import { useRestoreWorktree } from './worktree-dialogs';
import { SessionComposer } from './session-composer';
import { UsageCircle } from './usage';
import { usePlanLimits } from '../data/use-plan-limits';
import { limitWarning } from '../usage-left';
import { useLayout } from '../../../app/layout-state';
import { useLeaving } from '../../../app/use-leaving';
import { AgentReply, UserMessage } from './conversation-bubbles';
import { ReplyContext } from './markdown/context';
import { MarkdownReply } from './markdown/markdown-reply';
import { TurnList } from './turn-list';
import { PromptActions, ReplyActions } from './message-actions';
import { PendingApproval } from './approval-card';
import { fieldEnd } from './composer-lines';
import { PlanReview } from './plan-review';
import { AttachmentList } from './attachment-list';
import { SentOutput } from './sent-output';
import { PendingQuestion, QuestionRecord } from './question-card';
import { ChangedFiles } from './changed-files';
import { UndoDialog, useRereadFiles } from './undo-dialog';
import { TurnImages } from './turn-images';
import { TurnVisual } from './turn-visuals';
import { writingPage } from '../call-groups';
import { LiveStatus, LiveStrip, TurnReaction } from './live-status';
import { isActive } from './agent-work';
import { TurnActivity } from './turn-activity';
import { useFollowEnd } from './use-follow-end';
import { useThreadFind } from './thread-find';

const scenarios = [
  { value: 'reply', label: 'Reply' },
  { value: 'activity', label: 'Tool activity' },
  { value: 'approval', label: 'Request approval' },
  { value: 'failure', label: 'Simulate failure' },
];

export function AgentConversation({ session, grokAvailable, codexAvailable, claudeAvailable, cursorAvailable, nativeModels, openFile, viewChanges, openPath, openPage, openRequest, openSubagents, openSummary, summaryOpen, runCommand }: {
  session: AgentSessionView;
  grokAvailable: boolean;
  codexAvailable: boolean;
  claudeAvailable: boolean;
  cursorAvailable: boolean;
  nativeModels?: NativeModels;
  openFile(turnId: string, toolCallId: string, path: string, diffLine?: number): void;
  viewChanges(turnId: string): void;
  /** Opens a file a reply links to. */
  openPath(path: string, line?: number): void;
  /** Opens an address of this computer beside the chat. Absent where there is no browser. */
  openPage?(url: string): void;
  /** Opens a pull request beside the chat. */
  openRequest(url: string): Promise<unknown>;
  openSummary(): void;
  summaryOpen: boolean;
  /** Shows the Subagents tab. */
  openSubagents(): void;
  /** Absent where there is no terminal. */
  runCommand?(command: string): Promise<void>;
}) {
  const phone = usePhone();
  const draft = useSessionPreview((state) => state.drafts[session.id] ?? '');
  const attachments = useSessionPreview((state) => state.attachments[session.id]);
  const setAttachments = useSessionPreview((state) => state.setAttachments);
  const write = useSessionPreview((state) => state.setDraft);
  const planning = useSessionPreview((state) => state.planning[session.id]);
  const setPlanning = useSessionPreview((state) => state.setPlanning);
  const [configuringModel, setConfiguringModel] = useState(false);
  const [connectionView, setConnectionView] = useState<'options' | 'transcript'>('options');
  const [scenario, setScenario] = useState<MockScenario>('reply');
  const actions = useAgentAction();
  const steering = useAgentAction();
  const fork = useForkAgentSession();
  const [undoing, setUndoing] = useState<string>();
  const rereadFiles = useRereadFiles();
  const redo = useMutation({ mutationFn: () => workbenchClient.agents.redo(session.id), onSettled: rereadFiles });
  const navigate = useNavigate();
  const forkable = new Set(session.forkableTurnIds);
  const { isIdle, mutate } = actions;
  const log = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLDivElement>(null);
  const { away, follow, onScroll, onClickCapture } = useFollowEnd(log, session.id);
  const jumpLeaving = useLeaving(away, session.id, 120);
  const dock = useRef<HTMLDivElement>(null);
  // On a phone the message box floats over the thread, which ends where the box begins.
  useEffect(() => {
    const box = dock.current;
    if (!phone || !box) return;
    const observer = new ResizeObserver(() => log.current?.style.setProperty('--dock-height', box.offsetHeight + 'px'));
    observer.observe(box);
    return () => observer.disconnect();
  }, [phone]);
  const prompts = useMemo(() => promptHistory(session.turns), [session.turns]);
  const find = useThreadFind(session.turns, log, follow);
  // Every reply reads this, so it stays one object while the callbacks behind it change.
  const actionsForReplies = useRef({ openPath, openPage, openRequest, runCommand });
  useLayoutEffect(() => { actionsForReplies.current = { openPath, openPage, openRequest, runCommand }; });
  const canRun = Boolean(runCommand);
  const canBrowse = Boolean(openPage);
  const reply = useMemo(() => ({
    sessionId: session.id,
    openFile: (path: string, line?: number) => actionsForReplies.current.openPath(path, line),
    requests: session.requests,
    openRequest: (url: string) => actionsForReplies.current.openRequest(url),
    ...(canBrowse && { openPage: (url: string) => actionsForReplies.current.openPage!(url) }),
    ...(canRun && { run: (command: string) => actionsForReplies.current.runCommand!(command) }),
  }), [session.id, session.requests, canBrowse, canRun]);
  const [history] = useState(() => new Map(session.turns.map((turn) => [turn.id, turn.steers?.length ?? 0])));
  const latest = session.turns.at(-1);
  const active = latest?.status === 'running' ? latest : undefined;
  // Named on the first reply, and again where the agent or its model is another one.
  const named = useMemo(() => new Set(session.turns.filter((turn, index, all) => {
    const before = all[index - 1];
    return !before || (before.provider ?? session.provider) !== (turn.provider ?? session.provider) || before.model?.name !== turn.model?.name;
  }).map(({ id }) => id)), [session.turns, session.provider]);
  // A subagent's row belongs to the turn that called it: work is credited to the latest turn when first seen, and work already listed when the thread opens to none.
  const workTurns = useRef<{ sessionId: string; turns: Map<string, string | undefined> }>({ sessionId: '', turns: new Map() });
  if (workTurns.current.sessionId !== session.id) workTurns.current = { sessionId: session.id, turns: new Map(session.work?.map(({ id }) => [id, active?.id])) };
  for (const { id } of session.work ?? []) if (!workTurns.current.turns.has(id)) workTurns.current.turns.set(id, latest?.id);
  const turnWork = session.work?.filter((item) => latest && workTurns.current.turns.get(item.id) === latest.id && (active || isActive(item)));
  const approval = active?.approval?.status === 'pending' ? active.approval : undefined;
  const [decision, setDecision] = useState<string>();
  useEffect(() => {
    if (!decision) return;
    const timeout = window.setTimeout(() => setDecision(undefined), 1600);
    return () => window.clearTimeout(timeout);
  }, [decision]);
  const question = active?.questions?.find(({ status }) => status === 'pending');
  const plan = active?.plan?.length ? active.plan : undefined;
  // A plan is no permission: it opens over the message box, which stays to start it or change it.
  const review = approval?.kind === 'plan' ? approval : undefined;
  const asked = Boolean(approval && !review || question);
  const answering = useRef(false);
  // The message box gives way to the card, which takes the box's focus and gives it back once it leaves.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (asked) answering.current = Boolean(focused?.closest('[data-dock]'));
    else if (answering.current) {
      answering.current = false;
      if (!phone && composerInput.current && (!focused || focused === document.body)) fieldEnd(composerInput.current);
    }
  }, [asked, phone]);
  const canReconnect = Boolean(session.historyOnly && session.canResume);
  const connectionError = actions.variables?.type === 'resume' ? actions.error : null;
  const isMock = session.provider === 'mock';
  const providerName = agentProviderNames[session.provider];
  // A thread on a paired Mac has that Mac's agents, and can be asked nothing while it is away.
  const elsewhere = session.machine;
  useBackgroundFetch(elsewhere ? undefined : session.id);
  const machines = useAgentSnapshot().data?.machines;
  const there = machines?.find(({ id }) => id === elsewhere?.id);
  const agentsThere = elsewhere ? there : { grokAvailable, codexAvailable, claudeAvailable, cursorAvailable };
  const available = { grok: Boolean(agentsThere?.grokAvailable), codex: Boolean(agentsThere?.codexAvailable), claude: Boolean(agentsThere?.claudeAvailable), cursor: Boolean(agentsThere?.cursorAvailable) };
  const gone = Boolean(elsewhere && elsewhere.state !== 'connected');
  const setMoveRequest = useSessionPreview((state) => state.setMoveRequest);
  // A thread at rest can carry on elsewhere.
  const moves = phone || fromDevice ? [] : movesTo(session, machines);
  // A Mac that cannot be reached says nothing about its agents, and the line above the box says why.
  const providerUnavailable = !gone && isExternalAgent(session.provider) && !available[session.provider];
  const movedTo = session.movedTo;
  const removed = movedTo ? undefined : session.worktree?.removed;
  const restore = useRestoreWorktree(session.id);
  const canUseTranscript = !movedTo && !removed && session.historyOnly && isExternalAgent(session.provider) && session.turns.length > 0;
  // With no saved session to reconnect to, the transcript is the only way on, so there is nothing to ask.
  const noSavedSession = Boolean(canUseTranscript && !session.canResume && !providerUnavailable);
  const usingTranscript = noSavedSession || Boolean(canUseTranscript && connectionView === 'transcript');
  const showConnectionOptions = !movedTo && !removed && session.historyOnly && !usingTranscript &&
    (providerUnavailable || (!actions.isPending && (!canReconnect || connectionError)));
  // An agent new to the thread. What it is given is the person's choice, made anew after each switch.
  const handoff = session.historyOnly || active ? undefined : session.handoff;
  const including = useSessionPreview((state) => Boolean(state.including[session.id]));
  const setIncluding = useSessionPreview((state) => state.setIncluding);
  const summarizing = handoff?.state === 'summarizing';
  const busy = Boolean(active) || summarizing || actions.isPending || fork.isPending;
  // While continuing from the transcript, any external agent can be the one that picks it up.
  const pickingContinuation = Boolean(canUseTranscript && (usingTranscript || providerUnavailable));
  const pickerLocked = Boolean(session.historyOnly && !pickingContinuation);
  const { groups: allGroups, catalogs, agentCatalogs } = useModelChoices({ grokAvailable: available.grok, codexAvailable: available.codex, claudeAvailable: available.claude, cursorAvailable: available.cursor,
    nativeModels: elsewhere ? undefined : nativeModels, projectId: session.projectId, machineId: elsewhere?.id,
    enabled: !pickerLocked && !gone, session: pickingContinuation ? { ...session, newAgentSession: true, models: undefined } : session });
  const groups = pickingContinuation ? allGroups.filter(({ provider }) => isExternalAgent(provider)) : allGroups;
  const modelValue = modelChoiceValue(session.provider, isNativeAgent(session.provider) ? undefined : session.models?.current ?? session.model?.id);
  const external = isExternalAgent(session.provider) && !providerUnavailable ? session.provider : undefined;
  const catalog = external && session.newAgentSession ? agentCatalogs[external] : undefined;
  useEffect(() => {
    if (canReconnect && !gone && !providerUnavailable && isIdle) mutate({ type: 'resume', args: { sessionId: session.id } });
  }, [canReconnect, gone, providerUnavailable, isIdle, mutate, session.id]);

  const [stoppedTurn, setStoppedTurn] = useState<string>();
  const stopping = Boolean(active && active.id === stoppedTurn);
  const stop = active && !stopping && !actions.isPending ? () => {
    setStoppedTurn(active.id);
    actions.mutate({ type: 'stop', args: { sessionId: session.id, turnId: active.id } }, { onError: () => setStoppedTurn(undefined) });
  } : undefined;
  useShortcut('composer.stop', stop);
  const stopHint = useHint('composer.stop');
  // Its tooltip opens downwards, clear of the status line right above it.
  const stopButton = <IconButton side="bottom" className="composer-stop" label={stopping ? 'Stopping' : 'Stop response'} shortcut={stopping ? undefined : stopHint.text} aria-keyshortcuts={stopHint.aria} disabled={!stop}
    onClick={(event) => {
      // The button turns off. The field is not there while a request is.
      const card = event.currentTarget.closest<HTMLElement>('[data-dock]');
      (card ?? composerInput.current)?.focus({ preventScroll: true });
      if (card) answering.current = true;
      stop?.();
    }}>{stopping ? <Spinner /> : <StopIcon size={12} className="fill-current text-danger" />}</IconButton>;

  function jumpToLatest() {
    follow(true);
    log.current?.focus();
  }

  const canSteer = Boolean(active?.canSteer && !approval && !question && (active.steers?.length ?? 0) < agentLimits.steers);
  const { followUp } = usePreferences();
  // Queueing works for every agent and at any point of a turn. Steering needs one that takes instructions.
  const queueing = Boolean(active) && followUp === 'queue';
  // The turns that can be undone, and whether a later one goes with them. One undo at a time, and never past a turn without a copy.
  const undoable = new Map<string, boolean>();
  if (!movedTo && !removed && !gone && !active && !session.undone) {
    let later = false;
    for (const turn of [...session.turns].reverse()) {
      if (turn.snapshot === 'missing') break;
      if (turn.snapshot !== 'saved') continue;
      undoable.set(turn.id, later);
      later ||= !turn.undone;
    }
  }
  const composerDisabled = Boolean(movedTo) || Boolean(removed) || gone || fork.isPending || steering.isPending || actions.isPending || summarizing || providerUnavailable ||
    stopping || Boolean(active && ((!canSteer && !queueing && !review) || attachments?.length)) || Boolean(session.historyOnly && !usingTranscript);

  const canPlan = session.provider === 'codex' && !session.historyOnly && !providerUnavailable &&
    (session.models ?? catalog)?.supportsPlanMode;
  const planMode = Boolean(canPlan && (planning ?? latest?.planMode));
  // Every agent but Codex plans in its session, which can enter or leave planning on its own.
  const sessionPlans = external && external !== 'codex' && !session.historyOnly && (session.models ?? catalog)?.planMode !== undefined;
  const sessionPlanning = Boolean(session.modelSettings?.planMode ?? session.models?.planMode);
  const planSwitch = canPlan ? { active: planMode, onChange: (value: boolean) => setPlanning(session.id, value) }
    : sessionPlans ? { active: sessionPlanning, onChange: choosePlan } : undefined;
  const sessionAsking = Boolean(session.modelSettings?.askMode ?? session.models?.askMode);
  const askSwitch = external && !session.historyOnly && (session.models ?? catalog)?.askMode !== undefined
    ? { active: sessionAsking, onChange: chooseAsk } : undefined;
  const accessChoice = external ? {
    value: session.access ?? 'ask', disabled: busy,
    asks: session.models?.asksAt ?? catalogAsks(catalog, session.model?.id),
    onChange: (access: AccessLevel) => { if (access !== (session.access ?? 'ask')) actions.mutate({ type: 'access', args: { sessionId: session.id, access } }); },
  } : undefined;
  function sendPrompt(prompt: string, files?: AgentAttachment[], plan = planMode, include = Boolean(handoff && including)) {
    follow(true);
    actions.mutate({ type: 'send', args: {
      sessionId: session.id, prompt, scenario, ...(plan && { planMode: true }), ...(usingTranscript && { fromTranscript: true }), ...(include && { includeConversation: true }),
      ...(files?.length && { attachments: files }),
    } }, { onSuccess: () => setPlanning(session.id, undefined) });
  }

  function send() {
    if (configuringModel || composerDisabled) return;
    if (!active) {
      steering.reset();
      return sendPrompt(draft.trim(), attachments);
    }
    follow(true);
    if (review) {
      const note = draft.trim();
      return steering.mutate({ type: 'answer', args: { sessionId: session.id, turnId: active.id, approvalId: review.id, approve: false, note } },
        { onSuccess: () => useSessionPreview.getState().clearSentDraft(session.id, note) });
    }
    if (queueing) {
      const text = draft.trim();
      const prompt = session.queued ? `${session.queued}\n\n${text}` : text;
      return steering.mutate({ type: 'queue', args: { sessionId: session.id, prompt } },
        { onSuccess: () => useSessionPreview.getState().clearSentDraft(session.id, text) });
    }
    steering.mutate({ type: 'steer', args: { sessionId: session.id, turnId: active.id, prompt: draft.trim() } });
  }

  // Keeps whatever is already in the box.
  function editPrompt(prompt: string) {
    write(session.id, draft.trim() ? `${draft}\n\n${prompt}` : prompt);
    composerInput.current?.focus();
  }

  function liveModelId(value: string) {
    const selection = findModelChoice(groups, value);
    if (!session.historyOnly && selection?.provider === session.provider && selection.modelId &&
      session.models?.options.some(({ id }) => id === selection.modelId)) return selection.modelId;
    return undefined;
  }

  function chooseModel(value: string, modelSettings?: AgentModelSettings) {
    if (value === modelValue && !modelSettings && !session.modelSettings) return;
    const modelId = liveModelId(value);
    if (modelId) {
      actions.mutate({ type: 'model', args: { sessionId: session.id, modelId, ...(modelSettings && { modelSettings }) } });
    } else {
      const selection = findModelChoice(groups, value);
      if (!selection) return;
      if (selection.provider !== session.provider) {
        setPlanning(session.id, undefined);
        setIncluding(session.id, false);
      }
      const settings = { ...modelSettings, ...(selection.provider === session.provider && sessionPlanning && { planMode: true }),
        ...(selection.provider === session.provider && sessionAsking && { askMode: true }) };
      actions.mutate({
        type: 'switch', args: { sessionId: session.id, ...selection, ...(Object.keys(settings).length && { modelSettings: settings }) },
      });
    }
  }

  function choosePlan(planMode: boolean) {
    if (planMode !== sessionPlanning) chooseMode({ planMode, ...(planMode && sessionAsking && { askMode: false }) });
  }

  function chooseAsk(askMode: boolean) {
    if (askMode !== sessionAsking) chooseMode({ askMode, ...(askMode && { planMode: false }) });
  }

  function chooseMode(mode: AgentModelSettings) {
    const modelId = session.models?.planMode !== undefined ? session.models.current : undefined;
    if (modelId) {
      actions.mutate({ type: 'model', args: { sessionId: session.id, modelId, modelSettings: mode } });
    } else {
      actions.mutate({ type: 'switch', args: {
        sessionId: session.id, provider: session.provider, ...(session.model && { modelId: session.model.id }),
        modelSettings: { ...session.modelSettings, ...mode },
      } });
    }
  }

  const [where, setWhere] = useState<WhereView>();
  const chooseAgent = useRef<() => void>(null);
  const { readings: limits, now } = usePlanLimits(session);
  const dismissedLimits = useSessionPreview((state) => state.dismissedLimits);
  const dismissLimit = useSessionPreview((state) => state.dismissLimit);
  const setBreakdownOpen = useLayout((state) => state.setBreakdownOpen);
  const usageOpen = useLayout((state) => state.usageOpen);
  const setUsageOpen = useLayout((state) => state.setUsageOpen);
  const canChooseModel = !busy && !pickerLocked && (!isMock || groups.length > 1);
  const removeQueued = () => actions.mutate({ type: 'queue', args: { sessionId: session.id, prompt: null } });
  const reconnect = () => {
    composerInput.current?.focus();
    mutate({ type: 'resume', args: { sessionId: session.id } });
  };
  const newThread = { label: 'Start a new thread', run: () => { void navigate({ to: paths.home, search: { session: 'new', project: session.projectId, agent: session.provider } }); } };
  const openProviders = { label: 'Open providers', run: () => { void navigate({ to: paths.settings, search: { panel: 'providers' } }); } };
  /** Why a saved thread has not reconnected, and the ways on. */
  function connectionFact(): Fact {
    if (providerUnavailable) return { id: 'connection', tone: 'caution', text: `${providerName} is unavailable. ${pickingContinuation ? 'Choose another model or check' : 'Check'} Settings → Providers.`, actions: [openProviders, newThread] };
    const ways = [
      ...(canUseTranscript && (!canReconnect || connectionError) ? [{ label: 'Continue from transcript', run: () => {
        setConnectionView('transcript');
        composerInput.current?.focus();
      } }] : []),
      ...(canReconnect && connectionError ? [{ label: 'Retry connection', run: reconnect }] : []),
    ];
    if (connectionError) return { id: 'connection', tone: 'danger', text: `Couldn’t reconnect. ${connectionError.message}`, actions: [...ways, newThread] };
    return { id: 'connection', tone: 'info', text: isNativeAgent(session.provider) ? offeredNativeAgents.includes(session.provider)
      ? 'To continue, enable this thread’s provider and configure its model in Settings → Local models.'
      : 'Local models are turned off for now. You can still read this thread.' : 'This saved thread cannot be continued.', actions: [...ways, newThread] };
  }
  const signIns = useMcpSignIn({ project: session.projectId, thread: session.id, turn: latest?.id, elsewhere: Boolean(elsewhere) });
  const facts: Fact[] = movedTo ? [{ id: 'moved', tone: 'info', text: `This thread moved to ${movedTo}. It is read-only here.` }] : removed ? [
    ...machineFacts(elsewhere),
    ...(restore.error ? [{ id: 'restore', tone: 'danger' as const, text: `The worktree was not restored. ${restore.error.message}` }] : []),
    restore.isPending ? { id: 'restoring', tone: 'busy', text: 'Restoring worktree', actions: [{ label: 'Cancel', name: 'Cancel restoring', run: restore.cancel }] }
      : { id: 'worktree', tone: 'worktree', text: `Worktree removed. Restore it to go on from ${removed.commits ? session.worktree!.branch : removed.base ?? 'the project’s branch'}.`,
        ...(!gone && { actions: [{ label: 'Restore', name: 'Restore worktree', run: () => restore.mutate() }] }) },
  ] : [
    ...machineFacts(elsewhere),
    ...(showConnectionOptions ? [connectionFact()]
      : providerUnavailable ? [{ id: 'provider', tone: 'caution' as const, text: `${providerName} is unavailable. Choose another model or check Settings → Providers.`, actions: [openProviders] }] : []),
    ...(actions.isPending && actions.variables?.type === 'resume' ? [{ id: 'resuming', tone: 'busy' as const, text: `Reconnecting to ${providerName}` }] : []),
    ...(steering.error && ['steer', 'queue', 'answer'].includes(steering.variables?.type ?? '') ? [{ id: 'steering', tone: 'danger' as const, text: steering.error.message }] : []),
    ...((canSteer || queueing || review) && attachments?.length ? [{ id: 'files', tone: 'caution' as const, text: 'Remove files to send a message now, or send them after this response.' }] : []),
    ...limits.flatMap((limit): Fact[] => {
      const warning = limitWarning(limit, providerName, now);
      const id = `limit:${elsewhere?.id ?? ''}:${session.provider}:${limit.id}`;
      if (!warning || (!warning.reached && (dismissedLimits[id] ?? 0) > now)) return [];
      return [{ id, text: warning.text, ...(warning.reached
        ? { tone: 'danger', ...(canChooseModel && { actions: [{ label: 'Switch agent', run: () => chooseAgent.current?.() }] }) }
        : { tone: 'caution', remove: { label: 'Dismiss', run: () => dismissLimit(id, limit.resetsAt ?? Infinity) } }) }];
    }),
    ...(redo.error && session.undone ? [{ id: 'redo', tone: 'danger' as const, text: redo.error.message, remove: { label: 'Dismiss', run: redo.reset } }] : []),
    ...(session.undone && !active ? [undoneFact(session.undone, providerName)] : []),
    ...(session.queued ? [{ id: 'queued', tone: 'queued' as const, name: active ? 'Queued' : 'Queued, not sent', text: session.queued,
      actions: [{ label: 'Edit', name: 'Edit queued message', run: () => {
        editPrompt(session.queued!);
        removeQueued();
      } }], remove: { label: 'Remove queued message', run: removeQueued } }] : []),
    ...(plan ? [planFact(plan)] : []),
    ...(turnWork?.length ? [workFact(turnWork, openSubagents)] : []),
    ...catalogFacts(catalogs),
    ...signIns,
    ...(session.contextLimitReached && !active ? [{ id: 'context', tone: 'info' as const, text: `Your next message will start a fresh ${providerName} session with a shorter version of the saved context.` }] : []),
    ...(usingTranscript ? [{ id: 'transcript', tone: 'info' as const, text: `Your next message will send recent saved prompts and replies to a fresh ${providerName} session.`,
      ...(!noSavedSession && !busy && { actions: [{ label: 'Connection options', run: () => setConnectionView('options') }] }) }] : []),
    ...(handoff ? [handoffFact(handoff, providerName, { including, onInclude: (value) => {
      setIncluding(session.id, value);
      // The button leaves with the line it was in.
      composerInput.current?.focus();
    }, ...(!composerDisabled && !configuringModel && (draft.trim() || attachments?.length) && {
      onSend: send, onSendWithout: () => sendPrompt(draft.trim(), attachments, planMode, false),
    }), ...(summarizing && isPreparing(session.id) && { onCancel: () => cancelPreparing(session.id) }) })]
      : session.newAgentSession && !session.historyOnly && session.turns.length ? [{ id: 'fresh', tone: 'info' as const, text: `${providerName} will answer the next message in a fresh agent session. Include any earlier context it needs.` }] : []),
  ];
  const kept = Boolean(draft.trim() || attachments?.length);

  return <>
    <div className="conversation-view relative flex min-h-0 flex-1 flex-col">
    {find.bar}
    <div ref={log} className="motion-change conversation-scroll ui-focus-area flex flex-1 flex-col"
      role="log" aria-label="Agent conversation" aria-live="off" tabIndex={0}
      onScroll={onScroll} onClickCapture={onClickCapture}>
      <div className="conversation-column flex min-h-40 shrink-0 grow flex-col gap-8 py-6">
        {session.turns.length === 0 && gone && <p className="m-auto max-w-sm text-center text-ui text-muted">
          This conversation is on {elsewhere!.name}. It shows here once that Mac can be reached.</p>}
        {session.turns.length === 0 && !gone && <div className="m-auto max-w-sm text-center">
          <span className="mb-2 flex justify-center"><YokaiMark size={40} /></span>
          <h2 className="ui-section-title">{!isMock ? `Start a ${providerName} conversation` : 'Try the mock agent'}</h2>
          <p className="mt-2 text-ui text-muted">{!isMock
            ? isNativeAgent(session.provider) ? `Yokai sends prompts to your configured ${providerName} model.` : `${providerName} handles prompts using its CLI account and permissions.`
            : 'Send a message to test streaming. Use the Scenario menu to try tool activity, an approval or a failure.'}</p>
        </div>}
        <ReplyContext value={reply}><TurnList turns={session.turns} log={log} reveal={find.reveal}>{(turn) => {
          const hasReply = Boolean(turn.status === 'running' || turn.proposedPlan || turn.response || turn.responseTruncated || turn.approval || turn.plan?.length || turn.thoughts?.length || turn.toolCalls?.length || turn.images?.length || turn.visuals?.length || turn.notices?.length || turn.questions?.length || turn.error
            || turn.startedAt !== undefined || turn.elapsedMs !== undefined || turn.status === 'stopped' || turn.status === 'interrupted');
          const parts = replyParts(turn);
          const lines = parts.filter((part) => part.kind === 'activity');
          const end = turn.proposedPlan ? undefined : parts.at(-1);
          const answers = approvalAnswers(turn);
          const forkTarget = fork.variables?.turnId === turn.id;
          const canFork = isExternalAgent(session.provider) && available[session.provider] && !session.historyOnly && !active &&
            !configuringModel && !actions.isPending && turn.status === 'completed' && forkable.has(turn.id);
          return <article key={turn.id} className="flex min-w-0 flex-col gap-4" aria-label="Conversation turn" data-turn={turn.id}>
            {turn.attachments?.some(({ terminal }) => !terminal) && <AttachmentList items={turn.attachments.filter(({ terminal }) => !terminal)} className="-mb-2 max-w-[80%] justify-end self-end" />}
            {turn.attachments?.some(({ terminal }) => terminal) && <div className="-mb-2 grid min-w-0 justify-items-end gap-2">
              {turn.attachments.map(({ name, terminal }, index) => terminal && <SentOutput key={index} name={name} output={terminal} />)}
            </div>}
            {turn.prompt && <UserMessage find="prompt" withConversation={turn.conversationIncluded} fresh={!history.has(turn.id)}
              actions={<PromptActions prompt={turn.prompt} sentAt={turn.startedAt} onEdit={() => editPrompt(turn.prompt)} />}>
              {turn.prompt}
            </UserMessage>}
            {turn.steers?.map((text, index) => <UserMessage key={index} find={`steer-${index}`} steered fresh={index >= (history.get(turn.id) ?? 0)}>{text}</UserMessage>)}
            {hasReply && <AgentReply provider={turn.provider ?? session.provider} model={turn.model?.name} named={named.has(turn.id)}>
              {turn.questions?.map((request) => request.status !== 'pending' &&
                <QuestionRecord key={request.id} request={{ ...request, status: request.status }} />)}
              {turn.notices?.map((notice, index) => <Notice key={index} form="text" role="status" title={typeof notice === 'string' ? 'Request denied: too large to show' : notice.title}>
                {typeof notice === 'string' ? notice : notice.text}
              </Notice>)}
              {parts.map((part) => {
                if (part.kind === 'visual') return <TurnVisual key={part.visual.id} sessionId={session.id} turnId={turn.id} visual={part.visual} onPrompt={editPrompt} />;
                if (part.kind === 'activity') return <TurnActivity key={part.key} sessionId={session.id} turn={turn} part={part} approvals={answers}
                  first={part === lines[0]} only={lines.length === 1} last={part === end}
                  openFile={(toolCallId, path, diffLine) => openFile(turn.id, toolCallId, path, diffLine)} />;
                return <div key={part.key} className="contents" data-find={part.key}>
                  <MarkdownReply text={part.text} streaming={turn.status === 'running'} />
                </div>;
              })}
              {/* Where the page will land. */}
              {writingPage(turn) && <Widget><Loading className="min-h-40">Writing page</Loading></Widget>}
              {turn.proposedPlan && <ProposedPlan proposal={turn.proposedPlan} running={turn.status === 'running'}
                actions={canPlan && canFork && turn === latest && !session.contextLimitReached && !composerDisabled ? {
                  implement: () => {
                    composerInput.current?.focus();
                    sendPrompt('Implement the plan.', undefined, false);
                  },
                  revise: () => {
                    setPlanning(session.id, true);
                    composerInput.current?.focus();
                  },
                } : undefined} />}
              <TurnImages sessionId={session.id} turn={turn} />
              {turn.responseTruncated && <p className="text-xs text-muted">The response exceeded the transcript display limit.</p>}
              {turn.status === 'stopped' && <p className="flex items-center gap-2 text-xs text-muted"><StopIcon size={12} />Response stopped.</p>}
              {turn.status === 'interrupted' && <p className="text-xs text-muted">Response interrupted when Yokai closed.</p>}
              {turn.error && <Notice form="text" title="The turn failed">{turn.error}</Notice>}
              {/* Arrives once the text above has finished appearing. */}
              {turn.status !== 'running' && <div className="after-reply @container min-w-0">
                <ChangedFiles turn={turn} onViewChanges={() => viewChanges(turn.id)}
                  undo={undoable.has(turn.id) ? { later: undoable.get(turn.id)!, run: () => setUndoing(turn.id) } : undefined}
                  redo={session.undone?.turnId === turn.id && !movedTo && !removed && !gone && !active ? { pending: redo.isPending, run: () => {
                    // The button leaves once it is done.
                    log.current?.focus();
                    redo.mutate();
                  } } : undefined} />
              </div>}
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 empty:hidden">
                {turn.status === 'running' ? !phone && <LiveStatus turn={turn} logged={end?.kind === 'activity' && Boolean(end.calls.length || end.thoughts.length)} /> : <div className="after-reply">
                  <ReplyActions response={turn.response} latest={turn === latest}
                    // When the reply finished.
                    sentAt={turn.startedAt === undefined ? undefined : turn.startedAt + (turn.elapsedMs ?? 0)}
                    forking={forkTarget && fork.isPending}
                    onFork={canFork && (!fork.isPending || forkTarget) ? () => {
                      fork.mutate({ sessionId: session.id, turnId: turn.id }, {
                        onSuccess: (id) => { void navigate({ to: paths.home, search: { session: id } }); },
                      });
                    } : undefined}
                    // The files are gone once sent, so the message cannot be sent again as it was.
                    onRetry={turn === latest && !turn.steers?.length && !turn.attachments && !composerDisabled && !configuringModel ? () => {
                      // The button leaves with this turn, so focus moves to the conversation.
                      log.current?.focus();
                      sendPrompt(turn.prompt, undefined, planMode, Boolean(handoff && (including || turn.conversationIncluded)));
                    } : undefined}>
                    {turn === latest && <TurnReaction status={turn.status} />}
                  </ReplyActions>
                </div>}
                {forkTarget && fork.error && <Notice form="line">Couldn’t fork this reply. {fork.error.message}</Notice>}
              </div>
            </AgentReply>}
          </article>;
        }}</TurnList></ReplyContext>
        {actions.error && !connectionError && !handoff?.state && !(actions.variables.type === 'send' && actions.variables.args.includeConversation
          && actions.error instanceof YokaiError && actions.error.code === 'CANCELLED') && <Notice>{actions.error.message}</Notice>}
      </div>
    </div>
    </div>
    <div ref={dock} className="conversation-dock">
    {(away || jumpLeaving) && <div className="jump-latest relative h-0 shrink-0" hidden={!away} inert={!away}>
      <Button variant="secondary" onClick={jumpToLatest}
        className="absolute bottom-2 left-1/2 -translate-x-1/2 gap-2 rounded-control text-xs shadow-overlay">
        <ArrowDownIcon size={16} />Jump to latest
      </Button>
    </div>}
    <p role="status" className="sr-only">
      {active ? review ? 'The agent has a plan to review.' : approval ? 'Approval required.' : question ? 'The agent has a question.' : 'Agent is responding.'
        : latest?.status === 'completed' ? 'Response complete.'
        : latest?.status === 'stopped' ? 'Response stopped.' : latest?.error}
    </p>
    {/* Seen on the call it was for, so it is only said here. */}
    {decision && !asked && <p role="status" className="sr-only">{decision}</p>}
    <SessionComposer history={prompts} modelOpener={chooseAgent}
      usage={session.usage && <UsageCircle usage={session.usage} limits={limits} now={now}
        onBreakdown={session.usage.parts && !elsewhere && (phone || !summaryOpen || !usageOpen) ? () => { setBreakdownOpen(true); setUsageOpen(true); openSummary(); } : undefined} />}
      review={review && active ? { id: review.id, description: review.description, disabled: actions.isPending || steering.isPending || stopping,
        plan: <PlanReview key={review.id} plan={review.details ?? ''} provider={active.provider ?? session.provider} />,
        onStart: () => actions.mutate({ type: 'answer', args: { sessionId: session.id, turnId: active.id, approvalId: review.id, approve: true } },
          { onSuccess: () => setDecision('Plan started') }) } : undefined}
      request={approval && !review && active ? <PendingApproval key={approval.id} approval={approval} disabled={actions.isPending || stopping}
        provider={active.provider ?? session.provider} stop={stopButton} kept={kept}
        onAnswer={(approve, acceptEdits) => {
          answering.current = true;
          actions.mutate({ type: 'answer', args: {
            sessionId: session.id, turnId: active.id, approvalId: approval.id, approve, ...(acceptEdits && { acceptEdits }),
          } }, { onSuccess: () => setDecision(approve ? 'Request approved' : 'Request denied') });
        }} />
        : question && active ? <PendingQuestion key={question.id} request={question} disabled={actions.isPending || stopping}
          provider={active.provider ?? session.provider} stop={stopButton} kept={kept}
          onAnswer={(answers) => {
            answering.current = true;
            actions.mutate({ type: 'question', args: { sessionId: session.id, turnId: active.id, questionId: question.id, answers } });
          }} /> : undefined}
      facts={facts} lead={phone && active ? <LiveStrip turn={active} onOpen={openSummary} /> : undefined} readOnly={Boolean(movedTo)}
      focusOnMount={Boolean(session.forkableTurnIds?.length && !session.historyOnly)} attachments={{
        items: attachments ?? [], onChange: (change) => setAttachments(session.id, change),
        ...(!isExternalAgent(session.provider) && { refusedBy: providerName }),
      }} slash={{
        projectId: elsewhere ? undefined : session.projectId, agent: providerUnavailable || elsewhere ? undefined : session.provider, agentCommands: session.commands,
        toolThread: elsewhere ? undefined : session.id,
        deletableSessionId: active ? undefined : session.id,
        canChooseModel,
        models: { groups, value: modelValue, settings: session.modelSettings, onChoose: chooseModel },
      }}
      access={accessChoice}
      plan={planSwitch && { ...planSwitch, disabled: busy || (canPlan && configuringModel) }}
      ask={askSwitch && { ...askSwitch, disabled: busy }}
      draft={draft} onDraft={(value) => write(session.id, value)} onSend={send} inputRef={composerInput} files={removed || elsewhere && elsewhere.state !== 'connected' ? undefined : { kind: 'thread', sessionId: session.id }}
      limit={agentLimits.prompt} disabled={composerDisabled} followUp={review ? 'revise' : queueing ? 'queue' : canSteer ? 'steer' : undefined}
      sending={steering.isPending}
      placeholder={review ? 'Ask for changes' : active ? canSteer || queueing ? 'Add to this while it works' : 'Write the next message' : askSwitch?.active ? 'Ask about the code' : planSwitch?.active ? 'Describe what to plan or revise' : session.turns.length ? 'Reply' : 'Describe a task'}
      where={<>
        {isMock && <Select label="Scenario" variant="chip" value={scenario} items={scenarios} disabled={busy}
          icon={<SlidersIcon size={16} />} side="top" onValueChange={(value) => setScenario(mockScenario.parse(value))} />}
        {(session.projectId || elsewhere) && !removed && <WhereControl scope={gone ? undefined : { kind: 'thread', sessionId: session.id }} stamp={`${active?.id ?? ''}:${busy}`}
          worktree={session.worktree} machine={elsewhere?.name} view={where} onView={setWhere}
          places={{ label: 'Runs in', items: [
            elsewhere ? { value: 'here', label: elsewhere.name, detail: 'A thread stays on the machine it started on.', icon: <LaptopIcon size={16} />, disabled: true }
              : session.worktree ? { value: 'here', label: 'Worktree', detail: 'A copy on its own branch. A thread stays where it started.', icon: <WorktreeIcon size={16} />, disabled: true }
                : { value: 'here', label: 'Local', detail: 'Edits your files. A thread stays where it started.', icon: <LaptopIcon size={16} />, disabled: true },
            ...moves.map(({ machineId, name }) => ({ value: `move:${machineId ?? ''}`, label: `Continue on ${name}`, icon: <MoveIcon size={16} />,
              disabled: Boolean(active), ...(active && { detail: 'Once this reply is done' }) })),
          ], onChoose: (value) => {
            const machineId = value.slice(5);
            setWhere(undefined);
            setMoveRequest({ sessionId: session.id, ...(machineId && { machineId }) });
          } }} />}
      </>}
      options={!isMock || groups.length > 1 ? <ModelPicker value={modelValue} machineId={elsewhere?.id} disabled={busy || pickerLocked}
        agents={groups} settings={session.modelSettings} scope={{ kind: 'thread', sessionId: session.id }}
        switchNotice={session.turns.length ? 'Switching agent starts a fresh session.' : undefined}
        onConfigureChange={setConfiguringModel} onValueChange={chooseModel} /> : undefined}
      stop={active && stopButton} />
    </div>
    {undoing && undoable.has(undoing) && <UndoDialog key={undoing} session={session} turnId={undoing} onClose={() => setUndoing(undefined)} onUndone={() => {
      setUndoing(undefined);
      // The button it was opened from is gone.
      log.current?.focus();
    }} />}
  </>;
}
