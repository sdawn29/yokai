/** What is kept of the paired Macs' threads, so one that cannot be reached is still listed. No conversation is kept. */
import { readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { agentSessionSchema } from '@yokai/workbench-contract';

const row = agentSessionSchema.pick({
  id: true, title: true, provider: true, projectId: true, pinned: true, archived: true, unread: true, movedTo: true,
});
export type SavedThread = z.infer<typeof row>;

const file = z.record(z.uuid(), z.array(row));
export type SavedThreads = z.infer<typeof file>;

export class ThreadList {
  #written: string;
  #writing = Promise.resolve();
  readonly saved: SavedThreads = {};

  constructor(private readonly path: string) {
    try {
      this.saved = file.parse(JSON.parse(readFileSync(path, 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('The paired Macs’ threads could not be read');
    }
    this.#written = JSON.stringify(this.saved);
  }

  write(next: SavedThreads) {
    const text = JSON.stringify(next);
    if (text === this.#written) return this.#writing;
    this.#written = text;
    this.#writing = this.#writing.then(async () => {
      await mkdir(path.dirname(this.path), { recursive: true, mode: 0o700 });
      await writeFile(this.path + '.next', text, { mode: 0o600 });
      await rename(this.path + '.next', this.path);
    }).catch(() => console.error('The paired Macs’ threads could not be saved'));
    return this.#writing;
  }
}
