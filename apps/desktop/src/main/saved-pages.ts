/** The addresses of the pages open in each thread, so that its Browser tabs return after a restart. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { browserLimits, webAddress, workspaceBrowserTabs } from '@yokai/workbench-contract';
import type { WorkspaceBrowserTab } from '@yokai/workbench-contract';

const saveMs = 500;
/** The oldest go first. A thread deleted while there is no window leaves its pages here until then. */
const maxPages = 1_000;

const savedPage = z.strictObject({
  sessionId: z.uuid(), slot: z.enum(workspaceBrowserTabs), url: z.string().max(browserLimits.address), title: z.string().max(browserLimits.title),
});
export type SavedPage = z.infer<typeof savedPage>;
const stored = z.strictObject({ version: z.literal(1), pages: z.array(savedPage) });

const key = (sessionId: string, slot: string) => `${sessionId}:${slot}`;

export class SavedPages {
  readonly #pages = new Map<string, SavedPage>();
  #timer?: NodeJS.Timeout;

  constructor(private readonly file: string) {
    try {
      for (const page of stored.parse(JSON.parse(readFileSync(file, 'utf8'))).pages) if (webAddress(page.url)) this.#pages.set(key(page.sessionId, page.slot), page);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('The open web pages could not be read');
    }
  }

  get(sessionId: string, slot: WorkspaceBrowserTab) { return this.#pages.get(key(sessionId, slot)); }

  of(sessionId: string) { return [...this.#pages.values()].filter((page) => page.sessionId === sessionId); }

  /** An address that could not be typed, such as one with a password in it, is not kept. */
  set({ sessionId, slot, url, title }: SavedPage) {
    const id = key(sessionId, slot);
    const known = this.#pages.get(id);
    if (known?.url === url && known.title === title) return;
    const safe = webAddress(url) !== undefined;
    if (!safe && !known) return;
    this.#pages.delete(id);
    if (safe) this.#pages.set(id, { sessionId, slot, url, title });
    for (const oldest of this.#pages.keys()) {
      if (this.#pages.size <= maxPages) break;
      this.#pages.delete(oldest);
    }
    this.#later();
  }

  remove(sessionId: string, slot?: WorkspaceBrowserTab) {
    let removed = false;
    for (const page of this.of(sessionId)) if (!slot || page.slot === slot) removed = this.#pages.delete(key(sessionId, page.slot)) || removed;
    if (removed) this.#later();
  }

  #later() { this.#timer ??= setTimeout(() => this.flush(), saveMs); }

  /** Writes what is waiting, now. */
  flush() {
    if (!this.#timer) return;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    try {
      mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
      writeFileSync(`${this.file}.next`, JSON.stringify({ version: 1, pages: [...this.#pages.values()] } satisfies z.infer<typeof stored>), { mode: 0o600 });
      renameSync(`${this.file}.next`, this.file);
    } catch {
      console.error('The open web pages could not be saved');
    }
  }
}
