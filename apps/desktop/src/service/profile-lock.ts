import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const busy = 5; // SQLITE_BUSY

/**
 * Keeps the profile to one process, or returns nothing if another still has it after `waitMs`, which blocks.
 * It is an open transaction, so the system releases it after a crash. Keep what is returned: collected, it unlocks.
 */
export function lockProfile(folder: string, waitMs = 10_000): { release(): void } | undefined {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = path.join(folder, 'service.lock');
  try {
    // Only when it is missing: closing a file that is locked here would unlock it.
    writeFileSync(file, '', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  const database = new DatabaseSync(file, { timeout: waitMs });
  try {
    database.exec('BEGIN EXCLUSIVE');
  } catch (error) {
    database.close();
    if ((error as { errcode?: number }).errcode === busy) return undefined;
    throw error;
  }
  return { release: () => database.close() };
}
