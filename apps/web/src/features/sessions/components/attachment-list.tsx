import { FileTextIcon, ImageIcon, XIcon } from '@yokai/ui';
import type { AttachedFile } from '@yokai/workbench-contract';

const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The files waiting in the composer, or the ones a message took with it. */
export function AttachmentList({ items, onRemove, className = '' }: { items: AttachedFile[]; onRemove?(index: number): void; className?: string }) {
  return <ul aria-label="Attachments" className={`m-0 flex list-none flex-wrap gap-2 p-0 ${className}`}>
    {items.map((item, index) => <li key={`${index} ${item.name}`} title={`${item.name} · ${size(item.size)}`} className="relative min-w-0">
      {item.thumbnail
        ? <img src={item.thumbnail} alt={item.name} className="block h-14 w-20 rounded-control border border-solid border-line object-cover" />
        : <span className="flex h-14 max-w-48 items-center gap-2 rounded-control border border-solid border-line bg-canvas px-2.5">
          {item.kind === 'image' ? <ImageIcon size={16} className="shrink-0 text-muted" /> : <FileTextIcon size={16} className="shrink-0 text-muted" />}
          <span className="grid min-w-0 text-left">
            <span className="truncate text-ui">{item.name}</span>
            <span className="text-caption text-subtle">{size(item.size)}</span>
          </span>
        </span>}
      {/* A plain button: the library's icon buttons are a fixed, larger square. */}
      {onRemove && <button type="button" aria-label={`Remove ${item.name}`} onClick={() => onRemove(index)}
        className="absolute -end-1.5 -top-1.5 flex size-5 items-center justify-center rounded-control border border-solid border-edge bg-raised p-0 text-ink hover:bg-selected">
        <XIcon size={11} />
      </button>}
    </li>)}
  </ul>;
}
