/** The service: the backend in a process of its own. Main starts it with `Launch` as its argument and talks over the channel. */
import path from 'node:path';
import { z } from 'zod';
import { remoteHost, Pending } from '../shared/channel';
import { envelope, eventChannels, toService } from '../shared/service-messages';
import type { EventName, FromService, ToService } from '../shared/service-messages';
import { listen } from './host';
import { setLaunch } from './launch';
import type { Launch } from './launch';
import { createLog } from './log';
import { lockProfile } from './profile-lock';
import { receive } from './receive';

if (!process.send) throw new Error('The service requires a parent process');
// Set to start this process in Node mode. Agents, Git hooks and shells must not get it.
delete process.env.ELECTRON_RUN_AS_NODE;

type Backend = typeof import('./backend.js');

/** Below the 10 seconds after which main ends the service, so threads are saved first. */
const cleanupMs = 9_000;

const text = z.string();
const launchSchema = z.strictObject({
  profile: text.refine(path.isAbsolute), appFolder: text, version: text, electron: text, chrome: text, systemVersion: text,
  helper: text.refine(path.isAbsolute),
} satisfies Record<keyof Launch, z.ZodType>);

const eventNames = new Map(Object.entries(eventChannels).map(([name, channel]): [string, EventName] => [channel, name as EventName]));
const pending = new Pending();
let lock: ReturnType<typeof lockProfile>;
let log: ReturnType<typeof createLog> | undefined;
let backend: Backend | undefined;
let stopping = false;

/** With the desktop gone there is nobody to tell. The callback takes a late failure in place of an 'error' event. */
function send(message: FromService, sent = () => {}) {
  if (process.connected) process.send!(message, sent);
  else sent();
}

function exit(code: number) {
  lock?.release();
  process.exit(code);
}

function fail(reason: 'locked' | 'start') {
  // Ending already, which exits by itself.
  if (stopping) return;
  send({ kind: 'failed', reason }, () => exit(1));
}

async function start() {
  const launch = launchSchema.parse(JSON.parse(process.argv[2] ?? ''));
  setLaunch(launch);
  log = createLog(path.join(launch.profile, 'logs'));
  lock = lockProfile(launch.profile);
  if (!lock) return fail('locked');
  const loaded = await import('./backend.js');
  if (stopping) return;
  const state = await loaded.start();
  backend = loaded;
  if (stopping) return;
  listen({
    event(channel, payload) {
      const name = eventNames.get(channel);
      if (name) send({ kind: 'event', name, payload });
    },
    desktop: (next) => send({ kind: 'state', state: next }),
  });
  send({ kind: 'ready', state });
}

/** Saves and exits, once, whatever asked for it and however far startup got. */
function stop() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => {
    try { backend?.save(); } finally { exit(0); }
  }, cleanupMs);
  // Before the questions fail: the backend must know it is closing, or it would take that for a no.
  const stopped = backend ? backend.stop() : started.then(() => backend?.stop());
  pending.failAll({ code: 'CANCELLED', message: 'Yokai is closing.' });
  void stopped.finally(() => exit(0));
}

function act({ handlers, attach, detach, cancelOperations }: Backend, message: Exclude<ToService, { kind: 'host-result' | 'shutdown' }>) {
  switch (message.kind) {
    case 'call': {
      const { id, action, args } = message;
      void receive(handlers, action, args).then((result) => send({ kind: 'result', id, result }))
        // A value that cannot be sent.
        .catch(() => send({ kind: 'result', id, result: { ok: false, error: { code: 'INTERNAL', message: 'Workbench operation failed' } } }));
      return;
    }
    case 'attach': return attach(remoteHost(send, pending));
    case 'detach': return detach();
    case 'cancel-all': void cancelOperations();
  }
}

/** Answers what names its request, so that nothing waits for it. The rest is ignored. */
function refuse(raw: unknown) {
  const { data } = envelope.safeParse(raw);
  if (data?.kind === 'call') {
    send({ kind: 'result', id: data.id, result: { ok: false, error: { code: 'INVALID_REQUEST', message: 'Invalid workbench request' } } });
  } else if (data?.kind === 'host-result') {
    pending.settle(data.id, { ok: false, error: { code: 'PROTOCOL', message: 'The desktop gave an unexpected answer' } });
  }
}

process.on('message', (raw) => {
  const { data: message } = toService.safeParse(raw);
  if (!message) refuse(raw);
  else if (message.kind === 'host-result') pending.settle(message.id, message.result);
  else if (message.kind === 'shutdown') stop();
  else void started.then(() => { if (backend) act(backend, message); });
});
process.on('disconnect', stop);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
// Reported, as in Electron main, where plain Node would end the service.
process.on('unhandledRejection', (error) => console.error('Unhandled rejection', error));

const started = start().catch((error: unknown) => {
  // Never its message or stack, which can hold paths and other private data.
  const { name, code } = error instanceof Error ? error as NodeJS.ErrnoException : {};
  log?.(`Yokai could not start (${[name ?? 'unknown error', code].filter(Boolean).join(' ')}).`);
  console.error('Yokai could not start', error);
  fail('start');
});
