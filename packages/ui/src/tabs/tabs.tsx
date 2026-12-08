import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import type { ReactNode } from 'react';

export interface PanelTab<Value extends string> {
  value: Value;
  label: string;
  content: ReactNode;
}

/** Text-only tabs with a filled selection and UI SDK arrow-key navigation. */
export function PanelTabs<Value extends string>({ tabs, value, onChange, label, headerAction }: {
  tabs: readonly PanelTab<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  label: string;
  headerAction?: ReactNode;
}) {
  return <Tabs value={value} onValueChange={(next) => {
    const tab = tabs.find((item) => item.value === next);
    if (tab) onChange(tab.value);
  }} className="flex h-full min-w-0 flex-col">
    <div className="flex min-h-13 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
      <TabsList aria-label={label} className="ui-inset flex min-w-0 flex-wrap gap-0.5 p-0.5">
        {tabs.map((tab) => <TabsTab key={tab.value} value={tab.value}
          className="ui-control min-h-7 rounded-md border border-transparent px-2.5 text-xs font-medium text-muted hover:text-ink aria-selected:border-edge aria-selected:bg-selected aria-selected:text-ink">
          {tab.label}
        </TabsTab>)}
      </TabsList>
      {headerAction}
    </div>
    {tabs.map((tab) => <TabsPanel key={tab.value} value={tab.value}
      className="min-h-0 min-w-0 overflow-y-auto overscroll-contain p-3 focus-visible:-outline-offset-2">{tab.content}</TabsPanel>)}
  </Tabs>;
}
