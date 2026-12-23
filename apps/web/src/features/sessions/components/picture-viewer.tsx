import { createPortal } from 'react-dom';
import { Modal } from '@yokai/ui';
import { useViewerZoom, ViewerHeader } from './viewer-zoom';

type Controls = ReturnType<typeof useViewerZoom<HTMLImageElement>>;
type Picture = { url: string; alt: string; /** What the frame is called. */ label: string };

export function PictureFrame({ controls: { setFrame, onKeyDown, content, onLoad }, url, alt, label, expanded }: Picture & {
  controls: Controls; expanded?: boolean;
}) {
  const frame = <div ref={setFrame} tabIndex={0} role="region" aria-label={label} aria-keyshortcuts="+ - 0"
    data-expanded-picture={expanded || undefined}
    className={`cursor-grab touch-none overflow-auto select-none active:cursor-grabbing ${expanded
      ? 'relative flex min-h-0 flex-1 bg-canvas p-6 [container-type:size]' : 'absolute inset-0 py-2'}`}
    onKeyDown={onKeyDown}>
    <img ref={content} src={url} alt={alt} draggable={false} className="m-auto block h-auto max-w-none shrink-0" onLoad={onLoad} />
  </div>;
  if (expanded) return frame;
  // The frame is exactly as tall as the picture at 100%, however much it is zoomed or panned inside. An unseen copy gives it that height.
  // The space above keeps the picture clear of its buttons.
  return <div className="pt-8"><div className="relative">
    <div aria-hidden="true" className="invisible py-2">
      <img src={url} alt="" className="mx-auto block h-auto max-w-full" />
    </div>
    {frame}
  </div></div>;
}

function Expanded({ title, close, closeLabel, ...picture }: Picture & { title: string; close(): void; closeLabel: string }) {
  const controls = useViewerZoom<HTMLImageElement>(true);
  return <>
    <ViewerHeader title={title} controls={controls} close={close} closeLabel={closeLabel} />
    <PictureFrame controls={controls} {...picture} expanded />
  </>;
}

/** A picture over the whole window, to zoom and pan. */
export function PictureModal({ open, onOpenChange, trigger, ...picture }: Picture & {
  title: string; closeLabel: string; open: boolean; onOpenChange(open: boolean): void; /** The id of the button focus goes back to. */ trigger: string;
}) {
  return createPortal(<Modal title={picture.title} layout="expanded" open={open} onOpenChange={onOpenChange}
    initialFocus="[data-expanded-picture]" finalFocus={`#${CSS.escape(trigger)}`}>
    <Expanded {...picture} close={() => onOpenChange(false)} />
  </Modal>, document.body);
}
