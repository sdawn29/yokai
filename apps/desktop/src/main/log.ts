import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';

const logLimit = 512 * 1024;

/** A short record of the app's own events. Callers pass no prompts, replies, tokens or file paths. */
export function createLog(folder: string) {
  const filename = path.join(folder, 'main.log');
  return (message: string) => {
    try {
      mkdirSync(folder, { recursive: true });
      if ((statSync(filename, { throwIfNoEntry: false })?.size ?? 0) > logLimit) renameSync(filename, filename + '.old');
      appendFileSync(filename, `${new Date().toISOString()} ${message.slice(0, 256)}\n`, { mode: 0o600 });
    } catch {
      // Logging never stops the app.
    }
  };
}
