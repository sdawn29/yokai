import { useSelectionMotion } from '../../../app/workbench-motion';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { Button, ChevronDownIcon, SearchField, SearchIcon, XIcon } from '@yokai/ui';
import { useShortcut } from '../../shortcuts';
import { findLimit, findMatches, findPattern } from '../find';
import type { FindMatch } from '../find';

const every = 'yokai-find';
const current = 'yokai-find-current';
/** A far turn is mounted and measured over a few frames, so the view is placed until it stops moving. */
const settleFrames = 30;

/** Where the pattern shows within one message on screen, across however many elements its text is split into. */
function rangesIn(message: Element, pattern: RegExp): Range[] {
  const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => node.parentElement!.closest('[aria-hidden="true"], .sr-only') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const nodes: { node: Text; start: number }[] = [];
  let text = '';
  let block: Element | null = null;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const own = node.parentElement!.closest('p, li, td, th, pre, h1, h2, h3, h4, h5, h6, div');
    // Two blocks do not read as one line.
    if (own !== block && text) text += '\n';
    block = own;
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  const point = (at: number, end: boolean) => {
    let found = nodes[0]!;
    for (const entry of nodes) if (end ? entry.start < at : entry.start <= at) found = entry;
    return [found.node, at - found.start] as const;
  };
  return [...text.matchAll(pattern)].map((match) => {
    const range = document.createRange();
    range.setStart(...point(match.index, false));
    range.setEnd(...point(match.index + match[0].length, true));
    return range;
  });
}

function messageOf(log: HTMLElement, match: FindMatch) {
  return log.querySelector(`[data-turn="${CSS.escape(match.turnId)}"] [data-find="${match.part}"]`);
}

/** The count comes from what was written and the screen from what was rendered, so the last stands in for a missing one. */
const rangeOf = (ranges: Range[], match: FindMatch) => ranges[match.nth] ?? ranges.at(-1);

/**
 * Find in thread: searches every turn, including those not on screen, marks what is, and scrolls to the chosen match.
 * `reveal` is the turn the list must mount, a new object for each jump.
 */
