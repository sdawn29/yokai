import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { Button } from '../button/button';
import { Chevron } from '../chevron/chevron';
import { BranchIcon, CheckIcon, ChevronLeftIcon, FolderIcon, PlusIcon, SearchIcon } from '../icons';
import { Keycaps } from '../keycaps/keycaps';
import { pickerFocus } from '../sheet';
import { Tooltip } from '../tooltip/tooltip';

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
}

const row = `flex min-h-control min-w-0 cursor-pointer items-center gap-2 rounded-control px-2 text-ui hover:bg-raised data-highlighted:bg-raised
  data-disabled:cursor-default data-disabled:opacity-50`;

/** The branch checked out, opening a searchable list to switch or create one. */
export function BranchPicker({ label, detached, branches, onOpenChange, onPick, onCreate, disabled, variant = 'chip', side = 'top', counts, folder, folders, inside, onInside, onInit }: {
  /** The branch, the commit on a detached head, or what several folders are called together. */
  label: string;
  detached?: boolean;
  branches: readonly BranchChoice[];
  onOpenChange?(open: boolean): void;
  onPick(branch: BranchChoice): void;
  onCreate(name: string): void;
  /** Why switching is unavailable. */
  disabled?: string;
  /** chip sits under the composer; bar is a row of a panel. */
  variant?: 'chip' | 'bar';
  side?: 'top' | 'bottom';
  /** Commits to push and pull, after the label. */
  counts?: ReactNode;
  /** Names the chip after one folder of several, with its branch beside it. */
  folder?: { name: string; icon: ReactNode; changes: number; hint?: string };
  /** Set when there are several folders: they are listed first, then one folder's branches. */
  folders?: readonly BranchFolder[];
  inside?: string;
  onInside?(value: string | undefined): void;
  onInit?(value: string): void;
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wanted = query.trim();
  const found = branches.filter((branch) => branch.name.toLowerCase().includes(wanted.toLowerCase()));
  const creatable = wanted && !/\s/.test(wanted) && !branches.some((branch) => branch.name === wanted);
  const groups = [['Local', found.filter(({ remote }) => !remote)], ['Remote', found.filter(({ remote }) => remote)]] as const;
  const choosing = Boolean(folders) && !inside;
  const insideName = folders?.find(({ value }) => value === inside)?.name;

  function change(next: boolean) {
    if (next) {
      setQuery('');
      onInside?.(undefined);
    }
    setOpen(next);
    onOpenChange?.(next);
  }

  const face = <>
    {folder ? <>{folder.icon}<span className="min-w-0 truncate font-mono text-ink">{folder.name}</span></> : <BranchIcon size={16} />}
    <span className={'min-w-0 truncate' + (folder ? ' font-mono' : '') + (variant === 'chip' ? ' ui-chip-words' : '')}>{label}</span>
    {detached && <span className="shrink-0 text-caution">detached</span>}
    {counts}
    {folder && folder.changes > 0 && <span className="shrink-0 tabular-nums text-subtle">{folder.changes}</span>}
    {variant === 'bar' && <Chevron />}
  </>;
  const name = folder ? [folder.name, `branch ${label}`, ...(folder.changes ? [`${folder.changes} changed`] : []), ...(folder.hint ? [folder.hint] : [])].join(', ')
    : `Branch ${label}`;
  const shape = folder ? 'ui-chip max-w-80 shrink-0' : variant === 'chip' ? 'ui-chip max-w-56'
    : 'inline-flex h-control min-w-0 max-w-56 items-center gap-2 rounded-control border-0 bg-transparent px-2 text-ui';

  if (disabled) return <Tooltip text={disabled} side={side}>
    <Button aria-disabled="true" aria-label={`${name}. ${disabled}`} className={`${shape} cursor-default font-normal text-muted opacity-60`}>{face}</Button>
  </Tooltip>;

  return <Popover presentation="auto" open={open} onOpenChange={change}>
    <PopoverTrigger type="button" aria-label={name} title={variant === 'chip' ? name : undefined} className={`ui-press ${shape} ${folder ? '' : 'text-ink'} enabled:hover:bg-raised data-open:bg-selected`}>{face}</PopoverTrigger>
    <PopoverContent side={side} align="start" sideOffset={8} collisionPadding={12} initialFocus={pickerFocus('#' + inputId)}
      className="ui-overlay-surface ui-popup-motion ui-edge z-50 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-overlay p-0 shadow-overlay">
      <PopoverTitle className="sr-only">Switch branch</PopoverTitle>
      {choosing ? <Command key="folders" filter={false} className="flex w-full flex-col border-0 bg-transparent">
        <CommandInput id={inputId} aria-label="Folders" readOnly className="sr-only" />
        <CommandList aria-label="Folders" className="max-h-64 overflow-y-auto p-2">
          <p aria-hidden="true" className="m-0 px-2 py-1 text-caption font-semibold text-subtle">Folders</p>
          {folders!.map((folder) => <CommandItem key={folder.value} value={folder.value} label={folder.name} className={row}
            aria-description={folder.branch ? `On ${folder.branch}` : 'No Git. Initialize Git'}
            onSelect={() => { if (!folder.branch) return onInit?.(folder.value); setQuery(''); onInside?.(folder.value); }}>
            <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center text-muted"><FolderIcon size={16} /></span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{folder.name}</span>
            {folder.branch ? <span className="min-w-0 truncate font-mono text-xs text-subtle">{folder.branch}</span>
              : <span className="shrink-0 text-xs text-info">Initialize Git</span>}
          </CommandItem>)}
        </CommandList>
      </Command> : <>
        {folders && <div className="rule-b flex h-9 shrink-0 items-center gap-2 px-2">
          <Button className="min-h-control gap-2 px-2! text-xs!" onClick={() => onInside?.(undefined)}>
            <span aria-hidden="true" className="grid place-items-center [&>svg]:size-3!"><ChevronLeftIcon size={12} /></span>Folders
          </Button>
          <span className="min-w-0 truncate font-mono text-xs text-muted">{insideName}</span>
        </div>}
        <Command key="branches" filter={false} query={query} onQueryChange={setQuery} className="flex w-full flex-col border-0 bg-transparent">
          <div className="rule-b ui-focus-proxy flex h-9 shrink-0 items-center gap-2 px-3">
            <SearchIcon size={16} className="shrink-0 text-subtle" aria-hidden="true" />
            <CommandInput id={inputId} aria-label="Find or create a branch" placeholder="Find or create a branch" autoComplete="off"
              className="ui-focus-delegate h-control min-w-0 flex-1 border-0 bg-transparent p-0 text-ui text-ink placeholder:text-subtle" />
            <Keycaps keys="Esc" />
          </div>
          <div className="max-h-64 overflow-y-auto overscroll-contain p-2">
            <CommandEmpty className="hidden px-2 py-2 text-xs text-muted data-empty:block">No branches match.</CommandEmpty>
            <CommandList aria-label="Branches" className="max-h-none overflow-visible overscroll-auto">
              {groups.map(([group, list]) => list.length > 0 && <div key={group} role="presentation">
                <p aria-hidden="true" className="m-0 px-2 py-1 text-caption font-semibold text-subtle">{group}</p>
                {list.map((branch) => <CommandItem key={branch.name} value={branch.name} label={branch.name} disabled={Boolean(branch.unavailable)}
                  aria-description={branch.current ? 'Current' : branch.unavailable ?? branch.detail} className={row}
                  onSelect={() => { change(false); if (!branch.current) onPick(branch); }}>
                  <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center">{branch.current && <CheckIcon size={16} />}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{branch.name}</span>
                  <span className="shrink-0 text-xs text-subtle">{branch.unavailable ?? branch.detail}</span>
                </CommandItem>)}
              </div>)}
              {creatable && <CommandItem value={`create:${wanted}`} label={wanted} className={row}
                onSelect={() => { change(false); onCreate(wanted); }}>
                <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center"><PlusIcon size={16} /></span>
                <span className="min-w-0 flex-1 truncate">Create <span className="font-mono text-xs">{wanted}</span></span>
                <span className="shrink-0 truncate text-xs text-subtle">from {label}</span>
              </CommandItem>}
            </CommandList>
          </div>
        </Command>
      </>}
    </PopoverContent>
  </Popover>;
}
