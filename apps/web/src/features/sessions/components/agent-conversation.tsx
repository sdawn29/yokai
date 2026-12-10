import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { agentLimits, agentProviderNames, isNativeAgent, mockScenario } from '@yokai/workbench-contract';
import type { AgentSession, MockScenario, NativeModels } from '@yokai/workbench-contract';
import { Button, GhostIcon, Select, SlidersIcon, StopIcon } from '@yokai/ui';
import { paths } from '../../../config/constants';
import { useAgentAction } from '../data/agent-mutations';
import { findModelChoice, modelChoiceValue, useModelChoices } from '../data/model-choices';
import { useSessionPreview } from '../preview-state';
import { ModelPicker } from './model-picker';
import { ModelCatalogFeedback } from './model-catalog-feedback';
import { SessionComposer } from './session-composer';

const approvalLabels = {
  approved: 'Allowed',
  denied: 'Denied',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

const scenarios = [
  { value: 'reply', label: 'Reply' },
  { value: 'approval', label: 'Request approval' },
  { value: 'failure', label: 'Simulate failure' },
];

export function AgentConversation({ session, cursorAvailable, codexAvailable, claudeAvailable, nativeModels }: {
  session: AgentSession;
  cursorAvailable: boolean;
  codexAvailable: boolean;
  claudeAvailable: boolean;
  nativeModels?: NativeModels;
}) {
  const draft = useSessionPreview((state) => state.drafts[session.id] ?? '');
  const write = useSessionPreview((state) => state.setDraft);
  const [scenario, setScenario] = useState<MockScenario>('reply');
  const actions = useAgentAction();
  const { isIdle, mutate } = actions;
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const latest = session.turns.at(-1);
  const active = latest?.status === 'running' ? latest : undefined;
  const full = session.turns.length >= agentLimits.turns;
  const canReconnect = Boolean(session.historyOnly && session.canResume && !full);
  const connectionError = actions.variables?.type === 'resume' ? actions.error : null;
  const isMock = session.provider === 'mock';
  const providerName = agentProviderNames[session.provider];
  const busy = Boolean(active) || actions.isPending;
  const { groups, catalogs } = useModelChoices({ cursorAvailable, codexAvailable, claudeAvailable, nativeModels, projectId: session.projectId,
    enabled: !session.historyOnly && !full, session });
  const modelValue = modelChoiceValue(session.provider, isNativeAgent(session.provider) ? undefined : session.models?.current ?? session.model?.id);
  const mixedAgents = session.turns.some((turn) => turn.provider && turn.provider !== session.provider);

  useEffect(() => {
    if (canReconnect && isIdle) mutate({ type: 'resume', args: { sessionId: session.id } });
  }, [canReconnect, isIdle, mutate, session.id]);

  useLayoutEffect(() => {
    const element = log.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [session.turns, actions.error]);

  function send() {
    following.current = true;
    actions.mutate({ type: 'send', args: { sessionId: session.id, prompt: draft.trim(), scenario } });
  }

  function chooseModel(value: string) {
    if (value === modelValue) return;
    const selection = findModelChoice(groups, value);
    if (!selection) return;
    const { provider, modelId } = selection;
    if (provider === session.provider && modelId && session.models?.options.some(({ id }) => id === modelId)) {
      actions.mutate({ type: 'model', args: { sessionId: session.id, modelId } });
    } else {
      actions.mutate({ type: 'switch', args: { sessionId: session.id, ...selection } });
    }
  }

  return <>
    <div ref={log} className="conversation-scroll flex flex-1 flex-col focus-visible:-outline-offset-2"
      role="log" aria-label="Agent conversation" aria-live="off" tabIndex={0}
      onScroll={({ currentTarget: element }) => {
        following.current = element.scrollHeight - element.clientHeight - element.scrollTop < 64;
      }}>
      <div className="mx-auto flex min-h-40 w-full max-w-2xl flex-1 flex-col gap-3 px-4 py-3 sm:px-5 md:px-8">
        {session.turns.length === 0 && <div className="m-auto max-w-sm text-center">
          <span className="ui-inset mx-auto mb-2 grid size-8 place-items-center text-muted"><GhostIcon size={17} /></span>
          <h2 className="ui-section-title">{!isMock ? `Start a ${providerName} conversation` : 'Try the mock agent'}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{external
            ? isNativeAgent(session.provider) ? `Yokai sends prompts to your configured ${providerName} model.` : `${providerName} handles prompts using its CLI account and permissions.`
            : 'Send a message to test streaming. Use the Scenario menu to try an approval or a failure.'}</p>
        </div>}
        {session.turns.map((turn) => {
          const approval = turn.approval;
          return <article key={turn.id} className="flex min-w-0 flex-col gap-2" aria-label="Conversation turn">
            <p className="conversation-message">{turn.prompt}</p>
            {mixedAgents && <p className="text-xs font-medium text-muted">{agentProviderNames[turn.provider ?? session.provider]}</p>}
            {turn.response && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{turn.response}</p>}
            {turn.responseTruncated && <p className="text-xs text-muted">The response exceeded the transcript display limit.</p>}
            {approval?.status === 'pending' && <section aria-label="Approval required" className="ui-surface grid gap-1.5 p-3">
              <h3 className="text-sm font-semibold">Approval required</h3>
              <p className="text-sm text-muted">{approval.description}</p>
              {approval.details && <pre tabIndex={0} aria-label="Operation details"
                className="ui-inset max-h-48 overflow-auto whitespace-pre-wrap break-words p-3 text-xs">{approval.details}</pre>}
              <div className="mt-1 flex gap-2">
                <Button variant="secondary" disabled={actions.isPending} onClick={() => actions.mutate({
                  type: 'answer', args: { sessionId: session.id, turnId: turn.id, approvalId: approval.id, approve: false },
                })}>Deny</Button>
                <Button variant="primary" disabled={actions.isPending} onClick={() => actions.mutate({
                  type: 'answer', args: { sessionId: session.id, turnId: turn.id, approvalId: approval.id, approve: true },
                })}>Allow once</Button>
              </div>
            </section>}
            {approval && approval.status !== 'pending' && <p className="text-xs text-muted">Approval · {approvalLabels[approval.status]}</p>}
            {turn.status === 'stopped' && <p className="text-xs text-muted">Response stopped.</p>}
            {turn.status === 'interrupted' && <p className="text-xs text-muted">Response interrupted when Yokai closed.</p>}
            {turn.error && <p className="border-l border-focus pl-3 text-sm">{turn.error}</p>}
          </article>;
        })}
        {actions.error && !connectionError && <p role="alert" className="text-sm">{actions.error.message}</p>}
      </div>
    </div>
    <p role="status" className="sr-only">
      {active ? active.approval?.status === 'pending' ? 'Approval required.' : 'Agent is responding.'
        : latest?.status === 'completed' ? 'Response complete.'
        : latest?.status === 'stopped' ? 'Response stopped.' : latest?.error}
    </p>
    {session.historyOnly ? <div className="rule-t mx-auto flex w-full max-w-2xl shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5 md:px-8">
      <div className="min-w-0 text-xs text-muted">
        <p>Saved {providerName} transcript</p>
        {session.model && <p className="mt-0.5 wrap-anywhere">Last model · {session.model.name}</p>}
        {connectionError ? <p role="alert" className="mt-1 wrap-anywhere">Couldn’t reconnect. {connectionError.message}</p>
          : canReconnect && <p role="status" className="mt-1">Connecting to {providerName}…</p>}
      </div>
      {canReconnect && connectionError && <Button variant="secondary"
        onClick={() => mutate({ type: 'resume', args: { sessionId: session.id }, focusComposer: true })}>
        Retry connection
      </Button>}
      <Link to={paths.home} search={{ session: 'new', project: session.projectId, agent: session.provider }} className="action-link">Start a new thread</Link>
    </div> : <SessionComposer draft={draft} onDraft={(value) => write(session.id, value)} onSend={send}
      limit={agentLimits.prompt} projectId={session.projectId} disabled={busy || full}
      focusOnMount={actions.variables?.type === 'resume' && actions.variables.focusComposer}
      placeholder={full ? 'Start a new thread to continue' : !isMock ? `Message ${providerName}…` : 'Message the mock agent…'}
      feedback={<>
        <ModelCatalogFeedback catalogs={catalogs} />
        {session.newAgentSession && <p role="status" className="px-2 pb-1.5 text-xs text-muted">
          {providerName} will answer the next message in a fresh agent session. Include any earlier context it needs.
        </p>}
      </>}
      context={isMock && <Select label="Scenario" value={scenario} items={scenarios} disabled={busy || full}
        icon={<SlidersIcon size={14} />} side="top" onValueChange={(value) => setScenario(mockScenario.parse(value))} />}
      options={!isMock || groups.length > 1 ? <ModelPicker value={modelValue} disabled={busy || full}
        agents={groups} onValueChange={chooseModel} /> : undefined}
      activeControl={active && <>
        <span aria-hidden="true" className="hidden text-xs whitespace-nowrap text-muted @sm:inline">
          {active.approval?.status === 'pending' ? 'Awaiting approval' : 'Responding'}
        </span>
        <Button type="button" variant="contrast" disabled={actions.isPending} aria-label="Stop response"
          className="focus-visible:-outline-offset-2"
          onClick={() => actions.mutate({ type: 'stop', args: { sessionId: session.id, turnId: active.id } })}>
          <StopIcon size={15} />
        </Button>
      </>} />}
  </>;
}
