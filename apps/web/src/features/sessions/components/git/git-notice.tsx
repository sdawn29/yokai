import type { ReactNode } from 'react';
import { CopyButton, Notice } from '@yokai/ui';
import { workbenchClient } from '../../../../platform/client';

export function GitNotice({ tone, title, body, detail, command, children }: {
  tone: 'caution' | 'danger';
  title: string;
  body?: string;
  /** What Git or a hook printed. */
  detail?: string;
  /** One to run in the Terminal tab. */
  command?: string;
  children?: ReactNode;
}) {
  return <Notice tone={tone} role="status" className="m-3 shrink-0" title={title} detail={detail} actions={children}>
    {(body || command) && <>
      {body}
      {command && <span className="flex items-center gap-1 font-mono text-xs">{command}<CopyButton label="Copy command" onCopy={() => workbenchClient.agents.copyReplyCode(command)} /></span>}
    </>}
  </Notice>;
}
