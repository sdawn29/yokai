import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { YokaiError } from '@yokai/workbench-contract';

const stored = z.strictObject({ version: z.literal(1), folders: z.array(z.string().min(1).max(4096)).max(16) });

/** The folders the person added to look for extensions in. Listing one trusts nothing in it. */
export class FolderStore {
  private pending: Promise<unknown> = Promise.resolve();

  constructor(private readonly filename: string) {}

  async load(): Promise<string[]> {
    await this.pending;
    return this.read();
  }

  add(folder: string) {
    return this.write((all) => all.includes(folder) ? all : [...all, folder]);
  }

  remove(folder: string) {
    return this.write((all) => all.filter((item) => item !== folder));
  }

  private read() {
    return readFile(this.filename, 'utf8').then((text) => stored.parse(JSON.parse(text)).folders).catch((): string[] => []);
  }

  private write(change: (all: string[]) => string[]) {
    const write = this.pending.then(async () => {
      const next = stored.safeParse({ version: 1, folders: change(await this.read()) });
      if (!next.success) throw new YokaiError('BUSY', 'The extension folder limit has been reached');
      const temporary = this.filename + '.' + randomUUID() + '.tmp';
      await mkdir(path.dirname(this.filename), { recursive: true });
      await writeFile(temporary, JSON.stringify(next.data), { mode: 0o600, flag: 'wx', flush: true });
      await rename(temporary, this.filename);
    });
    this.pending = write.catch(() => {});
    return write;
  }
}
