import { readFile, rename, writeFile } from 'node:fs/promises';
import { z } from 'zod';

const stored = z.strictObject({ version: z.literal(1), folders: z.array(z.string().min(1).max(4096)).max(10_000) });

/**
 * The folders the person has agreed to run agents in. A folder is trusted by its own path: neither a folder
 * inside it nor a copy elsewhere is. An unreadable list trusts nothing, so Yokai asks again.
 */
export class FolderTrust {
  private folders = new Set<string>();
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly filename: string) {}

  /** The folder whose trust covers this one, such as the original of a thread's checkout. */
  standsFor = (folder: string) => folder;

  /** Folders Yokai made for the person to work in, which hold nothing they have not put or allowed there. */
  isOwn: (folder: string) => boolean = () => false;

  async load() {
    try {
      this.folders = new Set(stored.parse(JSON.parse(await readFile(this.filename, 'utf8'))).folders);
    } catch {
      this.folders = new Set();
    }
  }

  /** Which of these folders, given as canonical paths, the person has not trusted. */
  untrusted(folders: readonly string[]) {
    return folders.filter((folder) => {
      const source = this.standsFor(folder);
      return !this.folders.has(source) && !this.isOwn(source);
    });
  }

  list() {
    return [...this.folders].sort();
  }

  trust(folders: readonly string[]) {
    return this.save((current) => new Set([...current, ...folders]));
  }

  revoke(folder: string) {
    return this.save((current) => new Set([...current].filter((entry) => entry !== folder)));
  }

  private save(change: (folders: Set<string>) => Set<string>) {
    const write = this.writing.then(async () => {
      const next = change(this.folders);
      const temporary = `${this.filename}.tmp`;
      await writeFile(temporary, JSON.stringify(stored.parse({ version: 1, folders: [...next] })), { mode: 0o600 });
      await rename(temporary, this.filename);
      this.folders = next;
    });
    this.writing = write.catch(() => {});
    return write;
  }
}
