import type { AgentTurnView } from '@yokai/workbench-contract';
import { Button, CopyButton, Widget } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { MarkdownReply } from './markdown/markdown-reply';

export function ProposedPlan({ proposal, running, actions }: {
  proposal: NonNullable<AgentTurnView['proposedPlan']>;
  running: boolean;
  actions?: { implement(): void; revise(): void };
}) {
  const { text, complete, truncated } = proposal;
  if (!text.trim()) return null;
  return <Widget label="Proposed plan" title="Proposed plan"
    actions={!running && <CopyButton label="Copy plan" onCopy={() => workbenchClient.agents.copyReplyCode(text)} />}
    footer={actions && complete && !truncated && !running && <>
      <Button variant="primary" onClick={actions.implement} className="text-xs">Implement plan</Button>
      <Button variant="secondary" onClick={actions.revise} className="text-xs">Request changes</Button>
    </>}>
    <div className="min-w-0 pt-1"><MarkdownReply text={text} streaming={running && !complete} /></div>
    {(truncated || !complete && !running) && <p className="pt-2 text-xs text-muted">
      {truncated ? 'Plan preview truncated.' : 'Codex did not finish this plan.'}
    </p>}
  </Widget>;
}
