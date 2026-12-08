import { useLayoutEffect, useRef, useState } from 'react';
import { agentLimits, mockScenario } from '@yokai/workbench-contract';
import type { AgentSession, MockScenario } from '@yokai/workbench-contract';
import { Button, GhostIcon } from '@yokai/ui';
import { useAgentAction } from '../data/agent-mutations';
import { useSessionPreview } from '../preview-state';
import { SessionComposer } from './session-composer';

const approvalLabels = {
  approved: 'Allowed',
  denied: 'Denied',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

export function AgentConversation({ session }: { session: AgentSession }) {
  const draft = useSessionPreview((state) => state.drafts[session.id] ?? '');
  const write = useSessionPreview((state) => state.setDraft);
  const [scenario, setScenario] = useState<MockScenario>('reply');
  const actions = useAgentAction();
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const latest = session.turns.at(-1);
  const active = latest?.status === 'running' ? latest : undefined;
  const full = session.turns.length >= agentLimits.turns;
  const cursor = session.provider === 'cursor';

  useLayoutEffect(() => {
    const element = log.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [session.turns, actions.error]);

  function send() {
    following.current = true;
    actions.mutate({ type: 'send', args: { sessionId: session.id, prompt: draft.trim(), scenario } });
  }

  return <>
    <div ref={log} className="conversation-scroll flex flex-1 flex-col focus-visible:-outline-offset-2"
      role="log" aria-label="Agent conversation" aria-live="off" tabIndex={0}
      onScroll={({ currentTarget: element }) => {
        following.current = element.scrollHeight - element.clientHeight - element.scrollTop < 64;
      }}>
      <div className="mx-auto flex min-h-64 w-full max-w-2xl flex-1 flex-col gap-5 px-5 py-6 md:px-8 xl:py-8">
        {session.turns.length === 0 && <div className="m-auto max-w-sm text-center">
          <span className="ui-inset mx-auto mb-4 grid size-11 place-items-center text-muted"><GhostIcon size={21} /></span>
          <h2 className="text-xl font-semibold">{cursor ? 'Start a Cursor conversation' : 'Try the mock agent'}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{cursor
            ? 'Cursor handles prompts and workspace access using your CLI account and permissions.'
            : 'Send a message to test streaming. Use the Scenario menu to try an approval or a failure.'}</p>
        </div>}
        {session.turns.map((turn) => {
          const approval = turn.approval;
          return <article key={turn.id} className="flex min-w-0 flex-col gap-3" aria-label="Conversation turn">
            <p className="conversation-message">{turn.prompt}</p>
            {turn.response && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{turn.response}</p>}
            {turn.responseTruncated && <p className="text-xs text-muted">The response exceeded the transcript display limit.</p>}
            {approval?.status === 'pending' && <section aria-label="Approval required" className="ui-surface grid gap-2 p-4">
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
            {turn.error && <p className="border-l border-focus pl-3 text-sm">{turn.error}</p>}
          </article>;
        })}
        {actions.error && <p role="alert" className="text-sm">{actions.error.message}</p>}
      </div>
    </div>
    <p role="status" className="sr-only">
      {active ? active.approval?.status === 'pending' ? 'Approval required.' : 'Agent is responding.'
        : latest?.status === 'completed' ? 'Response complete.'
        : latest?.status === 'stopped' ? 'Response stopped.' : latest?.error}
    </p>
    <SessionComposer draft={draft} onDraft={(value) => write(session.id, value)} onSend={send}
      limit={agentLimits.prompt} disabled={Boolean(active) || actions.isPending || full}
      placeholder={full ? 'Start a new session to continue' : cursor ? 'Message Cursor…' : 'Message the mock agent…'}
      footer={cursor ? <span className="text-xs text-muted">Cursor ACP</span> : <label className="flex items-center gap-2 text-xs text-muted">
        Scenario
        <select className="ui-inset px-2 py-1.5 text-xs text-ink" value={scenario} disabled={Boolean(active) || actions.isPending || full}
          onChange={(event) => setScenario(mockScenario.parse(event.target.value))}>
          <option value="reply">Reply</option>
          <option value="approval">Request approval</option>
          <option value="failure">Simulate failure</option>
        </select>
      </label>}
      activeControl={active && <Button type="button" variant="primary" disabled={actions.isPending}
        onClick={() => actions.mutate({ type: 'stop', args: { sessionId: session.id, turnId: active.id } })}>Stop response</Button>} />
  </>;
}
