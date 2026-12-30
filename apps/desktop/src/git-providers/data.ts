/** Each thing the screens show, read through the project's provider and kept. */
import { createCache } from './cache';
import type { Known, Load } from './cache';
import { ProviderProblem } from './provider';
import type { Approvals, Check, Checks, Comments, Diffs, Merging, Project, Request } from './provider';
import { ahead, openProject } from './repository';

export type List = {
  requests: Request[]; checks: Record<string, Check>; me: string; main: string;
  /** There may be more than were read. */
  more: boolean;
  /** The request of the branch that is checked out. */
  current?: Request;
  ahead?: number;
};

/** One kept thing: `peek` never waits, `read` waits for the first, `renew` reads it again. */
export type Part<T> = { peek(): Known<T>; read(signal: AbortSignal): Promise<Known<T> & { value: T }>; renew(): Promise<void> };

export function createData(changed: () => void, closing: AbortSignal) {
  const cache = createCache(changed, { closing });
  const part = <T>(key: string, load: Load<T>, forever = false): Part<T> => ({
    peek: () => cache.peek(key, load, forever),
    read: (signal) => cache.read(key, load, signal, forever),
    renew: () => cache.renew(key, load, forever),
  });

  const project = (folder: string) => part<Project>(`${folder}\nproject`, (signal) => openProject(folder, signal));

  /** A project's requests. The project is part of each key, so another remote starts empty. */
  function of(folder: string, at: Project) {
    const own = `${folder}\n${at.host}/${at.path}\n`;
    const { provider } = at;
    const me = part(`${own}me`, (signal) => provider.me(at, signal), true);
    const all = part<List>(`${own}list ${at.branch ?? ''}`, async (signal) => {
      const [{ requests, checks, main, more }, user] = await Promise.all([provider.list(at, signal), me.read(signal)]);
      const { branch } = at;
      const onBranch = (items: Request[]) => items.find((item) => item.source === branch && !item.fork);
      // Past the newest 200, this branch's request is asked for by name.
      const current = branch ? onBranch(requests) ?? (more ? onBranch(await provider.from(at, branch, signal).catch(() => [])) : undefined) : undefined;
      const beyond = branch && !current && main && main !== branch ? await ahead(folder, branch, main, signal) : undefined;
      return { requests, checks, me: user.value, main, more, ...(current && { current }), ...(beyond !== undefined && { ahead: beyond }) };
    });
    return {
      me, list: all,
      request(id: number) {
        const one = part(`${own}request ${id}`, (signal) => provider.request(at, id, signal));
        return { ...one,
          /** Starts from what the list said, so the page is there at once. */
          seed() {
            const known = all.peek();
            const found = [...known.value?.requests ?? [], ...known.value?.current ? [known.value.current] : []].find((item) => item.number === id);
            if (found) cache.seed(`${own}request ${id}`, found, known.at);
          },
        };
      },
      approvals: (id: number) => part<Approvals>(`${own}approvals ${id}`, (signal) => provider.approvals(at, id, signal)),
      merging: (id: number) => part<Merging>(`${own}merging ${id}`, (signal) => provider.merging(at, id, signal)),
      /** Null when none ran. */
      checks: (id: number) => part<Checks | null>(`${own}checks ${id}`, (signal) => provider.checks(at, id, signal)),
      // Kept for the commit, which never changes. ponytail: the host does not say which commit it answered for,
      // so a push in the moment between two reads can mislabel one.
      diffs: (id: number, sha: string) => part<Diffs>(`${own}diffs ${id} ${sha}`, (signal) => provider.files(at, id, signal), true),
      comments: (id: number) => part<Comments>(`${own}comments ${id}`, (signal) => provider.comments(at, id, signal)),
    };
  }

  return {
    async open(folder: string | undefined, signal: AbortSignal) {
      if (!folder) throw new ProviderProblem('no-project');
      const known = await project(folder).read(signal);
      return { ...known, data: of(folder, known.value) };
    },
    expire: (folder: string) => cache.expire(`${folder}\n`),
  };
}
export type Data = ReturnType<typeof createData>;
export type ProjectData = Awaited<ReturnType<Data['open']>>['data'];
