/** Runs the service, and starts it again after a crash. */
import { fork } from 'node:child_process';
import path from 'node:path';
import type { Actions, Result } from '@yokai/workbench-contract';
import type { DesktopState, Host } from '../service/host';
import type { Launch } from '../service/launch';
import { answerHost, Pending } from '../shared/channel';
import { envelope, fromService } from '../shared/service-messages';
import type { EventName, FromService, ToService } from '../shared/service-messages';

/** A second crash within this time of the last is not followed by a restart. */
const crashWindowMs = 60_000;
/** Covers the 10 seconds the service may wait for the profile, and stays within `crashWindowMs`: a replacement that hangs too is the second crash. */
const startMs = 30_000;
/** The service ends by itself within 9 seconds. */
const stopMs = 10_000;

const gone = { code: 'INTERNAL', message: 'Yokai’s service stopped.' } as const;

/** How a service ended. Neither is set if it never ran. */
export interface Exit { code: number | null; signal: NodeJS.Signals | null }

export interface ServiceProcess {
  /** The state of the first start. It never settles if that start fails, which `failed` or `ended` reports. */
  ready: Promise<DesktopState>;
  /** Waits for a service that is still starting. */
  call(action: keyof Actions, args: unknown): Promise<Result<unknown>>;
  attach(host: Host): void;
  detach(): void;
  cancelAll(): void;
  /** Asks the service to save and exit, and waits. It ends the service after 10 seconds. */
  stop(): Promise<void>;
}

export function startService(launch: Launch, on: {
  event(name: EventName, payload: unknown): void;
  /** Also called with the first state, before `ready` settles. */
  state(state: DesktopState): void;
  /** A crashed service was replaced. The new one is starting and has no host. */
  restarted(exit: Exit): void;
  /** The service exited cleanly without being asked: something else told it to stop. */
  ended(): void;
  failed(reason: 'locked' | 'start' | 'crashed', exit: Exit): void;
}): ServiceProcess {
  let becameReady: (state: DesktopState) => void;
  const ready = new Promise<DesktopState>((resolve) => { becameReady = resolve; });
  let wasReady = false;
  let crashedAt = -Infinity;
  let stopping: Promise<void> | undefined;
  let host: Host | undefined;
  let current = connect();

  function connect() {
    const pending = new Pending();
    const lost = () => pending.failAll(gone);
    const child = fork(path.join(__dirname, '../service/entry.js'), [JSON.stringify(launch)], {
      // Yokai itself. Electron would start its helper, and macOS asks before that reads tokens Yokai saved in the Keychain.
      execPath: process.execPath,
      // Electron's binary runs as Node only when told to. entry.ts removes the variable again.
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      execArgv: [],
      serialization: 'advanced',
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    const starting = setTimeout(() => { child.kill('SIGKILL'); }, startMs);
    let reason: 'locked' | 'start' = 'start';
    // The callback takes a late failure in place of an 'error' event.
    const send = (message: ToService) => { child.send(message as object, (error) => { if (error) lost(); }); };

    function act(message: FromService) {
      switch (message.kind) {
        case 'ready':
          clearTimeout(starting);
          wasReady = true;
          on.state(message.state);
          return becameReady(message.state);
        case 'failed':
          clearTimeout(starting);
          reason = message.reason;
          return;
        case 'result': return pending.settle(message.id, message.result);
        case 'event': return on.event(message.name, message.payload);
        case 'state': return on.state(message.state);
        case 'host': {
          const { id } = message;
          const refused: Result<unknown> = { ok: false, error: { code: 'FORBIDDEN', message: 'Workbench is unavailable.' } };
          void (host ? answerHost(host, message) : Promise.resolve(refused)).then((result) => send({ kind: 'host-result', id, result }));
        }
      }
    }
    child.on('message', (raw) => {
      const { data: message } = fromService.safeParse(raw);
      if (message) return act(message);
      // Answers what names its request, so that nothing waits for it. The rest is ignored.
      const { data } = envelope.safeParse(raw);
      const error = { code: 'PROTOCOL', message: 'Yokai’s service gave an unexpected answer' } as const;
      if (data?.kind === 'result') pending.settle(data.id, { ok: false, error });
      else if (data?.kind === 'host') send({ kind: 'host-result', id: data.id, result: { ok: false, error } });
    });
    child.on('disconnect', lost);
    const exited = new Promise<Exit>((resolve) => {
      // Follows the channel's last message, which can arrive after 'exit'.
      child.once('close', (code, signal) => resolve({ code, signal }));
      // Without a process id it never started, and nothing follows.
      child.on('error', () => { if (child.pid === undefined) resolve({ code: null, signal: null }); });
    });
    void exited.then((exit) => {
      clearTimeout(starting);
      lost();
      if (!stopping) recover(exit, reason);
    });
    return { child, pending, send, exited, starting };
  }

  function recover(exit: Exit, reason: 'locked' | 'start') {
    host = undefined;
    if (exit.code === 0) return on.ended();
    if (!wasReady) return on.failed(reason, exit);
    const again = Date.now() - crashedAt < crashWindowMs;
    crashedAt = Date.now();
    if (again) return on.failed('crashed', exit);
    current = connect();
    on.restarted(exit);
  }

  return {
    ready,
    // The service holds what arrives before it is ready, and all of it fails if it ends first.
    call: (action, args) => current.pending.add((id) => current.send({ kind: 'call', id, action, args })),
    attach(next) {
      host = next;
      current.send({ kind: 'attach' });
    },
    // The host stays, so that work already begun can finish. It answers no question once its window is gone.
    detach: () => current.send({ kind: 'detach' }),
    cancelAll: () => current.send({ kind: 'cancel-all' }),
    stop() {
      if (stopping) return stopping;
      const { child, exited, send, starting } = current;
      clearTimeout(starting);
      const limit = setTimeout(() => { child.kill('SIGKILL'); }, stopMs);
      stopping = exited.then(() => clearTimeout(limit));
      send({ kind: 'shutdown' });
      return stopping;
    },
  };
}
