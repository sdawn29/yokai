import { Button, CollapseIcon, DiffIcon, ExpandIcon, FilesPanelIcon, FolderIcon, GhostIcon, GlobeIcon, PanelRightCloseIcon, PaneTabs, PullRequestIcon, ServerIcon, Spinner, StatusLabel, TerminalIcon,
  Toggle, CircleXIcon, FileTypeIcon, IconButton, Keycaps, SubagentsIcon, XIcon } from '@yokai/ui';
import type { PaneTab } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import type { PaneView } from '../../../app/workspace-frame';
import { workspace } from '../../../config/constants';
import { pageClient, usePhone, workbenchClient } from '../../../platform/client';
import { sampleFiles, samplePreviewUrl } from '../session-preview';
import { useEffect, useRef, useState } from 'react';
import { devServerTab, isBrowserTab, isFilesTab, isTerminalTab, workspaceBrowserTabs, workspaceFilesTabs, workspaceTerminalTabs } from '@yokai/workbench-contract';
import { PullRequests } from '../../pull-requests';
import type { AgentProvider, Project, AgentSessionView, AgentTurnView, AgentWork, WorkspaceFilesState, WorkspaceFilesTab, WorkspacePaneTab, WorkspaceScope, ViewMachine } from '@yokai/workbench-contract';
import { useHint } from '../../shortcuts';
import { focusTerminal, TerminalView, useShell } from '../../terminal';
import { attachOutput } from '../data/attach-output';
import { AgentLogo } from './agent-logo';
import { AgentWorkPanel } from './agent-work';
import { DevServerOutput, SetupDialog, useDevServer } from './dev-server';
import { focusAddress, pageName, usePages, WebPage } from './browser';
import { PhoneBranch } from './git/phone-branch';
import { PhoneTabs, PhoneWorkspace } from './phone-workspace';
import { WorkspaceChanges } from './workspace-changes';
import { WorktreeRemoved } from './worktree-dialogs';
import { WorkspaceFiles } from './workspace-files';
import type { ActivitySelection, OpenedFile } from './workspace-files';
import { useSessionPreview } from '../preview-state';

function BrowserPreview() {
  return <div className="ui-inset overflow-hidden">
    <div className="ui-row rule-b text-muted">
      <GlobeIcon size={16} className="shrink-0" aria-hidden="true" />
      <code className="break-all text-caption">{samplePreviewUrl}</code>
    </div>
    <div className="grid min-h-28 place-content-center justify-items-center gap-2 px-2 py-3 text-center">
      <span className="ui-emblem"><GhostIcon size={16} aria-hidden="true" /></span>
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
    <h2 className="mb-1 flex items-center gap-2 px-2 text-xs font-semibold text-muted">
      <FolderIcon size={16} aria-hidden="true" />{workspace.name}
    </h2>
    <ul role="list" className="grid gap-0.5">
      {fileIds.map((id) => {
        return <li key={id}>
          <Toggle className="h-auto min-h-control w-full justify-start gap-2 rounded-control border-0 px-3 text-xs data-pressed:bg-selected" pressed={selected === id}
            onPressedChange={() => select(id)}><FileTypeIcon path={sampleFiles[id].name} />{sampleFiles[id].name}</Toggle>
        </li>;
      })}
    </ul>
    <div className="ui-inset mt-2 overflow-hidden">
      <p className="ui-row rule-b text-xs font-semibold">{file.name}</p>
      <pre aria-label="Selected file preview" tabIndex={0} className="whitespace-pre-wrap break-words p-3 text-xs leading-5 text-muted">{file.text}</pre>
    </div>
  </section>;
}

const kinds = {
  browser: { label: 'Browser', icon: <GlobeIcon size={16} /> },
  changes: { label: 'Changes', icon: <DiffIcon size={16} /> },
  files: { label: 'Files', icon: <FolderIcon size={16} /> },
  requests: { label: 'Pull requests', icon: <PullRequestIcon size={16} /> },
  subagents: { label: 'Subagents', icon: <SubagentsIcon size={16} /> },
  terminal: { label: 'Terminal', icon: <TerminalIcon size={16} /> },
} satisfies Record<'browser' | 'changes' | 'files' | 'requests' | 'subagents' | 'terminal', unknown>;

const nameOf = (path: string) => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);

/** What the thread's shells are doing, which their tabs are named for. */
function useThreadShells(sessionId?: string) {
  const [first, second, third, fourth] = workspaceTerminalTabs;
  return { [first]: useShell(sessionId, first), [second]: useShell(sessionId, second), [third]: useShell(sessionId, third), [fourth]: useShell(sessionId, fourth) };
}

