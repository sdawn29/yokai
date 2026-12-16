import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../../../app/preferences';
import { reducedMotion } from '../../../app/motion';

/** A backlog drains over about this long, so the reveal never trails a fast agent. */
const catchUpMs = 350;
/** How gently the pace itself changes, so a new chunk does not arrive as a lurch. */
const paceEaseMs = 180;
const minCharsPerMs = 0.045;

/** The end of the word at `length`, because a word is never shown in part. */
function wordEnd(text: string, length: number) {
  const space = length < text.length ? text.slice(length).search(/\s/) : -1;
  return space < 0 ? text.length : length + space;
}

/**
 * Paces text that arrives in chunks into an even flow. What is there on mount shows at once, and reduced motion, or
 * fading turned off, shows everything as it arrives. `from` is where newly revealed words begin, and is absent once the text is settled.
 */
export function useStreamedText(text: string, streaming: boolean) {
  const { fadeReplies } = usePreferences();
  const [calm] = useState(() => !fadeReplies || reducedMotion());
  const [from] = useState(text.length);
  const [shown, setShown] = useState(text.length);
  const target = useRef(text);
  const position = useRef(text.length);
  const pace = useRef(minCharsPerMs);
  const behind = !calm && shown < text.length;

  useEffect(() => { target.current = text; }, [text]);
  useEffect(() => {
    if (!behind) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const elapsed = Math.min(Math.max(now - last, 0), 100);
      last = now;
      const { length } = target.current;
      const wanted = Math.max(minCharsPerMs, (length - position.current) / catchUpMs);
      pace.current += (wanted - pace.current) * (1 - Math.exp(-elapsed / paceEaseMs));
      position.current = Math.min(length, position.current + pace.current * elapsed);
      setShown(wordEnd(target.current, Math.floor(position.current)));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [behind]);

  if (calm || (!streaming && !behind)) return { visible: text, from: undefined };
  return { visible: text.slice(0, shown), from };
}
