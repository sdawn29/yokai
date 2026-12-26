import { useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { Chevron, FileTypeIcon, FolderTypeIcon, SearchField, Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel } from '@yokai/ui';
import { splitName } from '../workspace-names';
import { Counts } from './counts';
import type { ChangedFile } from './types';

export interface NestedFolder<File> { name: string; path: string; folders: NestedFolder<File>[]; files: File[] }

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

const folderPaths = (folder: NestedFolder<ChangedFile>): string[] => folder.folders.flatMap((child) => [child.path, ...folderPaths(child)]);
/** Folder and file values share the tree, so each says which it is. */
const fileValue = (path: string) => `file:${path}`;

/** The changed files under their folders. A name is bold until its diff has been read. */
export function FileTree({ files, current, read, inputRef, onOpen, onDismiss }: {
  files: readonly ChangedFile[];
  current?: string;
  read(file: ChangedFile): boolean;
  inputRef: Ref<HTMLInputElement>;
  onOpen(path: string): void;
  /** Escape with nothing to clear. */
  onDismiss(): void;
}) {
  const [filter, setFilter] = useState('');
  const [shut, setShut] = useState<readonly string[]>([]);
  const query = filter.trim().toLowerCase();
  const shown = files.filter(({ name }) => name.toLowerCase().includes(query));
  const root = nestFiles(shown);
  const open = folderPaths(root).filter((path) => !shut.includes(path));
  const items = (folder: NestedFolder<ChangedFile>): ReactNode => <>
    {folder.folders.map((child) => <TreeItem key={child.path} value={child.path} label={child.name} branch className="ui-focus-delegate group/file rounded-control">
      <TreeItemLabel className="tree-row"><TreeItemIndicator className="shrink-0 text-muted"><Chevron /></TreeItemIndicator>
        <FolderTypeIcon path={child.name} open={open.includes(child.path)} /><span title={child.name} className="min-w-0 truncate">{child.name}</span></TreeItemLabel>
      <TreeGroup className="ps-3">{items(child)}</TreeGroup></TreeItem>)}
    {folder.files.map((file) => {
      const { base } = splitName(file.name);
      return <TreeItem key={file.path} value={fileValue(file.path)} label={base} branch={false} className="ui-focus-delegate group/file rounded-control">
        <TreeItemLabel className="tree-row"><FileTypeIcon path={file.name} className="ms-4" />
          <span title={file.name} className={`min-w-0 flex-1 truncate ${read(file) ? 'text-muted' : 'font-semibold'} ${file.status === 'D' ? 'line-through' : ''}`}>{base}</span>
          {file.status === 'U' ? <span className="shrink-0 text-caption text-caution">Conflict</span> : <Counts added={file.added} removed={file.removed} />}
        </TreeItemLabel></TreeItem>;
    })}
  </>;
  return <aside aria-label="File tree" className="flex min-h-0 flex-1 flex-col">
    <div className="shrink-0 p-2"><SearchField ref={inputRef} label="Filter files" shortcut="/" value={filter} onChange={(event) => setFilter(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && shown[0]) onOpen(shown[0].path);
        else if (event.key === 'Escape') { event.stopPropagation(); if (filter) setFilter(''); else onDismiss(); }
      }} /></div>
    <div className="min-h-0 flex-1 overflow-auto overscroll-contain px-2 pb-3">
      {!shown.length ? <p role="status" className="px-2 text-xs text-muted">No files match</p>
        : <Tree aria-label="Changed files" activation="manual" expandOnPress expanded={open} value={current ? fileValue(current) : ''}
          onExpandedChange={(now) => setShut(folderPaths(root).filter((path) => !now.includes(path)))}
          onValueChange={(value) => { if (value?.startsWith('file:')) onOpen(value.slice(5)); }}>{items(root)}</Tree>}
    </div>
  </aside>;
}