export function HomeUtility({ linkedFile, onLinkedHandled, onClose, activityFile, scope, savedFilesPane, turn, earlierTurn, onLatestTurn, onOpenActivity, onActivityHandled, tabs, tab, onPaneChange, onCloseTab, onOpenPage, work, elsewhere, project, sharing, projectId, worktree, provider, view: { full, setFull } }: {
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
  /** Opens an address of this computer in a Browser tab. Absent where there is no browser. */
  onOpenPage?(url: string): void;
  /** The connection to the paired Mac the thread runs on. Its pull requests are not shown here. */
  elsewhere?: ViewMachine['state'];
  /** For the dev server: the project, and how many other threads work in the same folder. */
  project?: Project;
  sharing: number;
  /** The thread's project, and its own checkout when it has one. */
  projectId?: string;
  worktree?: AgentSessionView['worktree'];
  /** Who a failed command in a terminal can be handed to. */
  provider?: AgentProvider;
  /** What the thread's agent started, shown in the Subagents tab. */
  work?: AgentWork[];
}) {
  const [paths, setPaths] = useState<Partial<Record<WorkspaceFilesTab, string>>>(() => Object.fromEntries(
    Object.entries({ files: savedFilesPane?.file, ...savedFilesPane?.tabFiles }).flatMap(([id, file]) => file ? [[id, file.path]] : [])));
  const [opened, setOpened] = useState<OpenedFile>();
  const phone = usePhone();
  const [optionsSlot, setOptionsSlot] = useState<HTMLElement | null>(null);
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
  // So do its web pages, which only this window can draw.
  const browses = Boolean(sessionId && pageClient && !elsewhere);
  const pages = usePages((state) => state.pages);
  const shells = useThreadShells(sessionId);
  const [settingUp, setSettingUp] = useState(false);
  const dev = useDevServer({ sessionId: browses ? sessionId : undefined, project: worktree?.removed ? undefined : project, shared: sharing, onOpenPage,
    onShowOutput: () => { focusTerminal(devServerTab); show(devServerTab); }, onEdit: () => setSettingUp(true) });
  const offered = preview ? ['browser', 'files'] as const : browses ? ['subagents', 'browser', 'changes', 'files', 'terminal'] as const
    : sessionId ? ['subagents', 'changes', 'files', 'terminal'] as const : ['changes', 'files'] as const;
  /** The service reads them from the folder on this computer. */
  const requestScope = preview || elsewhere ? undefined : scope;
  const open = tabs.filter((value) => isFilesTab(value) || (value === 'requests' ? Boolean(requestScope) : value === 'subagents' ? Boolean(sessionId) : isTerminalTab(value) ? Boolean(sessionId) : isBrowserTab(value) ? preview ? value === 'browser' : browses : value === devServerTab ? Boolean(dev) : !preview && value === 'changes'));
  const active = open.includes(tab) ? tab : open[0];
  // Every Files tab shows through one view, so the tree stays as it is from tab to tab.
  const filesTab = isFilesTab(active) ? active : open.find(isFilesTab) ?? 'files';

  /** After what the person already typed, in the open thread's box or the new thread's. Nothing is sent. */
  function addToDraft(text: string) {
    const { drafts, setDraft } = useSessionPreview.getState();
    const id = sessionId ?? 'new';
    setDraft(id, [drafts[id], text].filter(Boolean).join('\n\n'));
  }
  const files = scope
    ? <WorkspaceFiles scope={scope} elsewhere={Boolean(elsewhere)} tab={filesTab} openTabs={open} activity={activityFile} opened={opened} savedPane={savedFilesPane} onActivityHandled={onActivityHandled} onPathsChange={setPaths} />
    : preview ? <FilesPreview /> : <p className="px-2 py-1 text-xs text-muted">Choose a project to browse its files.</p>;
  const browser = <div className="h-full overflow-y-auto overscroll-contain p-3"><BrowserPreview /></div>;
  const filesView = <section aria-label="Files" className={`flex h-full min-w-0 flex-col overflow-y-auto overscroll-contain ${scope ? '' : 'p-2'}`}>{files}</section>;

  /** Shows a workspace file in the Files tab being read, else the first one. */
  function openWorkspaceFile(path: string, line?: number) {
    setOpened((current) => ({ path, ...(line !== undefined && { line }), revision: (current?.revision ?? 0) + 1 }));
    show(filesTab);
  }
  const changes = scope?.kind === 'thread' && worktree?.removed
    ? <WorktreeRemoved sessionId={scope.sessionId} worktree={{ ...worktree, removed: worktree.removed }} />
    : scope ? <WorkspaceChanges scope={scope} projectId={projectId} elsewhere={Boolean(elsewhere)} optionsSlot={optionsSlot} saved={savedFilesPane?.changes} turn={turn} earlierTurn={earlierTurn} onLatestTurn={onLatestTurn} onOpenFile={openWorkspaceFile} onOpenActivity={onOpenActivity} />
    : <p className="px-3 py-2 text-xs text-muted">Choose a project to review its changes.</p>;

  /** Adds a tab to the saved ones, which may hold some that are not offered here. */
  function show(next: WorkspacePaneTab) {
    onPaneChange({ tab: next, tabs: tabs.includes(next) ? [...tabs] : [...tabs, next] });
  }
  const additions = [
    ...offered.map((value) => ({ value: value as WorkspacePaneTab, ...kinds[value], shortcut: value === 'changes' ? changesHint
      : value === 'subagents' ? undefined : value === 'browser' ? (open.some(isBrowserTab) ? undefined : browserHint) : value === 'terminal' ? (open.some(isTerminalTab) ? undefined : terminalHint)
      : open.some(isFilesTab) ? newFilesHint : filesHint })),
    ...(requestScope ? [{ value: 'requests' as const, ...kinds.requests, shortcut: undefined }] : []),
  ];

  /** What a tab is called and shows. */
  function pane(value: WorkspacePaneTab): PaneTab<WorkspacePaneTab> {
    if (value === 'requests' && requestScope) {
      return { value, ...kinds.requests, content: <PullRequests key={JSON.stringify(requestScope)} scope={requestScope} onDraft={addToDraft} /> };
    }
    if (value === 'changes') return { value, content: changes, ...kinds.changes };
    if (value === 'subagents') return { value, content: <AgentWorkPanel sessionId={sessionId!} work={work ?? []} />, ...kinds.subagents };
    if (isTerminalTab(value)) {
      const shell = shells[value];
      const number = workspaceTerminalTabs.filter((slot) => slot === value || !shells[slot]?.program).indexOf(value);
      return { value, content: <TerminalView key={`${value}:${elsewhere}`} sessionId={sessionId!} slot={value} onOpenPage={onOpenPage} onOpenFile={openWorkspaceFile}
        agent={provider && provider !== 'mock' ? <AgentLogo provider={provider} size={16} /> : undefined}
        onAdd={(printed, words) => {
          const problem = attachOutput(sessionId!, printed, words);
          // On a phone the pane is over the message box.
          if (phone && !problem) onClose();
          return problem;
        }} />,
        icon: shell?.exit ? <CircleXIcon size={16} className="text-danger" /> : kinds.terminal.icon,
        ...(shell?.program ? { label: shell.program } : { label: kinds.terminal.label, ...(number ? { suffix: String(number + 1) } : {}) }) };
    }
    if (preview && value === 'browser') return { value, content: browser, ...kinds.browser };
    if (isBrowserTab(value)) {
      const page = pages[`${sessionId}:${value}`];
      return { value, content: <WebPage key={value} sessionId={sessionId!} slot={value} dev={dev} />, label: pageName(page),
        icon: page?.loading || page?.agent?.working ? <Spinner /> : kinds.browser.icon };
    }
    if (value === devServerTab && dev) {
      return { value, label: 'Dev server', icon: <ServerIcon size={16} />, content: <DevServerOutput dev={dev} sessionId={sessionId!} onOpenPage={onOpenPage} /> };
    }
    if (!isFilesTab(value)) return { value, content: changes, ...kinds.changes };
    const path = paths[value];
    // A Files tab is named for the file it is showing.
    return { value, content: filesView, panel: 'files', ...kinds.files, ...(path ? { label: nameOf(path), icon: <FileTypeIcon path={path} size={16} /> } : {}) };
  }
  function add(added: WorkspacePaneTab) {
    // Files, Terminal and Browser open another tab each time, up to the limit; then they show the last one.
    const next = added === 'files' ? workspaceFilesTabs.find((id) => !open.includes(id)) ?? workspaceFilesTabs.at(-1)!
      : added === 'terminal' ? workspaceTerminalTabs.find((id) => !open.includes(id)) ?? workspaceTerminalTabs.at(-1)!
      : added === 'browser' && !preview ? workspaceBrowserTabs.find((id) => !open.includes(id)) ?? workspaceBrowserTabs.at(-1)! : added;
    if (browses && isBrowserTab(next)) focusAddress(next);
    if (isTerminalTab(next)) focusTerminal(next);
    show(next);
  }

  if (phone) {
    // There is always a view to show, whatever the desktop left open.
    const current = active ?? 'changes';
    const requests = current === 'requests';
    const place = (id: WorkspacePaneTab, label: string, Icon: typeof DiffIcon, isOne: (value: WorkspacePaneTab) => boolean) =>
      ({ id, label, icon: <Icon size={22} />, current: isOne(current), onShow: () => { if (!isOne(current)) show(open.find(isOne) ?? id); } });
    const kind = isFilesTab(current) ? isFilesTab : isTerminalTab(current) ? isTerminalTab : undefined;
    const siblings = kind ? open.filter(kind).map((value) => {
      const { label, icon, suffix } = pane(value);
      return { value, icon, label: suffix ? `${label} ${suffix}` : label };
    }) : [];
    return <PhoneWorkspace optionsRef={setOptionsSlot} onClose={onClose}
      branch={scope && !worktree?.removed && <PhoneBranch scope={scope} stamp={`${turn?.id ?? ''}:${turn?.status ?? ''}`} />}
      places={[
        place('changes', 'Changes', DiffIcon, (value) => value === 'changes'),
        place('files', 'Files', FilesPanelIcon, isFilesTab),
        ...(sessionId ? [place('terminal', 'Terminal', TerminalIcon, isTerminalTab), place('subagents', 'Subagents', SubagentsIcon, (value) => value === 'subagents')] : []),
      ]}
      moreCurrent={requests}
      more={[
        ...(requestScope ? [{ value: 'requests', ...kinds.requests, checked: requests }] : []),
        { value: 'files', label: 'New Files tab', icon: <FilesPanelIcon size={16} />, separated: Boolean(requestScope) },
        ...(sessionId ? [{ value: 'terminal', label: 'New terminal', icon: kinds.terminal.icon }] : []),
        ...(requests ? [{ value: 'close', label: `Close ${kinds.requests.label}`, icon: <XIcon size={16} />, separated: true }] : []),
      ]}
      onMore={(value) => { if (value === 'close') onCloseTab(current); else add(value as WorkspacePaneTab); }}>
      {/* One Files tab needs no strip: its file has a header, and so does the way back to the tree. */}
      {siblings.length > (kind === isFilesTab ? 1 : 0) && <PhoneTabs label={kind === isFilesTab ? 'Open files' : 'Terminals'} tabs={siblings} value={current}
        onShow={(value) => onPaneChange({ tab: value as WorkspacePaneTab })} onClose={(value) => onCloseTab(value as WorkspacePaneTab)}
        addLabel={kind === isFilesTab ? 'New Files tab' : 'New terminal'}
        onAdd={siblings.length < (kind === isFilesTab ? workspaceFilesTabs : workspaceTerminalTabs).length ? () => add(kind === isFilesTab ? 'files' : 'terminal') : undefined} />}
      <div className="min-h-0 flex-1">{pane(current).content}</div>
    </PhoneWorkspace>;
  }

  // Shown in the page it was asked from, else only started.
  const from = isBrowserTab(active) ? active : undefined;
  return <><PaneTabs label="Open tabs" value={active}
    tabs={open.map(pane)}
    onChange={(tab) => onPaneChange({ tab })}
    onClose={onCloseTab}
    // With a Files tab open, choosing Files opens another one, which has its own key.
    additions={additions}
    onAdd={add}
    actions={full ? <Button id="home-utility-full" onClick={(event) => setFull?.(false, event.detail > 0)} aria-keyshortcuts="Escape"
      className="h-7 min-h-7! shrink-0 gap-2 rounded-control! bg-raised px-3 text-xs">
      <CollapseIcon size={16} />Exit full view<Keycaps keys="Esc" />
    </Button> : <>{setFull && <IconButton id="home-utility-full" label="Full view" shortcut={fullHint.text} side="bottom" aria-keyshortcuts={fullHint.aria}
      onClick={(event) => setFull(true, event.detail > 0)}><ExpandIcon size={16} /></IconButton>}
      <IconButton id="home-utility-close" label="Collapse right sidebar" shortcut={closeHint.text} side="bottom" aria-keyshortcuts={closeHint.aria}
        aria-expanded="true" aria-controls="home-utility" onClick={onClose}><PanelRightCloseIcon size={16} /></IconButton></>} />
    {settingUp && dev && <SetupDialog project={dev.project} onClose={() => setSettingUp(false)} onStart={() => dev.start(from)} />}
  </>;
}
