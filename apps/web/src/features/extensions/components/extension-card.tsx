import type { ReactNode } from 'react';
import type { ExtensionIconName } from '@yokai/workbench-contract';
import { ExtensionTile } from './extension-icon';

export function contributionSummary(adds?: { commands: number; views: number; tools: number }) {
  if (!adds) return '';
  return ([['view', adds.views], ['tool', adds.tools], ['command', adds.commands]] as const)
    .filter(([, count]) => count).map(([name, count]) => `${count} ${name}${count === 1 ? '' : 's'}`).join(' · ');
}

/** One extension: its mark, name, version and what it is for. `title` is the link that makes the whole card open it. */
export function ExtensionCard({ icon, title, version, description, control, footer }: {
  icon?: ExtensionIconName; title: ReactNode; version: string; description?: string; control?: ReactNode; footer: ReactNode;
}) {
  return <li className="ui-surface relative flex min-w-0 flex-col gap-3 p-4 has-[a:hover]:bg-raised has-[a:focus-visible]:bg-focus">
    <div className="flex items-center justify-between gap-2">
      <ExtensionTile icon={icon} />
      {control && <span className="relative z-10 flex">{control}</span>}
    </div>
    <div className="min-w-0 wrap-break-word">{title} <span className="text-xs text-subtle">{version}</span></div>
    {description && <p className="wrap-break-word text-xs text-muted">{description}</p>}
    <div className="mt-auto flex min-h-control flex-wrap items-center justify-between gap-2 text-xs text-subtle">{footer}</div>
  </li>;
}
