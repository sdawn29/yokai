import { Keycaps } from '@yokai/ui';
import type { ActionId } from './actions';
import { useHint } from './use-shortcut';

/** An action's key beside its option. The control carries it in `aria-keyshortcuts`, so this is for the eye. */
export function Keys({ id, className = '' }: { id: ActionId; className?: string }) {
  const { text } = useHint(id);
  return text ? <Keycaps keys={text} className={className} /> : null;
}
