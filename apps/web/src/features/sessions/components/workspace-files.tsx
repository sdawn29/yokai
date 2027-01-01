import { useSelectionMotion } from '../../../app/workbench-motion';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSearch } from './file-search';
import { retainTabFiles, workspaceExpandedLimit, workspaceTreeWidth } from '@yokai/workbench-contract';
import type { Actions, WorkspaceEntry, WorkspaceFilesState, WorkspaceFilesTab, WorkspacePaneTab, WorkspaceScope, WorkspaceScroll } from '@yokai/workbench-contract';
import { ChevronDownIcon, ChevronLeftIcon, CopyButton, EmptyState, FileTextIcon, Resizable, ResizableHandle, ResizablePanel, TreeViewIcon, Tree, TreeGroup, TreeItem,
  TreeItemIndicator, TreeItemLabel, FileTypeIcon, FolderTypeIcon, IconButton, Notice, Loading } from '@yokai/ui';
import { onPhone, remote, workbenchClient } from '../../../platform/client';
import { ActivityFilePreview, FileHeader } from './activity-file-preview';
import { EditorMenu } from './editor-menu';
import { RenderedFile, renderKind } from './file-render';
import { ViewToggle } from './view-toggle';
import { useListMinShare } from './use-list-min-share';
import type { ActivityFileRequest } from './activity-file-preview';

export type ActivitySelection = { request: ActivityFileRequest; revision: number };
/** A workspace file to show and point out in the tree. */
export type OpenedFile = { path: string; line?: number; revision: number };
type Directory = Actions['listWorkspaceDirectory']['result'];
type Preview = { file?: Actions['readWorkspaceFile']['result'] & { line?: number }; error?: string };
type PaneUpdate = Omit<Actions['setWorkspaceFilesState']['args'], 'sessionId'>;

function scrollPosition(element: HTMLElement): WorkspaceScroll {
  return { top: Math.max(0, Math.round(element.scrollTop)), left: Math.max(0, Math.round(element.scrollLeft)) };
}

/** A changed file's letter and the color that goes with it; the letter is there so color never stands alone. */
const markStyles = { M: 'text-positive', A: 'text-positive', D: 'text-danger', U: 'text-caution', '?': 'text-caution' } as const;
type Mark = keyof typeof markStyles;
const markTitles: Record<Mark, string> = { M: 'Modified', A: 'Added', D: 'Deleted', U: 'Conflict', '?': 'Untracked' };

function FileItems({ items, directories, expanded, marks }: {
  items: WorkspaceEntry[]; directories: Record<string, Directory>; expanded: readonly string[]; marks: ReadonlyMap<string, Mark>;
}) {
  return items.map((item) => {
    const folder = item.kind === 'directory';
    const children = directories[item.path];
    const mark = folder ? undefined : marks.get(item.path);
    return <TreeItem key={item.path} value={item.path} label={item.name} branch={folder}
      className="ui-focus-delegate group/file rounded-control">
      <TreeItemLabel className="flex min-h-control min-w-0 cursor-default items-center gap-1 rounded-control px-1 py-1
        text-xs text-ink hover:bg-selected/65 data-selected:bg-selected group-focus-visible/file:ui-focus-ring">
        {folder ? <>
          <TreeItemIndicator className="shrink-0 text-muted transition-transform motion-reduce:transition-none">
            <ChevronDownIcon size={12} />
          </TreeItemIndicator>
          <FolderTypeIcon path={item.name} open={expanded.includes(item.path)} />
        </> : <FileTypeIcon path={item.name} className="ms-3" />}
        <span className="min-w-0 flex-1 truncate" title={item.name}>{item.name}</span>
        {mark && <span aria-hidden="true" title={markTitles[mark]} className={`w-4 shrink-0 text-center text-caption font-semibold ${markStyles[mark]}`}>{mark}</span>}
      </TreeItemLabel>
      {children && <TreeGroup className="ps-2">
        <FileItems items={children.entries} directories={directories} expanded={expanded} marks={marks} />
      </TreeGroup>}
    </TreeItem>;
  });
}

type Selection = { kind: 'activity'; activity: ActivitySelection }
  | { kind: 'workspace'; path: string; line?: number; scroll?: WorkspaceScroll; restored?: true; reveal?: true };

