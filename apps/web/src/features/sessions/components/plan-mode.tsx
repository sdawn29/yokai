import type { AgentTurnView } from '@yokai/workbench-contract';
import { Button, Card, CopyButton, ListChecksIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { MarkdownReply } from './markdown/markdown-reply';

export function ProposedPlan({ proposal, running, actions }: {
  proposal: NonNullable<AgentTurnView['proposedPlan']>;
  running: boolean;
  actions?: { implement(): void; revise(): void };
}) {
  const { text, complete, truncated } = proposal;
  if (!text.trim()) return null;
  return <Card label="Proposed plan" icon={<ListChecksIcon size={16} className="shrink-0 text-subtle" />} title="Proposed plan"
    actions={!running && <CopyButton label="Copy plan" onCopy={() => workbenchClient.agents.copyReplyCode(text)} />}
    footer={actions && complete && !truncated && !running && <>
      <Button variant="secondary" onClick={actions.revise} className="text-xs">Request changes</Button>
      <Button variant="primary" onClick={actions.implement} className="text-xs">Implement plan</Button>
    </>}>
    <div className="rule-t min-w-0 px-3 py-2"><MarkdownReply text={text} streaming={running && !complete} /></div>
    {(truncated || !complete && !running) && <p className="px-3 pb-2 text-xs text-muted">
      {truncated ? 'Plan preview truncated.' : 'Codex did not finish this plan.'}
    </p>}
  </Card>;
}
