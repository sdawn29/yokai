import { BranchIcon, Button, CollapseIcon, DiffIcon, ExpandIcon, FolderIcon, GhostIcon,
  GlobeIcon, PanelRightCloseIcon, PaneTabs, StatusLabel, TerminalIcon, Toggle, Tooltip, FileTypeIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import type { PaneView } from '../../../app/workspace-frame';
import { workspace } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { sampleFiles, samplePreviewUrl } from '../session-preview';
import { useEffect, useRef, useState } from 'react';
import { isFilesTab, isTerminalTab, workspaceFilesTabs, workspaceTerminalTabs } from '@yokai/workbench-contract';
import type { AgentTurnView, AgentWork, WorkspaceFilesState, WorkspaceFilesTab, WorkspacePaneTab, WorkspaceScope } from '@yokai/workbench-contract';
import { useHint } from '../../shortcuts';
import { focusTerminal, TerminalView } from '../../terminal';
import { AgentWorkPanel } from './agent-work';
import { WorkspaceChanges } from './workspace-changes';
import { WorkspaceFiles } from './workspace-files';
import type { ActivitySelection, OpenedFile } from './workspace-files';

function BrowserPreview() {
  return <div className="ui-inset overflow-hidden">
    <div className="ui-row rule-b text-muted">
      <GlobeIcon size={14} className="shrink-0" aria-hidden="true" />
      <code className="break-all text-caption">{samplePreviewUrl}</code>
    </div>
    <div className="grid min-h-28 place-content-center justify-items-center gap-1.5 px-2 py-3 text-center">
      <span className="ui-emblem"><GhostIcon size={15} aria-hidden="true" /></span>
      <h2 className="text-ui font-semibold">Hello Yokai</h2>
      <StatusLabel>Sample content</StatusLabel>
    </div>
  </div>;
}

const fileIds = ['readme', 'manifest'] as const;
function FilesPreview() {
  const selected = useLayout((state) => state.utilityFile);
  const select = useLayout((state) => state.setUtilityFile);
  const file = sampleFiles[selected];
  return <section aria-label="Sample project files">
    <h2 className="mb-1 flex items-center gap-1.5 px-1.5 text-xs font-semibold text-muted">
      <FolderIcon size={14} aria-hidden="true" />{workspace.name}
    </h2>
    <ul role="list" className="grid gap-0.5">
      {fileIds.map((id) => {
        return <li key={id}>
          <Toggle className="h-auto min-h-control w-full justify-start gap-1.5 rounded-control border-0 px-3 text-xs data-pressed:bg-selected" pressed={selected === id}
            onPressedChange={() => select(id)}><FileTypeIcon path={sampleFiles[id].name} />{sampleFiles[id].name}</Toggle>
        </li>;
      })}
    </ul>
    <div className="ui-inset mt-2 overflow-hidden">
      <p className="ui-row rule-b text-xs font-semibold">{file.name}</p>
      <pre aria-label="Selected file preview" tabIndex={0} className="whitespace-pre-wrap break-words p-2.5 text-xs leading-5 text-muted">{file.text}</pre>
    </div>
  </section>;
}

const kinds = {
  browser: { label: 'Browser', icon: <GlobeIcon size={13} /> },
  changes: { label: 'Changes', icon: <DiffIcon size={13} /> },
  files: { label: 'Files', icon: <FolderIcon size={13} /> },
  subagents: { label: 'Subagents', icon: <BranchIcon size={13} /> },
  terminal: { label: 'Terminal', icon: <TerminalIcon size={13} /> },
} satisfies Record<'browser' | 'changes' | 'files' | 'subagents' | 'terminal', unknown>;

const nameOf = (path: string) => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);

