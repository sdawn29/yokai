import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { agentLimits, agentProviderNames, isExternalAgent, isNativeAgent, mockScenario } from '@yokai/workbench-contract';
import type { AgentModelSettings, AgentSession, MockScenario, NativeModels, AgentAttachment } from '@yokai/workbench-contract';
import { ArrowDownIcon, Button, CircleXIcon, Select, SlidersIcon, StopIcon, Tooltip } from '@yokai/ui';
import { paths } from '../../../config/constants';
import { useHint, useShortcut } from '../../shortcuts';
import { YokaiMark } from '../../../app/yokai-mark';
import { useAgentAction } from '../data/agent-mutations';
import { findModelChoice, modelChoiceValue, useModelChoices } from '../data/model-choices';
import { useSessionPreview } from '../preview-state';
import { ModeSelect } from './mode-select';
import { ModelPicker } from './model-picker';
import { ModelCatalogFeedback } from './model-catalog-feedback';
import { SessionComposer } from './session-composer';
import { AgentReply, UserMessage } from './conversation-bubbles';
import { MarkdownReply } from './markdown-reply';
import { PromptActions, ReplyActions } from './message-actions';
import { PendingApproval } from './approval-card';
import { UsageMeter } from './usage-meter';
import { AttachmentList } from './attachment-list';
import { PendingQuestion, QuestionRecord } from './question-card';
import { ChangedFiles } from './changed-files';
import { LiveStatus } from './live-status';
import { AgentWorkDock } from './agent-work';
import { PlanDock } from './plan-dock';
import { TurnActivity } from './turn-activity';
import { useFollowEnd } from './use-follow-end';

const scenarios = [
  { value: 'reply', label: 'Reply' },
  { value: 'activity', label: 'Tool activity' },
  { value: 'approval', label: 'Request approval' },
  { value: 'failure', label: 'Simulate failure' },
];

