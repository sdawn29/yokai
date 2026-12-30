import type { ReactNode } from 'react';
import { CircleXIcon, InfoIcon, TriangleAlertIcon } from '../icons';

const tones = {
  danger: { Icon: CircleXIcon, text: 'text-danger', fill: 'bg-danger-soft' },
  caution: { Icon: TriangleAlertIcon, text: 'text-caution', fill: 'bg-caution-soft' },
  info: { Icon: InfoIcon, text: 'text-info', fill: 'bg-info-soft' },
} as const;

/**
 * Something went wrong or needs care: a shape, the words and what to do next.
 * The place decides the form. `block` sits in the flow of a page, `text` in a reply, where it is part of the words,
 * `strip` under a header for the whole page or pane, and `line` under the field or row it is about.
 */
export function Notice({ tone = 'danger', form = 'block', title, children, detail, actions, role = tone === 'danger' ? 'alert' : 'status', className = '' }: {
  tone?: keyof typeof tones;
  form?: 'block' | 'text' | 'strip' | 'line';
  title?: ReactNode;
  children?: ReactNode;
  /** What a program printed. Blocks only. */
  detail?: string;
  actions?: ReactNode;
  role?: 'alert' | 'status';
  /** For placing the notice, never for its look. */
  className?: string;
}) {
  const { Icon, text, fill } = tones[tone];
  if (form === 'line') return <div role={role} className={`flex min-w-0 items-start gap-1 text-xs ${text} ${className}`}>
    {/* 12 px in an 18 px line. */}
    <Icon size={12} className="mt-[3px] shrink-0" />
    <p className="min-w-0 wrap-anywhere">{title && <span className="font-semibold">{title}</span>}{title && children ? ' ' : ''}{children}</p>
  </div>;
  if (form === 'strip') return <div role={role} className={`flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-ui ${fill} ${className}`}>
    <Icon className={`shrink-0 ${text}`} />
    {/* Actions go under the words before they squeeze them. */}
    <p className="min-w-0 flex-[1_1_10rem] wrap-anywhere">{title && <span className={`font-semibold ${text}`}>{title}{children ? ' ' : ''}</span>}{children}</p>
    {actions}
  </div>;
  const plain = form === 'text';
  return <div role={role} className={`flex min-w-0 items-start gap-2 ${plain ? 'text-chat' : `rounded-field p-3 text-ui ${fill}`} ${className}`}>
    <Icon className={`${plain ? 'mt-1' : 'mt-0.5'} shrink-0 ${text}`} />
    <div className={`grid min-w-0 flex-1 ${plain ? '' : 'gap-1'}`}>
      {title && <p className={`font-semibold wrap-anywhere ${text}`}>{title}</p>}
      {children && <div className="min-w-0 wrap-anywhere">{children}</div>}
      {detail && <pre tabIndex={0} className="max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere font-mono text-xs text-muted">{detail}</pre>}
      {actions && <div className="mt-1 flex flex-wrap gap-2">{actions}</div>}
    </div>
  </div>;
}
