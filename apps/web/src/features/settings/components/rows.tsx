import type { ReactNode } from 'react';
import { Button, PageGroup, SegmentedControl, SegmentedControlItem, Select, Switch } from '@yokai/ui';

export interface SettingRow {
  id: string;
  label: string;
  description?: ReactNode;
  control: ReactNode;
  /** Present while the value differs from its default. */
  reset?(): void;
}
export interface SettingGroup { label: string; note?: string; rows: SettingRow[] }
export interface Option<T> { value: T; label: string }

export function SettingRows({ rows }: { rows: SettingRow[] }) {
  return <ul className="ui-list">
    {rows.map(({ id, label, description, control, reset }) => <li key={id} className="ui-row min-h-11 flex-wrap justify-between gap-x-4 gap-y-2 py-2">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-ui font-medium wrap-anywhere">{label}</p>
        {description && <p className="text-xs text-muted wrap-anywhere">{description}</p>}
      </div>
      <div className="ms-auto flex min-w-0 items-center gap-2">
        {reset && <Button className="text-xs text-muted" aria-label={'Reset ' + label} onClick={reset}>Reset</Button>}
        {control}
      </div>
    </li>)}
  </ul>;
}

export function SettingGroups({ groups }: { groups: SettingGroup[] }) {
  return groups.map(({ label, note, rows }) => rows.length > 0 && <PageGroup key={label} id={'settings-' + label.replace(/\W+/g, '-')} label={label}>
    {note && <p className="text-xs text-subtle">{note}</p>}
    <SettingRows rows={rows} />
  </PageGroup>);
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange(checked: boolean): void }) {
  return <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />;
}

export function Segments<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Option<T>[]; onChange(value: T): void;
}) {
  return <SegmentedControl aria-label={label} value={value} className="flex shrink-0 gap-0.5 rounded-control bg-inset p-0.5"
    onValueChange={(next) => {
      const chosen = options.find((option) => option.value === next);
      if (chosen) onChange(chosen.value);
    }}>
    {options.map((option) => <SegmentedControlItem key={option.value} value={option.value}
      className="ui-control min-h-6 rounded-control border-0 bg-transparent px-2 text-xs text-muted hover:text-ink aria-checked:bg-selected aria-checked:font-semibold aria-checked:text-ink">{option.label}</SegmentedControlItem>)}
  </SegmentedControl>;
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Option<T>[]; onChange(value: T): void;
}) {
  return <Select label={label} variant="filled" align="end" value={value} items={options}
    onValueChange={(next) => {
      const chosen = options.find((option) => option.value === next);
      if (chosen) onChange(chosen.value);
    }} />;
}
