import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { agentLimits, agentProviderNames, isExternalAgent, isNativeAgent, mockScenario, replyParts } from '@yokai/workbench-contract';
import type { AccessLevel, AgentModelSettings, AgentSessionView, MockScenario, NativeModels, AgentAttachment } from '@yokai/workbench-contract';
import { ArrowDownIcon, Button, CircleXIcon, Select, SlidersIcon, Tooltip } from '@yokai/ui';
import { paths } from '../../../config/constants';
import { useHint, useShortcut } from '../../shortcuts';
import { YokaiMark } from '../../../app/yokai-mark';
import { useAgentAction, useForkAgentSession } from '../data/agent-mutations';
import { promptHistory } from '../data/prompt-history';
import { findModelChoice, modelChoiceValue, useModelChoices } from '../data/model-choices';
import { useSessionPreview } from '../preview-state';
import { usePreferences } from '../../../app/preferences';
import { ProposedPlan } from './plan-mode';
import { catalogAsks } from './access-select';
import { ModelPicker } from './model-picker';
import { ModelCatalogFeedback } from './model-catalog-feedback';
import { ComposerBranch } from './git/composer-branch';
import { SessionComposer } from './session-composer';
import { AgentReply, UserMessage } from './conversation-bubbles';
import { ReplyContext } from './markdown/context';
import { MarkdownReply } from './markdown/markdown-reply';
import { TurnList } from './turn-list';
import { PromptActions, ReplyActions } from './message-actions';
import { PendingApproval } from './approval-card';
import { AttachmentList } from './attachment-list';
import { PendingQuestion, QuestionRecord } from './question-card';
import { ChangedFiles } from './changed-files';
import { TurnImages } from './turn-images';
import { TurnVisual } from './turn-visuals';
import { LiveStatus, TurnReaction } from './live-status';
import { AgentWorkLink } from './agent-work';
import { PlanDock } from './plan-dock';
import { TurnActivity } from './turn-activity';
import { useFollowEnd } from './use-follow-end';
import { useThreadFind } from './thread-find';

const scenarios = [
  { value: 'reply', label: 'Reply' },
  { value: 'activity', label: 'Tool activity' },
  { value: 'approval', label: 'Request approval' },
  { value: 'failure', label: 'Simulate failure' },
];

