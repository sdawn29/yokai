import { useSyncExternalStore } from 'react';
import { useCanGoBack, useRouter } from '@tanstack/react-router';
import { Button, ChevronLeftIcon, ChevronRightIcon } from '@yokai/ui';

interface HistoryEntry {
  index: number;
  url?: string | null;
}

// The current DOM type library does not yet include the Navigation API.
interface BrowserNavigation extends EventTarget {
  currentEntry: HistoryEntry | null;
  entries(): HistoryEntry[];
}

const navigation = (window as Window & { navigation?: BrowserNavigation }).navigation;

function subscribe(onChange: () => void) {
  navigation?.addEventListener('currententrychange', onChange);
  return () => navigation?.removeEventListener('currententrychange', onChange);
}

function currentEntry() {
  return navigation?.currentEntry;
}

export function HistoryControls() {
  const router = useRouter();
  const routerCanGoBack = useCanGoBack();
  const entry = useSyncExternalStore(subscribe, currentEntry);
  const entries = navigation?.entries() ?? [];
  const documentUrl = window.location.href.split('#', 1)[0];
  const isWorkbenchEntry = (target: HistoryEntry | undefined) => target?.url?.split('#', 1)[0] === documentUrl;
  const canGoBack = entry ? isWorkbenchEntry(entries[entry.index - 1]) : routerCanGoBack;
  const canGoForward = entry ? isWorkbenchEntry(entries[entry.index + 1]) : false;

  return <div className="sidebar-history" role="group" aria-label="Navigation history">
    <Button className="size-8 shrink-0 px-0! text-muted" aria-label="Back" title="Back"
      disabled={!canGoBack} onClick={() => router.history.back()}><ChevronLeftIcon size={16} /></Button>
    <Button className="size-8 shrink-0 px-0! text-muted" aria-label="Forward" title="Forward"
      disabled={!canGoForward} onClick={() => router.history.forward()}><ChevronRightIcon size={16} /></Button>
  </div>;
}
