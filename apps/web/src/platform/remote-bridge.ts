/** The desktop bridge for a paired device: operations are sent to the Mac over HTTPS, and its events come back as a stream. */
import { create } from 'zustand';
import type { DesktopApi } from '@yokai/workbench-contract';
import { inTerminalOrder } from './terminal-order';
import { agentChanged, devServerChanged, pullRequestsChanged, terminalOutput } from '@yokai/workbench-contract/channels';

export type RemoteAsk = { id: string } & (
  | { method: 'confirm' | 'chooseFolders' | 'chooseFile'; args: unknown }
  | { method: 'copyText' | 'openLink'; args: string }
);

/** What the Mac is asking this device, and whether it can be reached. */
export const useRemote = create<{ asks: RemoteAsk[]; connected: boolean; reconnects: number }>(() => ({ asks: [], connected: true, reconnects: 0 }));

const client = crypto.randomUUID();
const listeners = new Map<string, Set<(payload: never) => void>>();
const retryMs = 2000;
const unreachable = { ok: false, error: { code: 'INTERNAL', message: 'Your Mac did not answer.' } };

const leave = () => location.replace('/pair');

let open = () => {};
let opened = new Promise<void>((resolve) => { open = resolve; });

function connect() {
  const stream = new EventSource(`/events?client=${client}`);
  let lost = false;
  stream.onopen = () => {
    useRemote.setState(({ reconnects }) => ({ connected: true, reconnects: reconnects + (lost ? 1 : 0) }));
    lost = false;
    open();
  };
  stream.onmessage = ({ data }) => {
    const message = JSON.parse(data as string) as { kind: 'event'; channel: string; payload: never } | ({ kind: 'ask' } & RemoteAsk);
    if (message.kind === 'ask') useRemote.setState(({ asks }) => ({ asks: [...asks, message] }));
    else for (const listener of listeners.get(message.channel) ?? []) listener(message.payload);
  };
  stream.onerror = () => {
    if (!lost) opened = new Promise((resolve) => { open = resolve; });
    lost = true;
    // Whatever was asked has already been answered no.
    useRemote.setState({ connected: false, asks: [] });
    // The browser retries a dropped stream itself, but gives up on a refused one.
    if (stream.readyState !== EventSource.CLOSED) return;
    void fetch('/me').then(async (answer) => {
      if (answer.status === 401 || answer.ok && (await answer.json() as { state: string }).state !== 'paired') leave();
      else setTimeout(connect, retryMs);
    }, () => setTimeout(connect, retryMs));
  };
}

async function post(route: '/rpc' | '/answer', body: object): Promise<unknown> {
  for (let attempt = 0; attempt < 5; attempt++) {
    await opened;
    const answer = await fetch(`${route}?client=${client}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .catch(() => undefined);
    if (answer?.status === 401) leave();
    // The Mac has not seen the new stream yet. Nothing ran, so asking again is safe.
    if (answer?.status === 409) { await new Promise((resolve) => setTimeout(resolve, retryMs)); continue; }
    return answer?.ok ? answer.json() : unreachable;
  }
  return unreachable;
}

export function answerAsk(id: string, value?: unknown) {
  useRemote.setState(({ asks }) => ({ asks: asks.filter((ask) => ask.id !== id) }));
  void post('/answer', { id, value });
}

export async function listFolder(path: string | undefined, files: boolean) {
  const answer = await fetch(`/folders?${new URLSearchParams({ client, ...(path && { path }), ...(files && { files: '1' }) })}`);
  const reply = await answer.json() as { ok: true; value: { path: string; parent: string; entries: { name: string; folder: boolean }[] } } | { ok: false; error: { message: string } };
  if (!reply.ok) throw new Error(reply.error.message);
  return reply.value;
}

export function createRemoteBridge(): DesktopApi {
  connect();
  const on = (channel: string) => (listener: (payload: never) => void) => {
    const set = listeners.get(channel) ?? new Set();
    listeners.set(channel, set.add(listener));
    return () => { set.delete(listener); };
  };
  const done = async () => ({ ok: true, value: null });
  // Done here, inside the tap, which is the only time a phone browser allows either.
  const here: Record<string, unknown> = {
    nativeTrafficLights: false,
    onFullscreenChanged: () => () => {},
    onAgentChanged: on(agentChanged),
    onTerminalOutput: on(terminalOutput),
    onPullRequestsChanged: on(pullRequestsChanged),
    onDevServerChanged: on(devServerChanged),
    copyReplyCode: ({ code }: { code: string }) => navigator.clipboard.writeText(code).then(done, () => unreachable),
    openReplyLink: ({ url }: { url: string }) => { window.open(url, '_blank', 'noopener,noreferrer'); return done(); },
  };
  const send = inTerminalOrder((action, args) => post('/rpc', { action, args }));
  return new Proxy(here, {
    get: (known, action: string) => known[action] ?? ((args: unknown) => send(action, args)),
  }) as unknown as DesktopApi;
}
