import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { defaultPreferences, preferencesSchema, readPreferences, YokaiError } from '@yokai/workbench-contract';
import type { Preferences, PreferencesPatch } from '@yokai/workbench-contract';

/** The app's own preferences. A file that cannot be read gives the defaults and is left alone until something changes. */
export class PreferencesStore {
  private current: Preferences = defaultPreferences;
  private pending: Promise<unknown> = Promise.resolve();

  constructor(private readonly filename: string) {}

  async load() {
    try {
      this.current = readPreferences((JSON.parse(await readFile(this.filename, 'utf8')) as { preferences?: unknown }).preferences);
    } catch {
      this.current = defaultPreferences;
    }
    return this.current;
  }

  get = () => this.current;

  set(patch: PreferencesPatch) {
    return this.write((current) => ({ ...current, ...patch }));
  }

  reset() {
    return this.write(() => defaultPreferences);
  }

  flush() {
    return this.pending;
  }

  private write(change: (current: Preferences) => Preferences) {
    const write = this.pending.then(async () => {
      const next = preferencesSchema.parse(change(this.current));
      const temporary = this.filename + '.' + randomUUID() + '.tmp';
      try {
        await mkdir(path.dirname(this.filename), { recursive: true });
        await writeFile(temporary, JSON.stringify({ version: 1, preferences: next }), { mode: 0o600, flag: 'wx', flush: true });
        await rename(temporary, this.filename);
      } catch {
        throw new YokaiError('INTERNAL', 'Could not save your settings.');
      } finally {
        await rm(temporary, { force: true }).catch(() => {});
      }
      this.current = next;
      return next;
    });
    this.pending = write.catch(() => {});
    return write;
  }
}
