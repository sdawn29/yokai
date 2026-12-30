/** GitLab, through the person's signed in `glab`. */
import type { ViewState } from '@yokai/workbench-contract';
import type { Check, Comments, File, GitProvider, Merging, Project, Request, Thread } from './provider';
import { ask, created, parse, readProblem, writeProblem } from './tool';
import { clip, fits, list, named, number, optional, record, records, string, webLink } from './text';
import type { Record_ } from './text';

const user = (value: unknown) => string(optional(value).username) || 'unknown';

/** `glab api` refuses a port in `--hostname`, though it takes one in `GITLAB_HOST`. */
function api({ host }: Project, args: string[], signal: AbortSignal) {
  const ported = host.includes(':');
  return ask('glab', ['api', ...args, ...(ported ? [] : ['--hostname', host])], signal, ported ? { GITLAB_HOST: host } : undefined);
}

/** `endpoint` is under the project, the project itself when empty, or under the API when it starts with `/`. */
async function get(at: Project, endpoint: string, signal: AbortSignal) {
  const answer = await api(at, [endpoint.startsWith('/') ? endpoint.slice(1) : ['projects', encodeURIComponent(at.path), endpoint].filter(Boolean).join('/')], signal);
  if (!answer.ok) throw readProblem(answer, gitlab, at.host);
  return parse(answer.out, gitlab, at.host);
}

/** One write under the project, never tried again. Values are sent as the text they are. */
async function send(at: Project, endpoint: string, fields: Record<string, string>, signal: AbortSignal, method: 'POST' | 'PUT' = 'POST') {
  const answer = await api(at, [`projects/${encodeURIComponent(at.path)}/${endpoint}`, '--method', method,
    ...Object.entries(fields).flatMap(([name, value]) => ['-f', `${name}=${value}`])], signal);
  if (!answer.ok) throw writeProblem(answer, gitlab, at.host);
  return answer.out;
}

function request(value: unknown): Request {
  const item = record(value);
  const iid = number(item.iid);
  const description = string(item.description).trim();
  const link = webLink(item.web_url);
  const files = string(item.changes_count).slice(0, 8);
  const shown = clip(description, 4096);
  const mergedAt = string(item.merged_at);
  return {
    number: iid, title: named(item.title, `!${iid}`, 256), author: named(user(item.author), 'unknown'),
    state: item.state === 'merged' || item.state === 'closed' ? item.state : 'opened', sha: string(item.sha),
    source: string(item.source_branch), target: string(item.target_branch), created: string(item.created_at), updated: string(item.updated_at),
    comments: number(item.user_notes_count), description: shown, cut: shown !== description,
    conflicts: item.has_conflicts === true, draft: item.draft === true, ...(files && { files }), ...(link && { link }),
    ...(mergedAt && { merged: { at: mergedAt, by: named(user(item.merge_user ?? item.merged_by), 'unknown'),
      commit: (string(item.merge_commit_sha) || string(item.squash_commit_sha) || string(item.sha)).slice(0, 8) } }),
    labels: list(item.labels).slice(0, 20).map(string).filter(Boolean),
    reviewers: list(item.reviewers).slice(0, 20).map(user), fork: item.source_project_id !== item.target_project_id,
  };
}

const states: Record<string, ViewState> = {
  success: 'on', failed: 'failed', running: 'running', pending: 'running', preparing: 'running', created: 'running',
  waiting_for_resource: 'running', manual: 'attention', scheduled: 'attention', canceled: 'off', canceling: 'off', skipped: 'off',
};
const words: Record<string, string> = { success: 'passed', waiting_for_resource: 'waiting', canceling: 'canceled' };
const pipeline = (status: string): Check | undefined =>
  Object.hasOwn(states, status) ? { text: `Pipeline ${words[status] ?? status}`, state: states[status]! } : undefined;

function file(item: Record_, index: number): File {
  const diff = string(item.diff);
  const large = item.too_large === true || item.collapsed === true || !fits(diff);
  const lines = diff.split('\n');
  return { path: named(item.new_path, `File ${index + 1}`, 1024), diff: large ? '' : diff, large, deleted: item.deleted_file === true,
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
      return { author: named(user(item.author), 'unknown'), created: string(item.created_at), text, cut: text !== body };
    }),
  };
}

const none = () => [];

/** GitLab's `detailed_merge_status`. Any other word names something that still stands in the way. */
const mergeStates: Record<string, Merging['state']> = { mergeable: 'ready', can_be_merged: 'ready', ci_still_running: 'running',
  checking: 'unknown', unchecked: 'unknown', preparing: 'unknown', approvals_syncing: 'unknown' };

