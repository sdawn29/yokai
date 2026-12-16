import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BlocksIcon, Button, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ComposeIcon, CopyButton, DiffIcon, FileTypeIcon,
  FolderIcon, FolderTypeIcon, HouseIcon, PaneTabs, PanelLeftCloseIcon, SearchField, SearchIcon, SegmentedControl,
  SegmentedControlItem, SettingsIcon, Tooltip, Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel,
  TreeViewIcon, WrenchIcon,
} from '../../src';
import './style.css';

type Entry = { path: string; children?: Entry[] };
const folder = (path: string, children: Entry[]): Entry => ({ path, children });
const file = (path: string): Entry => ({ path });

const entries: Entry[] = [
  folder('apps', [
    folder('apps/desktop', [file('apps/desktop/package.json')]),
    folder('apps/web', [
      folder('apps/web/src', [
        folder('apps/web/src/app', [file('apps/web/src/app/style.css'), file('apps/web/src/app/workspace-frame.tsx')]),
        file('apps/web/src/main.tsx'),
      ]),
      file('apps/web/package.json'),
    ]),
  ]),
  folder('docs', [file('docs/DESIGN.md'), file('docs/WORKBENCH.md')]),
  folder('packages', [folder('packages/ui', [file('packages/ui/README.md')])]),
  file('AGENTS.md'),
  file('README.md'),
  file('package.json'),
  file('pnpm-workspace.yaml'),
  file('tsconfig.base.json'),
];
const files = (items: Entry[]): string[] => items.flatMap((item) => item.children ? files(item.children) : [item.path]);
const paths = files(entries);
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

const source = `import type { ReactNode } from 'react';
import { ChevronRightIcon, PanelLeftCloseIcon } from '@yokai/ui';
import { sidebarLayout } from './sidebar-layout';

export function WorkspaceFrame({ sidebar, children }: {
  sidebar: ReactNode;
  children: ReactNode;
}) {
  return <div className="workspace-shell">
    <aside aria-label="Workbench sidebar">{sidebar}</aside>
    <main className="workspace-main">{children}</main>
  </div>;
}`.split('\n');

function Rows({ items, expanded }: { items: Entry[]; expanded: string[] }) {
  return items.map((item) => <TreeItem key={item.path} value={item.path} label={nameOf(item.path)} branch={Boolean(item.children)}
    className="ui-focus-delegate group/file">
    <TreeItemLabel className="flex min-h-control min-w-0 cursor-default items-center gap-1.5 px-2 py-1 text-xs text-ink
      hover:bg-selected/65 data-selected:bg-selected group-focus-visible/file:ui-focus-ring">
      {item.children ? <>
        <TreeItemIndicator className="shrink-0 text-muted transition-transform motion-reduce:transition-none">
          <ChevronDownIcon size={12} />
        </TreeItemIndicator>
        <FolderTypeIcon path={nameOf(item.path)} open={expanded.includes(item.path)} />
      </> : <FileTypeIcon path={nameOf(item.path)} className="ms-4.5" />}
      <span className="min-w-0 truncate">{nameOf(item.path)}</span>
    </TreeItemLabel>
    {item.children && <TreeGroup className="ps-3"><Rows items={item.children} expanded={expanded} /></TreeGroup>}
  </TreeItem>);
}

type Files = {
  selected: string; select(path: string): void;
  expanded: string[]; setExpanded(paths: string[]): void;
  query: string; setQuery(query: string): void;
};

function FileTree({ selected, select, expanded, setExpanded, query, setQuery }: Files) {
  const wanted = query.trim().toLowerCase();
  const matches = paths.filter((path) => path.toLowerCase().includes(wanted));
  return <div className="flex h-full min-h-0 flex-col">
    <div className="rule-b shrink-0 p-1.5">
      <SearchField label="Search files" placeholder="Search files" value={query} onValueChange={(value) => setQuery(String(value))} />
    </div>
    <div className="min-h-0 flex-1 overflow-auto py-1">
      {!wanted ? <Tree aria-label="Workspace file tree" activation="manual" expandOnPress expanded={expanded} onExpandedChange={setExpanded}
        value={selected} onValueChange={(value) => { if (value && paths.includes(value)) select(value); }}>
        <Rows items={entries} expanded={expanded} />
      </Tree> : !matches.length ? <p className="px-2 py-1 text-xs text-muted">No matching files.</p>
        : <ul aria-label="Matching files">{matches.map((path) => <li key={path}>
          <Button onClick={() => { select(path); setQuery(''); }}
            className="w-full min-w-0 justify-start gap-1.5 rounded-none px-2 text-start text-xs font-normal">
            <FileTypeIcon path={path} /><span className="shrink-0">{nameOf(path)}</span>
            <span className="min-w-0 truncate text-subtle">{folderOf(path)}</span>
          </Button>
        </li>)}</ul>}
    </div>
  </div>;
}

