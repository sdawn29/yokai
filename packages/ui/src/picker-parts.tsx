import type { ReactNode } from 'react';
import { CommandInput } from '@ui-sdk/react/command';
import { ArrowLeftIcon, SearchIcon } from './icons';
import { IconButton } from './icon-button/icon-button';
import { Keycaps } from './keycaps/keycaps';

/** The surface of a picker's popover, without its width. */
export const pickerPopup = 'ui-overlay-surface ui-popup-motion ui-edge z-50 flex max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-overlay p-0 shadow-overlay';
export const pickerRow = `flex min-h-control min-w-0 cursor-pointer items-center gap-2 rounded-control px-2 text-ui hover:bg-raised data-highlighted:bg-raised
  data-disabled:cursor-default data-disabled:opacity-50`;

/** A picker's leading or trailing column. */
export const Mark = ({ children, className = '' }: { children?: ReactNode; className?: string }) =>
  <span aria-hidden="true" className={`grid w-4 shrink-0 place-items-center ${className}`}>{children}</span>;

export const PickerLabel = ({ children }: { children: string }) =>
  <p aria-hidden="true" className="m-0 px-2 py-1 text-caption font-semibold text-subtle">{children}</p>;

/** The search field at the top of a picker, with the way back when the list is one step inside another. */
export function PickerSearch({ id, label, back }: { id: string; label: string; back?: { label: string; title?: string; onBack(): void } }) {
  return <div className={`rule-b ui-focus-proxy flex min-h-9 shrink-0 items-center ${back ? 'gap-1 ps-1 pe-3' : 'gap-2 px-3'}`}>
    {back ? <IconButton label={back.label} hint="Back" onClick={back.onBack}><ArrowLeftIcon size={16} /></IconButton>
      : <SearchIcon size={16} className="shrink-0 text-subtle" aria-hidden="true" />}
    <CommandInput id={id} aria-label={label} placeholder={label} autoComplete="off"
      className="ui-focus-delegate h-control min-w-0 flex-1 border-0 bg-transparent p-0 text-ui text-ink placeholder:text-subtle" />
    {back ? back.title && <span className="max-w-32 shrink-0 truncate font-mono text-xs text-subtle">{back.title}</span> : <Keycaps keys="Esc" />}
  </div>;
}
