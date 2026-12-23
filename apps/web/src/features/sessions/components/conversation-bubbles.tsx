import type { ReactNode } from 'react';
import { agentProviderNames } from '@yokai/workbench-contract';
import type { AgentProvider } from '@yokai/workbench-contract';
import { CheckIcon, GhostIcon } from '@yokai/ui';
import { AgentLogo } from './agent-logo';
import { MentionText } from './mention-text';

export function UserMessage({ children, steered, fresh, actions, find }: { find?: string; children: string; steered?: boolean; fresh?: boolean; actions?: ReactNode }) {
  return <div className="group/message flex w-full min-w-0 items-center justify-end gap-1">
    {actions}
    <div role="group" aria-label="You" className="flex min-w-0 max-w-[80%] flex-col items-end">
      <p className="conversation-message" data-find={find} data-fresh={fresh || undefined}><MentionText text={children} /></p>
      {steered && <span className="mt-1 flex items-center gap-1 pe-2 text-xs text-muted">
        <CheckIcon size={12} className="text-positive" />Steered
      </span>}
    </div>
  </div>;
}

/** Who answered is written only where that is news (`named`); it is always the reply's accessible name. */
export function AgentReply({ provider, model, named = true, children }: { named?: boolean; provider?: AgentProvider; model?: string; children: ReactNode }) {
  const author = provider ? agentProviderNames[provider] : 'Yokai';
  return <div role="group" aria-label={author} className="group/message grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-4 self-start text-ui">
    {named && <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle">
      {provider && provider !== 'mock' ? <AgentLogo provider={provider} /> : <GhostIcon size={16} />}
      <span aria-hidden="true" className="font-semibold text-ink">{author}</span>
      {model && <span className="min-w-0 text-caption wrap-anywhere">{model}</span>}
    </p>}
    {children}
  </div>;
}
