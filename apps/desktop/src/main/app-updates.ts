/**
 * Finds, downloads and prepares a newer Yokai. GitHub's releases are the only source. Nothing is downloaded, installed or
 * restarted unless the person asks. Imports no Electron, so it can be tested with a made-up release and installer.
 */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, constants, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import semver from 'semver';
import { z } from 'zod';
import { appUpdateActions, appUpdateLimits, problem, YokaiError } from '@yokai/workbench-contract';
import type { AppUpdate, AppUpdateActions, Result } from '@yokai/workbench-contract';
import { appUpdateConfig as config } from '../config/constants';

const releasePage = (version: string) => `${config.repository}/releases/tag/v${version}`;

const published = z.object({
  tag_name: z.string().max(40).regex(/^v\d+\.\d+\.\d+$/),
  body: z.string().nullish(),
  assets: z.array(z.object({
    name: z.string(), size: z.int().positive(), browser_download_url: z.string(), digest: z.string().nullish(),
  })),
});

/** A ZIP of the app, ready for the installer. */
export interface Package { version: string; file: string; bytes: number; sha256: string }

export interface UpdateOptions {
  version(): string;
  arch: string;
  /** The app's own `.app` folder. */
  bundle(): string;
  /** Where the download is kept until it is prepared. Emptied each time. */
  folder: string;
  request: typeof fetch;
  /** Hands the package to the system's updater, which checks who signed it. It is then installed when Yokai quits. */
  prepare(update: Package, signal: AbortSignal): Promise<void>;
  /** Asks what has to be asked, then restarts. */
  restart(): Promise<void>;
  openPage(url: string): Promise<void>;
  changed(update: AppUpdate): void;
  log(line: string): void;
}

interface Download { url: string; bytes: number; sha256: string }
interface Found { release: NonNullable<AppUpdate['release']>; download?: Download }

/** What a person reads: without the lines GitHub and the release workflow write for the release page. */
export function readNotes(body: string) {
  return body.replace(/\r/g, '')
    .replace(/^.*SHA-256 of the disk image.*$/gm, '')
    .replace(/^#+ What[’']s Changed\s*$/gim, '')
    .replace(/^\*\*Full Changelog\*\*:.*$/gm, '')
    .replace(/ by @[\w-]+(?:\[bot\])? in https:\/\/github\.com\/\S+$/gm, '')
    .replace(/\n{3,}/g, '\n\n').trim().slice(0, appUpdateLimits.notes);
}

/** The release in GitHub's answer, and what of it this Mac can install. */
export function readRelease(answer: unknown, arch: string): { version: string; notes: string; download?: Download } {
  const parsed = published.safeParse(answer);
  if (!parsed.success) throw new YokaiError('INVALID_OUTPUT', 'GitHub’s answer could not be read. Try again later.');
  const { tag_name: tag, body, assets } = parsed.data;
  const version = tag.slice(1);
  const name = `Yokai-${version}-${arch}.zip`;
  const asset = assets.find((entry) => entry.name === name);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest ?? '')?.[1];
  const usable = asset && sha256 && asset.browser_download_url === `${config.repository}/releases/download/${tag}/${name}`;
  return {
    version, notes: readNotes(body ?? ''),
    ...(usable && { download: { url: asset.browser_download_url, bytes: asset.size, sha256 } }),
  };
}

export class AppUpdates {
  #found?: Found;
  #step: Exclude<AppUpdate['step'], 'unsupported'> = 'idle';
  #checkedAt?: number;
  #received?: number;
  #failure?: AppUpdate['failure'];
  #checking?: Promise<void>;
  #working?: { controller: AbortController; done: Promise<void> };
  #timer?: NodeJS.Timeout;
  readonly #closing = new AbortController();

  constructor(private readonly options: UpdateOptions) {}

