import {
  TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuGroup, TriggerMenuGroupLabel,
  TriggerMenuInput, TriggerMenuItem, TriggerMenuItemIcon, TriggerMenuList, TriggerMenuStatus,
} from '@ui-sdk/react/trigger-menu';
import type { ComponentProps, ReactNode } from 'react';

export interface SlashMenuItem {
  /** Unique across groups, since two sources can offer the same name. */
  id: string;
  name: string;
  description?: string;
  source?: string;
  icon: ReactNode;
  shortcut?: string;
  /** Takes the typed command out of the draft and runs this. Without it, `/name ` is inserted. */
  run?(): void;
}

export interface SlashMenuGroup {
  label: string;
  items: SlashMenuItem[];
}

/** Lists commands above the field's surface when `/` starts a message. Put a `SlashMenuInput` inside. */
export function SlashMenu({ groups, anchor, status, onOpenChange, children }: {
  groups: SlashMenuGroup[];
  anchor: Element | null;
  /** Shown above the commands, for sources still loading or unavailable. */
  status?: ReactNode;
  onOpenChange?(open: boolean): void;
  children: ReactNode;
}) {
  return <TriggerMenu triggers={[{ char: '/', boundary: 'start' }]} onOpenChange={onOpenChange} onSelect={(id, details) => {
    const run = groups.flatMap(({ items }) => items).find((item) => item.id === id)?.run;
    if (!run) return;
    details.preventDefault();
    details.insert('');
    run();
  }}>
    {children}
    <TriggerMenuStatus className="sr-only" />
    <TriggerMenuContent side="top" align="start" sideOffset={6} anchor={anchor ?? undefined} className="ui-slash-menu">
      {status && <div className="px-2.5 py-1.5 text-caption text-subtle">{status}</div>}
      <TriggerMenuEmpty className="px-2.5 py-1.5 text-ui text-muted empty:p-0">No matching command</TriggerMenuEmpty>
      <TriggerMenuList>
        {groups.map((group) => group.items.length > 0 && <TriggerMenuGroup key={group.label}>
          <TriggerMenuGroupLabel className="px-2.5 pt-2 pb-1 text-caption font-semibold text-subtle">{group.label}</TriggerMenuGroupLabel>
          {group.items.map((item) => <TriggerMenuItem key={item.id} value={item.id} label={item.name}
            keywords={item.description ? [item.description] : undefined}>
            <TriggerMenuItemIcon>{item.icon}</TriggerMenuItemIcon>
            <span className="flex min-w-0 flex-1 items-baseline gap-2">
              <span className="shrink-0">/{item.name}</span>
              {item.description && <span className="truncate text-xs text-subtle">{item.description}</span>}
              {item.source && <span className="ms-auto truncate ps-2 text-xs text-subtle">{item.source}</span>}
              {item.shortcut && <kbd aria-hidden="true" className="ms-auto shrink-0 border-0 bg-transparent p-0 ps-2 font-sans text-caption text-subtle">{item.shortcut}</kbd>}
            </span>
          </TriggerMenuItem>)}
        </TriggerMenuGroup>)}
      </TriggerMenuList>
    </TriggerMenuContent>
  </TriggerMenu>;
}

export function SlashMenuInput({ className, ...props }: ComponentProps<typeof TriggerMenuInput>) {
  return <TriggerMenuInput {...props}
    className={['ui-input ui-input-embedded ui-focus-delegate block w-full resize-none leading-normal', className].filter(Boolean).join(' ')} />;
}