export function AgentConversation({ session, cursorAvailable, codexAvailable, claudeAvailable, nativeModels, openFile }: {
  session: AgentSession;
  cursorAvailable: boolean;
  codexAvailable: boolean;
  claudeAvailable: boolean;
  nativeModels?: NativeModels;
  openFile(turnId: string, toolCallId: string, path: string, diffLine?: number): void;
}) {
  const draft = useSessionPreview((state) => state.drafts[session.id] ?? '');
  const attachments = useSessionPreview((state) => state.attachments[session.id]);
  const setAttachments = useSessionPreview((state) => state.setAttachments);
  const write = useSessionPreview((state) => state.setDraft);
  const [configuringModel, setConfiguringModel] = useState(false);
  const [connectionView, setConnectionView] = useState<'options' | 'transcript' | 'returning'>('options');
  const [scenario, setScenario] = useState<MockScenario>('reply');
  const actions = useAgentAction();
  const steering = useAgentAction();
  const { isIdle, mutate } = actions;
  const log = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const { away, follow, onScroll, onClickCapture } = useFollowEnd(log);
  const latest = session.turns.at(-1);
  const active = latest?.status === 'running' ? latest : undefined;
  const approval = active?.approval?.status === 'pending' ? active.approval : undefined;
  const question = active?.questions?.find(({ status }) => status === 'pending');
  const plan = !approval && !question && active?.plan?.length ? active.plan : undefined;
  const canReconnect = Boolean(session.historyOnly && session.canResume);
  const connectionError = actions.variables?.type === 'resume' ? actions.error : null;
  const isMock = session.provider === 'mock';
  const providerName = agentProviderNames[session.provider];
  const available = { cursor: cursorAvailable, codex: codexAvailable, claude: claudeAvailable };
  const providerUnavailable = isExternalAgent(session.provider) && !available[session.provider];
  const canUseTranscript = session.historyOnly && isExternalAgent(session.provider) && session.turns.length > 0;
  const usingTranscript = Boolean(canUseTranscript && connectionView === 'transcript');
  const showConnectionOptions = session.historyOnly && !usingTranscript &&
    (providerUnavailable || (!actions.isPending && (!canReconnect || connectionError)));
  const busy = Boolean(active) || actions.isPending;
  const { groups, catalogs, permissionModes } = useModelChoices({ cursorAvailable, codexAvailable, claudeAvailable, nativeModels, projectId: session.projectId,
    enabled: !session.historyOnly, session });
  const modelValue = modelChoiceValue(session.provider, isNativeAgent(session.provider) ? undefined : session.models?.current ?? session.model?.id);
  const modes = (session.provider === 'claude' || session.provider === 'codex') && !session.historyOnly && !providerUnavailable
    ? session.models?.mode ?? (session.newAgentSession ? permissionModes[session.provider] : undefined) : undefined;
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
  const composerDisabled = steering.isPending || actions.isPending || providerUnavailable ||
    Boolean(active && (!canSteer || attachments?.length)) || Boolean(session.historyOnly && !usingTranscript);

  function sendPrompt(prompt: string, files?: AgentAttachment[]) {
    follow(true);
    actions.mutate({ type: 'send', args: {
      sessionId: session.id, prompt, scenario, ...(usingTranscript && { fromTranscript: true }),
      ...(files?.length && { attachments: files }),
    } });
  }

  function send() {
    if (configuringModel || composerDisabled) return;
    if (!active) {
      steering.reset();
      return sendPrompt(draft.trim(), attachments);
    }
    follow(true);
    steering.mutate({ type: 'steer', args: { sessionId: session.id, turnId: active.id, prompt: draft.trim() } });
  }

  // Keeps whatever is already in the box.
  function editPrompt(prompt: string) {
    write(session.id, draft.trim() ? `${draft}\n\n${prompt}` : prompt);
    composerInput.current?.focus();
  }

  function liveModelId(value: string) {
    const selection = findModelChoice(groups, value);
    if (selection?.provider === session.provider && selection.modelId &&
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
      const mode = selection.provider === session.provider
        ? session.modelSettings?.mode ?? session.models?.mode?.current : undefined;
      const settings = { ...modelSettings, ...(mode && { mode }) };
      actions.mutate({
        type: 'switch', args: { sessionId: session.id, ...selection, ...(Object.keys(settings).length && { modelSettings: settings }) },
      });
    }
  }

  function chooseMode(mode: string) {
    const modelId = session.models?.mode ? session.models.current : undefined;
    if (modelId) {
      actions.mutate({ type: 'model', args: { sessionId: session.id, modelId, modelSettings: { mode } } });
    } else {
      actions.mutate({ type: 'switch', args: {
        sessionId: session.id, provider: session.provider, ...(session.model && { modelId: session.model.id }),
        modelSettings: { ...session.modelSettings, mode },
      } });
    }
  }

  return <>
    <div ref={log} className="conversation-scroll flex flex-1 flex-col"
      role="log" aria-label="Agent conversation" aria-live="off" tabIndex={0}
      onScroll={onScroll} onClickCapture={onClickCapture}>
      <div className="mx-auto flex min-h-40 w-full max-w-2xl shrink-0 grow flex-col gap-5 px-4 pt-3 pb-6 sm:px-5 md:px-8">
        {session.turns.length === 0 && <div className="m-auto max-w-sm text-center">
          <span className="mb-2 flex justify-center"><YokaiMark size={40} /></span>
          <h2 className="ui-section-title">{!isMock ? `Start a ${providerName} conversation` : 'Try the mock agent'}</h2>
          <p className="mt-2 text-ui text-muted">{!isMock
            ? isNativeAgent(session.provider) ? `Yokai sends prompts to your configured ${providerName} model.` : `${providerName} handles prompts using its CLI account and permissions.`
            : 'Send a message to test streaming. Use the Scenario menu to try tool activity, an approval or a failure.'}</p>
        </div>}
        {session.turns.map((turn) => {
          const hasReply = Boolean(turn.status === 'running' || turn.response || turn.responseTruncated || turn.approval || turn.plan?.length || turn.toolCalls?.length || turn.notices?.length || turn.questions?.length || turn.error
            || turn.startedAt !== undefined || turn.elapsedMs !== undefined || turn.status === 'stopped' || turn.status === 'interrupted');
          return <article key={turn.id} className="flex min-w-0 flex-col gap-3" aria-label="Conversation turn">
            {turn.attachments && <AttachmentList items={turn.attachments} className="max-w-[80%] justify-end self-end" />}
            {turn.prompt && <>
              <UserMessage>{turn.prompt}</UserMessage>
              <PromptActions prompt={turn.prompt} onEdit={() => editPrompt(turn.prompt)} />
            </>}
            {turn.steers?.map((text, index) => <UserMessage key={index} steered>{text}</UserMessage>)}
            {hasReply && <AgentReply provider={turn.provider ?? session.provider} model={turn.model?.name}>
              <TurnActivity sessionId={session.id} turn={turn} openFile={(toolCallId, path, diffLine) => openFile(turn.id, toolCallId, path, diffLine)} />
              {turn.questions?.map((request) => request.status !== 'pending' &&
                <QuestionRecord key={request.id} request={{ ...request, status: request.status }} />)}
              {turn.notices?.map((notice, index) => <div key={index} role="status" className="flex items-start gap-2 rounded-field bg-danger-soft p-3">
                <CircleXIcon aria-hidden="true" size={12} className="mt-0.75 shrink-0 text-danger" />
                <div className="min-w-0">
                  <p className="text-ui font-semibold text-danger">{typeof notice === 'string' ? 'Request denied: too large to show' : notice.title}</p>
                  <p className="text-xs leading-5 wrap-anywhere">{typeof notice === 'string' ? notice : notice.text}</p>
                </div>
              </div>)}
              {(turn.response || turn.status === 'running') && <MarkdownReply text={turn.response} streaming={turn.status === 'running'} />}
              {turn.status === 'running' && <LiveStatus turn={turn} />}
              {turn.responseTruncated && <p className="text-xs text-muted">The response exceeded the transcript display limit.</p>}
              {turn.status === 'stopped' && <p className="text-xs text-muted">Response stopped.</p>}
              {turn.status === 'interrupted' && <p className="text-xs text-muted">Response interrupted when Yokai closed.</p>}
              {turn.error && <p className="text-ui wrap-anywhere text-danger">{turn.error}</p>}
              {/* Arrives once the text above has finished appearing. */}
              {turn.status !== 'running' && <div className="after-reply grid min-w-0 gap-2.5">
                <ChangedFiles calls={turn.toolCalls ?? []}
                  onOpen={(toolCallId, path) => openFile(turn.id, toolCallId, path)} />
                <ReplyActions response={turn.response}
                  // The files are gone once sent, so the message cannot be sent again as it was.
                  onRetry={turn === latest && !turn.steers?.length && !turn.attachments && !composerDisabled && !configuringModel ? () => {
                    // The button leaves with this turn, so focus moves to the conversation.
                    log.current?.focus();
                    sendPrompt(turn.prompt);
                  } : undefined} />
              </div>}
            </AgentReply>}
          </article>;
        })}
        {actions.error && !connectionError && <p role="alert" className="text-ui">{actions.error.message}</p>}
      </div>
    </div>
    {away && <div className="relative h-0 shrink-0">
      <Button variant="secondary" onClick={jumpToLatest}
        className="absolute bottom-2 left-1/2 -translate-x-1/2 gap-1.5 rounded-full text-xs shadow-overlay">
        <ArrowDownIcon size={13} />Jump to latest
      </Button>
    </div>}
    <p role="status" className="sr-only">
      {active ? approval ? 'Approval required.' : question ? 'The agent has a question.' : 'Agent is responding.'
        : latest?.status === 'completed' ? 'Response complete.'
        : latest?.status === 'stopped' ? 'Response stopped.' : latest?.error}
    </p>
    {showConnectionOptions && <div className="rule-t mx-auto flex w-full max-w-2xl shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5 md:px-8">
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
    {session.work?.length ? <AgentWorkDock sessionId={session.id} work={session.work} /> : null}
    {(approval || question || plan) && <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-col px-4 pt-1.5 sm:px-5 md:px-8">
      {approval && active ? <PendingApproval key={approval.id} approval={approval} disabled={actions.isPending}
        provider={agentProviderNames[active.provider ?? session.provider]}
        onAnswer={(approve) => {
          log.current?.focus();
          actions.mutate({ type: 'answer', args: { sessionId: session.id, turnId: active.id, approvalId: approval.id, approve } });
        }} />
        : question && active ? <PendingQuestion key={question.id} request={question} disabled={actions.isPending}
          provider={agentProviderNames[active.provider ?? session.provider]}
          onAnswer={(answers) => {
            log.current?.focus();
            actions.mutate({ type: 'question', args: { sessionId: session.id, turnId: active.id, questionId: question.id, answers } });
          }} />
        : plan && <PlanDock key={active?.id} plan={plan} />}
    </div>}
    <SessionComposer attachments={{
        items: attachments ?? [], onChange: (change) => setAttachments(session.id, change),
        ...(!isExternalAgent(session.provider) && { refusedBy: providerName }),
      }} slash={{
        projectId: session.projectId, agent: providerUnavailable ? undefined : session.provider, agentCommands: session.commands,
        deletableSessionId: active ? undefined : session.id,
        canChooseModel: !busy && !session.historyOnly && (!isMock || groups.length > 1),
      }}
      draft={draft} onDraft={(value) => write(session.id, value)} onSend={send} inputRef={composerInput}
      limit={agentLimits.prompt} disabled={composerDisabled} steering={canSteer ? steering.isPending ? 'pending' : 'ready' : undefined}
      placeholder={approval ? 'Waiting for your approval above…' : question ? 'Waiting for your answer above…'
        : canSteer ? 'Guide the current response…' : !isMock ? `Message ${providerName}…` : 'Message the mock agent…'}
      feedback={<>
        {steering.error && steering.variables?.type === 'steer' && steering.variables.args.prompt === draft.trim() && <p role="alert" className="px-2 pb-1.5 text-xs text-danger">{steering.error.message}</p>}
        {canSteer && Boolean(attachments?.length) && <p className="px-2 pb-1.5 text-xs text-muted">Remove files to steer or send them after this response.</p>}
        <ModelCatalogFeedback catalogs={catalogs} />
        {session.contextLimitReached && !active && <p role="status" className="px-2 pb-1.5 text-xs text-muted">
          Your next message will start a fresh {providerName} session with a shorter version of the saved context.
        </p>}
        {usingTranscript && <div className="flex flex-wrap items-center justify-between gap-1 px-2 pb-1.5 text-xs text-muted">
          <p>Your next message will send recent saved prompts and replies to a fresh {providerName} session.</p>
          <Button variant="ghost" disabled={busy} onClick={() => setConnectionView('returning')}>Connection options</Button>
        </div>}
        {providerUnavailable && !showConnectionOptions && <p role="status" className="px-2 pb-1.5 text-xs text-muted">
          {providerName} is unavailable. Choose another model or check Settings → Providers.
        </p>}
        {session.newAgentSession && <p role="status" className="px-2 pb-1.5 text-xs text-muted">
          {providerName} will answer the next message in a fresh agent session. Include any earlier context it needs.
        </p>}
      </>}
      context={isMock && <Select label="Scenario" variant="outline" value={scenario} items={scenarios} disabled={busy}
        icon={<SlidersIcon size={14} />} side="top" onValueChange={(value) => setScenario(mockScenario.parse(value))} />}
      mode={<>
        {session.usage && <UsageMeter usage={session.usage} provider={providerName} />}
        {modes && <ModeSelect mode={modes} value={session.modelSettings?.mode ?? modes.current} disabled={busy} onChange={chooseMode} />}
      </>}
      options={!usingTranscript && (!isMock || groups.length > 1) ? <ModelPicker value={modelValue} disabled={busy || session.historyOnly}
        agents={groups} settings={session.modelSettings} scope={{ kind: 'thread', sessionId: session.id }}
        switchNotice={session.turns.length ? 'Switching agent starts a fresh session.' : undefined}
        onConfigureChange={setConfiguringModel} onValueChange={chooseModel} /> : undefined}
      activeControl={active && <Tooltip text="Stop response" shortcut={stopHint.text}><Button type="button" variant="danger" className="size-main! shrink-0 p-0!" disabled={actions.isPending}
        aria-label="Stop response" aria-keyshortcuts={stopHint.aria} onClick={stop}>
        <StopIcon size={15} />
      </Button></Tooltip>} />
  </>;
}
