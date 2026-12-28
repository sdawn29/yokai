import type { ReactNode } from 'react';
import { Command, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import type { BranchFolder } from '../branch-picker/branch-list';
import { FolderRow } from '../branch-picker/folder-row';
import { CheckIcon } from '../icons';
import { Mark, PickerLabel, pickerRow } from '../picker-parts';

export interface WherePlace {
  value: string;
  label: string;
  detail?: string;
  icon: ReactNode;
  /** Where it runs now. */
  current?: boolean;
  disabled?: boolean;
}

/** Groups of rows with nothing to search, and why nothing can be changed when there is a reason to give. */
export function WhereList({ inputId, label, locked, children }: { inputId: string; label: string; locked?: true | string; children: ReactNode }) {
  return <Command filter={false} className="flex w-full flex-col border-0 bg-transparent">
    <CommandInput id={inputId} aria-label={label} readOnly className="sr-only" />
    <CommandList aria-label={label} className="ui-dividers max-h-none overflow-visible p-0">{children}</CommandList>
    {typeof locked === 'string' && <p role="status" className="rule-t m-0 px-4 py-2 text-xs text-muted">{locked}</p>}
  </Command>;
}

export function PlaceRows({ label, items, onChoose }: { label: string; items: readonly WherePlace[]; onChoose(value: string): void }) {
  return <div role="presentation" className="p-2">
    <PickerLabel>{label}</PickerLabel>
    {items.map((place) => <CommandItem key={place.value} value={`place:${place.value}`} label={place.label} disabled={place.disabled}
      aria-description={[place.current && 'Current', place.detail].filter(Boolean).join('. ') || undefined}
      className={`${pickerRow} data-disabled:opacity-100! ${place.detail ? 'items-start! py-1' : ''}`} onSelect={() => onChoose(place.value)}>
      <span className="grid h-5 place-items-center"><Mark className="text-muted">{place.icon}</Mark></span>
      <span className="grid min-w-0 flex-1">
        <span className="truncate">{place.label}</span>
        {place.detail && <span className="text-caption text-subtle wrap-anywhere">{place.detail}</span>}
      </span>
      <span className="grid h-5 place-items-center"><Mark>{place.current && <CheckIcon size={16} />}</Mark></span>
    </CommandItem>)}
  </div>;
}

export function FolderRows({ folders, locked, onOpen, onInit }: {
  folders: readonly BranchFolder[];
  locked?: true | string;
  onOpen(folder: string): void;
  onInit?(folder: string): void;
}) {
  return <div role="presentation" className="p-2">
    <PickerLabel>{folders.length > 1 ? 'Folders' : 'Folder'}</PickerLabel>
    {folders.map((entry) => <FolderRow key={entry.value} folder={entry} locked={Boolean(locked)}
      onOpen={() => onOpen(entry.value)} onInit={() => onInit?.(entry.value)} />)}
  </div>;
}
