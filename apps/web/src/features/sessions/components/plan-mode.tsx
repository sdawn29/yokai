import type { AgentTurnView } from '@yokai/workbench-contract';
import { Button, CopyButton } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { MarkdownReply } from './markdown/markdown-reply';

export function ProposedPlan({ proposal, running, actions }: {
  proposal: NonNullable<AgentTurnView['proposedPlan']>;
  running: boolean;
  actions?: { implement(): void; revise(): void };
}) {
  const { text, complete, truncated } = proposal;
  if (!text.trim()) return null;
  return <section aria-label="Proposed plan" className="min-w-0 overflow-hidden rounded-field bg-panel">
    <div className="rule-b flex items-center justify-between gap-2 py-1 ps-3 pe-2">
      <h3 className="text-xs font-semibold">Proposed plan</h3>
      {!running && <CopyButton label="Copy plan" onCopy={() => workbenchClient.agents.copyReplyCode(text)} />}
    </div>
    <div className="min-w-0 p-3"><MarkdownReply text={text} streaming={running && !complete} /></div>
    {(truncated || !complete && !running) && <p className="px-3 pb-3 text-xs text-muted">
      {truncated ? 'Plan preview truncated.' : 'Codex did not finish this plan.'}
    </p>}
    {actions && complete && !truncated && !running && <div className="rule-t flex flex-wrap justify-end gap-2 p-2">
      <Button onClick={actions.revise} className="text-xs">Request changes</Button>
      <Button variant="primary" onClick={actions.implement} className="text-xs">Implement plan</Button>
    </div>}
  </section>;
}
