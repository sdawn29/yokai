import { useCallback, useState } from 'react';
import { workspaceTreeWidth } from '@yokai/workbench-contract';

/** Narrower than this, a list of file names shows no names. */
const narrowestList = 144;

/**
 * The smallest share, in percent, that keeps a list beside its file readable at the current width.
 * A share rather than a CSS minimum, so the divider stays where the columns meet.
 */
export function useListMinShare() {
  const [share, setShare] = useState<number>(workspaceTreeWidth.min);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry!.contentRect.width;
      if (width) setShare(Math.max(workspaceTreeWidth.min, Math.min(workspaceTreeWidth.max, Math.ceil(narrowestList / width * 100))));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [measure, share] as const;
}
