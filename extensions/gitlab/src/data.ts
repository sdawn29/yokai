/** Each thing the screens show, read from GitLab, cut to what is shown and kept. */
import { createCache } from './cache';
import type { Known, Load } from './cache';
import { ahead, get, GitLabProblem, openProject } from './gitlab';
import type { Project } from './gitlab';
import { clip, named, record, records, string } from './text';
import type { Record_ } from './text';

export type Request = {
  iid: number; title: string; author: string; state: 'opened' | 'merged' | 'closed'; sha: string; source: string; target: string;
  created: string; updated: string; comments: number; description: string; cut: boolean; conflicts: boolean; draft: boolean;
  /** How many files change. Only a request read by itself says. */
  files?: string;
  link?: string; labels: string[]; reviewers: string[]; fork: boolean;
};
export type List = {
  requests: Request[]; pipelines: Record<string, string>; me: string; main: string;
  /** There may be more than were read. */
  more: boolean;
  current?: Request;
  ahead?: number;
};
export type File = { path: string; diff: string; added: number; removed: number; large: boolean };
export type Diffs = { files: File[]; more: boolean };
export type Thread = {
  /** Left out when it cannot be resolved. */
  resolved?: boolean;
  file?: string; line?: number; old?: boolean; head?: string;
  notes: { author: string; created: string; text: string; cut: boolean }[];
};
export type Comments = { threads: Thread[]; more: boolean };
export type Approvals = { left: number; by: string[]; mine: boolean };
export type Pipeline = { status: string; failed: string[]; link?: string };

const number = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
const username = (value: unknown) => string(value && typeof value === 'object' ? (value as Record_).username : '') || 'unknown';
const list = (value: unknown) => Array.isArray(value) ? value as unknown[] : [];

function webLink(value: unknown) {
  const url = URL.parse(string(value));
  return url?.protocol === 'https:' && !url.username && !url.password && url.href.length <= 2048 ? url.href : undefined;
}

function request(value: unknown): Request {
  const item = record(value);
  const iid = number(item.iid);
  const description = string(item.description).trim();
  const link = webLink(item.web_url);
  const files = string(item.changes_count).slice(0, 8);
  const shown = clip(description, 4096);
  return {
    iid, title: named(item.title, `!${iid}`, 256), author: named(username(item.author), 'unknown'),
    state: item.state === 'merged' || item.state === 'closed' ? item.state : 'opened', sha: string(item.sha),
    source: string(item.source_branch), target: string(item.target_branch), created: string(item.created_at), updated: string(item.updated_at),
    comments: number(item.user_notes_count), description: shown, cut: shown !== description,
    conflicts: item.has_conflicts === true, draft: item.draft === true, ...(files && { files }), ...(link && { link }),
    labels: list(item.labels).slice(0, 20).map((label) => string(label)).filter(Boolean),
    reviewers: list(item.reviewers).slice(0, 20).map(username), fork: item.source_project_id !== item.target_project_id,
  };
}

function file(item: Record_, index: number): File {
  const diff = string(item.diff);
  const large = item.too_large === true || item.collapsed === true || Buffer.byteLength(JSON.stringify(diff)) > 61_440;
  const lines = diff.split('\n');
  return { path: named(item.new_path, `File ${index + 1}`, 256), diff: large ? '' : diff, large,
    added: lines.filter((line) => line.startsWith('+')).length, removed: lines.filter((line) => line.startsWith('-')).length };
}

function thread(discussion: Record_): Thread | undefined {
  const notes = records(discussion.notes).filter((item) => item.system !== true);
  const first = notes[0];
  if (!first) return undefined;
  const position = first.position && typeof first.position === 'object' ? first.position as Record_ : undefined;
  const now = number(position?.new_line);
  const before = number(position?.old_line);
  const path = string(position?.new_path) || string(position?.old_path);
  const asked = notes.filter((item) => item.resolvable === true);
  return {
    ...(asked.length && { resolved: asked.every((item) => item.resolved === true) }),
    ...(path && { file: clip(path, 1024), ...((now || before) && { line: now || before }), ...(!now && before && { old: true }) }),
    ...(position && { head: string(position.head_sha) }),
    notes: notes.map((item) => {
      const body = string(item.body);
      const text = clip(body, 2000);
      return { author: named(username(item.author), 'unknown'), created: string(item.created_at), text, cut: text !== body };
    }),
  };
}

/** One kept thing: `peek` never waits, `read` waits for the first, `renew` reads it again. */
export type Part<T> = { peek(): Known<T>; read(signal: AbortSignal): Promise<Known<T> & { value: T }>; renew(): Promise<void> };

