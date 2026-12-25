import { createContext, useCallback, useEffect, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import type { AgentTurnView } from '@yokai/workbench-contract';

/** Below this a thread is all mounted, which is simpler and fast enough. */
const virtualFrom = 30;
/** Low on purpose: a row that turns out taller moves the view down, which keeps it following the end. */
const estimatedPx = 80;
/** `gap-8`, between turns. */
const gapPx = 32;

type Props = { turns: AgentTurnView[]; log: RefObject<HTMLDivElement | null>; /** A turn to bring into view, a new object each time. */
  reveal?: { turnId: string } | undefined; children(turn: AgentTurnView): ReactNode };

/** Keeps a turn mounted while it is out of view, for what would lose its state: a page the person has used. */
export const KeepTurnContext = createContext<(turnId: string) => void>(() => {});

/** The turns of a thread. A long one mounts only those near the view and those kept, with space in place of the rest. */
export function TurnList(props: Props) {
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  const keep = useCallback((turnId: string) => setKept((current) => current.has(turnId) ? current : new Set(current).add(turnId)), []);
  return <KeepTurnContext value={keep}>
    {props.turns.length < virtualFrom ? props.turns.map(props.children) : <VirtualTurns {...props} kept={kept} />}
  </KeepTurnContext>;
}

function VirtualTurns({ turns, log, reveal, children, kept }: Props & { kept: ReadonlySet<string> }) {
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
    rangeExtractor: (range) => [...new Set([...defaultRangeExtractor(range),
      ...turns.flatMap(({ id }, index) => kept.has(id) ? [index] : [])])].sort((a, b) => a - b),
  });
  useEffect(() => {
    const index = turns.findIndex(({ id }) => id === reveal?.turnId);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: 'center' });
    // Only a new request moves the view, not the thread growing.
  }, [reveal]);
  const items = virtualizer.getVirtualItems();
  const after = virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0);
  return <div ref={(element) => {
    if (element) setZoom(Number(getComputedStyle(element.parentElement!).zoom) || 1);
  }} className="flex shrink-0 flex-col">
    {items.map((item, position) => {
      const previous = items[position - 1];
      // Kept turns leave stretches of unmounted ones between rows, so each row carries the space above it.
      const space = previous?.index === item.index - 1 ? gapPx : (item.start - (previous?.end ?? 0)) / zoom;
      return <div key={item.key} data-index={item.index} ref={virtualizer.measureElement} className="flex min-w-0 flex-col" style={{ marginTop: space }}>
        {children(turns[item.index]!)}
      </div>;
    })}
    <div style={{ height: after / zoom }} />
  </div>;
}
