import type { ReactNode } from 'react';
import { agentProviderNames } from '@yokai/workbench-contract';
import type { AgentProvider } from '@yokai/workbench-contract';
import { GhostIcon } from '@yokai/ui';
import { AgentLogo } from './agent-logo';

export function UserMessage({ children }: { children: string }) {
  return <div role="group" aria-label="You" className="flex min-w-0 max-w-[85%] flex-col items-end gap-1 self-end">
    <span aria-hidden="true" className="pe-1 text-xs font-medium text-muted">You</span>
    <p className="conversation-message">{children}</p>
  </div>;
}

export function AgentReply({ provider, model, children }: { provider?: AgentProvider; model?: string; children: ReactNode }) {
  const author = provider ? agentProviderNames[provider] : 'Yokai';
  return <div role="group" aria-label={author} className="grid w-full min-w-0 gap-2 self-start text-sm leading-relaxed">
    {children}
    <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-subtle">
      {provider && provider !== 'mock' ? <AgentLogo provider={provider} /> : <GhostIcon size={13} />}
      <span aria-hidden="true">{author}</span>
      {model && <><span aria-hidden="true">·</span><span className="min-w-0 wrap-anywhere">{model}</span></>}
    </p>
  </div>;
}
