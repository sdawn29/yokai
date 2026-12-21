import { splitKeys } from './split-keys';

/** A shortcut as one cap per key. Decorative: the control it sits beside carries `aria-keyshortcuts`. */
export function Keycaps({ keys, size = 'sm', className = '' }: { keys: string; size?: 'sm' | 'md'; className?: string }) {
  const cap = size === 'md' ? 'min-h-6 min-w-6 px-1.5 text-xs text-ink' : 'min-h-5 min-w-5 px-1 text-caption text-muted';
  return <span aria-hidden="true" className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap ${className}`}>
    {splitKeys(keys).map((key, at) => <kbd key={at}
      className={`inline-grid place-items-center rounded-md border-0 bg-raised font-sans leading-none ${cap}`}>{key}</kbd>)}
  </span>;
}
