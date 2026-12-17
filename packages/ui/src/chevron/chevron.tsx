import { ChevronDownIcon, ChevronRightIcon } from '../icons';

/** The mark that something opens. Buttons and tree rows draw their icons at 16px, so this one is held at 12px. */
export function Chevron({ open = true }: { open?: boolean }) {
  const Icon = open ? ChevronDownIcon : ChevronRightIcon;
  return <span aria-hidden="true" className="grid shrink-0 place-items-center [&>svg]:size-3!"><Icon size={12} /></span>;
}