  state(): AppUpdate {
    const version = this.options.version();
    if (version === config.unreleased) return { version, step: 'unsupported' };
    return {
      version, step: this.#step,
      ...(this.#checkedAt !== undefined && { checkedAt: this.#checkedAt }),
      ...(this.#found && { release: this.#found.release }),
      ...(this.#received !== undefined && { received: this.#received }),
      ...(this.#failure && { failure: this.#failure }),
    };
  }

  /** Runs what the workbench page asked. Never throws. */
  async call(action: keyof AppUpdateActions, args: unknown): Promise<Result<unknown>> {
    try {
      if (!appUpdateActions[action].args.safeParse(args).success) throw new YokaiError('INVALID_REQUEST', 'Invalid update request');
      return { ok: true, value: await this.#run(action) };
    } catch (error) {
      return { ok: false, error: problem(error, { code: 'INTERNAL', message: 'The update could not do that' }) };
    }
  }

  async #run(action: keyof AppUpdateActions) {
    if (action === 'openReleasePage') {
      await this.options.openPage(this.#found ? releasePage(this.#found.release.version) : `${config.repository}/releases/latest`);
      return null;
    }
    if (action === 'checkAppUpdate') await this.check();
    else if (action === 'startAppUpdate') this.start();
    else if (action === 'cancelAppUpdate') await this.cancel();
    else if (action === 'restartToUpdate') {
      if (this.#step !== 'ready') throw new YokaiError('INVALID_REQUEST', 'No update is ready to install.');
      await this.options.restart();
    }
    return this.state();
  }

  /** Checks now and once a day, or stops doing so. */
  automatic(on: boolean) {
    if (on === (this.#timer !== undefined) || this.#closing.signal.aborted) return;
    clearInterval(this.#timer);
    this.#timer = undefined;
    if (!on) return;
    this.#timer = setInterval(() => { void this.check(); }, config.checkEveryMs);
    this.#timer.unref();
    void this.check();
  }

  /** Never throws. A check while something else runs leaves that alone. */
  check(): Promise<void> {
    if (this.#checking) return this.#checking;
    if (this.#step !== 'idle' || this.state().step === 'unsupported' || this.#closing.signal.aborted) return Promise.resolve();
    this.#failure = undefined;
    this.#set('checking');
    this.#checking = this.#look().finally(() => {
      this.#checking = undefined;
      this.#set('idle');
    });
    return this.#checking;
  }

  async #look() {
    try {
      const { version, notes, download } = readRelease(await this.#latest(), this.options.arch);
      this.#checkedAt = Date.now();
      if (!semver.gt(version, this.options.version())) { this.#found = undefined; return; }
      const manual = download ? await this.#blocked() : 'release';
      this.#found = { release: { version, notes, ...(download && { bytes: download.bytes }), ...(manual && { manual }) }, download };
    } catch (error) {
      if (this.#closing.signal.aborted) return;
      this.#failure = { during: 'check', message: problem(error, { code: 'INTERNAL', message: 'Yokai could not reach GitHub. Check your connection and try again.' }).message.slice(0, appUpdateLimits.message) };
    }
  }

  async #latest(): Promise<unknown> {
    const response = await this.options.request(config.latest, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'Yokai' },
      signal: AbortSignal.any([this.#closing.signal, AbortSignal.timeout(config.checkMs)]),
    });
    if (response.status === 403 || response.status === 429) throw new YokaiError('BUSY', 'GitHub is limiting requests from this network. Try again in an hour.');
    if (!response.ok || !response.body) throw new YokaiError('NOT_FOUND', `GitHub answered with an error (${response.status}). Try again later.`);
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > config.answerBytes) throw new YokaiError('INVALID_OUTPUT', 'GitHub’s answer was too large.');
      parts.push(part);
    }
    try {
      return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;
    } catch {
      return undefined;
    }
  }

  /** Why the app cannot be replaced where it is. */
  async #blocked(): Promise<'place' | 'access' | undefined> {
    const bundle = this.options.bundle();
    // Opened from its disk image, or from Downloads, where macOS runs a copy at a read-only place of its own.
    if (bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/')) return 'place';
    try {
      await Promise.all([access(bundle, constants.W_OK), access(path.dirname(bundle), constants.W_OK)]);
      return undefined;
    } catch {
      return 'access';
    }
  }

  start() {
    const { release, download } = this.#found ?? {};
    if (!release || !download || release.manual) throw new YokaiError('INVALID_REQUEST', 'There is no update to download.');
    if (this.#step !== 'idle') throw new YokaiError('BUSY', 'An update is already running.');
    const controller = new AbortController();
    this.#failure = undefined;
    this.#received = 0;
    this.#set('downloading');
    this.#working = { controller, done: this.#work(release.version, download, AbortSignal.any([controller.signal, this.#closing.signal])) };
  }

  async #work(version: string, download: Download, signal: AbortSignal) {
    const file = path.join(this.options.folder, `Yokai-${version}.zip`);
    let step: AppUpdate['step'] = 'idle';
    try {
      await rm(this.options.folder, { recursive: true, force: true });
      await mkdir(this.options.folder, { recursive: true, mode: 0o700 });
      await this.#fetch(download, file, signal);
      this.#received = undefined;
      this.#set('preparing');
      await this.options.prepare({ version, file, bytes: download.bytes, sha256: download.sha256 }, signal);
      step = 'ready';
    } catch (error) {
      if (signal.aborted) return;
      this.options.log(`The update to ${version} failed: ${error instanceof Error ? error.message.slice(0, 500) : 'unknown'}`);
      this.#failure = { during: 'update', message: problem(error, { code: 'INTERNAL', message: 'The download stopped before it was complete. Yokai was not changed.' }).message.slice(0, appUpdateLimits.message) };
    } finally {
      await rm(this.options.folder, { recursive: true, force: true }).catch(() => {});
      this.#received = undefined;
      this.#working = undefined;
      this.#set(step);
    }
  }

  async #fetch({ url, bytes, sha256 }: Download, file: string, signal: AbortSignal) {
    const stalled = new AbortController();
    const wait = setTimeout(() => stalled.abort(new Error('Nothing arrived')), config.stalledMs);
    const ends = AbortSignal.any([signal, stalled.signal]);
    const hash = createHash('sha256');
    let received = 0;
    let shown = 0;
    try {
      const response = await this.options.request(url, { headers: { 'user-agent': 'Yokai' }, signal: ends });
      if (!response.ok || !response.body) throw new Error(`GitHub answered ${response.status}`);
      await pipeline(Readable.fromWeb(response.body as ReadableStream), new Transform({
        transform: (part: Buffer, _encoding, done) => {
          wait.refresh();
          received += part.length;
          // More than was announced is not the file that was published.
          if (received > bytes) return done(new Error('The download is larger than was published'));
          hash.update(part);
          if (Date.now() - shown >= config.progressMs) {
            shown = Date.now();
            this.#received = received;
            this.#publish();
          }
          done(null, part);
        },
      }), createWriteStream(file, { mode: 0o600 }), { signal: ends });
    } finally {
      clearTimeout(wait);
    }
    if (received !== bytes) throw new Error(`Received ${received} of ${bytes} bytes`);
    if (hash.digest('hex') !== sha256) throw new YokaiError('INVALID_OUTPUT', 'The download is not the file that was published, so it was deleted. Yokai was not changed.');
  }

  /** Stops the download. What is already being prepared is left to finish. */
  async cancel() {
    if (this.#step !== 'downloading') return;
    this.#working?.controller.abort();
    await this.#working?.done;
  }

  async dispose() {
    clearInterval(this.#timer);
    this.#closing.abort();
    await Promise.all([this.#checking, this.#working?.done]);
  }

  #set(step: AppUpdate['step']) {
    if (step !== 'unsupported') this.#step = step;
    this.#publish();
  }

  #publish() {
    if (!this.#closing.signal.aborted) this.options.changed(this.state());
  }
}
