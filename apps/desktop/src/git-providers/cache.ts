/**
 * What the host said last, in memory only. What is known is given at once; when it is old it is read again
 * behind the screen, and `changed` says so. Two askers of one thing share one read.
 */
type Entry = {
  value?: unknown;
  at?: number;
  /** The last read failed. Not tried again until it would be old, or is asked for. */
  problem?: unknown;
  failedAt?: number;
  running?: Promise<void>;
  stale?: boolean;
  forever: boolean;
};
export type Known<T> = { value?: T; at?: number; busy: boolean; problem?: unknown };
export type Load<T> = (signal: AbortSignal) => Promise<T>;

/** `closing` ends the reads that run, and with them the programs they wait for. */
export function createCache(changed: () => void, { now = Date.now, freshMs = 30_000, keep = 80, limitMs = 25_000,
  closing = new AbortController().signal } = {}) {
  const entries = new Map<string, Entry>();

  function touch(key: string, forever: boolean) {
    const entry = entries.get(key) ?? { forever };
    entries.delete(key);
    entries.set(key, entry);
    for (const [old, item] of entries) {
      if (entries.size <= keep) break;
      if (!item.running) entries.delete(old);
    }
    return entry;
  }

  function start(entry: Entry, load: Load<unknown>) {
    // Said to be old again while this runs, it stays old: the answer may be from before.
    entry.stale = false;
    entry.running ??= (async () => {
      try {
        entry.value = await load(AbortSignal.any([closing, AbortSignal.timeout(limitMs)]));
        entry.at = now();
        entry.problem = entry.failedAt = undefined;
      } catch (error) {
        entry.problem = error;
        entry.failedAt = now();
      } finally {
        entry.running = undefined;
        changed();
      }
    })();
    return entry.running;
  }

  /** What is known, without waiting. Starts a read when nothing is, or it is old. */
  function peek<T>(key: string, load: Load<T>, forever = false): Known<T> {
    const entry = touch(key, forever);
    const tried = Math.max(entry.at ?? -Infinity, entry.failedAt ?? -Infinity);
    const old = entry.stale || (forever && entry.value !== undefined ? false : now() - tried > freshMs);
    if (old && !entry.running) void start(entry, load);
    return { value: entry.value as T | undefined, at: entry.at, busy: Boolean(entry.running), problem: entry.problem };
  }

  /** What is known, or the first read of it. Leaving early does not stop the read. */
  async function read<T>(key: string, load: Load<T>, signal: AbortSignal, forever = false): Promise<Known<T> & { value: T }> {
    const known = peek(key, load, forever);
    if (known.value === undefined) {
      const { running } = entries.get(key)!;
      if (running) {
        signal.throwIfAborted();
        await new Promise<void>((resolve, reject) => {
          const leave = () => reject(signal.reason as Error);
          signal.addEventListener('abort', leave, { once: true });
          void running.finally(() => { signal.removeEventListener('abort', leave); resolve(); });
        });
      }
      const entry = entries.get(key);
      if (entry?.value === undefined) throw entry?.problem ?? new Error('Nothing was read');
      return { value: entry.value as T, at: entry.at, busy: false };
    }
    return known as Known<T> & { value: T };
  }

  return {
    peek,
    read,
    /** Reads it again now. */
    async renew(key: string, load: Load<unknown>, forever = false) {
      const entry = touch(key, forever);
      await entry.running;
      await start(entry, load);
    },
    /** What was learned elsewhere, shown until it is read for itself. */
    seed(key: string, value: unknown, at: number | undefined) {
      if (entries.get(key)?.value !== undefined) return;
      Object.assign(touch(key, false), { value, at, stale: true });
    },
    /** Everything under a prefix is old. What never changes stays, unless it could not be read. */
    expire(prefix: string) {
      for (const [key, entry] of entries) {
        if (!key.startsWith(prefix) || (entry.forever && entry.value !== undefined)) continue;
        entry.stale = true;
        entry.problem = entry.failedAt = undefined;
      }
    },
  };
}
export type Cache = ReturnType<typeof createCache>;
