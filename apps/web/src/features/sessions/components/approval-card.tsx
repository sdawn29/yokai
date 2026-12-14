import type { AgentTurn } from '@yokai/workbench-contract';
import { Button, CommandIcon, CornerDownLeftIcon, TriangleAlertIcon } from '@yokai/ui';
import { nativeTrafficLights } from '../../../platform/client';
import { MarkdownReply } from './markdown-reply';
import { DetailsBlock } from './tool-row';

type Approval = NonNullable<AgentTurn['approval']>;

export function PendingApproval({ approval, provider, disabled, onAnswer }: {
  approval: Approval;
  provider: string;
  disabled: boolean;
  onAnswer(approve: boolean): void;
}) {
  const plan = approval.kind === 'plan';
  return <section aria-label="Approval required" className="group flex min-h-0 min-w-0 flex-col gap-2.5 rounded-field bg-caution-soft p-3"
    onKeyDown={(event) => {
      const allow = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
      if (!allow && event.key !== 'Escape') return;
      // Also stops a focused button from clicking itself on the same key.
      event.preventDefault();
      if (!disabled && !event.repeat) onAnswer(allow);
    }}>
    <div className="flex items-start gap-2">
      <TriangleAlertIcon aria-hidden="true" size={12} className="mt-0.75 shrink-0 text-caution" />
      <div className="min-w-0">
        <h3 className="text-ui font-semibold text-caution">{provider} {plan ? 'has a plan' : 'needs your approval'}</h3>
        <p className="max-h-24 overflow-auto text-xs leading-5 text-muted wrap-anywhere">{approval.description}</p>
      </div>
    </div>
    {/* The one part that gives up height in a short window, so the buttons never leave the card. */}
    {approval.details && <div className="flex min-h-10 flex-col">{plan
      ? <div role="group" tabIndex={0} aria-label="Plan" className="max-h-48 overflow-auto rounded-field bg-inset px-3 py-2">
        <MarkdownReply text={approval.details} />
      </div>
      : <DetailsBlock label="Operation details" text={approval.details} />}</div>}
    <div className="flex flex-wrap items-center justify-end gap-2">
      {/* Shown only while the keys work, in space that is always reserved so no button moves. */}
      <p aria-hidden="true" className="invisible me-auto flex items-center gap-1 text-caption text-muted group-focus-within:visible">
        {nativeTrafficLights ? <CommandIcon size={11} /> : 'Ctrl'}<CornerDownLeftIcon size={11} /> {plan ? 'approve · Esc keep planning' : 'allow · Esc deny'}
      </p>
      <Button variant="secondary" aria-keyshortcuts="Escape" disabled={disabled} onClick={() => onAnswer(false)}>{plan ? 'Keep planning' : 'Deny'}</Button>
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" data-agent-confirm={approval.description}
        disabled={disabled} onClick={() => onAnswer(true)}>
        {plan ? 'Approve plan' : 'Allow once'}
      </Button>
    </div>
  </section>;
}
