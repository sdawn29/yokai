import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

/** Answers wait for a pause of this long, so neither a key being typed nor a click meant for Send can give one. */
export const answerPause = 600;

/** The focus and the first moment of a card that takes the message box's place. */
export function useAnswerCard() {
  const card = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  const [pressed, setPressed] = useState(0);
  // The message box is hidden by now, so its focus is nobody's. A terminal or a file someone is typing in keeps its own.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.closest('.composer-form')) card.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (ready) return;
    const timer = window.setTimeout(() => setReady(true), answerPause);
    return () => window.clearTimeout(timer);
  }, [ready, pressed]);
  /** Drops a key that was on its way when the card arrived. Stop, shortcuts and typed answers still work. */
  function early(event: KeyboardEvent<HTMLElement>) {
    if (ready) return false;
    const target = event.target as Element;
    const answers = event.key === 'Enter' || event.key === 'Escape';
    if (target.closest('.composer-stop') && !event.metaKey && !event.ctrlKey && event.key !== 'Escape') return true;
    const typing = target.matches('textarea, input:not([type=radio], [type=checkbox])');
    if (answers || (event.key !== 'Tab' && !typing && !event.metaKey && !event.ctrlKey)) event.preventDefault();
    setPressed((count) => count + 1);
    return true;
  }
  return { card, ready, early };
}
