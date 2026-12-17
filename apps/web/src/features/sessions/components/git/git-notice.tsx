import type { ReactNode } from 'react';
import { CopyButton, TriangleAlertIcon } from '@yokai/ui';
import { workbenchClient } from '../../../../platform/client';

const tones = { caution: ['bg-caution-soft', 'text-caution'], danger: ['bg-danger-soft', 'text-danger'] } as const;

export function GitNotice({ tone, title, body, detail, command, children }: {
  tone: keyof typeof tones;
  title: string;
  body?: string;
  /** What Git or a hook printed. */
  detail?: string;
  /** One to run in the Terminal tab. */
  command?: string;
  children?: ReactNode;
}) {
  return <div role="status" className={`m-3 grid min-w-0 shrink-0 gap-2 rounded-field p-3 ${tones[tone][0]}`}>
    <div className="grid min-w-0 gap-0.5">
      <p className={`m-0 flex items-center gap-1.5 text-ui font-semibold ${tones[tone][1]}`}><TriangleAlertIcon size={16} aria-hidden="true" />{title}</p>
      {body && <p className="m-0 text-ui text-ink">{body}</p>}
    </div>
    {detail && <pre className="m-0 max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere font-mono text-xs text-muted">{detail}</pre>}
    {command && <p className="m-0 flex items-center gap-1 font-mono text-xs">{command}<CopyButton label="Copy command" onCopy={() => workbenchClient.agents.copyReplyCode(command)} /></p>}
    {children && <div className="flex flex-wrap gap-2">{children}</div>}
  </div>;
}
