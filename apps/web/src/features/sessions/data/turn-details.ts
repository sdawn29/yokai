import { useQuery } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';

/**
 * The bodies the thread's view leaves out. `stamp` is what the view says of them, so they are read again when they
 * change, and the last ones stay in place while that happens.
 */
export function useTurnDetails(target: { sessionId: string; turnId: string; toolCallId?: string }, stamp: string, enabled: boolean) {
  const { sessionId, turnId, toolCallId = null } = target;
  return useQuery({
    queryKey: ['turn-details', sessionId, turnId, toolCallId, stamp],
    queryFn: ({ signal }) => workbenchClient.agents.readTurnDetails({ sessionId, turnId, ...(toolCallId !== null && { toolCallId }) }, { signal }),
    enabled,
    staleTime: Infinity,
    gcTime: 30_000,
    retry: false,
    placeholderData: (previous, query) => query?.queryKey.slice(1, 4).every((part, index) => part === [sessionId, turnId, toolCallId][index])
      ? previous : undefined,
  });
}

/** Changes when a turn's changes do, so output streaming beside them does not read them again. */
export function turnStamp(turn?: { patchKey?: string; toolCalls?: { bodyKey?: string; diffs?: unknown[] }[] }) {
  return [turn?.patchKey, ...turn?.toolCalls?.filter(({ diffs }) => diffs?.length).map(({ bodyKey }) => bodyKey) ?? []].join(' ');
}
