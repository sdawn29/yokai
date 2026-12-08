import { Button, FileCodeIcon, FileTextIcon, FolderIcon, GhostIcon, GlobeIcon, PanelRightCloseIcon, PanelTabs } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { workspace } from '../../../config/constants';
import { sampleFiles, samplePreviewUrl } from '../session-preview';

function BrowserPreview() {
  return <div className="ui-inset overflow-hidden">
    <div className="flex min-w-0 items-center gap-2 border-b border-line bg-panel px-3 py-2.5 text-muted">
      <GlobeIcon size={14} className="shrink-0" aria-hidden="true" />
      <code className="break-all text-[11px]">{samplePreviewUrl}</code>
    </div>
    <div className="grid min-h-40 place-content-center justify-items-center gap-2 px-3 text-center">
      <span className="grid size-9 place-items-center rounded-lg border border-edge bg-raised"><GhostIcon size={18} aria-hidden="true" /></span>
      <h2 className="text-sm font-semibold">Hello Yokai</h2>
      <p className="text-xs text-muted">Sample browser content</p>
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
      <FolderIcon size={14} aria-hidden="true" />{workspace.name}
    </h2>
    <ul role="list" className="grid gap-1">
      {fileIds.map((id) => {
        const Icon = id === 'readme' ? FileTextIcon : FileCodeIcon;
        return <li key={id}>
          <Button className="w-full justify-start text-xs aria-pressed:border-edge aria-pressed:bg-selected" aria-pressed={selected === id}
            onClick={() => select(id)}><Icon size={14} aria-hidden="true" />{sampleFiles[id].name}</Button>
        </li>;
      })}
    </ul>
    <div className="ui-inset mt-3 overflow-hidden">
      <p className="border-b border-line bg-panel px-3 py-2 text-xs font-semibold">{file.name}</p>
      <pre aria-label="Selected file preview" className="whitespace-pre-wrap break-words p-3 text-xs leading-relaxed text-muted">{file.text}</pre>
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
