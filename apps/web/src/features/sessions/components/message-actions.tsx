import { BranchIcon, Button, ComposeIcon, CopyButton, RetryIcon, Tooltip } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';

const action = 'size-6 min-h-6! min-w-6! shrink-0 justify-center rounded-control p-0! text-subtle hover:bg-raised hover:text-ink';
const copy = (text: string) => workbenchClient.agents.copyReplyCode(text);

// Each row is pulled out by the space around its end glyph, so the icon sits on the text edge.
export function PromptActions({ prompt, onEdit }: { prompt: string; onEdit(): void }) {
  return <div className="-mt-2 -me-[5px] flex items-center gap-0.5 self-end">
    <CopyButton label="Copy message" onCopy={() => copy(prompt)} />
    <Button type="button" aria-label="Edit and resend" title="Edit and resend" className={action} onClick={onEdit}>
      <ComposeIcon size={14} />
    </Button>
  </div>;
}

export function ReplyActions({ response, onRetry, onFork, forking }: {
  response: string; onRetry?(): void; onFork?(): void; forking?: boolean;
}) {
  if (!response && !onRetry && !onFork) return null;
  return <div className="-ms-[5px] flex items-center gap-0.5">
    {response && <CopyButton label="Copy reply" onCopy={() => copy(response)} />}
    {onFork && <Tooltip text="Fork conversation from here">
      <Button type="button" aria-label="Fork conversation" className={action} disabled={forking} onClick={onFork}>
        <BranchIcon size={14} />
      </Button>
    </Tooltip>}
    {forking && <span role="status" className="text-xs text-muted">Forking…</span>}
    {onRetry && <Button type="button" aria-label="Retry" title="Retry" className={action} onClick={onRetry}>
      <RetryIcon size={14} />
    </Button>}
  </div>;
}
