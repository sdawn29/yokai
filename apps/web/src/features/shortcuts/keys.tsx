import type { ActionId } from './actions';
import { useHint } from './use-shortcut';

/** An action's key beside its option. The control carries it in `aria-keyshortcuts`, so this is for the eye. */
export function Keys({ id, className = '' }: { id: ActionId; className?: string }) {
  const { text } = useHint(id);
  return text ? <kbd aria-hidden="true"
    className={`shrink-0 border-0 bg-transparent p-0 font-sans text-caption whitespace-nowrap text-subtle ${className}`}>{text}</kbd> : null;
}
