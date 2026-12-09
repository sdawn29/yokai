import { Button, FileCodeIcon, FileTextIcon, FolderIcon, GhostIcon, GlobeIcon, PanelRightCloseIcon, PanelTabs, StatusLabel } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { workspace } from '../../../config/constants';
import { sampleFiles, samplePreviewUrl } from '../session-preview';

function BrowserPreview() {
  return <div className="ui-inset overflow-hidden">
    <div className="ui-row bg-panel text-muted">
      <GlobeIcon size={14} className="shrink-0" aria-hidden="true" />
      <code className="break-all text-[11px]">{samplePreviewUrl}</code>
    </div>
    <div className="grid min-h-28 place-content-center justify-items-center gap-1.5 px-2 py-3 text-center">
      <span className="ui-emblem"><GhostIcon size={15} aria-hidden="true" /></span>
      <h2 className="text-[13px] font-semibold">Hello Yokai</h2>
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
          <Button className="w-full justify-start text-xs aria-pressed:bg-selected" aria-pressed={selected === id}
            onClick={() => select(id)}><Icon size={14} aria-hidden="true" />{sampleFiles[id].name}</Button>
        </li>;
      })}
    </ul>
    <div className="ui-inset mt-2 overflow-hidden">
      <p className="ui-row bg-panel text-xs font-semibold">{file.name}</p>
      <pre aria-label="Selected file preview" tabIndex={0} className="whitespace-pre-wrap break-words p-2.5 text-xs leading-5 text-muted focus-visible:-outline-offset-2">{file.text}</pre>
    </div>
  </section>;
}

export function HomeUtility({ onClose }: { onClose: () => void }) {
  const tab = useLayout((state) => state.utilityTab);
  const setTab = useLayout((state) => state.setUtilityTab);
  return <PanelTabs label="Additional windows" value={tab} onChange={setTab} tabs={[
    { value: 'browser', label: 'Browser', content: <BrowserPreview /> },
    { value: 'files', label: 'Files', content: <FilesPreview /> },
  ]} headerAction={
    <Button id="home-utility-close" aria-label="Collapse right sidebar" aria-expanded="true"
      aria-controls="home-utility" className="shrink-0 px-1 text-muted" onClick={onClose}>
      <PanelRightCloseIcon size={16} aria-hidden="true" />
    </Button>
  } />;
}