export function WorkspaceFiles({ scope, elsewhere, tab, openTabs, activity, opened, savedPane, onActivityHandled, onPathsChange }: {
  scope: WorkspaceScope;
  /** The files are on a paired Mac, so no editor here can open them. */
  elsewhere?: boolean;
  /** The Files tab being shown. Each has its own file; the tree is shared. */
  tab: WorkspaceFilesTab;
  openTabs: readonly WorkspacePaneTab[];
  activity?: ActivitySelection;
  opened?: OpenedFile;
  savedPane?: WorkspaceFilesState;
  onActivityHandled(revision: number): void;
  /** Told which file each tab shows, so the pane can name them. */
  onPathsChange(paths: Partial<Record<WorkspaceFilesTab, string>>): void;
}) {
  const initialFolders = useRef(savedPane?.expanded ?? []);
  const [treeShare, setTreeShare] = useState(savedPane?.treeWidthPercent ?? workspaceTreeWidth.initial);
  const [treeHidden, setTreeHidden] = useState(savedPane?.treeHidden ?? false);
  const [measure, minShare] = useListMinShare();
  const shownShare = Math.max(treeShare, minShare);
  const [roots, setRoots] = useState<WorkspaceEntry[]>();
  const changes = useQuery({
    queryKey: ['workspace-tree-changes', scope], staleTime: 15_000, retry: false,
    queryFn: ({ signal }) => workbenchClient.agents.readWorkspaceChanges({ scope }, { signal }),
  }).data;
  const marks = useMemo(() => new Map<string, Mark>((changes?.files ?? []).map(({ path, status, untracked }) => [path, untracked ? '?' : status])), [changes]);
  const [directories, setDirectories] = useState<Record<string, Directory>>({});
  const [expanded, setExpanded] = useState(initialFolders.current);
  const expandedRef = useRef(initialFolders.current);
  const [selections, setSelections] = useState<Partial<Record<WorkspaceFilesTab, Selection>>>(() => ({
    ...Object.fromEntries(Object.entries({ ...(savedPane?.file ? { files: savedPane.file } : {}), ...savedPane?.tabFiles })
      .map(([id, file]) => [id, { kind: 'workspace', ...file, restored: true }])),
    ...(activity ? { [tab]: { kind: 'activity', activity } } : {}),
    ...(opened ? { [tab]: { kind: 'workspace', path: opened.path, line: opened.line, reveal: true } } : {}),
  }));
  const selection = selections[tab];
  const [preview, setPreview] = useState<Preview & { of: Selection }>();
  // A preview read for another tab or file is never shown, even for one frame.
  const shown = preview && preview.of === selection ? preview : undefined;
  const [treeError, setTreeError] = useState<string>();
  const [editorError, setEditorError] = useState<string>();
  // Markdown and HTML open rendered; a path in here is shown as code instead.
  const [codePaths, setCodePaths] = useState<ReadonlySet<string>>(new Set());
  const tree = useRef<HTMLDivElement>(null);
  const initialTreeScroll = useRef(savedPane?.treeScroll);
  const treeReady = useRef(false);
  const lastTreeScroll = useRef(savedPane?.treeScroll);
  const lastPreviewScroll = useRef<Partial<Record<WorkspaceFilesTab, { path: string; scroll?: WorkspaceScroll }>>>(
    { ...(savedPane?.file ? { files: savedPane.file } : {}), ...savedPane?.tabFiles });
  const pendingScroll = useRef<PaneUpdate>(undefined);
  const scrollTimer = useRef<number>(undefined);
  const seenActivity = useRef(activity?.revision);
  const request = selection?.kind === 'activity' ? selection.activity.request : undefined;
  const previewPath = request?.path ?? (selection?.kind === 'workspace' ? selection.path : undefined);
  const selected = shown?.file?.path ?? (selection?.kind === 'workspace' ? selection.path : null);
  useSelectionMotion(tree, selected);

  useEffect(() => onPathsChange(Object.fromEntries(Object.entries(selections).map(([id, entry]) =>
    [id, entry.kind === 'activity' ? entry.activity.request.path : entry.path]))), [selections, onPathsChange]);

  const previousTabs = useRef(openTabs);
  const openKey = openTabs.join(' ');
  useEffect(() => {
    const before = previousTabs.current;
    const next = openKey.split(' ') as WorkspacePaneTab[];
    previousTabs.current = next;
    setSelections((current) => retainTabFiles(current, before, next));
    lastPreviewScroll.current = retainTabFiles(lastPreviewScroll.current, before, next);
  }, [openKey]);

  const remember = useCallback(async (patch: PaneUpdate) => {
    if (scope.kind !== 'thread') return;
    try {
      await workbenchClient.agents.setWorkspaceFilesState({ sessionId: scope.sessionId, ...patch });
    } catch (error) {
      setTreeError(error instanceof Error ? error.message : 'Could not save the Files pane.');
    }
  }, [scope]);

  const flushScroll = useCallback(() => {
    if (scrollTimer.current !== undefined) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = undefined;
    const patch = pendingScroll.current;
    pendingScroll.current = undefined;
    if (patch) void remember(patch);
  }, [remember]);

  function queueScroll(patch: PaneUpdate) {
    if (scope.kind !== 'thread') return;
    pendingScroll.current = { ...pendingScroll.current, ...patch };
    if (scrollTimer.current === undefined) {
      flushScroll();
      scrollTimer.current = window.setTimeout(flushScroll, 120);
    }
  }

  useEffect(() => {
    window.addEventListener('blur', flushScroll);
    window.addEventListener('pagehide', flushScroll);
    return () => {
      window.removeEventListener('blur', flushScroll);
      window.removeEventListener('pagehide', flushScroll);
      flushScroll();
    };
  }, [flushScroll]);

  // Leaving a tab keeps its place, so coming back to it restores rather than saves afresh.
  useEffect(() => () => {
    flushScroll();
    const place = lastPreviewScroll.current[tab];
    setSelections((current) => {
      const left = current[tab];
      return left?.kind === 'workspace' && place?.path === left.path
        ? { ...current, [tab]: { ...left, scroll: place.scroll, restored: true } } : current;
    });
  }, [tab, flushScroll]);

  useEffect(() => {
    if (!activity || activity.revision === seenActivity.current) return;
    seenActivity.current = activity.revision;
    setSelections((current) => ({ ...current, [tab]: { kind: 'activity', activity } }));
  }, [activity, tab]);

  const seenOpened = useRef(opened?.revision);
  useEffect(() => {
    if (!opened || opened.revision === seenOpened.current) return;
    seenOpened.current = opened.revision;
    setSelections((current) => ({ ...current, [tab]: { kind: 'workspace', path: opened.path, line: opened.line, reveal: true } }));
  }, [opened, tab]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadTree() {
      const { entries } = await workbenchClient.agents.listWorkspaceDirectory({ scope }, { signal });
      const listings: Record<string, Directory> = {};
      for (const directory of initialFolders.current) {
        signal.throwIfAborted();
        try {
          listings[directory] = await workbenchClient.agents.listWorkspaceDirectory({ scope, directory }, { signal });
        } catch {
          // A folder can be removed between launches. Restore the remaining branches.
        }
      }
      if (signal.aborted) return;
      setDirectories((previous) => ({ ...previous, ...listings }));
      setRoots(entries);
    }
    void loadTree().catch((error: unknown) => {
      if (!signal.aborted) setTreeError(error instanceof Error ? error.message : 'Could not load files.');
    });
    return () => controller.abort();
  }, [scope]);

  useEffect(() => {
    if (!selection || !roots) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function open() {
      if (!selection) return;
      const fromActivity = selection.kind === 'activity';
      const file = fromActivity
        ? await workbenchClient.agents.readActivityFile(selection.activity.request, { signal })
        : { ...await workbenchClient.agents.readWorkspaceFile({ scope, path: selection.path }, { signal }), line: selection.line };
      signal.throwIfAborted();
      const reveal = fromActivity || selection.reveal;
      if (reveal || selection.restored) {
        const listings: Record<string, Directory> = {};
        for (const [index, directory] of file.ancestors.entries()) {
          const include = file.ancestors[index + 1] ?? file.path;
          listings[directory] = await workbenchClient.agents.listWorkspaceDirectory({ scope, directory, include }, { signal });
        }
        signal.throwIfAborted();
        setDirectories((previous) => ({ ...previous, ...listings }));
      }
      const folders = reveal ? [...new Set([...expandedRef.current, ...file.ancestors])] : undefined;
      if (folders) {
        expandedRef.current = folders;
        setExpanded(folders);
      }
      setPreview({ of: selection, file });
      if (fromActivity || !selection.restored) {
        flushScroll();
        lastPreviewScroll.current[tab] = { path: file.path };
        await remember({
          fileTab: tab,
          file: { path: file.path, ...(file.line === undefined ? {} : { line: file.line }) },
          ...(folders ? { expanded: folders.slice(0, workspaceExpandedLimit) } : {}),
        });
      }
    }

    void open().catch((error: unknown) => {
      if (!signal.aborted) setPreview({ of: selection, error: error instanceof Error ? error.message : 'Could not open this file.' });
    }).finally(() => {
      if (!signal.aborted && selection.kind === 'activity') onActivityHandled(selection.activity.revision);
    });
    return () => controller.abort();
  }, [scope, tab, selection, roots, remember, onActivityHandled, flushScroll]);

  useLayoutEffect(() => {
    const viewport = tree.current;
    // A hidden tree has no height to scroll within.
    if (!viewport?.clientHeight) return;
    if (!treeReady.current) {
      treeReady.current = true;
      if (initialTreeScroll.current) {
        viewport.scrollTop = initialTreeScroll.current.top;
        viewport.scrollLeft = initialTreeScroll.current.left;
      }
    }
    if (selection?.kind === 'workspace' && selection.restored && initialTreeScroll.current) return;
    const row = viewport?.querySelector<HTMLElement>('[data-slot="tree-label"][data-selected]');
    if (!row) return;
    const viewportBounds = viewport.getBoundingClientRect();
    const rowBounds = row.getBoundingClientRect();
    if (rowBounds.bottom > viewportBounds.bottom) viewport.scrollTop += rowBounds.bottom - viewportBounds.bottom;
    else if (rowBounds.top < viewportBounds.top) viewport.scrollTop -= viewportBounds.top - rowBounds.top;
  }, [selected, directories, roots, selection]);

  const [query, setQuery] = useState('');
  // Hiding the tree behind the results can lose its place.
  useLayoutEffect(() => {
    if (!query && tree.current && lastTreeScroll.current) tree.current.scrollTop = lastTreeScroll.current.top;
  }, [query, previewPath]);
  function openFound(path: string) {
    if (selection?.kind === 'activity') onActivityHandled(selection.activity.revision);
    setSelections((current) => ({ ...current, [tab]: { kind: 'workspace', path, reveal: true } }));
    setQuery('');
  }

  /** A phone shows the tree or the file, so leaving the file is how the tree comes back. */
  function closeFile() {
    if (selection?.kind === 'activity') onActivityHandled(selection.activity.revision);
    delete lastPreviewScroll.current[tab];
    setSelections((current) => {
      const next = { ...current };
      delete next[tab];
      return next;
    });
  }
  const phone = onPhone();

  const files = new Set(Object.values(directories).flatMap(({ entries }) =>
    entries.filter(({ kind }) => kind === 'file').map(({ path }) => path)));
  function showTree(shown: boolean) {
    setTreeHidden(!shown);
    void remember({ treeHidden: !shown });
  }
  const treeToggle = <IconButton label={treeHidden ? 'Show file tree' : 'Hide file tree'} side="bottom" aria-pressed={!treeHidden} onClick={() => showTree(treeHidden)}>
      <TreeViewIcon size={16} />
  </IconButton>;
  const kind = previewPath ? renderKind(previewPath) : undefined;
  const rendered = kind && shown?.file && !shown.file.line && !codePaths.has(shown.file.path) ? kind : undefined;
  const root = previewPath ? roots?.find(({ path }) => previewPath.startsWith(path + '/') || previewPath.startsWith(path + '\\')) : undefined;

  const filePane = <>
      {rendered && shown?.file ? <RenderedFile kind={rendered} text={shown.file.text} />
        : previewPath ? <ActivityFilePreview key={tab} path={previewPath} file={shown?.file} error={shown?.error} focusPreview={Boolean(request)}
        scroll={selection?.kind === 'workspace' ? selection.scroll : undefined} onScroll={(element) => {
          const path = shown?.file?.path;
          if (!path) return;
          const scroll = scrollPosition(element);
          const previous = lastPreviewScroll.current[tab];
          if (previous?.path === path && previous.scroll?.top === scroll.top && previous.scroll.left === scroll.left) return;
          lastPreviewScroll.current[tab] = { path, scroll };
          queueScroll({ fileTab: tab, previewScroll: { path, scroll } });
        }} /> : <div className="m-auto p-3"><EmptyState icon={<FileTextIcon size={16} />} title="No file open"
          description={treeHidden ? 'Show the file tree to pick a file.' : 'Choose a file from the tree to preview it.'} /></div>}
  </>;
  const treePane = <>
    {!roots ? !treeError && <Loading className="p-3">Loading files</Loading>
        : !roots.length ? <p className="p-2 text-xs text-muted">This thread has no workspace folder.</p>
          : <><FileSearch scope={scope} roots={roots} query={query} onQueryChange={setQuery} onOpen={openFound} />
          <div ref={tree} hidden={Boolean(query.trim())} className="dock-space min-h-0 flex-1 overflow-auto p-1 overscroll-contain [overflow-anchor:none]" onScroll={(event) => {
            const scroll = scrollPosition(event.currentTarget);
            const previous = lastTreeScroll.current;
            if (previous?.top === scroll.top && previous.left === scroll.left) return;
            lastTreeScroll.current = scroll;
            queueScroll({ treeScroll: scroll });
          }}>
            <Tree aria-label="Workspace file tree" activation="manual" expandOnPress expanded={expanded}
              value={selected} onExpandedChange={(folders) => {
                expandedRef.current = folders;
                setExpanded(folders);
                void remember({ expanded: folders.slice(0, workspaceExpandedLimit) });
              }} onValueChange={(value) => {
                if (value && files.has(value)) {
                  if (selection?.kind === 'activity') onActivityHandled(selection.activity.revision);
                  setSelections((current) => ({ ...current, [tab]: { kind: 'workspace', path: value } }));
                }
              }} loadChildren={async (directory, { signal }) => {
                try {
                  const listing = await workbenchClient.agents.listWorkspaceDirectory({ scope, directory }, { signal });
                  if (!signal.aborted) {
                    setTreeError(undefined);
                    setDirectories((previous) => ({ ...previous, [directory]: listing }));
                  }
                } catch (error) {
                  if (!signal.aborted) setTreeError(error instanceof Error ? error.message : 'Could not load the folder.');
                  throw error;
                }
              }}>
              <FileItems items={roots} directories={directories} expanded={expanded} marks={marks} />
            </Tree>
          </div></>}
    {Object.values(directories).some(({ limited }) => limited) &&
      <p className="px-2 pb-2 text-xs text-muted">Some folders show a limited set of entries.</p>}
  </>;

  return <section ref={measure} aria-label="Workspace files" className="flex h-full min-h-72 min-w-0 flex-col">
    {previewPath ? <FileHeader leading={phone && <IconButton label="Back to files" side="bottom" onClick={closeFile}><ChevronLeftIcon size={16} /></IconButton>}
      path={shown?.file?.path ?? previewPath} display={root ? previewPath.slice(root.path.length + 1) : previewPath}
      actions={<>
        {kind && shown?.file && <ViewToggle preview={Boolean(rendered)} onChange={(preview) => setCodePaths((current) => {
          const next = new Set(current);
          if (preview) next.delete(shown.file!.path); else next.add(shown.file!.path);
          return next;
        })} />}
        {workbenchClient.mode === 'desktop' && !remote && !elsewhere && shown?.file && <EditorMenu
          open={(editor) => { setEditorError(undefined); return workbenchClient.app.openInEditor({ scope, path: shown.file!.path, editor }); }}
          onError={(error) => setEditorError(error instanceof Error ? error.message : 'Could not open the file.')} />}
        <CopyButton label="Copy path" onCopy={() => workbenchClient.agents.copyReplyCode(shown?.file?.path ?? previewPath)} />
        {!phone && treeToggle}
      </>} />
      : !phone && <div className="rule-b flex h-9 shrink-0 items-center justify-end px-2">{treeToggle}</div>}
    {editorError && <Notice form="strip">{editorError}</Notice>}
    {treeError && <Notice form="strip">{treeError}</Notice>}
    {phone ? <>
      <div hidden={!previewPath} className={previewPath ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : undefined}>{filePane}</div>
      <div hidden={Boolean(previewPath)} className={previewPath ? undefined : 'flex min-h-0 flex-1 flex-col gap-1 overflow-hidden'}>{treePane}</div>
    </> : <Resizable orientation="horizontal" className="min-h-0 min-w-0 flex-1 rounded-none! border-0"
      layout={treeHidden ? [100, 0] : [100 - shownShare, shownShare]}
      onLayoutChange={([, share], details) => {
        if (details.reason === 'resize' || share === undefined) return;
        setTreeHidden(share === 0);
        if (share) setTreeShare(share);
      }}
      onLayoutCommit={([, share]) => {
        if (share === undefined) return;
        const treeWidthPercent = Math.max(workspaceTreeWidth.min, Math.min(workspaceTreeWidth.max, Math.round(share * 100) / 100));
        void remember(share ? { treeHidden: false, treeWidthPercent } : { treeHidden: true });
      }}>
    <ResizablePanel minSize={100 - workspaceTreeWidth.max} className="flex min-h-0 min-w-0 flex-col overflow-hidden p-0!">
      {filePane}
    </ResizablePanel>
    <ResizableHandle aria-label="Resize file preview and tree" className="relative z-10 w-px shrink-0 cursor-col-resize bg-line hover:bg-edge data-dragging:bg-edge before:absolute before:inset-y-0 before:-inset-x-1" />
    <ResizablePanel minSize={minShare} maxSize={workspaceTreeWidth.max} collapsible
      className="flex min-h-0 min-w-0 flex-col gap-1 overflow-hidden p-0!">
      {treePane}
    </ResizablePanel>
    </Resizable>}
  </section>;
}
