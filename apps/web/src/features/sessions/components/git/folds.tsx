import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import {
  ActionMenu, Checkbox, CheckboxIndicator, Chevron, CopyIcon, EllipsisIcon, FileTypeIcon, StatusLabel, UndoIcon, Collapsible, CollapsiblePanel,
  CollapsibleTrigger,
} from '@yokai/ui';
import type { ActionMenuItem } from '@yokai/ui';
import type { GitCommit } from '@yokai/workbench-contract';
import { emphasize } from '../../../../app/workbench-motion';
import { splitName } from '../workspace-names';
import { Counts } from './counts';
import { FileDiff } from './file-diff';
import { statusName, statusWord } from './types';
import type { ChangedFile } from './types';
import { age } from './use-git';

/** Opening here never slides: the list scrolls to a file as it opens it, and a moving height would miss the place. */
const still = 'transition-none!';

/** One changed file: a row that stays at the top while its diff is read beneath it. */
export function FileFold({ file, open, read, current, look, included, stacked, menu, onToggle, onInclude, onMenu }: {
  file: ChangedFile;
  /** On a phone the folder goes under the name, and the words under the counts. */
  stacked?: boolean;
  open: boolean;
  /** Absent where nothing is marked, as in a commit. */
  read?: boolean;
  current: boolean;
  look: { view: 'unified' | 'split'; wrap: boolean };
  /** Set where the next commit is picked from. */
  included?: boolean;
  menu: readonly ActionMenuItem[];
  onToggle(): void;
  onInclude(): void;
  onMenu(value: string): void;
}) {
  const row = useRef<HTMLElement>(null);
  const mark = useRef(file.mark);
  // A row lights up when its file is edited under the reader.
  useLayoutEffect(() => {
    if (mark.current !== file.mark && row.current) emphasize(row.current);
    mark.current = file.mark;
  }, [file.mark]);
  const { base, folder } = splitName(file.name);
  const seen = read !== false;
  const nameStyle = `${seen ? '' : 'font-semibold'} ${file.status === 'D' ? 'line-through' : ''}`;
  const conflict = <span className="text-caption text-caution"><StatusLabel indicator="attention">{statusWord.U}</StatusLabel></span>;
  return <Collapsible open={open} onOpenChange={onToggle} render={<section ref={row} data-file={file.path} aria-label={file.name} />}>
    <div className="fold-head" data-current={current || undefined}>
      {included !== undefined && <span className="grid size-control shrink-0 place-items-center">
        <Checkbox aria-label={`Include ${file.name} in the commit`} checked={included} onCheckedChange={onInclude}><CheckboxIndicator /></Checkbox>
      </span>}
      <CollapsibleTrigger title={file.name} className="font-normal after:hidden"
        aria-label={[file.name, statusName[file.status], ...(read === undefined ? [] : [read ? 'read' : 'unread'])].join(', ')}>
        <span className="shrink-0 text-subtle"><Chevron open={open} /></span><FileTypeIcon path={file.name} />
        {stacked ? <>
          <span className="grid min-w-0 flex-1">
            <span className={`truncate ${nameStyle}`}>{base}</span>
            {folder && <span className="truncate text-xs text-subtle">{folder}</span>}
          </span>
          <span className="grid shrink-0 justify-items-end">
            {file.status === 'U' ? conflict : <Counts added={file.added} removed={file.removed} />}
            <span className={`text-caption ${seen ? 'text-subtle' : 'text-info'}`}>{[seen ? '' : 'Unread', file.status === 'U' ? '' : statusWord[file.status]].filter(Boolean).join(', ')}</span>
          </span>
        </> : <>
          <span className={`min-w-0 truncate ${nameStyle}`}>{base}</span>
          <span className="min-w-0 shrink-[99] truncate text-subtle @max-md:hidden">{folder}</span>
          <span className="ms-auto flex shrink-0 items-center gap-2 ps-1">
            {!seen && <span className="text-caption text-info @max-md:hidden">Unread</span>}
            {file.status === 'U' ? conflict : <>
              {statusWord[file.status] && <span className="text-caption text-subtle @max-md:hidden">{statusWord[file.status]}</span>}
              <Counts added={file.added} removed={file.removed} />
            </>}
          </span>
        </>}
      </CollapsibleTrigger>
      <ActionMenu label={`Actions for ${file.name}`} hint="File actions" trigger={<EllipsisIcon size={16} />} items={menu} onAction={onMenu} />
    </div>
    <CollapsiblePanel className={still}><FileDiff file={file} {...look} /></CollapsiblePanel>
  </Collapsible>;
}

/** One commit, opening to the files it changed. */
export function CommitFold({ commit, open, busy, stacked, onToggle, onCopy, onAction, children }: {
  commit: GitCommit;
  open: boolean;
  /** On a phone the hash and age go under the title. */
  stacked?: boolean;
  /** Undoing and reverting wait while an agent works here or another action runs. */
  busy: boolean;
  onToggle(): void;
  onCopy(): void;
  onAction(type: 'undo' | 'revert'): void;
  children: ReactNode;
}) {
  const short = commit.hash.slice(0, 7);
  return <Collapsible open={open} onOpenChange={onToggle} render={<section aria-label={commit.title} />}>
    <div className="fold-head">
      <CollapsibleTrigger title={commit.title} className="font-normal after:hidden">
        <span className="shrink-0 text-subtle"><Chevron open={open} /></span>
        {stacked ? <span className="grid min-w-0 flex-1">
          <span className={`truncate ${open ? 'font-semibold' : ''}`}>{commit.title}</span>
          <span className="text-caption text-subtle"><span className="font-mono">{short}</span>, {age(commit.time)}</span>
        </span> : <>
          <span className={`min-w-0 truncate ${open ? 'font-semibold' : ''}`}>{commit.title}</span>
          <span className="ms-auto flex shrink-0 items-center gap-3 ps-1 text-caption tabular-nums text-subtle">
            <span className="font-mono @max-md:hidden">{short}</span>{age(commit.time).replace(' ago', '')}
          </span>
        </>}
      </CollapsibleTrigger>
      <ActionMenu label={`Actions for ${short}`} hint="Commit actions" trigger={<EllipsisIcon size={16} />}
        onAction={(value) => { if (value === 'copy') onCopy(); else onAction(value === 'undo' ? 'undo' : 'revert'); }}
        items={[{ value: 'copy', label: 'Copy hash', icon: <CopyIcon size={16} /> },
          { value: commit.undoable ? 'undo' : 'revert', label: commit.undoable ? 'Undo commit' : 'Revert commit', icon: <UndoIcon size={16} />, disabled: busy }]} />
    </div>
    <CollapsiblePanel className={`ps-4 ${still}`}>{children}</CollapsiblePanel>
  </Collapsible>;
}
