import type { ReactNode } from 'react';
import { agentProviderNames } from '@yokai/workbench-contract';
import type { AgentProvider } from '@yokai/workbench-contract';
import { CheckIcon, GhostIcon } from '@yokai/ui';
import { AgentLogo } from './agent-logo';
import { MentionText } from './mention-text';

export function UserMessage({ children, steered, fresh, actions, find }: { find?: string; children: string; steered?: boolean; fresh?: boolean; actions?: ReactNode }) {
  return <div className="group/message flex min-w-0 max-w-[80%] flex-col items-end self-end">
    <div role="group" aria-label="You" className="flex min-w-0 max-w-full flex-col items-end">
      <p className="conversation-message" data-find={find} data-fresh={fresh || undefined}><MentionText text={children} /></p>
      {steered && <span className="mt-1 flex items-center gap-1 pe-2 text-xs text-muted">
        <CheckIcon size={13} className="text-positive" />Steered
      </span>}
    </div>
    {actions}
  </div>;
}

export function AgentReply({ provider, model, reaction, children }: { reaction?: ReactNode; provider?: AgentProvider; model?: string; children: ReactNode }) {
  const author = provider ? agentProviderNames[provider] : 'Yokai';
  return <div role="group" aria-label={author} className="group/message grid w-full min-w-0 gap-2.5 self-start text-ui">
    <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-subtle">
      {provider && provider !== 'mock' ? <AgentLogo provider={provider} /> : <GhostIcon size={14} />}
      <span aria-hidden="true" className="font-semibold text-ink">{author}</span>
      {model && <><span aria-hidden="true">·</span><span className="min-w-0 wrap-anywhere">{model}</span></>}
      {reaction}
    </p>
    {children}
  </div>;
}