export function createData(changed: () => void) {
  const cache = createCache(changed);
  const part = <T>(key: string, load: Load<T>, forever = false): Part<T> => ({
    peek: () => cache.peek(key, load, forever),
    read: (signal) => cache.read(key, load, signal, forever),
    renew: () => cache.renew(key, load, forever),
  });

  const project = (folder: string) => part<Project>(`${folder}\nproject`, (signal) => openProject(folder, signal));

  /** A project's requests. The project is part of each key, so another remote starts empty. */
  function of(folder: string, at: Project) {
    const own = `${folder}\n${at.host}/${at.path}\n`;
    const optional = (endpoint: string, signal: AbortSignal) => get(at, endpoint, signal).then(records).catch(() => []);
    const me = part(`${own}me`, async (signal) => username(record(await get(at, '/user', signal))), true);
    const all = part<List>(`${own}list ${at.branch ?? ''}`, async (signal) => {
      const page = (index: number) => get(at, `merge_requests?state=opened&per_page=100&page=${index}`, signal).then(records);
      const [first, runs, user, main] = await Promise.all([page(1), optional('pipelines?per_page=100', signal), me.read(signal),
        get(at, '', signal).then((value) => string(record(value).default_branch)).catch(() => '')]);
      const second = first.length === 100 ? await page(2) : [];
      const requests = [...first, ...second].map(request);
      const more = second.length === 100;
      const onBranch = (items: Request[]) => items.find((item) => item.source === at.branch && !item.fork);
      // Past the newest 200, this branch's request is asked for by name.
      const current = at.branch ? onBranch(requests) ?? (more
        ? onBranch((await optional(`merge_requests?state=opened&source_branch=${encodeURIComponent(at.branch)}&per_page=100`, signal)).map(request)) : undefined) : undefined;
      const beyond = at.branch && !current && main && main !== at.branch ? await ahead(folder, at.branch, main, signal) : undefined;
      const pipelines: Record<string, string> = {};
      for (const run of runs) pipelines[string(run.sha)] ??= string(run.status);
      return { requests, pipelines, me: user.value, main, more, ...(current && { current }), ...(beyond !== undefined && { ahead: beyond }) };
    });
    return {
      me, list: all,
      request(iid: number) {
        const one = part(`${own}request ${iid}`, async (signal) => request(await get(at, `merge_requests/${iid}`, signal)));
        return { ...one,
          /** Starts from what the list said, so the page is there at once. */
          seed() {
            const known = all.peek();
            const found = [...known.value?.requests ?? [], ...known.value?.current ? [known.value.current] : []].find((item) => item.iid === iid);
            if (found) cache.seed(`${own}request ${iid}`, found, known.at);
          },
        };
      },
      approvals: (iid: number) => part<Approvals>(`${own}approvals ${iid}`, async (signal) => {
        const answer = record(await get(at, `merge_requests/${iid}/approvals`, signal));
        return { left: number(answer.approvals_left), mine: answer.user_has_approved === true,
          by: list(answer.approved_by).slice(0, 20).map((item) => username((item as Record_ | null)?.user)) };
      }),
      /** Null when there is none. */
      pipeline: (iid: number) => part<Pipeline | null>(`${own}pipeline ${iid}`, async (signal) => {
        const [run] = records(await get(at, `merge_requests/${iid}/pipelines`, signal));
        if (!run) return null;
        const failed = run.status === 'failed'
          ? (await optional(`pipelines/${number(run.id)}/jobs?per_page=100`, signal)).filter((job) => job.status === 'failed').map((job) => named(job.name, 'job')) : [];
        const link = webLink(run.web_url);
        return { status: string(run.status), failed, ...(link && { link }) };
      }),
      // Kept for the commit, which never changes. ponytail: GitLab does not say which commit it answered for,
      // so a push in the moment between two reads can mislabel one; its versions API would tell.
      diffs: (iid: number, sha: string) => part<Diffs>(`${own}diffs ${iid} ${sha}`, async (signal) => {
        const files = records(await get(at, `merge_requests/${iid}/diffs?per_page=100`, signal));
        return { files: files.slice(0, 100).map(file), more: files.length >= 100 };
      }, true),
      comments: (iid: number) => part<Comments>(`${own}comments ${iid}`, async (signal) => {
        const discussions: Record_[] = [];
        let more = true;
        // Oldest first, so all of them are read. ponytail: ten pages; past that the screen says newer ones are missing.
        for (let index = 1; more && index <= 10; index++) {
          const page = records(await get(at, `merge_requests/${iid}/discussions?per_page=100&page=${index}`, signal));
          discussions.push(...page);
          more = page.length === 100;
        }
        return { threads: discussions.flatMap((item) => thread(item) ?? []), more };
      }),
    };
  }

  return {
    async open(folder: string | undefined, signal: AbortSignal) {
      if (!folder) throw new GitLabProblem('no-project');
      const known = await project(folder).read(signal);
      return { ...known, data: of(folder, known.value) };
    },
    expire: (folder: string) => cache.expire(`${folder}\n`),
  };
}
export type Data = ReturnType<typeof createData>;
export type ProjectData = Awaited<ReturnType<Data['open']>>['data'];
