import { Fragment } from 'react';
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
  /** A section that draws its own heading and card. Search finds it by `words`. */
  section?: ReactNode;
  words?: string;
  /** Many one-line rows, closer together. */
  tight?: boolean;
}
export interface Option<T> { value: T; label: string; icon?: ReactNode }

/** The rounded outline around a section's content, or around what a row opened. */
export function SettingCard({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`setting-card ${className}`}>{children}</div>;
}

/**
 * Rows in a card, edge to edge. Every row's first line is as tall as a control, so a name and its control share one line.
 * `bare` rows sit inside another row, on the card already there.
 */
export function SettingRows({ rows, tight, bare = false }: { rows: SettingRow[]; tight?: boolean; bare?: boolean }) {
  return <ul className={`ui-dividers ${bare ? '' : 'setting-card'}`}>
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
        {control && <span className="ms-auto flex min-h-control min-w-0 items-center gap-2">{control}</span>}
      </>;
      return <li key={id} className={`setting-row min-w-0 ${bare ? '' : 'px-4'} ${tight ? 'py-1' : 'py-2'}`}>
        {onOpen ? <PlainButton onClick={onOpen}
          className={`ui-press -mx-4 -my-2 h-auto w-[calc(100%+2rem)] cursor-pointer justify-start rounded-none border-0 bg-transparent px-4 py-2 text-start text-ink hover:bg-raised ${line}`}>{content}</PlainButton>
          : <div className={line}>{content}</div>}
        {below && <div className="min-w-0 pt-2 pb-1">{below}</div>}
      </li>;
    })}
  </ul>;
}

/** The sections of a page, one under the other. */
export function SettingSections({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-6">{children}</div>;
}

/** A named part of a page: its name and note, then its cards under them. */
export function SettingSection({ label, id, note, action, hideLabel = false, children }: {
  label: string; id: string; note?: ReactNode; action?: ReactNode;
  /** For the only section of a page, whose title says the same. */
  hideLabel?: boolean;
  children: ReactNode;
}) {
  return <section aria-labelledby={id} className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2">
    <div className={hideLabel ? 'sr-only' : `setting-heading flex min-w-0 flex-wrap justify-between gap-2 ${note ? 'items-end' : 'items-center'}`}>
      <div className="grid min-w-0 flex-1 basis-48">
        <h2 id={id} className="text-ui font-semibold">{label}</h2>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>;
}

/** What a section says when it has nothing to list. */
export function SettingEmpty({ children }: { children: ReactNode }) {
  return <p className="setting-card flex min-h-11 items-center px-4 py-2 text-ui text-muted">{children}</p>;
}

export function SettingGroups({ groups, prefix = 'settings' }: { groups: SettingGroup[]; prefix?: string }) {
  return groups.map(({ label, note, rows, body, section, tight }) => section ? <Fragment key={label}>{section}</Fragment> : (rows.length > 0 || body) &&
    <SettingSection key={label} id={`${prefix}-${label.replace(/\W+/g, '-')}`} label={label} note={note}>
      {rows.length > 0 && <SettingRows rows={rows} tight={tight} />}
      {body && <SettingCard className="px-4">{body}</SettingCard>}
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