const iconButton = 'size-7 min-h-7! shrink-0 justify-center rounded-control! p-0 text-muted aria-pressed:bg-selected aria-pressed:text-ink';

function FileHeader({ path, lead, trail }: { path: string; lead?: React.ReactNode; trail?: React.ReactNode }) {
  return <div className="rule-b flex h-10 shrink-0 items-center gap-2 px-3 text-xs">
    {lead}
    <FileTypeIcon path={path} />
    <h2 className="flex min-w-0 flex-1 items-center gap-2 text-xs">
      <span className="truncate font-semibold">{nameOf(path)}</span>
      <span className="min-w-0 flex-1 truncate font-normal text-subtle">{folderOf(path)}</span>
    </h2>
    <CopyButton label="Copy path" onCopy={() => navigator.clipboard.writeText(path)} />
    {trail}
  </div>;
}

function Source() {
  return <pre tabIndex={0} aria-label="Selected file preview" className="min-h-0 flex-1 overflow-auto py-2 font-mono text-xs leading-5">
    {source.map((line, index) => <span key={index} className="grid grid-cols-[2.75rem_1fr]">
      <span aria-hidden="true" className="pe-3 text-end text-subtle tabular-nums select-none">{index + 1}</span>
      <code className="whitespace-pre">{line || ' '}</code>
    </span>)}
  </pre>;
}

function TreeToggle({ open, toggle }: { open: boolean; toggle(): void }) {
  const label = open ? 'Hide file tree' : 'Show file tree';
  return <Tooltip text={label} side="bottom">
    <Button aria-label={label} aria-pressed={open} onClick={toggle} className={iconButton}><TreeViewIcon size={14} /></Button>
  </Tooltip>;
}

type Layout = 'today' | 'sidebar' | 'header';

function FilesTab({ layout, state, sidebarTree, showSidebarTree }: {
  layout: Layout; state: Files; sidebarTree: boolean; showSidebarTree(shown: boolean): void;
}) {
  const [treeOpen, setTreeOpen] = useState(true);
  const toggle = <TreeToggle open={treeOpen} toggle={() => setTreeOpen(!treeOpen)} />;
  if (layout === 'sidebar') {
    return <div className="flex h-full min-h-0 flex-col">
      <FileHeader path={state.selected} trail={<TreeToggle open={sidebarTree} toggle={() => showSidebarTree(!sidebarTree)} />} />
      <Source />
    </div>;
  }
  if (layout === 'header') {
    return <div className="flex h-full min-h-0 flex-col">
      <FileHeader path={state.selected} trail={toggle} />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col"><Source /></div>
        {treeOpen && <div className="w-56 shrink-0 border-0 border-s border-solid border-line"><FileTree {...state} /></div>}
      </div>
    </div>;
  }
  return <div className="flex h-full min-h-0">
    <div className="flex min-w-0 flex-1 flex-col"><FileHeader path={state.selected} trail={toggle} /><Source /></div>
    {treeOpen && <div className="w-56 shrink-0 border-0 border-s border-solid border-line"><FileTree {...state} /></div>}
  </div>;
}

const railButton = 'size-8 min-h-8! justify-center rounded-control p-0 text-muted aria-pressed:bg-selected aria-pressed:text-ink';
const navRow = 'w-full justify-start gap-2 rounded-control px-2 text-ui font-normal';

function Threads() {
  return <div className="grid content-start gap-0.5 p-1.5">
    <Button className={navRow}><ComposeIcon size={14} />New thread<kbd className="ms-auto border-0 bg-transparent font-sans text-caption text-subtle">⌘N</kbd></Button>
    <Button className={navRow}><SearchIcon size={14} />Search<kbd className="ms-auto border-0 bg-transparent font-sans text-caption text-subtle">⌘K</kbd></Button>
    <p className="px-2 pt-3 pb-1 text-xs font-semibold text-muted">Threads</p>
    <Button className={navRow + ' bg-selected'}>Move the file tree</Button>
    <Button className={navRow}>Message rows on hover</Button>
    <Button className={navRow}>Add Cursor over ACP</Button>
  </div>;
}