export function useThreadFind(turns: AgentTurnView[], log: RefObject<HTMLDivElement | null>, follow: (value: boolean) => void) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  /** Counts the jumps asked for, so a thread that grows under an open search does not move the view. */
  const [jump, setJump] = useState(0);
  const [reveal, setReveal] = useState<{ turnId: string }>();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const searched = useDeferredValue(query);
  const matches = useMemo(() => open ? findMatches(turns, searched) : [], [open, turns, searched]);
  const index = Math.min(active, Math.max(matches.length - 1, 0));
  useSelectionMotion(list, index);
  const match = matches[index];
  const latest = useRef(match);
  latest.current = match;

  const show = useCallback(() => {
    setOpen(true);
    requestAnimationFrame(() => input.current?.select());
  }, []);
  useShortcut('thread.find', turns.length ? show : undefined);

  const go = useCallback((to: number) => {
    setActive(to);
    setJump((count) => count + 1);
  }, []);

  const paint = useCallback(() => {
    CSS.highlights.delete(every);
    CSS.highlights.delete(current);
    const element = log.current;
    const pattern = findPattern(searched);
    if (!element || !pattern || !open) return;
    const all: Range[] = [];
    let chosen: Range | undefined;
    for (const message of element.querySelectorAll('[data-find]')) {
      const ranges = rangesIn(message, pattern);
      all.push(...ranges);
      if (latest.current && message === messageOf(element, latest.current)) chosen = rangeOf(ranges, latest.current);
    }
    CSS.highlights.set(every, new Highlight(...all));
    if (chosen) {
      const highlight = new Highlight(chosen);
      highlight.priority = 1;
      CSS.highlights.set(current, highlight);
    }
    return chosen;
  }, [log, searched, open]);

  // Turns mount and replies grow while the search is open.
  useEffect(() => {
    paint();
    const element = log.current;
    if (!open || !element) return;
    const observer = new MutationObserver(() => paint());
    observer.observe(element, { childList: true, characterData: true, subtree: true });
    return () => {
      observer.disconnect();
      CSS.highlights.delete(every);
      CSS.highlights.delete(current);
    };
  }, [paint, log, open, match]);

  // A new query jumps to its first match.
  useEffect(() => { if (searched.trim()) setJump((count) => count + 1); }, [searched]);

  useEffect(() => {
    const target = latest.current;
    if (!target || !jump) return;
    follow(false);
    setReveal({ turnId: target.turnId });
    let frame = 0;
    let left = settleFrames;
    const place = () => {
      const element = log.current;
      const range = paint();
      if (element && range) {
        const view = element.getBoundingClientRect();
        const offset = range.getBoundingClientRect().top - view.top - view.height / 2;
        if (Math.abs(offset) > 1) element.scrollTop += offset;
      }
      if (--left > 0) frame = requestAnimationFrame(place);
    };
    frame = requestAnimationFrame(place);
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    return () => cancelAnimationFrame(frame);
  }, [jump, follow, log, paint]);

  function close() {
    setOpen(false);
    setReveal(undefined);
    log.current?.focus();
  }

  const step = (by: number) => { if (matches.length) go((index + by + matches.length) % matches.length); };

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    const inField = event.target === input.current;
    if (event.key === 'Escape') close();
    else if (inField && event.key === 'Enter') step(event.shiftKey ? -1 : 1);
    else if (inField && event.key === 'ArrowDown') step(1);
    else if (inField && event.key === 'ArrowUp') step(-1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  const count = !searched.trim() ? '' : `${matches.length ? index + 1 : 0}/${matches.length}${matches.length === findLimit ? '+' : ''}`;
  const bar = open && <div role="search" aria-label="Find in thread" onKeyDown={onKeyDown}
    className="ui-thread-find absolute top-3 right-3 z-10 w-[min(22rem,calc(100%-1.5rem))]">
    <div className="flex items-center gap-1">
      <SearchIcon size={14} aria-hidden="true" className="ms-1.5 shrink-0 text-subtle" />
      <SearchField ref={input} autoFocus label="Find in thread" value={query} maxLength={200} spellCheck={false} autoComplete="off"
        className="flex-1 border-0! bg-transparent!" onValueChange={(value) => { setQuery(value); setActive(0); }} />
      <span aria-live="polite" className={`min-w-10 text-center text-xs tabular-nums ${count === '0/0' ? 'text-danger' : 'text-subtle'}`}>{count}</span>
      <Button aria-label="Previous match" disabled={!matches.length} onClick={() => step(-1)} className="size-7! justify-center">
        <ChevronDownIcon size={14} className="rotate-180" />
      </Button>
      <Button aria-label="Next match" disabled={!matches.length} onClick={() => step(1)} className="size-7! justify-center">
        <ChevronDownIcon size={14} />
      </Button>
      <Button aria-label="Close find" onClick={close} className="size-7! justify-center"><XIcon size={14} /></Button>
    </div>
    {matches.length > 0 && <ul ref={list} aria-label="Matches" className="m-0 mt-1 max-h-64 list-none overflow-y-auto border-t border-line p-0 pt-1">
      {matches.map((found, at) => <li key={`${found.turnId}:${found.part}:${found.nth}`}>
        <button type="button" aria-current={at === index || undefined} onClick={() => go(at)}
          className={`flex w-full cursor-pointer gap-2 rounded-control border-0 px-1.5 py-1 text-start text-xs hover:bg-raised ${at === index ? 'bg-selected' : 'bg-transparent'}`}>
          <span className="w-10 shrink-0 text-subtle">{found.author}</span>
          <span className="min-w-0 truncate text-muted">{found.snippet[0]}<b className="font-semibold text-ink">{found.snippet[1]}</b>{found.snippet[2]}</span>
        </button>
      </li>)}
    </ul>}
  </div>;

  return { bar, reveal };
}
