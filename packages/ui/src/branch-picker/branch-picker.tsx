import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Command, CommandInput, CommandList } from '@ui-sdk/react/command';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { Button } from '../button/button';
import { Chevron } from '../chevron/chevron';
import { BranchIcon } from '../icons';
import { PickerLabel, pickerPopup } from '../picker-parts';
import { pickerFocus } from '../sheet';
import { Tooltip } from '../tooltip/tooltip';
import { BranchList } from './branch-list';
import type { BranchChoice, BranchFolder } from './branch-list';
import { FolderRow } from './folder-row';

/** The branch checked out, as a row of a panel, opening a searchable list to switch or create one. */
export function BranchPicker({ label, detached, branches, onOpenChange, onPick, onCreate, disabled, side = 'top', counts, folders, inside, onInside, onInit, locked, compact }: {
  /** The branch, the commit on a detached head, or what several folders are called together. */
  label: string;
  detached?: boolean;
  branches: readonly BranchChoice[];
  onOpenChange?(open: boolean): void;
  onPick(branch: BranchChoice): void;
  onCreate(name: string): void;
  /** Why switching is unavailable. */
  disabled?: string;
  side?: 'top' | 'bottom';
  /** Commits to push and pull, after the label. */
  counts?: ReactNode;
  /** Set when there are several folders: they are listed first, then one folder's branches. */
  folders?: readonly BranchFolder[];
  inside?: string;
  onInside?(value: string | undefined): void;
  onInit?(value: string): void;
  /** Why no folder's branch can be switched, said under the list of folders. */
  locked?: string;
  /** In a container under 32rem (`lg`) or 20rem (`xs`), only the glyph shows. The name stays in the accessible name and on hover. */
  compact?: 'lg' | 'xs';
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [open, setOpen] = useState(false);
  const opened = folders?.find(({ value }) => value === inside);

  function change(next: boolean) {
    if (next) onInside?.(undefined);
    setOpen(next);
    onOpenChange?.(next);
  }

  const narrow = compact === 'lg' ? '@max-lg:hidden' : compact === 'xs' ? '@max-xs:hidden' : '';
  const face = <>
    <BranchIcon size={16} />
    <span className={`min-w-0 truncate ${narrow}`}>{label}</span>
    {detached && <span className={`shrink-0 text-caution ${narrow}`}>detached</span>}
    {counts}
    <span className={`flex shrink-0 ${narrow}`}><Chevron /></span>
  </>;
  const name = `Branch ${label}`;
  const shape = 'inline-flex h-control min-w-0 max-w-56 items-center gap-2 rounded-control border-0 bg-transparent px-2 text-ui';

  if (disabled) return <Tooltip text={disabled} side={side}>
    <Button aria-disabled="true" aria-label={`${name}. ${disabled}`} className={`${shape} cursor-default font-normal text-muted opacity-60`}>{face}</Button>
  </Tooltip>;

  return <Popover presentation="auto" open={open} onOpenChange={change}>
    <PopoverTrigger type="button" aria-label={name} title={label} className={`ui-press ${shape} text-ink enabled:hover:bg-raised data-open:bg-selected`}>{face}</PopoverTrigger>
    <PopoverContent side={side} align="start" sideOffset={8} collisionPadding={12} initialFocus={pickerFocus('#' + inputId)}
      className={`${pickerPopup} ${folders ? 'w-96' : 'w-80'}`}>
      <PopoverTitle className="sr-only">Switch branch</PopoverTitle>
      {folders && !inside ? <Command key="folders" filter={false} className="flex w-full flex-col border-0 bg-transparent">
        <CommandInput id={inputId} aria-label="Folders" readOnly className="sr-only" />
        <CommandList aria-label="Folders" className="max-h-64 overflow-y-auto p-2">
          <PickerLabel>Folders</PickerLabel>
          {folders.map((folder) => <FolderRow key={folder.value} folder={folder} locked={Boolean(locked)}
            onOpen={() => onInside?.(folder.value)} onInit={() => onInit?.(folder.value)} />)}
        </CommandList>
        {locked && <p role="status" className="rule-t m-0 px-4 py-2 text-xs text-muted">{locked}</p>}
      </Command> : <BranchList key="branches" inputId={inputId} from={opened?.branch ?? label} branches={branches}
        back={folders && { label: 'Back to folders', title: opened?.name, onBack: () => onInside?.(undefined) }}
        onPick={(branch) => { change(false); if (!branch.current) onPick(branch); }}
        onCreate={(name) => { change(false); onCreate(name); }} />}
    </PopoverContent>
  </Popover>;
}
