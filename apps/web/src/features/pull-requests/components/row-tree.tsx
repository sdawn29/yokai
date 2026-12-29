import { useState } from 'react';
import type { ViewBlock } from '@yokai/workbench-contract';
import { Chevron, FileTypeIcon, FolderTypeIcon, StatusLabel, Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel } from '@yokai/ui';
import { nestFiles } from '../../sessions';
import type { NestedFolder } from '../../sessions';

type Row = Extract<ViewBlock, { type: 'list' }>['rows'][number];
type Named = { name: string; row: Row };
const treeRow = `flex min-h-control min-w-0 cursor-default items-center gap-2 rounded-control px-2 py-1 text-xs text-ink
  hover:bg-selected/65 data-selected:bg-selected group-focus-visible/file:ui-focus-ring`;

/** The states of a row's notes, each once. */
const marks = (row: Row) => [...new Map((row.notes ?? []).flatMap((note) => note.facts ?? []).flatMap((fact) => fact.state ? [[fact.text, fact.state] as const] : []))];

function Items({ folder, open }: { folder: NestedFolder<Named>; open: readonly string[] }) {
  return <>
    {folder.folders.map((child) => <TreeItem key={child.path} value={`folder:${child.path}`} label={child.name} branch className="ui-focus-delegate group/file rounded-control">
      <TreeItemLabel className={treeRow}>
        <TreeItemIndicator className="shrink-0 text-muted"><Chevron open={open.includes(`folder:${child.path}`)} /></TreeItemIndicator>
        <FolderTypeIcon path={child.name} open={open.includes(`folder:${child.path}`)} /><span className="min-w-0 truncate font-mono" title={child.path}>{child.name}</span>
      </TreeItemLabel>
      <TreeGroup className="ps-3"><Items folder={child} open={open} /></TreeGroup>
    </TreeItem>)}
    {folder.files.map(({ name, row }) => <TreeItem key={row.id} value={row.id} label={[row.title, ...marks(row).map(([text]) => text)].join(', ')} branch={false} className="ui-focus-delegate group/file rounded-control">
      <TreeItemLabel className={treeRow}>
        <FileTypeIcon path={row.title} className="ms-4" />
        <span className="min-w-0 flex-1 truncate font-mono" title={name}>{row.title}</span>
        {marks(row).map(([text, state]) => <StatusLabel key={text} indicator={state}><span className="sr-only">{text}</span></StatusLabel>)}
      </TreeItemLabel>
    </TreeItem>)}
  </>;
}

/** A list's rows by folder. Choosing one goes to its row. */
export function RowTree({ rows, onChoose }: { rows: readonly Row[]; onChoose(row: Row): void }) {
  const [shut, setShut] = useState<string[]>([]);
  const root = nestFiles(rows.map((row) => ({ name: row.meta ? `${row.meta}/${row.title}` : row.title, row })));
  const paths = (folder: NestedFolder<Named>): string[] => folder.folders.flatMap((child) => [`folder:${child.path}`, ...paths(child)]);
  const open = paths(root).filter((path) => !shut.includes(path));
  return <Tree aria-label="File tree" activation="manual" expandOnPress expanded={open} value={rows.find((row) => row.diff !== undefined)?.id ?? ''}
    onExpandedChange={(now) => setShut(paths(root).filter((path) => !now.includes(path)))}
    onValueChange={(value) => { const row = rows.find((item) => item.id === value); if (row) onChoose(row); }}>
    <Items folder={root} open={open} />
  </Tree>;
}
