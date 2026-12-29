import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

/** Which ends of a scrolled text have more beyond them, as the attributes `.fades` reads. */
export function useFades<T extends HTMLElement>(content: unknown, given?: RefObject<T | null>) {
  const own = useRef<T>(null);
  const ref = given ?? own;
  const [edges, setEdges] = useState({ above: false, below: false });
  const measure = () => {
    const element = ref.current;
    if (!element) return;
    const above = element.scrollTop > 4;
    const below = element.scrollHeight - element.scrollTop - element.clientHeight > 4;
    if (above !== edges.above || below !== edges.below) setEdges({ above, below });
  };
  useLayoutEffect(measure, [content]);
  return { ref, measure, edges: { 'data-above': edges.above || undefined, 'data-below': edges.below || undefined } };
}
