import { Button, CollapseIcon, ExpandIcon, FileCodeIcon, FileTextIcon, FolderIcon, GhostIcon, GlobeIcon, PanelRightCloseIcon, PaneTabs, StatusLabel, Toggle, Tooltip } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import type { PaneView } from '../../../app/workspace-frame';
import { workspace } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { sampleFiles, samplePreviewUrl } from '../session-preview';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { WorkspaceFilesState, WorkspacePaneTab, WorkspaceScope } from '@yokai/workbench-contract';
import { WorkspaceFiles } from './workspace-files';
import type { ActivitySelection } from './workspace-files';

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
        const Icon = id === 'readme' ? FileTextIcon : FileCodeIcon;
        return <li key={id}>
          <Toggle className="h-auto min-h-control w-full justify-start gap-1.5 rounded-control border-0 px-3 text-xs data-pressed:bg-selected" pressed={selected === id}
            onPressedChange={() => select(id)}><Icon size={14} />{sampleFiles[id].name}</Toggle>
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
  files: { label: 'Files', icon: <FolderIcon size={13} /> },
} satisfies Record<WorkspacePaneTab, unknown>;

export function HomeUtility({ onClose, activityFile, scope, savedFilesPane, onActivityHandled, tabs, tab, onPaneChange, view: { full, setFull } }: {
  view: PaneView;
  onClose(): void;
  activityFile?: ActivitySelection;
  scope?: WorkspaceScope;
  savedFilesPane?: WorkspaceFilesState;
  onActivityHandled(revision: number): void;
  tabs: readonly WorkspacePaneTab[];
  tab: WorkspacePaneTab;
  onPaneChange(patch: { tab?: WorkspacePaneTab; tabs?: WorkspacePaneTab[] }): void;
}) {
  const [file, setFile] = useState(savedFilesPane?.file?.path);
  const wasFull = useRef(full);
  // Full view swaps the button that was used for its counterpart, which would drop focus to the page.
  useEffect(() => {
    if (wasFull.current === full) return;
    wasFull.current = full;
    if (document.activeElement === document.body) document.getElementById('home-utility-full')?.focus();
  }, [full]);
  // The browser and sample files exist only to show the web preview what the desktop does.
  const preview = workbenchClient.mode === 'preview';
  const offered: readonly WorkspacePaneTab[] = preview ? ['browser', 'files'] : ['files'];
  const open = tabs.filter((value) => offered.includes(value));
  const active = open.includes(tab) ? tab : open[0];
  const fileName = file?.slice(Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1);

  const files = scope
    ? <WorkspaceFiles scope={scope} activity={activityFile} savedPane={savedFilesPane} onActivityHandled={onActivityHandled} onFileChange={setFile} />
    : preview ? <FilesPreview /> : <p className="px-1.5 py-1 text-xs text-muted">Choose a project to browse its files.</p>;
  const content = {
    browser: <div className="h-full overflow-y-auto overscroll-contain p-2.5"><BrowserPreview /></div>,
    files: <section aria-label="Files" className={`flex h-full min-w-0 flex-col overflow-y-auto overscroll-contain ${scope ? '' : 'p-2'}`}>{files}</section>,
  } satisfies Record<WorkspacePaneTab, ReactNode>;

  return <PaneTabs label="Open tabs" value={active}
    tabs={open.map((value) => ({
      value, content: content[value],
      // The Files tab is named for the file it is showing.
      ...kinds[value], ...(value === 'files' && fileName ? { label: fileName, icon: <FileTextIcon size={13} /> } : {}),
    }))}
    onChange={(tab) => onPaneChange({ tab })}
    onClose={(closed) => {
      const at = open.indexOf(closed);
      const rest = open.filter((value) => value !== closed);
      const next = closed === active ? rest[Math.max(0, at - 1)] : active;
      onPaneChange({ tabs: rest, ...(next ? { tab: next } : {}) });
    }}
    additions={offered.map((value) => ({ value, ...kinds[value] }))}
    onAdd={(added) => onPaneChange({ tab: added, tabs: open.includes(added) ? open : [...open, added] })}
    actions={full ? <Button id="home-utility-full" onClick={() => setFull?.(false)} aria-keyshortcuts="Escape"
      className="h-7 min-h-7! shrink-0 gap-1.5 rounded-full! bg-raised px-2.5 text-xs">
      <CollapseIcon size={13} />Exit full view<kbd aria-hidden="true" className="border-0 bg-transparent p-0 font-sans text-caption text-subtle">Esc</kbd>
    </Button> : <>{setFull && <Tooltip text="Full view" side="bottom"><Button id="home-utility-full" aria-label="Full view" className="size-7 shrink-0 justify-center rounded-full! p-0 text-muted"
      onClick={() => setFull(true)}><ExpandIcon size={14} /></Button></Tooltip>}<Button id="home-utility-close" aria-label="Collapse right sidebar" aria-expanded="true"
      aria-controls="home-utility" className="size-7 shrink-0 justify-center rounded-full! p-0 text-muted" onClick={onClose}>
      <PanelRightCloseIcon size={16} aria-hidden="true" />
    </Button></>} />;
}