export function HomeUtility({ linkedFile, onLinkedHandled, onClose, activityFile, scope, savedFilesPane, turn, earlierTurn, onLatestTurn, onOpenActivity, onActivityHandled, tabs, tab, onPaneChange, onCloseTab, work, view: { full, setFull } }: {
  view: PaneView;
  onClose(): void;
  activityFile?: ActivitySelection;
  /** A file a reply linked to, waiting to be shown. */
  linkedFile?: { path: string; line?: number };
  onLinkedHandled(): void;
  scope?: WorkspaceScope;
  savedFilesPane?: WorkspaceFilesState;
  /** The thread's last turn, whose edits the Changes tab lists. */
  turn?: AgentTurnView;
  earlierTurn: boolean;
  onLatestTurn(): void;
  onOpenActivity(turnId: string, toolCallId: string, path: string): void;
  onActivityHandled(revision: number): void;
  tabs: readonly WorkspacePaneTab[];
  tab: WorkspacePaneTab;
  onPaneChange(patch: { tab?: WorkspacePaneTab; tabs?: WorkspacePaneTab[] }): void;
  onCloseTab(tab: WorkspacePaneTab): void;
  /** What the thread's agent started, shown in the Subagents tab. */
  work?: AgentWork[];
}) {
  const [paths, setPaths] = useState<Partial<Record<WorkspaceFilesTab, string>>>(() => Object.fromEntries(
    Object.entries({ files: savedFilesPane?.file, ...savedFilesPane?.tabFiles }).flatMap(([id, file]) => file ? [[id, file.path]] : [])));
  const [opened, setOpened] = useState<OpenedFile>();
  const [linked, setLinked] = useState<typeof linkedFile>();
  if (linkedFile && linkedFile !== linked) {
    setLinked(linkedFile);
    setOpened((current) => ({ ...linkedFile, revision: (current?.revision ?? 0) + 1 }));
  }
  useEffect(() => { if (linkedFile) onLinkedHandled(); }, [linkedFile, onLinkedHandled]);
  const wasFull = useRef(full);
  const fullHint = useHint('view.fullView');
  const closeHint = useHint('view.rightSidebar');
  const changesHint = useHint('side.changes').text;
  const browserHint = useHint('side.browser').text;
  const filesHint = useHint('side.files').text;
  const newFilesHint = useHint('side.newFiles').text;
  const terminalHint = useHint('side.terminal').text;
  // Full view swaps the button that was used for its counterpart, which would drop focus to the page.
  useEffect(() => {
    if (wasFull.current === full) return;
    wasFull.current = full;
    if (document.activeElement === document.body) document.getElementById('home-utility-full')?.focus();
  }, [full]);
  // The browser and sample files exist only to show the web preview what the desktop does.
  const preview = workbenchClient.mode === 'preview';
  // A shell belongs to a thread.
  const sessionId = !preview && scope?.kind === 'thread' ? scope.sessionId : undefined;
  const offered = preview ? ['browser', 'files'] as const : sessionId ? ['subagents', 'changes', 'files', 'terminal'] as const : ['changes', 'files'] as const;
  const open = tabs.filter((value) => isFilesTab(value) || (value === 'subagents' ? Boolean(sessionId) : isTerminalTab(value) ? Boolean(sessionId) : preview ? value === 'browser' : value === 'changes'));
  const active = open.includes(tab) ? tab : open[0];
  // Every Files tab shows through one view, so the tree stays as it is from tab to tab.
  const filesTab = isFilesTab(active) ? active : open.find(isFilesTab) ?? 'files';

  const files = scope
    ? <WorkspaceFiles scope={scope} tab={filesTab} openTabs={open} activity={activityFile} opened={opened} savedPane={savedFilesPane} onActivityHandled={onActivityHandled} onPathsChange={setPaths} />
    : preview ? <FilesPreview /> : <p className="px-1.5 py-1 text-xs text-muted">Choose a project to browse its files.</p>;
  const browser = <div className="h-full overflow-y-auto overscroll-contain p-2.5"><BrowserPreview /></div>;
  const filesView = <section aria-label="Files" className={`flex h-full min-w-0 flex-col overflow-y-auto overscroll-contain ${scope ? '' : 'p-2'}`}>{files}</section>;

  /** Shows a workspace file in the Files tab being read, else the first one. */
  function openWorkspaceFile(path: string) {
    setOpened((current) => ({ path, revision: (current?.revision ?? 0) + 1 }));
    onPaneChange({ tab: filesTab, tabs: open.includes(filesTab) ? open : [...open, filesTab] });
  }
  const changes = scope
    ? <WorkspaceChanges scope={scope} saved={savedFilesPane?.changes} turn={turn} earlierTurn={earlierTurn} onLatestTurn={onLatestTurn} onOpenFile={openWorkspaceFile} onOpenActivity={onOpenActivity} />
    : <p className="px-3 py-2 text-xs text-muted">Choose a project to review its changes.</p>;

  return <PaneTabs label="Open tabs" value={active}
    tabs={open.map((value) => {
      if (value === 'changes') return { value, content: changes, ...kinds.changes };
      if (value === 'subagents') return { value, content: <AgentWorkPanel sessionId={sessionId!} work={work ?? []} />, ...kinds.subagents };
      if (isTerminalTab(value)) {
        const number = workspaceTerminalTabs.indexOf(value);
        return { value, content: <TerminalView key={value} sessionId={sessionId!} slot={value} />, icon: kinds.terminal.icon,
          label: kinds.terminal.label, ...(number ? { suffix: String(number + 1) } : {}) };
      }
      if (!isFilesTab(value)) return { value, content: browser, ...kinds.browser };
      const path = paths[value];
      // A Files tab is named for the file it is showing.
      return { value, content: filesView, panel: 'files', ...kinds.files, ...(path ? { label: nameOf(path), icon: <FileTypeIcon path={path} size={13} /> } : {}) };
    })}
    onChange={(tab) => onPaneChange({ tab })}
    onClose={onCloseTab}
    // With a Files tab open, choosing Files opens another one, which has its own key.
    additions={offered.map((value) => ({ value, ...kinds[value], shortcut: value === 'changes' ? changesHint
      : value === 'browser' ? browserHint : value === 'terminal' ? (open.some(isTerminalTab) ? undefined : terminalHint)
      : open.some(isFilesTab) ? newFilesHint : filesHint }))}
    onAdd={(added) => {
      // Files and Terminal open another tab each time, up to the limit; then they show the last one.
      const next = added === 'files' ? workspaceFilesTabs.find((id) => !open.includes(id)) ?? workspaceFilesTabs.at(-1)!
        : added === 'terminal' ? workspaceTerminalTabs.find((id) => !open.includes(id)) ?? workspaceTerminalTabs.at(-1)! : added;
      if (isTerminalTab(next)) focusTerminal(next);
      onPaneChange({ tab: next, tabs: open.includes(next) ? open : [...open, next] });
    }}
    actions={full ? <Button id="home-utility-full" onClick={(event) => setFull?.(false, event.detail > 0)} aria-keyshortcuts="Escape"
      className="h-7 min-h-7! shrink-0 gap-1.5 rounded-control! bg-raised px-2.5 text-xs">
      <CollapseIcon size={13} />Exit full view<kbd aria-hidden="true" className="border-0 bg-transparent p-0 font-sans text-caption text-subtle">Esc</kbd>
    </Button> : <>{setFull && <Tooltip text="Full view" shortcut={fullHint.text} side="bottom"><Button id="home-utility-full" aria-label="Full view" aria-keyshortcuts={fullHint.aria} className="size-7 shrink-0 justify-center rounded-control! p-0 text-muted"
      onClick={(event) => setFull(true, event.detail > 0)}><ExpandIcon size={14} /></Button></Tooltip>}<Tooltip text="Collapse right sidebar" shortcut={closeHint.text} side="bottom"><Button id="home-utility-close" aria-label="Collapse right sidebar" aria-keyshortcuts={closeHint.aria} aria-expanded="true"
      aria-controls="home-utility" className="size-7 shrink-0 justify-center rounded-control! p-0 text-muted" onClick={onClose}>
      <PanelRightCloseIcon size={16} aria-hidden="true" />
    </Button></Tooltip></>} />;
}
