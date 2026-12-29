import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Reads the pull requests again when the service says they changed. A fetch already running is left to finish, then followed
 * by one more, so a request is never lost and a slow render is never cut off again and again.
 */
export function createRedraw(cache: QueryClient) {
  const running = new Map<string, boolean>();
  return (queryKey: QueryKey) => {
    const id = JSON.stringify(queryKey);
    if (running.has(id)) {
      running.set(id, true);
      return;
    }
    void (async () => {
      let joined: boolean;
      do {
        joined = cache.isFetching({ queryKey }) > 0;
        running.set(id, false);
        await cache.invalidateQueries({ queryKey }, { cancelRefetch: false });
      } while (joined || running.get(id));
      running.delete(id);
    })();
  };
}
