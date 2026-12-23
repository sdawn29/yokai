/** What the backend asks of the desktop it runs for, and what it tells it. Nothing here may import Electron. */
import { YokaiError } from '@yokai/workbench-contract';
import type { Confirmation, Preferences } from '@yokai/workbench-contract';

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
}

export interface DesktopState { preferences: Preferences; running: number; needingAnswer: number }

/** What the backend says without waiting for an answer. */
export interface Listener {
  event(channel: string, payload: unknown): void;
  desktop(state: DesktopState): void;
}

let listener: Listener | undefined;
export function listen(next: Listener) { listener = next; }
export const publish: Listener = {
  event: (channel, payload) => listener?.event(channel, payload),
  desktop: (state) => listener?.desktop(state),
};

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

/** The host and a signal that aborts when it goes. */
export function requireHost() {
  if (!attached) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  return attached;
}

let dialogOpen = false;

/** Runs one dialog at a time. `busy` says why another one has to wait. */
export async function withDialog<T>(invoke: (host: Host, signal: AbortSignal) => Promise<T>, busy = 'Another dialog is open.') {
  const { host, signal } = requireHost();
  if (dialogOpen) throw new YokaiError('BUSY', busy);
  dialogOpen = true;
  try {
    return await invoke(host, signal);
  } finally {
    dialogOpen = false;
  }
}
