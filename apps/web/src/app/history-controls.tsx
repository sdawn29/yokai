import { useSyncExternalStore } from 'react';
import { useCanGoBack, useRouter } from '@tanstack/react-router';
import { Button, ChevronLeftIcon, ChevronRightIcon, Tooltip } from '@yokai/ui';
import { useHint, useShortcut } from '../features/shortcuts';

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

  useShortcut('nav.back', canGoBack ? () => router.history.back() : undefined);
  useShortcut('nav.forward', canGoForward ? () => router.history.forward() : undefined);
  const back = useHint('nav.back');
  const forward = useHint('nav.forward');

  return <div className="sidebar-history" role="group" aria-label="Navigation history">
    <Tooltip text="Back" shortcut={back.text} side="bottom"><Button className="size-control shrink-0 px-0! text-muted" aria-label="Back"
      aria-keyshortcuts={back.aria} disabled={!canGoBack} onClick={() => router.history.back()}><ChevronLeftIcon size={16} /></Button></Tooltip>
    <Tooltip text="Forward" shortcut={forward.text} side="bottom"><Button className="size-control shrink-0 px-0! text-muted" aria-label="Forward"
      aria-keyshortcuts={forward.aria} disabled={!canGoForward} onClick={() => router.history.forward()}><ChevronRightIcon size={16} /></Button></Tooltip>
  </div>;
}
