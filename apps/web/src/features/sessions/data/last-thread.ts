import { useState } from 'react';
import { useLayout } from '../../../app/layout-state';
import { usePreferences } from '../../../app/preferences';
import { useAgentSnapshot } from './agent-queries';

/** The thread to reopen when nothing else is asked for, unless it has since been deleted. */
export function useLastThread() {
  const lastThread = useLayout((state) => state.lastThread);
  const { data } = useAgentSnapshot();
  const { openOnLaunch } = usePreferences();
  // The choice is for launch. A thread opened since then is where Home goes back to.
  const [launched] = useState(lastThread);
  if (openOnLaunch === 'draft' && lastThread === launched) return undefined;
  return data && !data.sessions.some(({ id }) => id === lastThread) ? undefined : lastThread;
}
