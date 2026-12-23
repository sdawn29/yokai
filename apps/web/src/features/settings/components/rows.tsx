import type { ReactNode } from 'react';
import { Button, PageGroup, Select, Switch, Segments } from '@yokai/ui';

export interface SettingRow {
  id: string;
  label: string;
  description?: ReactNode;
  control: ReactNode;
  /** The control takes a line of its own under the words. */
  wide?: boolean;
  /** Present while the value differs from its default. */
  reset?(): void;
}
export interface SettingGroup { label: string; note?: string; rows: SettingRow[] }
export interface Option<T> { value: T; label: string }

export function SettingRows({ rows }: { rows: SettingRow[] }) {
  return <ul className="ui-list">
    {rows.map(({ id, label, description, control, reset, wide }) => <li key={id} className="ui-row min-h-11 flex-wrap justify-between gap-x-4 gap-y-2 py-2">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-ui font-medium wrap-anywhere">{label}</p>
        {description && <p className="text-xs text-muted wrap-anywhere">{description}</p>}
      </div>
      <div className="ms-auto flex min-w-0 items-center gap-2">
        {reset && <Button className="text-xs text-muted" aria-label={'Reset ' + label} onClick={reset}>Reset</Button>}
        {!wide && control}
      </div>
      {wide && <div className="flex min-w-0 basis-full">{control}</div>}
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

export { Segments };

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Option<T>[]; onChange(value: T): void;
}) {
  return <Select label={label} variant="filled" align="end" value={value} items={options}
    onValueChange={(next) => {
      const chosen = options.find((option) => option.value === next);
      if (chosen) onChange(chosen.value);
    }} />;
}
