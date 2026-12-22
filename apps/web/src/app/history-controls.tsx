import { useSyncExternalStore } from 'react';
import { useCanGoBack, useRouter } from '@tanstack/react-router';
import { ChevronLeftIcon, ChevronRightIcon, IconButton } from '@yokai/ui';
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
    <IconButton label="Back" shortcut={back.text} side="bottom"
      aria-keyshortcuts={back.aria} disabled={!canGoBack} onClick={() => router.history.back()}><ChevronLeftIcon size={16} /></IconButton>
    <IconButton label="Forward" shortcut={forward.text} side="bottom"
      aria-keyshortcuts={forward.aria} disabled={!canGoForward} onClick={() => router.history.forward()}><ChevronRightIcon size={16} /></IconButton>
  </div>;
}
