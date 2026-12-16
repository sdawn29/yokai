import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/react/menu';
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button } from '../button/button';
import { PlusIcon, XIcon } from '../icons';

export interface PaneTab<Value extends string> {
  value: Value;
  label: string;
  /** Follows the label and stays readable when the label is cut short. */
  suffix?: string;
  icon: ReactNode;
  content: ReactNode;
  /** Tabs sharing a name share one panel, so what they show stays mounted as the reader switches between them. */
  panel?: string;
}

/** Closable pill tabs with a menu that opens more. With none open, the menu's choices fill the body. */
export function PaneTabs<Value extends string>({ label, tabs, value, onChange, onClose, additions, onAdd, actions }: {
  label: string;
  /** The open tabs, in order. */
  tabs: readonly PaneTab<Value>[];
  value: Value | undefined;
  onChange(value: Value): void;
  onClose(value: Value): void;
  additions: readonly { value: Value; label: string; icon: ReactNode; shortcut?: string }[];
  /** Also selects the tab when it is already open. */
  onAdd(value: Value): void;
  /** Sits at the right end of the header. */
  actions?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const open = tabs.map((tab) => tab.value).join(' ');

  useEffect(() => {
    root.current?.querySelector('[data-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [value, open]);

  // The closed tab took focus with it. Hand it to the next tab, or to the first choice.
  useEffect(() => {
    if (!closing.current) return;
    closing.current = false;
    root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], [data-choice]')?.focus();
  }, [open]);

  function close(tab: Value) {
    closing.current = true;
    onClose(tab);
  }

  const panels = new Map<string, PaneTab<Value>>();
  for (const tab of tabs) {
    const name = tab.panel ?? tab.value;
    if (!panels.has(name) || tab.value === value) panels.set(name, tab);
  }

  const add = (next: string) => {
    const choice = additions.find((item) => item.value === next);
    if (choice) onAdd(choice.value);
  };

  return <Tabs ref={root} value={value ?? ''} onValueChange={(next) => {
    const tab = tabs.find((item) => item.value === next);
    if (tab) onChange(tab.value);
  }} className="flex h-full min-w-0 flex-col">
    <div data-slot="pane-header" className="rule-b flex h-toolbar shrink-0 items-center gap-1 px-2">
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
        {tabs.length > 0 && <TabsList aria-label={label} className="relative isolate flex min-w-0 gap-1 border-0 p-0">
          <TabsIndicator className="pane-selection" />
          {tabs.map((tab) => <TabsTab key={tab.value} value={tab.value} aria-keyshortcuts="Delete Backspace"
            data-current={tab.value === value ? '' : undefined}
            onKeyDown={(event) => { if (event.key === 'Delete' || event.key === 'Backspace') close(tab.value); }}
            className="ui-control ui-focus-inside group/pill relative mb-0 flex h-7 min-w-14 max-w-44 shrink items-center gap-1 rounded-control border-0 px-2 text-xs aria-selected:pe-1 font-medium text-muted aria-[selected=false]:hover:bg-raised hover:text-ink aria-selected:text-ink">
            <span aria-hidden="true" className="shrink-0">{tab.icon}</span>
            <span className="truncate">{tab.label}</span>
            {tab.suffix && <span className="shrink-0">{tab.suffix}</span>}
            {/* A tab list may hold only tabs, so the cross is a pointer target inside one. Delete or Backspace closes it from the keyboard. */}
            <span aria-hidden="true" data-close
              onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
              onClick={(event) => { event.stopPropagation(); close(tab.value); }}
              className="ui-press grid size-4 shrink-0 place-items-center rounded-sm text-subtle opacity-0 hover:text-ink group-hover/pill:opacity-100 group-data-current/pill:opacity-100 group-not-data-current/pill:absolute group-not-data-current/pill:end-1 group-not-data-current/pill:bg-raised group-data-current/pill:hover:bg-raised">
              <XIcon size={11} />
            </span>
          </TabsTab>)}
        </TabsList>}
      </div>
      <Menu onAction={add}>
        <MenuTrigger type="button" aria-label="Add to the side pane"
          className="ui-press inline-flex size-7 shrink-0 items-center justify-center rounded-control border-0 bg-transparent p-0 text-muted hover:bg-raised hover:text-ink data-open:bg-selected data-open:text-ink">
          <PlusIcon size={15} />
        </MenuTrigger>
        <MenuContent side="bottom" align="start" sideOffset={4} collisionPadding={12}
          className="ui-overlay-surface ui-popup-motion ui-edge z-50 grid min-w-44 gap-0.5 rounded-field p-1 shadow-overlay">
          {additions.map((item) => <MenuItem key={item.value} value={item.value}
            className="flex h-7 cursor-pointer items-center justify-start gap-2 rounded-control px-2 text-ui data-highlighted:bg-selected">
            <span aria-hidden="true" className="shrink-0 text-muted">{item.icon}</span>{item.label}
            {item.shortcut && <kbd aria-hidden="true" className="ms-auto border-0 bg-transparent p-0 ps-4 font-sans text-caption text-subtle">{item.shortcut}</kbd>}
          </MenuItem>)}
        </MenuContent>
      </Menu>
      {actions && <div className="ms-auto flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
    {!tabs.length && <div className="grid min-h-0 flex-1 content-center gap-0.5 overflow-y-auto p-2">
      {additions.map((item) => <Button key={item.value} data-choice onClick={() => onAdd(item.value)}
        className="h-7 min-h-7! w-full justify-start gap-2 px-2 text-start text-ui font-normal">
        <span aria-hidden="true" className="shrink-0 text-muted">{item.icon}</span>{item.label}
        {item.shortcut && <kbd aria-hidden="true" className="ms-auto border-0 bg-transparent p-0 font-sans text-caption text-subtle">{item.shortcut}</kbd>}
      </Button>)}
    </div>}
    {[...panels].map(([name, tab]) => <TabsPanel key={name} value={tab.value}
      className="min-h-0 min-w-0 flex-1 overflow-hidden p-0">{tab.content}</TabsPanel>)}
  </Tabs>;
}