export function AgentConversation({ session, grokAvailable, codexAvailable, claudeAvailable, cursorAvailable, nativeModels, openFile, viewChanges, openPath, openSubagents, runCommand }: {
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
  /** Shows the Subagents tab. */
  openSubagents(): void;
  /** Absent where there is no terminal. */
  runCommand?(command: string): Promise<void>;
}) {
  const draft = useSessionPreview((state) => state.drafts[session.id] ?? '');
  const attachments = useSessionPreview((state) => state.attachments[session.id]);
  const setAttachments = useSessionPreview((state) => state.setAttachments);
  const write = useSessionPreview((state) => state.setDraft);
  const planning = useSessionPreview((state) => state.planning[session.id]);
  const setPlanning = useSessionPreview((state) => state.setPlanning);
  const [configuringModel, setConfiguringModel] = useState(false);
  const [connectionView, setConnectionView] = useState<'options' | 'transcript' | 'returning'>('options');
  const [scenario, setScenario] = useState<MockScenario>('reply');
  const actions = useAgentAction();
  const steering = useAgentAction();
  const fork = useForkAgentSession();
  const navigate = useNavigate();
  const forkable = new Set(session.forkableTurnIds);
  const { isIdle, mutate } = actions;
  const log = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLDivElement>(null);
  const { away, follow, onScroll, onClickCapture } = useFollowEnd(log, session.id);
  const prompts = useMemo(() => promptHistory(session.turns), [session.turns]);
  const find = useThreadFind(session.turns, log, follow);
  // Every reply reads this, so it stays one object while the callbacks behind it change.
  const actionsForReplies = useRef({ openPath, runCommand });
  useLayoutEffect(() => { actionsForReplies.current = { openPath, runCommand }; });
  const canRun = Boolean(runCommand);
  const reply = useMemo(() => ({
    sessionId: session.id,
    openFile: (path: string, line?: number) => actionsForReplies.current.openPath(path, line),
    ...(canRun && { run: (command: string) => actionsForReplies.current.runCommand!(command) }),
  }), [session.id, canRun]);
  const [history] = useState(() => new Map(session.turns.map((turn) => [turn.id, turn.steers?.length ?? 0])));
  const latest = session.turns.at(-1);
  const active = latest?.status === 'running' ? latest : undefined;
  const approval = active?.approval?.status === 'pending' ? active.approval : undefined;
  const [decision, setDecision] = useState<string>();
  useEffect(() => {
    if (!decision) return;
    const timeout = window.setTimeout(() => setDecision(undefined), 1600);
    return () => window.clearTimeout(timeout);
  }, [decision]);
  const question = active?.questions?.find(({ status }) => status === 'pending');
  const plan = !approval && !question && active?.plan?.length ? active.plan : undefined;
  const canReconnect = Boolean(session.historyOnly && session.canResume);
  const connectionError = actions.variables?.type === 'resume' ? actions.error : null;
  const isMock = session.provider === 'mock';
  const providerName = agentProviderNames[session.provider];
  const available = { grok: grokAvailable, codex: codexAvailable, claude: claudeAvailable, cursor: cursorAvailable };
  const providerUnavailable = isExternalAgent(session.provider) && !available[session.provider];
  const canUseTranscript = session.historyOnly && isExternalAgent(session.provider) && session.turns.length > 0;
  // With no saved session to reconnect to, the transcript is the only way on, so there is nothing to ask.
  const noSavedSession = Boolean(canUseTranscript && !session.canResume && !providerUnavailable);
  const usingTranscript = noSavedSession || Boolean(canUseTranscript && connectionView === 'transcript');
  const showConnectionOptions = session.historyOnly && !usingTranscript &&
    (providerUnavailable || (!actions.isPending && (!canReconnect || connectionError)));
  const busy = Boolean(active) || actions.isPending || fork.isPending;
  // While continuing from the transcript, any external agent can be the one that picks it up.
  const pickingContinuation = Boolean(canUseTranscript && (usingTranscript || providerUnavailable));
  const pickerLocked = Boolean(session.historyOnly && !pickingContinuation);
  const { groups: allGroups, catalogs, agentCatalogs } = useModelChoices({ grokAvailable, codexAvailable, claudeAvailable, cursorAvailable, nativeModels, projectId: session.projectId,
    enabled: !pickerLocked, session: pickingContinuation ? { ...session, newAgentSession: true, models: undefined } : session });
  const groups = pickingContinuation ? allGroups.filter(({ provider }) => isExternalAgent(provider)) : allGroups;
  const modelValue = modelChoiceValue(session.provider, isNativeAgent(session.provider) ? undefined : session.models?.current ?? session.model?.id);
  const external = isExternalAgent(session.provider) && !providerUnavailable ? session.provider : undefined;
  const catalog = external && session.newAgentSession ? agentCatalogs[external] : undefined;
  useEffect(() => {
    if (canReconnect && !providerUnavailable && isIdle) mutate({ type: 'resume', args: { sessionId: session.id } });
  }, [canReconnect, providerUnavailable, isIdle, mutate, session.id]);

  const stop = active && !actions.isPending
    ? () => actions.mutate({ type: 'stop', args: { sessionId: session.id, turnId: active.id } }) : undefined;
  useShortcut('composer.stop', stop);
  const stopHint = useHint('composer.stop');

  function jumpToLatest() {
    follow(true);
    log.current?.focus();
  }

  const canSteer = Boolean(active?.canSteer && !approval && !question && (active.steers?.length ?? 0) < agentLimits.steers);
  const { followUp } = usePreferences();
  // Queueing works for every agent and at any point of a turn. Steering needs one that takes instructions.
  const queueing = Boolean(active) && followUp === 'queue';
  const composerDisabled = fork.isPending || steering.isPending || actions.isPending || providerUnavailable ||
    Boolean(active && ((!canSteer && !queueing) || attachments?.length)) || Boolean(session.historyOnly && !usingTranscript);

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
  function sendPrompt(prompt: string, files?: AgentAttachment[], plan = planMode) {
    follow(true);
    actions.mutate({ type: 'send', args: {
      sessionId: session.id, prompt, scenario, ...(plan && { planMode: true }), ...(usingTranscript && { fromTranscript: true }),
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
      if (selection.provider !== session.provider) setPlanning(session.id, undefined);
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

  return <>
    <div className="relative flex min-h-0 flex-1 flex-col">
    {find.bar}
    <div ref={log} className="motion-change conversation-scroll flex flex-1 flex-col"
      role="log" aria-label="Agent conversation" aria-live="off" tabIndex={0}
      onScroll={onScroll} onClickCapture={onClickCapture}>
      <div className="conversation-column flex min-h-40 shrink-0 grow flex-col gap-5 pt-3 pb-6">
        {session.turns.length === 0 && <div className="m-auto max-w-sm text-center">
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
          const firstActivity = parts.find((part) => part.kind === 'activity');
          const forkTarget = fork.variables?.turnId === turn.id;
          const canFork = isExternalAgent(session.provider) && available[session.provider] && !session.historyOnly && !active &&
            !configuringModel && !actions.isPending && turn.status === 'completed' && forkable.has(turn.id);
          return <article key={turn.id} className="flex min-w-0 flex-col gap-3" aria-label="Conversation turn" data-turn={turn.id}>
            {turn.attachments && <AttachmentList items={turn.attachments} className="max-w-[80%] justify-end self-end" />}
            {turn.prompt && <UserMessage find="prompt" fresh={!history.has(turn.id)}
              actions={<PromptActions prompt={turn.prompt} sentAt={turn.startedAt} onEdit={() => editPrompt(turn.prompt)} />}>
              {turn.prompt}
            </UserMessage>}
            {turn.steers?.map((text, index) => <UserMessage key={index} find={`steer-${index}`} steered fresh={index >= (history.get(turn.id) ?? 0)}>{text}</UserMessage>)}
            {hasReply && <AgentReply provider={turn.provider ?? session.provider} model={turn.model?.name} reaction={turn === latest && <TurnReaction status={turn.status} />}>
              {turn.questions?.map((request) => request.status !== 'pending' &&
                <QuestionRecord key={request.id} request={{ ...request, status: request.status }} />)}
              {turn.notices?.map((notice, index) => <div key={index} role="status" className="flex items-start gap-2 rounded-field bg-danger-soft p-3">
                <CircleXIcon aria-hidden="true" size={12} className="mt-0.75 shrink-0 text-danger" />
                <div className="min-w-0">
                  <p className="text-ui font-semibold text-danger">{typeof notice === 'string' ? 'Request denied: too large to show' : notice.title}</p>
                  <p className="text-xs leading-5 wrap-anywhere">{typeof notice === 'string' ? notice : notice.text}</p>
                </div>
              </div>)}
              {parts.map((part) => {
                if (part.kind === 'visual') return <TurnVisual key={part.visual.id} sessionId={session.id} turnId={turn.id} visual={part.visual} onPrompt={editPrompt} />;
                if (part.kind === 'text') return <div key={part.key} className="contents" data-find={part.key}>
                  <MarkdownReply text={part.text} streaming={turn.status === 'running'} />
                </div>;
                return <TurnActivity key={part.key} sessionId={session.id} primary={part === firstActivity}
                  turn={{ ...turn, toolCalls: part.calls, thoughts: part.thoughts }}
                  openFile={(toolCallId, path, diffLine) => openFile(turn.id, toolCallId, path, diffLine)} />;
              })}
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
              {turn.status === 'running' && <LiveStatus turn={turn} />}
              {turn.responseTruncated && <p className="text-xs text-muted">The response exceeded the transcript display limit.</p>}
              {turn.status === 'stopped' && <p className="text-xs text-muted">Response stopped.</p>}
              {turn.status === 'interrupted' && <p className="text-xs text-muted">Response interrupted when Yokai closed.</p>}
              {turn.error && <div role="alert" className="flex items-start gap-2 rounded-field bg-danger-soft p-3">
                <CircleXIcon aria-hidden="true" size={12} className="mt-0.75 shrink-0 text-danger" />
                <div className="min-w-0">
                  <p className="text-ui font-semibold text-danger">The turn failed</p>
                  <p className="text-xs leading-5 wrap-anywhere">{turn.error}</p>
                </div>
              </div>}
              {/* Arrives once the text above has finished appearing. */}
              {turn.status !== 'running' && <div className="after-reply grid min-w-0 gap-2.5">
                <ChangedFiles turn={turn} onViewChanges={() => viewChanges(turn.id)} />
                <ReplyActions response={turn.response}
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
                    sendPrompt(turn.prompt);
                  } : undefined} />
                {forkTarget && fork.error && <p role="alert" className="text-xs text-danger">Couldn’t fork this reply. {fork.error.message}</p>}
              </div>}
            </AgentReply>}
          </article>;
        }}</TurnList></ReplyContext>
        {actions.error && !connectionError && <p role="alert" className="text-ui">{actions.error.message}</p>}
      </div>
    </div>
    </div>
    {away && <div className="relative h-0 shrink-0">
      <Button variant="secondary" onClick={jumpToLatest}
        className="reveal-detail absolute bottom-2 left-1/2 -translate-x-1/2 gap-1.5 rounded-control text-xs shadow-overlay">
        <ArrowDownIcon size={13} />Jump to latest
      </Button>
    </div>}
    <p role="status" className="sr-only">
      {active ? approval ? 'Approval required.' : question ? 'The agent has a question.' : 'Agent is responding.'
        : latest?.status === 'completed' ? 'Response complete.'
        : latest?.status === 'stopped' ? 'Response stopped.' : latest?.error}
    </p>
    {showConnectionOptions && <div className="rule-t conversation-column flex shrink-0 flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0 text-xs text-muted">
        {isNativeAgent(session.provider) && <p>To continue, enable this thread’s provider and configure its model in Settings → Local models.</p>}
        {providerUnavailable && <p>{providerName} is unavailable. Check Settings → Providers.</p>}
        {connectionError && !providerUnavailable && <p role="alert" className="wrap-anywhere">Couldn’t reconnect. {connectionError.message}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canReconnect && connectionError && !providerUnavailable && <Button variant="secondary"
          onClick={() => {
            composerInput.current?.focus();
            mutate({ type: 'resume', args: { sessionId: session.id } });
          }}>
          Retry connection
        </Button>}
        {canUseTranscript && !providerUnavailable && (!canReconnect || connectionError) && <Button variant="primary"
          autoFocus={connectionView === 'returning'}
          onClick={() => {
            setConnectionView('transcript');
            composerInput.current?.focus();
          }}>
          Continue from transcript
        </Button>}
        <Link to={paths.home} search={{ session: 'new', project: session.projectId, agent: session.provider }} className="action-link">Start a new thread</Link>
      </div>
    </div>}
    {session.work?.length ? <AgentWorkLink work={session.work} onOpen={openSubagents} /> : null}
    {decision && !approval && !question && <p role="status" className="conversation-column motion-change pb-2 text-xs text-muted">{decision}</p>}
    {(approval || question || plan) && <div className="conversation-column flex min-h-0 flex-col pb-2 pt-1.5">
      {approval && active ? <PendingApproval key={approval.id} approval={approval} disabled={actions.isPending}
        provider={active.provider ?? session.provider}
        onAnswer={(approve, acceptEdits) => {
          log.current?.focus();
          actions.mutate({ type: 'answer', args: {
            sessionId: session.id, turnId: active.id, approvalId: approval.id, approve, ...(acceptEdits && { acceptEdits }),
          } }, { onSuccess: () => setDecision(approve ? 'Request approved' : 'Request denied') });
        }} />
        : question && active ? <PendingQuestion key={question.id} request={question} disabled={actions.isPending}
          provider={active.provider ?? session.provider}
          onAnswer={(answers) => {
            log.current?.focus();
            actions.mutate({ type: 'question', args: { sessionId: session.id, turnId: active.id, questionId: question.id, answers } });
          }} />
        : plan && <PlanDock key={active?.id} plan={plan} />}
    </div>}
    <SessionComposer history={prompts} focusOnMount={Boolean(session.forkableTurnIds?.length && !session.historyOnly)} attachments={{
        items: attachments ?? [], onChange: (change) => setAttachments(session.id, change),
        ...(!isExternalAgent(session.provider) && { refusedBy: providerName }),
      }} slash={{
        projectId: session.projectId, agent: providerUnavailable ? undefined : session.provider, agentCommands: session.commands,
        deletableSessionId: active ? undefined : session.id,
        canChooseModel: !busy && !pickerLocked && (!isMock || groups.length > 1),
        models: { groups, value: modelValue, settings: session.modelSettings, onChoose: chooseModel },
      }}
      access={accessChoice}
      plan={planSwitch && { ...planSwitch, disabled: busy || (canPlan && configuringModel) }}
      ask={askSwitch && { ...askSwitch, disabled: busy }}
      draft={draft} onDraft={(value) => write(session.id, value)} onSend={send} inputRef={composerInput} files={{ kind: 'thread', sessionId: session.id }}
      limit={agentLimits.prompt} disabled={composerDisabled} followUp={queueing ? 'queue' : canSteer ? 'steer' : undefined}
      sending={steering.isPending}
      placeholder={approval ? 'Waiting for your approval above' : question ? 'Waiting for your answer above'
        : queueing ? 'Queue a message for after this response' : canSteer ? 'Guide the current response' : askSwitch?.active ? 'Ask about the code' : planSwitch?.active ? 'Describe what to plan or revise' : !isMock ? `Message ${providerName}` : 'Message the mock agent'}
      feedback={<>
        {steering.error && (steering.variables?.type === 'steer' || steering.variables?.type === 'queue') && <p role="alert" className="px-2 pb-1.5 text-xs text-danger">{steering.error.message}</p>}
        {(canSteer || queueing) && Boolean(attachments?.length) && <p className="px-2 pb-1.5 text-xs text-muted">Remove files to send a message now, or send them after this response.</p>}
        {session.queued && <div className="flex items-center gap-2 px-2 pb-1.5 text-xs">
          <p role="status" className="min-w-0 flex-1 truncate text-muted">Queued{active ? '' : ', not sent'}: {session.queued}</p>
          <Button variant="ghost" onClick={() => {
            editPrompt(session.queued!);
            actions.mutate({ type: 'queue', args: { sessionId: session.id, prompt: null } });
          }}>Edit</Button>
          <Button variant="ghost" onClick={() => actions.mutate({ type: 'queue', args: { sessionId: session.id, prompt: null } })}>Remove</Button>
        </div>}
        <ModelCatalogFeedback catalogs={catalogs} />
        {session.contextLimitReached && !active && <p role="status" className="px-2 pb-1.5 text-xs text-muted">
          Your next message will start a fresh {providerName} session with a shorter version of the saved context.
        </p>}
        {usingTranscript && <div className="flex flex-wrap items-center justify-between gap-1 px-2 pb-1.5 text-xs text-muted">
          <p>Your next message will send recent saved prompts and replies to a fresh {providerName} session.</p>
          {!noSavedSession && <Button variant="ghost" disabled={busy} onClick={() => setConnectionView('returning')}>Connection options</Button>}
        </div>}
        {providerUnavailable && !showConnectionOptions && <p role="status" className="px-2 pb-1.5 text-xs text-muted">
          {providerName} is unavailable. Choose another model or check Settings → Providers.
        </p>}
        {session.newAgentSession && !session.historyOnly && <p role="status" className="px-2 pb-1.5 text-xs text-muted">
          {providerName} will answer the next message in a fresh agent session. Include any earlier context it needs.
        </p>}
      </>}
      context={(isMock || session.projectId) && <>{isMock && <Select label="Scenario" variant="outline" value={scenario} items={scenarios} disabled={busy}
        icon={<SlidersIcon size={14} />} side="top" onValueChange={(value) => setScenario(mockScenario.parse(value))} />}
        {session.projectId && <ComposerBranch scope={{ kind: 'thread', sessionId: session.id }} stamp={`${active?.id ?? ''}:${busy}`} />}</>}
      options={!isMock || groups.length > 1 ? <ModelPicker value={modelValue} disabled={busy || pickerLocked}
        agents={groups} settings={session.modelSettings} scope={{ kind: 'thread', sessionId: session.id }}
        switchNotice={session.turns.length ? 'Switching agent starts a fresh session.' : undefined}
        onConfigureChange={setConfiguringModel} onValueChange={chooseModel} /> : undefined}
      activeControl={active && <Tooltip text="Stop response" shortcut={stopHint.text}><Button type="button" variant="danger" className="size-main! shrink-0 p-0!" disabled={actions.isPending}
        aria-label="Stop response" aria-keyshortcuts={stopHint.aria} onClick={stop} /></Tooltip>} />
  </>;
}
