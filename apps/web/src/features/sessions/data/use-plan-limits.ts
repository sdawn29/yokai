import { useEffect, useState } from 'react';
import type { AgentSessionView } from '@yokai/workbench-contract';
import { useAgentSnapshot } from './agent-queries';
import { limitReadings } from '../usage-left';

/** What the thread's agent has used of its plan, on the Mac it runs on. A window leaves when it resets. */
export function usePlanLimits(session: Pick<AgentSessionView, 'provider' | 'machine'> | undefined) {
  const { data } = useAgentSnapshot();
  const [now, setNow] = useState(Date.now);
  const machine = session?.machine;
  const limits = machine ? data?.machines?.find(({ id }) => id === machine.id)?.limits : data?.limits;
  const readings = session ? limitReadings(limits, session.provider, now) : [];
  // A day's name changes at midnight.
  const next = Math.min(new Date(now).setHours(24, 0, 0, 0), ...readings.map(({ resetsAt }) => resetsAt ?? Infinity));
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [next, now]);
  return { readings, now };
}
