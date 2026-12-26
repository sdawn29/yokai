import { CommandItem } from '@ui-sdk/react/command';
import { BranchIcon, ChevronRightIcon, FolderIcon, FolderOpenIcon } from '../icons';
import { Mark, pickerRow } from '../picker-parts';
import type { BranchFolder } from './branch-list';

/** A workspace folder with the branch it is on. Choosing it opens its branches, or starts Git where there is none. */
export function FolderRow({ folder, locked, onOpen, onInit }: {
  folder: BranchFolder;
  /** Nothing can be switched now: the row is only read. */
  locked?: boolean;
  onOpen(): void;
  onInit?(): void;
}) {
  const { name, branch, parent, primary, changes, note } = folder;
  const act = locked ? undefined : branch ? onOpen : onInit;
  return <CommandItem value={`folder:${folder.value}`} label={name} className={pickerRow} onSelect={() => act?.()}
    aria-description={[primary && 'Agent starts here', parent && `In ${parent}`, note, branch ? `On ${branch}` : 'No Git', !branch && act && 'Initialize Git', changes ? `${changes} changed` : ''].filter(Boolean).join('. ')}>
    <Mark className="text-muted">{primary ? <FolderOpenIcon size={16} /> : <FolderIcon size={16} />}</Mark>
    <span className="min-w-0 max-w-3/5 truncate">{name}{parent && <span className="text-xs text-subtle"> in {parent}</span>}</span>
    <span className="flex min-w-0 flex-1 items-center justify-end gap-2 text-xs text-subtle">
      {note && <span className="shrink-0 text-caution">{note}</span>}
      {branch ? <>
        {Boolean(changes) && <span className="shrink-0 tabular-nums">{changes} changed</span>}
        <span className="flex min-w-0 items-center gap-1"><BranchIcon size={12} className="shrink-0" /><span className="truncate font-mono text-caption">{branch}</span></span>
      </> : !note && <span className={`shrink-0 ${act ? 'text-info' : ''}`}>{act ? 'Initialize Git' : 'No Git'}</span>}
    </span>
    {!locked && <Mark className="text-subtle">{branch && <ChevronRightIcon size={12} />}</Mark>}
  </CommandItem>;
}
