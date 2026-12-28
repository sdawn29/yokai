/** What the backend asks of the desktop it runs for, and what it tells it. Nothing here may import Electron. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { YokaiError } from '@yokai/workbench-contract';
import type { Confirmation, Preferences } from '@yokai/workbench-contract';
import type { BrowseRequest, BrowseResult } from '../shared/browse';

export interface Host {
  confirm(question: Confirmation): Promise<boolean>;
  chooseFolders(options: { title: string; buttonLabel?: string; multiple?: boolean; create?: boolean }): Promise<string[] | undefined>;
  chooseFile(options: { title: string; buttonLabel: string; defaultPath?: string }): Promise<string | undefined>;
  copyText(text: string): Promise<void>;
  openLink(url: string): Promise<void>;
  openFolder(folder: string): Promise<boolean>;
  showInFolder(file: string): Promise<void>;
  trash(file: string): Promise<void>;
  /** False when the system has no notifications. */
  notify(notice: { title: string; body: string; silent: boolean; onlyUnfocused: boolean }): Promise<boolean>;
  appIcon(app: string): Promise<string | undefined>;
  /** Uses the pages in a thread's side pane, for its agent. */
  browse(request: BrowseRequest): Promise<BrowseResult>;
}

export interface DesktopState { preferences: Preferences; running: number; needingAnswer: number; remoteAccess: boolean }

/** What the backend says without waiting for an answer. */
export interface Listener {
  event(channel: string, payload: unknown): void;
  desktop(state: DesktopState): void;
}

let listener: Listener | undefined;
export function listen(next: Listener) { listener = next; }
const subscribers = new Set<Listener['event']>();
/** Events also go to whoever else watches, such as paired devices. */
export function subscribe(event: Listener['event']) {
  subscribers.add(event);
  return () => { subscribers.delete(event); };
}
export const publish: Listener = {
  event: (channel, payload) => {
    listener?.event(channel, payload);
    for (const subscriber of subscribers) subscriber(channel, payload);
  },
  desktop: (state) => listener?.desktop(state),
};

/** For the window only, such as what a paired Mac sends, which goes no further. */
export const publishToWindow: Listener['event'] = (channel, payload) => listener?.event(channel, payload);

let attached: { host: Host; signal: AbortSignal } | undefined;

/** Uses this host until the returned function is called. Questions still open then are answered no. */
export function attachHost(host: Host) {
  const controller = new AbortController();
  const { signal } = controller;
  const unlessDetached = <T>(ask: () => Promise<T>, no: T) => new Promise<T>((resolve, reject) => {
    if (signal.aborted) return resolve(no);
    const detached = () => resolve(no);
    signal.addEventListener('abort', detached, { once: true });
    void ask().then(resolve, reject).finally(() => signal.removeEventListener('abort', detached));
  });
  const current = {
    signal,
    host: {
      ...host,
      confirm: (question) => unlessDetached(() => host.confirm(question), false),
      chooseFolders: (options) => unlessDetached(() => host.chooseFolders(options), undefined),
      chooseFile: (options) => unlessDetached(() => host.chooseFile(options), undefined),
    } satisfies Host as Host,
  };
  attached = current;
  return () => {
    controller.abort();
    if (attached === current) attached = undefined;
  };
}

/** A request from a paired device has a host of its own, which everything it starts keeps. */
const requester = new AsyncLocalStorage<{ host: Host; signal: AbortSignal }>();
export const runWithHost = <T>(current: { host: Host; signal: AbortSignal }, run: () => T) => requester.run(current, run);

/** Whether a paired device is the one asking. */
export const fromDevice = () => Boolean(requester.getStore());

/** The Mac's own window, whoever is asking. */
export const desktopHost = () => attached?.host;

/** The host and a signal that aborts when it goes. */
export function requireHost() {
  const asking = requester.getStore();
  if (asking) return asking;
  if (!attached) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  return attached;
}

/** Hosts with a dialog up. */
const busyHosts = new WeakSet<Host>();

/** Runs one dialog at a time. `busy` says why another one has to wait. */
export async function withDialog<T>(invoke: (host: Host, signal: AbortSignal) => Promise<T>, busy = 'Another dialog is open.') {
  const { host, signal } = requireHost();
  if (busyHosts.has(host)) throw new YokaiError('BUSY', busy);
  busyHosts.add(host);
  try {
    return await invoke(host, signal);
  } finally {
    busyHosts.delete(host);
  }
}
