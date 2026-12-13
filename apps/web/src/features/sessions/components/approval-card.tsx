import type { AgentTurn } from '@yokai/workbench-contract';
import { Button, CommandIcon, CornerDownLeftIcon, TriangleAlertIcon } from '@yokai/ui';
import { nativeTrafficLights } from '../../../platform/client';
import { DetailsBlock } from './tool-row';

type Approval = NonNullable<AgentTurn['approval']>;

// The hints keep their space, so focusing a button cannot move it out from under the pointer.
const hint = 'invisible ms-1 inline-flex items-center gap-0.5 border-0 bg-transparent font-sans text-caption opacity-60 group-focus-within:visible';

export function PendingApproval({ approval, provider, disabled, onAnswer }: {
  approval: Approval;
  provider: string;
  disabled: boolean;
  onAnswer(approve: boolean): void;
}) {
  return <section aria-label="Approval required" className="group grid min-w-0 gap-2.5 rounded-field bg-caution-soft p-3"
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
        <h3 className="text-ui font-semibold text-caution">{provider} needs your approval</h3>
        <p className="max-h-24 overflow-auto text-xs leading-5 text-muted wrap-anywhere">{approval.description}</p>
      </div>
    </div>
    {approval.details && <DetailsBlock label="Operation details" text={approval.details} />}
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="secondary" aria-keyshortcuts="Escape" disabled={disabled} onClick={() => onAnswer(false)}>
        Deny<kbd aria-hidden="true" className={hint}>Esc</kbd>
      </Button>
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" data-agent-confirm={approval.description}
        disabled={disabled} onClick={() => onAnswer(true)}>
        Allow once<kbd aria-hidden="true" className={hint}>
          {nativeTrafficLights ? <CommandIcon size={11} /> : 'Ctrl'}<CornerDownLeftIcon size={11} />
        </kbd>
      </Button>
    </div>
  </section>;
}
