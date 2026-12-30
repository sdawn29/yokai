/** The pull requests each thread opened: found in what its agent ran, or by its own branch, and followed until they end. */
import { requestAddress } from '@yokai/workbench-contract';
import type { AgentSession, AgentToolCall, RequestAddress, ThreadRequest } from '@yokai/workbench-contract';
import type { Project, Request } from './provider';
import { openProject } from './repository';
import { clip, named } from './text';

const tickMs = 60_000;
/** One whose checks run is asked about at every tick. The others change when a person acts. */
const quietMs = 5 * tickMs;
/** How long after its last turn a thread's branch is looked at for a request opened by hand. */
const branchMs = 24 * 60 * tickMs;
const readMs = 30_000;
/** How long a folder is taken to point at the same remote. */
const projectMs = 5 * tickMs;

const creates = /\b(?:gh\s+pr|glab\s+mr)\s+(?:create|new)\b/;
const createTool = /create[_-]?(?:pull|merge)[_-]?request(?![_-]?(?:review|comment|note))/i;

/**
 * The requests a finished call opened. `gh` and `glab` print the address on a line of its own, so one that is only
 * mentioned is not taken for it. An MCP server answers with the request, whose own address comes first.
 */
export function openedRequests(call: Pick<AgentToolCall, 'status' | 'command' | 'name' | 'title' | 'output' | 'terminalOutput'>): RequestAddress[] {
  if (call.status !== 'completed') return [];
  const text = [call.output, call.terminalOutput].filter(Boolean).join('\n');
  if (creates.test(call.command ?? '')) {
    return text.split(/\r?\n|\\n/).flatMap((line) => requestAddress(line.trim().replace(/^["'`]+|["'`,]+$/g, '')) ?? []);
  }
  if (!createTool.test(call.name ?? call.title)) return [];
  return [...text.matchAll(/"(?:html_|web_)?url\\?"\s*:\s*\\?"(https?:[^"\\\s]+)/g)].flatMap(([, url]) => requestAddress(url!) ?? []).slice(0, 1);
}

const ours = (at: Project, { host, path }: RequestAddress) => `${host}/${path}`.toLowerCase() === `${at.host}/${at.path}`.toLowerCase();
const belongs = (at: Project, url: string) => {
  const address = requestAddress(url);
  return address !== undefined && ours(at, address);
};
const ended = ({ state }: ThreadRequest) => state === 'merged' || state === 'closed';

/** Asks no more than it has to: what failed or still runs settles the state before a merge is asked about. */
async function stateOf(at: Project, request: Request, signal: AbortSignal): Promise<ThreadRequest['state']> {
  if (request.state !== 'opened') return request.state;
  const checks = await at.provider.checks(at, request.number, signal);
  if (checks?.state === 'failed') return 'failed';
  if (checks?.state === 'running') return 'checking';
  if (request.draft) return 'draft';
  const { state } = await at.provider.merging(at, request.number, signal);
  return state === 'ready' || state === 'optional' ? 'ready' : state === 'running' ? 'checking' : 'review';
}

async function look(at: Project, number: number, signal: AbortSignal): Promise<ThreadRequest | undefined> {
  const request = await at.provider.request(at, number, signal);
  // Only one with an address can be told from another project's.
  if (!request.link) return undefined;
  const mark = at.provider.mark === '!' ? '!' : '#';
  return { url: request.link, number, mark, title: named(request.title, `${mark}${number}`, 256), source: clip(request.source, 256), target: clip(request.target, 256),
    state: await stateOf(at, request, signal) };
}

/** Runs what it is given, `count` at a time. */
function lanes(count: number) {
  const ends: Promise<unknown>[] = Array.from({ length: count }, () => Promise.resolve());
  let next = 0;
  return <T>(work: () => Promise<T>): Promise<T> => {
    const lane = next++ % count;
    const run = ends[lane]!.then(work);
    ends[lane] = run.catch(() => {});
    return run;
  };
}

export function createThreadRequests({ threads, folder, save, now = Date.now }: {
  /** The threads that run here. */
  threads(): readonly AgentSession[];
  /** A thread's repository. It outlives the thread's own checkout. */
  folder(threadId: string): Promise<string | undefined>;
  save(threadId: string, request: ThreadRequest): void;
  now?(): number;
}) {
  const closing = new AbortController();
  const limited = (signal?: AbortSignal) => AbortSignal.any([closing.signal, AbortSignal.timeout(readMs), ...(signal ? [signal] : [])]);
  const projects = new Map<string, { at: number; project: Promise<Project> }>();
  /** Opened, and not yet read. */
  const pending = new Map<string, Map<string, RequestAddress>>();
  const asked = new Map<string, number>();
  const waiting = new Set<string>();
  const seenThreads = new WeakSet<AgentSession>();
  const seenCalls = new WeakSet<object>();
  const running = new Set<string>();
  const follow = lanes(1);
  const describe = lanes(3);

  function project(root: string) {
    const known = projects.get(root);
    if (known && now() - known.at < projectMs) return known.project;
    const entry = { at: now(), project: openProject(root, limited()) };
    projects.set(root, entry);
    entry.project.catch(() => { if (projects.get(root) === entry) projects.delete(root); });
    return entry.project;
  }

  async function update(id: string) {
    const thread = threads().find((item) => item.id === id);
    const root = thread && await folder(id);
    if (!thread || !root) return;
    const at = await project(root);
    const signal = limited();
    const numbers = new Set((thread.requests ?? []).filter((request) => !ended(request) && belongs(at, request.url)).map(({ number }) => number));
    for (const [key, address] of pending.get(id) ?? []) {
      if (ours(at, address)) numbers.add(address.number);
      else pending.get(id)!.delete(key);
    }
    const branch = thread.worktree?.branch;
    if (branch) {
      const found = await at.provider.from(at, branch, signal).catch(() => []);
      for (const request of found) if (request.source === branch && !request.fork) numbers.add(request.number);
    }
    for (const number of numbers) {
      signal.throwIfAborted();
      // One that cannot be read keeps what was last known.
      const request = await look(at, number, signal).catch(() => undefined);
      if (!request) continue;
      save(id, request);
      for (const [key, address] of pending.get(id) ?? []) if (address.number === number) pending.get(id)!.delete(key);
    }
  }

  /** Once is enough for a thread that already waits. */
  function ask(id: string) {
    if (waiting.has(id) || closing.signal.aborted) return;
    waiting.add(id);
    void follow(async () => {
      waiting.delete(id);
      asked.set(id, now());
      await update(id);
    }).catch(() => {});
  }

  function add(id: string, address: RequestAddress) {
    const all = pending.get(id) ?? new Map<string, RequestAddress>();
    pending.set(id, all.set(`${address.host}/${address.path}/${address.number}`, address));
    ask(id);
  }

  function tick() {
    for (const { id, archived, requests = [], worktree, turns } of threads()) {
      if (archived || running.has(id)) continue;
      const last = turns.at(-1);
      const open = requests.filter((request) => !ended(request));
      const recent = worktree && !requests.length && last?.startedAt !== undefined && now() - last.startedAt - (last.elapsedMs ?? 0) < branchMs;
      if (!open.length && !pending.get(id)?.size && !recent) continue;
      if (now() - (asked.get(id) ?? 0) >= (open.some(({ state }) => state === 'checking') ? 0 : quietMs)) ask(id);
    }
  }
  const timer = setInterval(tick, tickMs);
  timer.unref();

  return {
    close() {
      clearInterval(timer);
      closing.abort();
    },
    tick,

    /** Called with every change. Threads and calls are immutable, so what was looked at is not looked at again. */
    seen(sessions: readonly AgentSession[]) {
      for (const session of sessions) {
        if (seenThreads.has(session)) continue;
        seenThreads.add(session);
        const { id, turns, worktree, requests } = session;
        const turn = turns.at(-1);
        if (turn?.toolCalls && !seenCalls.has(turn.toolCalls)) {
          seenCalls.add(turn.toolCalls);
          for (const call of turn.toolCalls) {
            if (seenCalls.has(call)) continue;
            seenCalls.add(call);
            for (const address of openedRequests(call)) {
              // Its own address may be written another way, and then it is only read once more.
              if (!requests?.some(({ url }) => url.includes(`${address.host}/${address.path}/`) && requestAddress(url)?.number === address.number)) add(id, address);
            }
          }
        }
        if (turn?.status === 'running') running.add(id);
        // A turn may have pushed to a request, or opened one in a way that is not known here.
        else if (running.delete(id) && (worktree || requests?.some((request) => !ended(request)))) ask(id);
      }
    },

    /** One opened with the form of the Pull requests tab. */
    async created(id: string, root: string, number: number) {
      const at = await project(root).catch(() => undefined);
      if (at) add(id, { host: at.host, path: at.path, number });
    },

    /** Something was written to a folder's host, so what is known of its requests may be old. */
    async outdated(root: string) {
      const at = await project(root).catch(() => undefined);
      if (!at) return;
      for (const { id, archived, requests } of threads()) {
        if (!archived && requests?.some((request) => !ended(request) && belongs(at, request.url))) ask(id);
      }
    },

    /** The number of a request of this folder's own project. */
    async numberOf(root: string, url: string, signal: AbortSignal) {
      const address = requestAddress(url);
      const at = address && await project(root).catch(() => undefined);
      signal.throwIfAborted();
      return at && ours(at, address) ? address.number : undefined;
    },

    /** What a link leads to. Nothing for another project's, or when the host does not say. */
    async describe(root: string | undefined, url: string, signal: AbortSignal): Promise<ThreadRequest | null> {
      const address = root ? requestAddress(url) : undefined;
      const at = address && await project(root!).catch(() => undefined);
      if (!at || !ours(at, address)) return null;
      return describe(async () => {
        signal.throwIfAborted();
        return await look(at, address.number, limited(signal)).catch(() => undefined) ?? null;
      });
    },
  };
}
export type ThreadRequests = ReturnType<typeof createThreadRequests>;
