import { FileTextIcon, ImageIcon, XIcon } from '@yokai/ui';
import type { AttachedFile } from '@yokai/workbench-contract';
import { reducedMotion } from '../../../app/motion';

const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// Leave only a non-interactive preview behind so a quick send excludes the removed file immediately.
function shrinkPreview(button: HTMLButtonElement) {
  if (reducedMotion()) return;
  const content = button.previousElementSibling;
  if (!content) return;
  const { left, top, width, height } = content.getBoundingClientRect();
  const preview = content.cloneNode(true) as HTMLElement;
  preview.inert = true;
  preview.setAttribute('aria-hidden', 'true');
  Object.assign(preview.style, { position: 'fixed', left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px', zIndex: '10' });
  document.body.append(preview);
  const exit = preview.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.9)' }],
    { duration: 140, easing: getComputedStyle(preview).getPropertyValue('--ease-out') });
  exit.onfinish = exit.oncancel = () => preview.remove();
}

/** The files waiting in the composer, or the ones a message took with it. */
export function AttachmentList({ items, onRemove, className = '' }: { items: AttachedFile[]; onRemove?(index: number): void; className?: string }) {
  return <ul aria-label="Attachments" className={`m-0 flex list-none flex-wrap gap-2 p-0 ${className}`}>
    {items.map((item, index) => <li key={`${index} ${item.name}`} title={`${item.name} · ${size(item.size)}`} className="attachment-chip relative min-w-0">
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
      {onRemove && <button type="button" aria-label={`Remove ${item.name}`} onClick={(event) => {
        if (event.detail > 0) shrinkPreview(event.currentTarget);
        onRemove(index);
      }}
        className="ui-press absolute -end-1.5 -top-1.5 flex size-5 items-center justify-center rounded-sm border border-solid border-edge bg-raised p-0 text-ink hover:bg-selected">
        <XIcon size={11} />
      </button>}
    </li>)}
  </ul>;
}
