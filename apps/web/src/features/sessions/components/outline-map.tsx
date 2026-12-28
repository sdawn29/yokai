import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { HoverCard, HoverCardContent, HoverCardTrigger, PlainButton } from '@yokai/ui';

type Heading = { element: HTMLElement; text: string; depth: number };

const tick = ['w-4', 'w-3', 'w-2'];
const indent = ['ps-2', 'ps-5', 'ps-8'];

/** The headings of the rendered file, and the one at the top of the view. */
function useHeadings(scroller: RefObject<HTMLElement | null>, text: string) {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [current, setCurrent] = useState(0);
  // A jump to a heading too near the end to reach the top of the view still marks that heading.
  const picked = useRef(false);
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const elements = [...root.querySelectorAll<HTMLElement>('.markdown-reply :is(h1, h2, h3, h4, h5, h6)')];
    const top = Math.min(6, ...elements.map((element) => Number(element.tagName[1])));
    setHeadings(elements.map((element) => ({ element, text: element.textContent ?? '', depth: Math.min(2, Number(element.tagName[1]) - top) })));
    const update = () => {
      if (picked.current) return;
      const edge = root.getBoundingClientRect().top + 8;
      // At the end of the file the last headings can never reach the top, so the end counts as the last one.
      const atEnd = root.scrollTop + root.clientHeight >= root.scrollHeight - 1;
      setCurrent(atEnd ? elements.length - 1 : Math.max(0, elements.filter((element) => element.getBoundingClientRect().top <= edge).length - 1));
    };
    update();
    // Only the user's own scrolling frees the mark again.
    const free = () => { picked.current = false; };
    root.addEventListener('scroll', update, { passive: true });
    root.addEventListener('wheel', free, { passive: true });
    root.addEventListener('keydown', free);
    root.addEventListener('pointerdown', free);
    return () => {
      root.removeEventListener('scroll', update);
      root.removeEventListener('wheel', free);
      root.removeEventListener('keydown', free);
      root.removeEventListener('pointerdown', free);
    };
  }, [scroller, text]);
  return { headings, current, pick(index: number) { picked.current = true; setCurrent(index); } };
}

/** Ticks on the preview's edge, one per heading; pointing at them or focusing one lists the headings to jump to. */
export function OutlineMap({ scroller, text }: { scroller: RefObject<HTMLElement | null>; text: string }) {
  const { headings, current, pick } = useHeadings(scroller, text);
  if (headings.length < 2) return null;
  return <HoverCard delay={120} closeDelay={160}>
    {/* ponytail: one tick per heading, so a file with hundreds of headings clips; group them if that shows up. */}
    <HoverCardTrigger render={<nav aria-label="Outline" tabIndex={0}
      className="absolute end-2 top-3 flex max-h-[calc(100%-1.5rem)] flex-col items-end gap-2 overflow-hidden rounded-control px-1 py-2">
      {headings.map((heading, index) => <i key={index} aria-hidden="true"
        className={`block h-0.5 rounded-full ui-round ${tick[heading.depth]} ${index === current ? 'bg-ink' : 'bg-subtle opacity-60'}`} />)}
    </nav>} />
    <HoverCardContent side="left">
      <ul role="list" className="p-1">
        {headings.map((heading, index) => <li key={index}>
          <PlainButton aria-current={index === current || undefined} onClick={() => { pick(index); heading.element.scrollIntoView({ block: 'start' }); }}
            className={`flex min-h-control w-full items-center gap-2 rounded-control pe-2 text-start text-ui hover:bg-raised aria-[current]:bg-selected ${indent[heading.depth]} ${heading.depth ? 'text-muted' : ''}`}>
            <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ui-round ${index === current ? 'bg-ink' : ''}`} />
            <span className="min-w-0 py-1">{heading.text}</span>
          </PlainButton>
        </li>)}
      </ul>
    </HoverCardContent>
  </HoverCard>;
}
