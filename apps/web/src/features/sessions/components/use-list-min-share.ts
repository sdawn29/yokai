import { useCallback, useState } from 'react';
import { workspaceTreeWidth } from '@yokai/workbench-contract';

/** Narrower than this, a list of file names shows no names. */
const narrowestList = 144;

/**
 * The smallest share, in percent, that keeps a list beside its file readable at the current width.
 * A share rather than a CSS minimum, so the divider stays where the columns meet.
 * Also says when the container is narrower than `stackBelow`, too narrow for two columns.
 */
export function useListMinShare(stackBelow = 0) {
  const [share, setShare] = useState<number>(workspaceTreeWidth.min);
  const [stacked, setStacked] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry!.contentRect.width;
      if (!width) return;
      setStacked(width < stackBelow);
      // Stacked, the share is of the height, so the width puts no floor under it.
      setShare(width < stackBelow ? workspaceTreeWidth.min
        : Math.max(workspaceTreeWidth.min, Math.min(workspaceTreeWidth.max, Math.ceil(narrowestList / width * 100))));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [stackBelow]);
  return [measure, share, stacked] as const;
}
