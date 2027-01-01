import type { ReactNode } from 'react';
import { IconButton, PlainButton, Select, UndoIcon } from '../../src';

export interface Row {
  id: string;
  label: string;
  text?: ReactNode;
  control?: ReactNode;
  /** A line of its own under the words. */
  below?: ReactNode;
  /** Present while the value differs from its default. */
  reset?(): void;
  icon?: ReactNode;
  /** The whole row opens something. */
  onOpen?(): void;
  /** More words search finds it by. */
  words?: string;
}
export interface Group {
  label: string;
  note?: string;
  action?: ReactNode;
  rows?: Row[];
  /** Content that is not rows, found by `words`. */
  body?: ReactNode;
  words?: string;
  /** A field that fills its card, so the card is the field's edge. */
  field?: boolean;
  /** Takes the page's full width, without a heading beside it. */
  full?: boolean;
  tight?: boolean;
}

export type Design = 'e' | 'f' | 'c' | 'd' | 'a';
/** A rounded outline with no fill, like an opened tool call group. What it holds runs edge to edge. */
export const card = 'ui-squircle min-w-0 overflow-hidden rounded-field border border-solid border-line';
const cardRows = 'm-0 grid list-none grid-cols-[minmax(0,1fr)] p-0 [&>li+li]:rule-t';

/** Every row's first line is as tall as a control, so names, controls and the group's name share one line. */
export function Rows({ rows, tight, inCard = false }: { rows: Row[]; tight?: boolean; inCard?: boolean }) {
  return <ul className={inCard ? cardRows : 'ui-dividers m-0 list-none p-0'}>
    {rows.map(({ id, label, text, control, below, reset, icon, onOpen }) => {
      const words = <>
        {icon && <span aria-hidden="true" className="grid h-control w-4 shrink-0 place-items-center text-subtle">{icon}</span>}
        <span className="grid min-w-0 flex-1 basis-48">
          {/* Beside the name, so a control never moves when its value changes. */}
          <span className="flex min-h-control min-w-0 items-center gap-1">
            <span className="min-w-0 text-ui font-medium wrap-anywhere">{label}</span>
            {reset && <IconButton label={`Reset ${label}`} hint="Reset to default" onClick={reset}><UndoIcon size={16} /></IconButton>}
          </span>
          {text && <span className="-mt-1 pb-1 text-xs text-muted wrap-anywhere">{text}</span>}
        </span>
        {control && <span className="ms-auto flex h-control min-w-0 items-center gap-2">{control}</span>}
      </>;
      const line = 'flex flex-wrap items-start gap-x-3 gap-y-1';
      return <li key={id} data-setting={id} className={`min-w-0 ${inCard ? 'px-4' : ''} ${tight ? 'py-1' : 'py-2'}`}>
        {onOpen ? <PlainButton onClick={onOpen} className={`ui-press h-auto border-0 bg-transparent text-start ${inCard ? '-mx-4 -my-2 w-[calc(100%+2rem)] rounded-none px-4 py-2' : '-mx-2 -my-1 w-[calc(100%+1rem)] rounded-control px-2 py-1'} text-ink hover:bg-raised justify-start ${line}`}>{words}</PlainButton>
          : <div className={line}>{words}</div>}
        {below && <div className="min-w-0 pt-2 pb-1">{below}</div>}
      </li>;
    })}
  </ul>;
}

/** One column: each group's name stands above its card. */
export function CardGroups({ groups, prefix }: { groups: Group[]; prefix: string }) {
  return groups.map(({ label, note, action, rows, body, full, tight, field }) => {
    const id = `${prefix}-${label.replace(/\W+/g, '-')}`;
    return <section key={label} aria-labelledby={id} className="grid min-w-0 gap-2">
      <div className={full ? 'sr-only' : 'flex min-w-0 flex-wrap items-end justify-between gap-2'}>
        <div className="grid min-w-0 flex-1 basis-48">
          <h3 id={id} className="m-0 text-ui font-semibold">{label}</h3>
          {note && <p className="m-0 text-xs text-muted">{note}</p>}
        </div>
        {action}
      </div>
      <div className={card}>{rows && <Rows inCard rows={rows} tight={tight} />}{body && ((full && !rows) || field ? body : <div className="px-4">{body}</div>)}</div>
    </section>;
  });
}

/** What the app has today: the group's name stands left of its rows and moves above them when narrow. */
export function Groups({ groups, prefix }: { groups: Group[]; prefix: string }) {
  return groups.map(({ label, note, action, rows, body, full, tight }) => {
    const id = `${prefix}-${label.replace(/\W+/g, '-')}`;
    const side = !full;
    return <section key={label} aria-labelledby={id} className={`rule-t grid min-w-0 ${side ? 'gap-x-8 @2xl:grid-cols-[10rem_minmax(0,1fr)]' : ''}`}>
      <div className={full ? 'sr-only' : `flex min-w-0 flex-wrap items-start justify-between gap-2 ${tight ? 'pt-1' : 'pt-2'} ${side ? '@2xl:block @2xl:pb-3' : ''}`}>
        <div className="grid min-w-0 flex-1">
          <h3 id={id} className="m-0 flex min-h-control items-center text-ui font-semibold">{label}</h3>
          {note && <p className="m-0 text-xs text-muted">{note}</p>}
        </div>
        {action && <div className={side ? '@2xl:mt-2' : ''}>{action}</div>}
      </div>
      <div className="min-w-0">{rows && <Rows rows={rows} tight={tight} />}{body}</div>
    </section>;
  });
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange(value: T): void;
}) {
  return <Select label={label} variant="filled" align="end" value={value} items={options.map(([item, name]) => ({ value: item, label: name }))}
    onValueChange={(next) => onChange(next as T)} />;
}
