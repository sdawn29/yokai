import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { extensionId, YokaiError } from '@yokai/workbench-contract';

/** What the manifest asked for when it was trusted, so a later question can say what is new. */
const declared = z.strictObject({
  version: z.string().max(80), programs: z.array(z.string().max(64)).max(8), reviews: z.boolean(), writes: z.boolean(),
  endpoint: z.string().max(4096).optional(),
});
export type Declared = z.infer<typeof declared>;
const trusted = z.strictObject({ id: extensionId, root: z.string().min(1).max(4096), hash: z.string().regex(/^[a-f0-9]{64}$/), enabled: z.boolean(), declared: declared.optional() });
const stored = z.strictObject({ version: z.literal(1), extensions: z.array(trusted).max(64) });
export type Trusted = z.infer<typeof trusted>;

/** The extensions the person trusted. A file that cannot be read trusts nothing and is left alone until something changes. */
export class TrustStore {
  private pending: Promise<unknown> = Promise.resolve();

  constructor(private readonly filename: string) {}

  async load(): Promise<Trusted[]> {
    await this.pending;
    try {
      return stored.parse(JSON.parse(await readFile(this.filename, 'utf8'))).extensions;
    } catch {
      return [];
    }
  }

  save(entry: Trusted) {
    return this.write((all) => [...all.filter((item) => item.id !== entry.id), entry]);
  }

  /** Queued as it is called, so a quit that follows waits for it. */
  setEnabled(id: string, enabled: boolean) {
    return this.write((all) => all.map((item) => item.id === id ? { ...item, enabled } : item));
  }

  remove(id: string) {
    return this.write((all) => all.filter((item) => item.id !== id));
  }

  flush() {
    return this.pending;
  }

  private write(change: (all: Trusted[]) => Trusted[]) {
    const before = this.pending;
    const write = before.then(async () => {
      // Not load(), which waits for this very write.
      const all = await readFile(this.filename, 'utf8').then((text) => stored.parse(JSON.parse(text)).extensions).catch(() => []);
      const temporary = this.filename + '.' + randomUUID() + '.tmp';
      try {
        await mkdir(path.dirname(this.filename), { recursive: true });
        await writeFile(temporary, JSON.stringify({ version: 1, extensions: change(all) }), { mode: 0o600, flag: 'wx', flush: true });
        await rename(temporary, this.filename);
      } catch {
        throw new YokaiError('INTERNAL', 'Could not save which extensions you trust.');
      } finally {
        await rm(temporary, { force: true }).catch(() => {});
      }
    });
    this.pending = write.catch(() => {});
    return write;
  }
}
