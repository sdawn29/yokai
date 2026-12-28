import { FileTypeIcon, IconButton, XIcon, PlainButton } from '@yokai/ui';
import type { AttachedFile } from '@yokai/workbench-contract';
import type { MouseEvent } from 'react';
import { reducedMotion } from '../../../app/motion';

const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// Leave only a non-interactive preview behind so a quick send excludes the removed file immediately.
function shrinkPreview(button: HTMLElement) {
  if (reducedMotion()) return;
  const content = button.closest('.attachment-chip');
  if (!content) return;
  const { left, top, width, height } = content.getBoundingClientRect();
  const preview = content.cloneNode(true) as HTMLElement;
  preview.querySelector('button')?.remove();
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
    {items.map((item, index) => {
      const remove = (event: MouseEvent<HTMLElement>) => {
        if (event.detail > 0) shrinkPreview(event.currentTarget);
        onRemove!(index);
      };
      const title = `${item.name} · ${size(item.size)}`;
      if (item.thumbnail) return <li key={`${index} ${item.name}`} title={title} className="attachment-chip relative min-w-0">
        <img src={item.thumbnail} alt={item.name} className="block h-14 w-20 rounded-control border border-solid border-line object-cover" />
        {/* A plain button: the shared's icon buttons are a fixed, larger square. */}
        {onRemove && <PlainButton aria-label={`Remove ${item.name}`} onClick={remove}
          className="ui-press absolute -end-1.5 -top-1.5 flex size-5 items-center justify-center rounded-md border-0 bg-selected p-0 text-ink hover:bg-raised">
          <XIcon size={12} />
        </PlainButton>}
      </li>;
      return <li key={`${index} ${item.name}`} title={title} className={`attachment-chip flex h-8 min-w-0 max-w-64 items-center rounded-control pe-0.5 text-xs ${onRemove ? 'bg-selected' : 'bg-raised'}`}>
        <span className="flex min-w-0 items-center gap-2 px-2">
          <FileTypeIcon path={item.name} />
          <span className="truncate">{item.name}</span>
          <span className="shrink-0 text-subtle">{size(item.size)}</span>
        </span>
        {onRemove && <IconButton label={`Remove ${item.name}`} className="hover:bg-raised!" onClick={remove}><XIcon size={12} /></IconButton>}
      </li>;
    })}
  </ul>;
}
