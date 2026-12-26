import { useState } from 'react';
import type { ComponentProps } from 'react';
import { Command, CommandEmpty, CommandItem, CommandList } from '@ui-sdk/react/command';
import { CheckIcon, PlusIcon } from '../icons';
import { Mark, PickerLabel, PickerSearch, pickerRow } from '../picker-parts';

export interface BranchChoice {
  name: string;
  remote: boolean;
  current: boolean;
  /** Why it cannot be picked. */
  unavailable?: string;
  detail?: string;
}

export interface BranchFolder {
  value: string;
  name: string;
  /** Not set for a folder without Git. */
  branch?: string;
  /** Where it is, when another folder has the same name. */
  parent?: string;
  /** Where the agent starts. */
  primary?: boolean;
  /** Files not committed. */
  changes?: number;
  /** What a worktree does with it. */
  note?: string;
}

/** One repository's branches: search, switch, or create one from what was typed. */
export function BranchList({ inputId, from, branches, back, onPick, onCreate }: {
  inputId: string;
  /** What a new branch starts from. */
  from: string;
  branches: readonly BranchChoice[];
  back?: ComponentProps<typeof PickerSearch>['back'];
  onPick(branch: BranchChoice): void;
  onCreate(name: string): void;
}) {
  const [query, setQuery] = useState('');
  const wanted = query.trim();
  const found = branches.filter((branch) => branch.name.toLowerCase().includes(wanted.toLowerCase()));
  const creatable = wanted && !/\s/.test(wanted) && !branches.some((branch) => branch.name === wanted);
  const groups = [['Local', found.filter(({ remote }) => !remote)], ['Remote', found.filter(({ remote }) => remote)]] as const;
  return <Command filter={false} query={query} onQueryChange={setQuery} className="flex w-full flex-col border-0 bg-transparent">
    <PickerSearch id={inputId} label="Find or create a branch" back={back} />
    <div className="max-h-64 overflow-y-auto overscroll-contain p-2">
      <CommandEmpty className="hidden px-2 py-2 text-xs text-muted data-empty:block">No branches match.</CommandEmpty>
      <CommandList aria-label="Branches" className="max-h-none overflow-visible overscroll-auto">
        {groups.map(([group, list]) => list.length > 0 && <div key={group} role="presentation">
          <PickerLabel>{group}</PickerLabel>
          {list.map((branch) => <CommandItem key={branch.name} value={branch.name} label={branch.name} disabled={Boolean(branch.unavailable)}
            aria-description={branch.current ? 'Current' : branch.unavailable ?? branch.detail} className={pickerRow} onSelect={() => onPick(branch)}>
            <Mark>{branch.current && <CheckIcon size={16} />}</Mark>
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{branch.name}</span>
            <span className="shrink-0 text-xs text-subtle">{branch.unavailable ?? branch.detail}</span>
          </CommandItem>)}
        </div>)}
        {creatable && <CommandItem value={`create:${wanted}`} label={wanted} className={pickerRow} onSelect={() => onCreate(wanted)}>
          <Mark><PlusIcon size={16} /></Mark>
          <span className="min-w-0 flex-1 truncate">Create <span className="font-mono text-xs">{wanted}</span></span>
          <span className="shrink-0 truncate text-xs text-subtle">from {from}</span>
        </CommandItem>}
      </CommandList>
    </div>
  </Command>;
}