export const gitlab: GitProvider = {
  id: 'gitlab', name: 'GitLab', tool: 'glab', noun: 'merge request', mark: '!', revokes: true,
  methods: { squash: 'Squash', merge: 'Keep commits', rebase: 'Keep commits' },
  gone: 'GitLab no longer keeps this change. It is removed 14 days after a request is closed or merged.',
  headRef: (iid) => `refs/merge-requests/${iid}/head`,

  async ready({ host }, signal) {
    const answer = await ask('glab', ['auth', 'status', '--hostname', host], signal);
    // It ends with an error of its own when there is no sign-in.
    if (!answer.ok) throw readProblem({ ...answer, ...(answer.status !== undefined && { http: 401 }) }, gitlab, host);
  },
  me: async (at, signal) => user(await get(at, '/user', signal)),
  main: async (at, signal) => string(record(await get(at, '', signal)).default_branch),

  async list(at, signal) {
    const page = (index: number) => get(at, `merge_requests?state=opened&per_page=100&page=${index}`, signal).then(records);
    const [first, runs, main] = await Promise.all([page(1), get(at, 'pipelines?per_page=100', signal).then(records).catch(none),
      gitlab.main(at, signal).catch(() => '')]);
    const second = first.length === 100 ? await page(2) : [];
    const checks: Record<string, Check> = {};
    for (const run of runs) {
      const check = pipeline(string(run.status));
      if (check) checks[string(run.sha)] ??= check;
    }
    return { requests: [...first, ...second].map(request), checks, main, more: second.length === 100 };
  },
  from: async (at, branch, signal) =>
    records(await get(at, `merge_requests?state=opened&source_branch=${encodeURIComponent(branch)}&per_page=100`, signal)).map(request),
  request: async (at, iid, signal) => request(await get(at, `merge_requests/${iid}`, signal)),

  async approvals(at, iid, signal) {
    const answer = record(await get(at, `merge_requests/${iid}/approvals`, signal));
    const left = number(answer.approvals_left);
    return { needed: left > 0, left, mine: answer.user_has_approved === true, against: [],
      by: list(answer.approved_by).slice(0, 20).map((item) => user(optional(item).user)) };
  },
  async checks(at, iid, signal) {
    const [run] = records(await get(at, `merge_requests/${iid}/pipelines`, signal));
    const check = run && pipeline(string(run.status));
    if (!run || !check) return null;
    const failed = run.status === 'failed'
      ? (await get(at, `pipelines/${number(run.id)}/jobs?per_page=100`, signal).then(records).catch(none))
        .filter((job) => job.status === 'failed').map((job) => named(job.name, 'job')) : [];
    const link = webLink(run.web_url);
    return { ...check, failed, ...(link && { link }) };
  },
  async files(at, iid, signal) {
    const files = records(await get(at, `merge_requests/${iid}/diffs?per_page=100`, signal));
    return { files: files.slice(0, 100).map(file), more: files.length >= 100 };
  },
  async comments(at, iid, signal): Promise<Comments> {
    const discussions: Record_[] = [];
    let more = true;
    // Oldest first, so all of them are read. ponytail: ten pages; past that the screen says some are missing.
    for (let index = 1; more && index <= 10; index++) {
      const page = records(await get(at, `merge_requests/${iid}/discussions?per_page=100&page=${index}`, signal));
      discussions.push(...page);
      more = page.length === 100;
    }
    return { threads: discussions.flatMap((item) => thread(item) ?? []), more };
  },

  async merging(at, iid, signal) {
    const [item, project] = await Promise.all([get(at, `merge_requests/${iid}`, signal).then(record), get(at, '', signal).then(record)]);
    const option = string(project.squash_option);
    // Without a merge commit, GitLab puts the commits at the end of the target.
    const kept = project.merge_method === 'ff' ? 'rebase' : 'merge';
    const squash = option === 'always' || (option !== 'never' && item.squash === true);
    return {
      state: optional(item.user).can_merge !== true ? 'denied' : project.merge_trains_enabled === true ? 'queue'
        : mergeStates[string(item.detailed_merge_status) || string(item.merge_status)] ?? 'blocked',
      sha: string(item.sha), methods: option === 'always' ? ['squash'] : option === 'never' ? [kept] : squash ? ['squash', kept] : [kept, 'squash'],
      title: string(item.title), description: '',
      branch: item.source_project_id !== item.target_project_id || string(item.source_branch) === string(project.default_branch) ? 'kept'
        : item.force_remove_source_branch === true ? 'deleted' : 'ask',
    };
  },

  async comment(at, iid, text, signal) { await send(at, `merge_requests/${iid}/notes`, { body: text }, signal); },
  /** GitLab itself refuses a commit that is no longer the newest. */
  async approve(at, iid, sha, signal) { await send(at, `merge_requests/${iid}/approve`, { sha }, signal); },
  async merge(at, iid, { sha, method, title, description, remove }, signal) {
    await send(at, `merge_requests/${iid}/merge`, { sha, squash: String(method === 'squash'), should_remove_source_branch: String(remove !== undefined),
      ...(method === 'squash' && { squash_commit_message: [title, description].filter(Boolean).join('\n\n') }) }, signal, 'PUT');
    // GitLab deletes it on its own time and does not say.
    return { left: false };
  },
  async revoke(at, iid, signal) { await send(at, `merge_requests/${iid}/unapprove`, {}, signal); },
  async create(at, { source, target, title, description, draft }, signal) {
    return created(await send(at, 'merge_requests', {
      source_branch: source, target_branch: target, title: draft ? `Draft: ${title}` : title, description,
    }, signal), 'iid');
  },
};
