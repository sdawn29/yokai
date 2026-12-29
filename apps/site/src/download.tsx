import { useSyncExternalStore } from 'react';
import { Button } from '@yokai/ui/button';
import { Download } from 'lucide-react';
import { repository } from './repository';

// An iPad says it is a Mac, but a Mac has no touch screen.
const isMac = () => /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints === 0;
const never = () => () => {};

export function DownloadButton() {
  return <Button variant="primary" className="min-h-11! rounded-field! px-6! text-sm! no-underline!"
    render={<a href={__RELEASE__?.url ?? `${repository}/releases/latest`} />}><Download size={16} strokeWidth={1.5} aria-hidden="true" />Download for Mac</Button>;
}

/** The version and what it needs. The page is built for a Mac, and corrects itself on anything else. */
export function ReleaseLine() {
  const mac = useSyncExternalStore(never, isMac, () => true);
  if (!mac) return <>Yokai opens only on a Mac with Apple silicon, so download it there.</>;
  return <>{__RELEASE__ && `Version ${__RELEASE__.version}, ${__RELEASE__.megabytes} MB. `}For Macs with Apple silicon.</>;
}
