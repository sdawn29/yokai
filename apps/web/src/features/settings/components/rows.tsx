import type { ReactNode } from 'react';
import { IconButton, PlainButton, Select, Switch, Segments, UndoIcon } from '@yokai/ui';

export interface SettingRow {
  id: string;
  label: string;
  description?: ReactNode;
  control?: ReactNode;
  icon?: ReactNode;
  /** Takes a line of its own under the words. */
  below?: ReactNode;
  /** Present while the value differs from its default. */
  reset?(): void;
  resetLabel?: string;
  /** The whole row opens something. */
  onOpen?(): void;
  /** More words that search finds the row by. */
  words?: string;
}
export interface SettingGroup {
  label: string;
  note?: string;
  rows: SettingRow[];
  /** Content that is not rows. Search finds it by `words`. */
  body?: ReactNode;
  words?: string;
  /** Many one-line rows, closer together. */
  tight?: boolean;
}
export interface Option<T> { value: T; label: string; icon?: ReactNode }

/** Every row's first line is as tall as a control, so names, controls and the section's name share one line. */
export function SettingRows({ rows, tight }: { rows: SettingRow[]; tight?: boolean }) {
  return <ul className="setting-rows ui-dividers">
    {rows.map(({ id, label, description, control, icon, below, reset, resetLabel = 'Reset ' + label, onOpen }) => {
      const line = 'flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1';
      const content = <>
        {icon && <span aria-hidden="true" className="grid h-control w-4 shrink-0 place-items-center text-subtle">{icon}</span>}
        <span className="setting-words grid min-w-0 flex-1 basis-48">
          {/* Beside the name, so a control never moves when its value changes. */}
          <span className="flex min-h-control min-w-0 items-center gap-1">
            <span className="min-w-0 text-ui font-medium wrap-anywhere">{label}</span>
            {reset && <IconButton label={resetLabel} hint="Reset to default" onClick={reset}><UndoIcon size={16} /></IconButton>}
          </span>
          {description && <span className="-mt-1 pb-1 text-xs text-muted wrap-anywhere">{description}</span>}
        </span>
        {control && <span className="ms-auto flex min-h-control min-w-0 items-center gap-2 has-[[role=radiogroup]]:h-control">{control}</span>}
      </>;
      return <li key={id} className={`setting-row min-w-0 ${tight ? 'py-1' : 'py-2'}`}>
        {onOpen ? <PlainButton onClick={onOpen}
          className={`ui-press -mx-2 -my-1 h-auto w-[calc(100%+1rem)] cursor-pointer justify-start rounded-control border-0 bg-transparent px-2 py-1 text-start text-ink hover:bg-raised ${line}`}>{content}</PlainButton>
          : <div className={line}>{content}</div>}
        {below && <div className="min-w-0 pt-2 pb-1">{below}</div>}
      </li>;
    })}
  </ul>;
}

/** The sections of a page, one under the other. */
export function SettingSections({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-3">{children}</div>;
}

/** A named part of a page. The name stands beside its content, and above it when narrow or `stacked`. */
export function SettingSection({ label, id, note, action, stacked = false, tight = false, hideLabel = false, children }: {
  label: string; id: string; note?: ReactNode; action?: ReactNode; stacked?: boolean; tight?: boolean;
  /** For the only section of a page, whose title says the same. */
  hideLabel?: boolean;
  children: ReactNode;
}) {
  const beside = !stacked && !hideLabel;
  return <section aria-labelledby={id} className={`setting-section rule-t grid min-w-0 content-start ${beside ? 'gap-x-8 @2xl:grid-cols-[10rem_minmax(0,1fr)]' : ''}`}>
    <div className={hideLabel ? 'sr-only' : `setting-heading flex min-w-0 flex-wrap items-start justify-between gap-2 ${tight ? 'pt-1' : 'pt-2'} ${beside ? '@2xl:block @2xl:pb-3' : ''}`}>
      <div className="grid min-w-0 flex-1">
        <h2 id={id} className="flex min-h-control items-center text-ui font-semibold">{label}</h2>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      {action && <div className={beside ? '@2xl:mt-2' : ''}>{action}</div>}
    </div>
    <div className="min-w-0">{children}</div>
  </section>;
}

/** What a section says when it has nothing to list. */
export function SettingEmpty({ children }: { children: ReactNode }) {
  return <p className="setting-empty flex min-h-11 items-center py-2 text-ui text-muted">{children}</p>;
}

export function SettingGroups({ groups, prefix = 'settings' }: { groups: SettingGroup[]; prefix?: string }) {
  return groups.map(({ label, note, rows, body, tight }) => (rows.length > 0 || body) &&
    <SettingSection key={label} id={`${prefix}-${label.replace(/\W+/g, '-')}`} label={label} note={note} tight={tight}>
      {rows.length > 0 && <SettingRows rows={rows} tight={tight} />}
      {body}
    </SettingSection>);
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