function Mock() {
  const [layout, setLayout] = useState<Layout>('sidebar');
  const [tab, setTab] = useState<'changes' | 'files'>('files');
  const [sidebarTree, setSidebarTree] = useState(true);
  const [selected, select] = useState('apps/web/src/app/workspace-frame.tsx');
  const [expanded, setExpanded] = useState(['apps', 'apps/web', 'apps/web/src', 'apps/web/src/app']);
  const [query, setQuery] = useState('');
  const state = { selected, select, expanded, setExpanded, query, setQuery };
  const treeInSidebar = layout === 'sidebar' && tab === 'files' && sidebarTree;
  const choose = (next: typeof tab) => { setTab(next); if (next === 'files') setSidebarTree(true); };
  const kinds = {
    changes: { label: 'Changes', icon: <DiffIcon size={13} /> },
    files: { label: 'Files', icon: <FolderIcon size={13} /> },
  };

  return <div className="flex h-dvh min-h-0 flex-col bg-canvas text-ink">
    <div className="rule-b flex shrink-0 flex-wrap items-center gap-3 px-3 py-1.5 text-xs">
      <span className="font-semibold text-muted">Mockup</span>
      <SegmentedControl aria-label="Layout" value={layout} onValueChange={(value) => setLayout(value as Layout)} className="inline-flex gap-0.5">
        {([['today', 'Today'], ['sidebar', 'A: tree in left sidebar'], ['header', 'B: tree under file header']] as const).map(([value, label]) =>
          <SegmentedControlItem key={value} value={value}
            className="ui-control h-7 rounded-control px-2.5 text-xs text-muted hover:text-ink aria-checked:bg-selected aria-checked:text-ink">{label}</SegmentedControlItem>)}
      </SegmentedControl>
    </div>
    <div className="flex min-h-0 flex-1">
      <aside aria-label="Workbench sidebar" className="flex w-72 shrink-0 flex-col border-0 border-e border-solid border-line bg-sidebar">
        <header className="rule-b flex h-toolbar shrink-0 items-center gap-1 px-2">
          <Button aria-label="Collapse left sidebar" className={iconButton}><PanelLeftCloseIcon size={16} /></Button>
          <span className="text-ui font-semibold">yokai</span>
          <Button aria-label="Back" className={iconButton + ' ms-auto'}><ChevronLeftIcon size={14} /></Button>
          <Button aria-label="Forward" className={iconButton}><ChevronRightIcon size={14} /></Button>
        </header>
        <div className="flex min-h-0 flex-1">
          <nav aria-label="App sections" className="flex w-12 shrink-0 flex-col items-center gap-1 border-0 border-e border-solid border-line py-1.5">
            <Button aria-label="Home" aria-pressed={!treeInSidebar} onClick={() => setSidebarTree(false)} className={railButton}><HouseIcon size={16} /></Button>
            <Button aria-label="Extensions" className={railButton}><BlocksIcon size={16} /></Button>
            <Button aria-label="Tools" className={railButton}><WrenchIcon size={16} /></Button>
            <Button aria-label="Settings" className={railButton + ' mt-auto'}><SettingsIcon size={16} /></Button>
          </nav>
          <div className="min-w-0 flex-1">{treeInSidebar ? <FileTree {...state} /> : <Threads />}</div>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="rule-b flex h-toolbar shrink-0 items-center px-3"><h1 className="truncate text-ui font-semibold">Move the file tree</h1></header>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 text-ui">
          <p className="max-w-[80%] self-end rounded-field bg-raised px-3.5 py-2">Where is the sidebar laid out?</p>
          <p>It is in <code className="font-mono text-xs">workspace-frame.tsx</code>.</p>
        </div>
        <p className="m-3 mt-0 rounded-field border border-line px-3 py-3 text-ui text-subtle">Message the mock agent…</p>
      </main>
      <aside aria-label="Additional windows" className="w-[46%] min-w-0 shrink-0 border-0 border-s border-solid border-line">
        <PaneTabs label="Open tabs" value={tab}
          tabs={(['changes', 'files'] as const).map((value) => ({
            value, ...kinds[value],
            content: value === 'files' ? <FilesTab layout={layout} state={state} sidebarTree={treeInSidebar} showSidebarTree={setSidebarTree} />
              : <p className="p-3 text-xs text-muted">No changes in this thread.</p>,
          }))}
          onChange={choose} onClose={() => choose('changes')} additions={[]} onAdd={choose} />
      </aside>
    </div>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
