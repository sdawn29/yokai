import { Button, FileCodeIcon, FileTextIcon, FolderIcon, GhostIcon, GlobeIcon, PanelRightCloseIcon, PanelTabs, StatusLabel, Toggle } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { workspace } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { sampleFiles, samplePreviewUrl } from '../session-preview';
import type { WorkspaceFilesState, WorkspaceScope } from '@yokai/workbench-contract';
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

export function HomeUtility({ onClose, activityFile, scope, savedFilesPane, onActivityHandled, tab, onTabChange }: {
  onClose(): void;
  activityFile?: ActivitySelection;
  scope?: WorkspaceScope;
  savedFilesPane?: WorkspaceFilesState;
  onActivityHandled(revision: number): void;
  tab: 'browser' | 'files';
  onTabChange(tab: 'browser' | 'files'): void;
}) {
  const close = <Button id="home-utility-close" aria-label="Collapse right sidebar" aria-expanded="true"
    aria-controls="home-utility" className="shrink-0 px-1 text-muted" onClick={onClose}>
    <PanelRightCloseIcon size={16} aria-hidden="true" />
  </Button>;
  const files = scope
    ? <WorkspaceFiles scope={scope} activity={activityFile} savedPane={savedFilesPane} onActivityHandled={onActivityHandled} />
    : undefined;

  // The browser and sample files exist only to show the web preview what the desktop does.
  if (workbenchClient.mode === 'preview') {
    return <PanelTabs label="Additional windows" value={tab} onChange={onTabChange} headerAction={close} tabs={[
      { value: 'browser', label: 'Browser', content: <BrowserPreview /> },
      { value: 'files', label: 'Files', content: files ?? <FilesPreview /> },
    ]} />;
  }
  return <section aria-label="Files" className="flex h-full min-w-0 flex-col">
    <div className="rule-b flex min-h-toolbar shrink-0 items-center justify-between gap-2 px-3">
      <h2 className="text-ui font-semibold">Files</h2>
      {close}
    </div>
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-2">
      {files ?? <p className="px-1.5 py-1 text-xs text-muted">Choose a project to browse its files.</p>}
    </div>
  </section>;
}
