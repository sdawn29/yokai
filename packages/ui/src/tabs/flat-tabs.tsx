import { Tabs, TabsList, TabsTab } from '@ui-sdk/react/tabs';
import type { ReactNode } from 'react';

export interface FlatTab<Value extends string> {
  value: Value;
  /** Never shortened: the strip is as wide as its names. */
  label: string;
  /** A count or state after the label. */
  suffix?: ReactNode;
}

/** A few named views of one pane. The chosen tab takes the selected fill; the rest are bare text. */
export function FlatTabs<Value extends string>({ label, tabs, value, onChange, compact = false, tight = false }: {
  label: string;
  tabs: readonly FlatTab<Value>[];
  value: Value;
  onChange(value: Value): void;
  /** Only the chosen tab keeps its suffix, so every name still fits a narrow pane. */
  compact?: boolean;
  /** Less room around each name, so every tab keeps its suffix in a narrow pane. */
  tight?: boolean;
}) {
  return <Tabs value={value} onValueChange={(next) => {
    const tab = tabs.find((item) => item.value === next);
    if (tab) onChange(tab.value);
  }} className="shrink-0">
    <TabsList aria-label={label} className="flex gap-1 border-0 p-0">
      {tabs.map((tab) => <TabsTab key={tab.value} value={tab.value}
        className={`ui-control mb-0 flex h-7 shrink-0 items-center rounded-control border-0 text-ui text-muted whitespace-nowrap
          aria-[selected=false]:hover:bg-raised hover:text-ink aria-selected:bg-selected aria-selected:font-semibold aria-selected:text-accent ${tight ? 'gap-1 px-2' : compact ? 'gap-2 px-2' : 'gap-2 px-3'}`}>
        {tab.label}
        {tab.suffix && (!compact || tab.value === value) && <span className="text-caption font-normal text-subtle">{tab.suffix}</span>}
      </TabsTab>)}
    </TabsList>
  </Tabs>;
}
