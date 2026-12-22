import { useEffect, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { AgentTurnView } from '@yokai/workbench-contract';

/** Below this a thread is all mounted, which is simpler and fast enough. */
const virtualFrom = 30;
/** Low on purpose: a row that turns out taller moves the view down, which keeps it following the end. */
const estimatedPx = 80;
/** `gap-8`, between turns. */
const gapPx = 32;

type Props = { turns: AgentTurnView[]; log: RefObject<HTMLDivElement | null>; /** A turn to bring into view, a new object each time. */
  reveal?: { turnId: string } | undefined; children(turn: AgentTurnView): ReactNode };

/** The turns of a thread. A long one mounts only those near the view, with space in place of the rest. */
export function TurnList(props: Props) {
  return props.turns.length < virtualFrom ? <>{props.turns.map(props.children)}</> : <VirtualTurns {...props} />;
}

function VirtualTurns({ turns, log, reveal, children }: Props) {
  const [zoom, setZoom] = useState(1);
  const virtualizer = useVirtualizer({
    count: turns.length,
    getScrollElement: () => log.current,
    estimateSize: () => estimatedPx,
    getItemKey: (index) => turns[index]!.id,
    // Read on screen, so the text size setting's zoom is counted as scrolling counts it.
    measureElement: (element) => element.getBoundingClientRect().height,
    initialOffset: () => turns.length * (estimatedPx + gapPx),
    overscan: 6,
    gap: gapPx,
  });
  useEffect(() => {
    const index = turns.findIndex(({ id }) => id === reveal?.turnId);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: 'center' });
    // Only a new request moves the view, not the thread growing.
  }, [reveal]);
  const items = virtualizer.getVirtualItems();
  const before = items[0]?.start ?? 0;
  const after = virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0);
  return <div ref={(element) => {
    if (element) setZoom(Number(getComputedStyle(element.parentElement!).zoom) || 1);
  }} className="flex shrink-0 flex-col">
    <div style={{ height: before / zoom }} />
    <div className="flex flex-col gap-8">
      {items.map((item) => <div key={item.key} data-index={item.index} ref={virtualizer.measureElement} className="flex min-w-0 flex-col">
        {children(turns[item.index]!)}
      </div>)}
    </div>
    <div style={{ height: after / zoom }} />
  </div>;
}
