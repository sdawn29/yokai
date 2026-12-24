import { emphasize, useSelectionMotion } from '../../../../app/workbench-motion';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Chevron, FileTypeIcon, FolderTypeIcon, SearchField, Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel } from '@yokai/ui';
import { splitName } from '../workspace-names';
import { statusName, statusStyle } from './types';
import type { ChangedFile } from './types';

export interface NestedFolder<File> { name: string; path: string; folders: NestedFolder<File>[]; files: File[] }
type Folder = NestedFolder<ChangedFile>;

/** Nests files by folder; a folder holding only one folder shares its row. */
export function nestFiles<File extends { name: string }>(files: readonly File[]): NestedFolder<File> {
  type Folder = NestedFolder<File>;
  const root: Folder = { name: '', path: '', folders: [], files: [] };
  for (const file of files) {
    let node = root;
    for (const part of splitName(file.name).folder.split('/').filter(Boolean)) {
      const path = node.path ? `${node.path}/${part}` : part;
      let next = node.folders.find((folder) => folder.path === path);
      if (!next) node.folders.push(next = { name: part, path, folders: [], files: [] });
      node = next;
    }
    node.files.push(file);
  }
  const compact = (folder: Folder): Folder => {
    while (!folder.files.length && folder.folders.length === 1) {
      const only = folder.folders[0]!;
      folder = { ...only, name: `${folder.name}/${only.name}` };
    }
    return { ...folder, folders: folder.folders.map(compact) };
  };
  return { ...root, folders: root.folders.map(compact) };
}

const treeRow = `flex min-h-control min-w-0 cursor-default items-center gap-2 rounded-control px-2 py-1 text-xs text-ink
  hover:bg-selected/65 data-selected:bg-selected group-focus-visible/file:ui-focus-ring`;

function Status({ file }: { file: ChangedFile }) {
  return <span data-change-path={file.path} aria-hidden="true" className={`ms-auto w-3 shrink-0 text-center font-mono ${statusStyle[file.status]}`}>{file.status}</span>;
}

type Quiet = (file: ChangedFile) => string;

/** The same rows as the Files tree. */
function Items({ folder, open, quiet }: { folder: Folder; open: readonly string[]; quiet: Quiet }) {
  return <>
    {folder.folders.map((child) => <TreeItem key={child.path} value={`folder:${child.path}`} label={child.name} branch className="ui-focus-delegate group/file rounded-control">
      <TreeItemLabel className={treeRow}>
        <TreeItemIndicator className="shrink-0 text-muted transition-transform motion-reduce:transition-none"><Chevron /></TreeItemIndicator>
        <FolderTypeIcon path={child.name} open={open.includes(`folder:${child.path}`)} /><span className="min-w-0 truncate font-mono" title={child.path}>{child.name}</span>
      </TreeItemLabel>
      <TreeGroup className="ps-3"><Items folder={child} open={open} quiet={quiet} /></TreeGroup>
    </TreeItem>)}
    {folder.files.map((file) => <TreeItem key={file.path} value={file.path} label={`${file.name}, ${statusName[file.status]}`} branch={false} className="ui-focus-delegate group/file rounded-control">
      <TreeItemLabel className={treeRow}>
        <FileTypeIcon path={file.name} className="ms-4" />
        <span className={`min-w-0 truncate font-mono ${quiet(file)}`}>{splitName(file.name).base}</span>
        <Status file={file} />
      </TreeItemLabel>
    </TreeItem>)}
  </>;
}

export function FileList({ files, selected, flat, quiet, seen, limited, onSelect }: {
  files: readonly ChangedFile[];
  selected?: string;
  flat: boolean;
  /** How a viewed or left out file's name is drawn. */
  quiet: Quiet;
  seen: number;
  limited: boolean;
  onSelect(path: string): void;
}) {
  const list = useRef<HTMLElement>(null);
  useSelectionMotion(list, selected);
  const marks = useRef<Map<string, string>>(undefined);
  useLayoutEffect(() => {
    const previous = marks.current;
    const next = new Map(files.map(({ path, mark }) => [path, mark]));
    marks.current = next;
    if (!previous) return;
    for (const label of list.current?.querySelectorAll<HTMLElement>('[data-change-path]') ?? []) {
      const path = label.dataset.changePath!;
      if (previous.get(path) !== next.get(path) && label.parentElement) emphasize(label.parentElement);
    }
  }, [files]);
  const [filter, setFilter] = useState('');
  const [shut, setShut] = useState<string[]>([]);
  // Filtering starts with every match open; what is closed meanwhile is forgotten with the filter.
  const [shutInResults, setShutInResults] = useState<string[]>([]);
  const query = filter.trim().toLowerCase();
  const shown = files.filter((file) => file.name.toLowerCase().includes(query));
  const root = nestFiles(shown);
  const paths = (folder: Folder): string[] => folder.folders.flatMap((child) => [`folder:${child.path}`, ...paths(child)]);
  const closed = query ? shutInResults : shut;
  const open = paths(root).filter((path) => !closed.includes(path));
  return <>
    <div className="phone-search flex shrink-0 items-center gap-1 px-2 pt-1">
      <SearchField className="flex-1" label="Filter files" shortcut="/" value={filter} onChange={(event) => { setFilter(event.currentTarget.value); setShutInResults([]); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && shown.length) onSelect(shown[0]!.path);
          if (event.key === 'Escape') { if (filter) setFilter(''); else event.currentTarget.blur(); }
        }} />
    </div>
    <p className="m-0 flex shrink-0 items-center gap-2 px-3 pt-2 text-xs text-subtle">
      <span>{shown.length === 1 ? '1 file' : `${shown.length} files`}</span>
      <span className="ms-auto tabular-nums">{seen}/{files.length} viewed</span>
    </p>
    <nav ref={list} aria-label="Files changed" className="min-h-0 flex-1 overflow-auto overscroll-contain px-2 py-2">
      {!shown.length ? <p role="status" className="m-0 px-2 text-xs text-muted">No files match.</p>
        : flat ? <ul className="m-0 list-none p-0">{shown.map((file) => <li key={file.path}>
          <Button aria-label={`${file.name}, ${statusName[file.status]}`} aria-current={file.path === selected ? 'true' : undefined} title={file.name}
            onClick={() => onSelect(file.path)} className="w-full min-w-0 justify-start! gap-2 rounded-control px-2! text-xs! font-normal aria-current:bg-selected">
            <FileTypeIcon path={file.name} />
            <span className={`shrink-0 font-mono ${quiet(file)}`}>{splitName(file.name).base}</span>
            <span className="min-w-0 truncate font-mono text-subtle">{splitName(file.name).folder}</span>
            <Status file={file} />
          </Button>
        </li>)}</ul>
          : <Tree aria-label="Changed file tree" activation="manual" expandOnPress expanded={open} value={selected ?? ''}
            onExpandedChange={(now) => (query ? setShutInResults : setShut)(paths(root).filter((path) => !now.includes(path)))}
            onValueChange={(value) => { if (value && files.some((file) => file.path === value)) onSelect(value); }}>
            <Items folder={root} open={open} quiet={quiet} />
          </Tree>}
    </nav>
    {limited && <p className="m-0 px-3 pb-2 text-xs text-muted">Only some changes are shown.</p>}
  </>;
}
