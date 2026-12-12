import { useLayout } from '../../../app/layout-state';
import { useAgentSnapshot } from './agent-queries';

/** The thread to reopen when nothing else is asked for, unless it has since been deleted. */
export function useLastThread() {
  const lastThread = useLayout((state) => state.lastThread);
  const { data } = useAgentSnapshot();
  return data && !data.sessions.some(({ id }) => id === lastThread) ? undefined : lastThread;
}
