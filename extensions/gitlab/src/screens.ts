/** What the Merge requests tab shows. GitLab's text is untrusted: it is shown as text, or as markdown the window cleans. */
import type { ViewBlock, ViewRow, ViewState } from '@yokai/sdk';
import { get, GitLabProblem, openProject } from './gitlab';
import type { Project } from './gitlab';
import { clip, named, record, records, string } from './text';
import type { Record_ } from './text';

export type Place = { whose: 'review' | 'yours'; tab: 'overview' | 'changes' | 'comments' | 'review'; open?: number; file?: string;
  /** The branch whose new request form is shown. */
  create?: string;
  /** The request just created from it. */
  created?: number;
};

const number = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
const username = (value: unknown) => string(value && typeof value === 'object' ? (value as Record_).username : '') || 'unknown';

/** As many items as fit in a screen beside everything else on it. */
function fitting<T>(items: T[], bytes: number) {
  let used = 0;
  const end = items.findIndex((item) => (used += Buffer.byteLength(JSON.stringify(item)) + 1) > bytes);
  return end < 0 ? items : items.slice(0, end);
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function age(value: unknown) {
  const seconds = (Date.parse(string(value)) - Date.now()) / 1000;
  if (!Number.isFinite(seconds)) return 'at an unknown time';
  for (const [unit, size] of [['year', 31_536_000], ['month', 2_592_000], ['day', 86_400], ['hour', 3600], ['minute', 60]] as const) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

function webLink(value: unknown) {
  const url = URL.parse(string(value));
  return url?.protocol === 'https:' && !url.username && !url.password && url.href.length <= 2048 ? url.href : undefined;
}

const pipelines: Record<string, ViewState> = {
  success: 'on', failed: 'failed', running: 'running', pending: 'running', preparing: 'running', created: 'running',
  waiting_for_resource: 'running', manual: 'attention', scheduled: 'attention', canceled: 'off', canceling: 'off', skipped: 'off',
};
const words: Record<string, string> = { success: 'passed', waiting_for_resource: 'waiting', canceling: 'canceled' };
function pipelineStatus(status: unknown) {
  const value = string(status);
  return Object.hasOwn(pipelines, value)
    ? { text: `Pipeline ${words[value] ?? value}`, state: pipelines[value]! } : undefined;
}

const again = (label: string) => [{ id: 'refresh', label }];
const empty = (title: string, description: string, retry?: string): ViewBlock =>
  ({ type: 'empty', title, description, ...(retry && { actions: again(retry) }) });
const command = (text: string): ViewBlock => ({ type: 'text', text, copy: true });

function problemScreen(problem: GitLabProblem, place: Place): ViewBlock[] {
  switch (problem.problem) {
    case 'no-project': return [empty('Open a project', 'Merge requests are shown for the open project.')];
    case 'not-gitlab': return [empty('No GitLab remote', 'This project does not point at GitLab.')];
    case 'no-tool': return [empty('The glab tool is not installed', 'The extension reads GitLab through glab.', 'Check again'), command('brew install glab')];
    case 'signin': return [empty('Sign in to GitLab', 'Run this in a terminal. Yokai stores no token.', 'Check again'),
      command(`glab auth login --hostname ${problem.host}`)];
    case 'failed': return place.open
      ? [{ type: 'heading', title: `!${place.open}`, back: { id: 'back' } }, empty('This request could not be loaded', 'GitLab did not answer.', 'Try again')]
      : [empty('Merge requests could not be loaded', 'GitLab did not answer. Check your connection.', 'Try again')];
  }
}

export type ReviewTab = { count(folder: string, iid: number): string | undefined; blocks(folder: string, iid: number, sha: string): Promise<ViewBlock[]> };

/** What a person can write under an open request. */
export type Acting = { comment(folder: string, iid: number): ViewBlock[]; note(folder: string, iid: number): string };
export type Creating = { blocks(folder: string, branch: string): ViewBlock[] | undefined };

export async function screen(folder: string | undefined, place: Place, signal: AbortSignal, review: ReviewTab, act: Acting, create: Creating): Promise<ViewBlock[]> {
  const form = place.create ? create.blocks(folder ?? '', place.create) : undefined;
  if (form) return form;
  // Under the host's own limit, so a slow GitLab gives a screen and not a stopped extension.
  const limited = AbortSignal.any([signal, AbortSignal.timeout(25_000)]);
  try {
    const project = await openProject(folder, limited);
    const read = (endpoint: string) => get(project, endpoint, limited);
    return place.open ? await detail(read, place, place.open, folder!, review, act) : await list(project, read, place);
  } catch (error) {
    if (error instanceof GitLabProblem) return problemScreen(error, place);
    throw error;
  }
}

type Read = (endpoint: string) => Promise<unknown>;
/** For what a screen can do without. */
const optional = (read: Read, endpoint: string) => read(endpoint).then(records).catch(() => []);

async function list(project: Project, read: Read, place: Place): Promise<ViewBlock[]> {
  const page = (index: number) => read(`merge_requests?state=opened&per_page=100&page=${index}`).then(records);
  const [first, runs, user, main] = await Promise.all([page(1), optional(read, 'pipelines?per_page=100'), read('/user').then(record),
    read('').then((value) => string(record(value).default_branch)).catch(() => '')]);
  const second = first.length === 100 ? await page(2) : [];
  const all = [...first, ...second];
  const row = (item: Record_): ViewRow => {
    const iid = number(item.iid);
    const comments = number(item.user_notes_count);
    const status = pipelineStatus(runs.find((run) => run.sha === item.sha)?.status);
    const link = webLink(item.web_url);
    return {
      id: `mr${iid}`, icon: 'branch', title: named(item.title, `!${iid}`, 256),
      meta: [`!${iid}`, named(username(item.author), 'unknown'), age(item.created_at), ...(comments ? [`${comments} ${comments === 1 ? 'comment' : 'comments'}`] : [])].join(', '),
      ...(status && { status }), open: { id: 'open', args: iid, page: { title: `!${iid}`, back: 'back', ...(link && { link }) } },
    };
  };
  const onBranch = (items: Record_[]) => items.find((item) => item.source_branch === project.branch && item.source_project_id === item.target_project_id);
  // Past the newest 200, this branch's request is asked for by name.
  const current = project.branch ? onBranch(all) ?? (second.length === 100
    ? onBranch(await optional(read, `merge_requests?state=opened&source_branch=${encodeURIComponent(project.branch)}&per_page=100`)) : undefined) : undefined;
  const me = username(user);
  const yours = all.filter((item) => username(item.author) === me);
  const others = all.filter((item) => username(item.author) !== me);
  const shown = place.whose === 'yours' ? yours : others;
  const listed = fitting(shown.slice(0, 200).map(row), 80_000);
  return [
    { type: 'text', text: project.path, icon: 'folder', actions: [{ id: 'refresh', label: 'Refresh', icon: 'refresh' }] },
    ...(current ? [{ type: 'list' as const, id: 'branch', label: 'This branch', rows: [row(current)] }]
      : project.branch ? [{ type: 'text' as const, text: `${clip(project.branch, 256)} has no merge request.` },
        ...(project.branch === main ? [] : [{ type: 'actions' as const, actions: [{ id: 'create', label: 'Create merge request', style: 'primary' as const }] }])]
        : []),
    { type: 'field', id: 'whose', label: 'Whose requests', kind: 'tabs', value: place.whose, changes: true,
      options: [{ value: 'review', label: 'For review', bones: 'list', suffix: String(others.length) },
        { value: 'yours', label: 'Yours', bones: 'list', suffix: String(yours.length) }] },
    listed.length
      ? { type: 'list', id: 'requests', label: 'Open requests', searchable: true, rows: listed }
      : place.whose === 'yours' ? empty('No requests of yours', 'Requests you open appear here.') : empty('Nothing to review', 'New requests from others appear here.'),
    ...(second.length === 100 || listed.length < shown.length
      ? [{ type: 'text' as const, text: `Only the newest ${listed.length < shown.length ? listed.length : 200} are shown.` }] : []),
  ];
}

async function detail(read: Read, place: Place, iid: number, folder: string, review: ReviewTab, act: Acting): Promise<ViewBlock[]> {
  const at = `merge_requests/${iid}`;
  const request = record(await read(at));
  const link = webLink(request.web_url);
  const state = request.state === 'merged' ? { text: 'Merged', state: 'on' as const }
    : request.state === 'closed' ? { text: 'Closed', state: 'off' as const } : { text: 'Open', state: 'off' as const };
  const files = string(request.changes_count).slice(0, 8);
  const open = state.text === 'Open';
  const tab = place.tab === 'review' && !open ? 'overview' : place.tab;
  const count = review.count(folder, iid);
  const head: ViewBlock[] = [
    ...(place.created === iid ? [{ type: 'notice' as const, tone: 'info' as const, title: `Created !${iid}`, text: 'Reviewers can see it now.' }] : []),
    { type: 'heading', title: `!${iid}`, back: { id: 'back' }, ...(link && { link }) },
    { type: 'text', text: named(request.title, `!${iid}`, 256), strong: true },
    { type: 'status', ...state },
    { type: 'text', text: `${named(username(request.author), 'unknown')}, ${age(request.created_at)}`, icon: 'user' },
    { type: 'branches', source: named(request.source_branch, 'unknown', 256), target: named(request.target_branch, 'unknown', 256) },
    { type: 'field', id: 'tab', label: 'Merge request', kind: 'tabs', value: tab, changes: true, options: [
      { value: 'overview', label: 'Overview', bones: 'text' },
      { value: 'changes', label: 'Changes', bones: 'list', ...(files && { suffix: files }) },
      { value: 'comments', label: 'Comments', bones: 'comments', suffix: String(number(request.user_notes_count)).slice(0, 8) },
      // Only an open request can be reviewed: GitLab drops the head of an old one.
      ...(open ? [{ value: 'review', label: 'Review', bones: 'text' as const, ...(count && { suffix: count }) }] : []),
    ] },
  ];
  if (tab === 'review') return [...head, ...await review.blocks(folder, iid, string(request.sha))];
  const [approval, me] = await Promise.all([
    read(`${at}/approvals`).then(record).catch(() => undefined),
    open ? read('/user').then(record).then(username).catch(() => undefined) : undefined,
  ]);
  const body = tab === 'changes' ? await changes(read, at, place.file, link)
    : tab === 'comments' ? [...await comments(read, at, Buffer.byteLength(JSON.stringify(act.note(folder, iid)))), ...(open ? act.comment(folder, iid) : [])]
    : await overview(read, at, request, approval);
  // Approving is for someone else's request. The approval names the commit that was shown.
  const mine = !me || username(request.author) === me;
  const approve: ViewBlock[] = !approval || mine ? [] : [{ type: 'actions', actions: [approval.user_has_approved === true
    ? { id: 'unapprove', label: 'Revoke approval' }
    : { id: 'approve', label: 'Approve', style: 'primary', args: string(request.sha),
      confirm: { title: `Approve !${iid}?`, details: ['Your approval is posted on GitLab, where others can see it.'], button: 'Approve' } }] }];
  return [...head, ...body, ...approve];
}

async function overview(read: Read, at: string, request: Record_, approval: Record_ | undefined): Promise<ViewBlock[]> {
  const runs = await optional(read, `${at}/pipelines`);
  const rows: ViewRow[] = [];
  const run = runs[0];
  const status = pipelineStatus(run?.status);
  if (run && status) {
    const failed = run.status === 'failed'
      ? (await optional(read, `pipelines/${number(run.id)}/jobs?per_page=100`)).filter((job) => job.status === 'failed').map((job) => string(job.name)) : [];
    rows.push({ id: 'pipeline', icon: 'checks', title: 'Pipeline', status,
      ...(failed.length && { meta: clip(`Failed: ${failed.join(', ')}`, 512) }) });
  }
  if (approval) {
    const by = Array.isArray(approval.approved_by)
      ? approval.approved_by.map((item) => username((item as Record_ | null)?.user)) : [];
    const left = number(approval.approvals_left);
    const approved = approval.approved === true && !left;
    const text = approved ? 'Approved' : left ? `Needs ${left} ${left === 1 ? 'approval' : 'approvals'}` : 'Not approved';
    rows.push({ id: 'approval', icon: 'user', title: 'Approval', status: { text, state: approved ? 'on' : 'off' },
      ...(by.length && { meta: clip(`Approved by ${by.join(', ')}`, 512) }) });
  }
  const description = string(request.description).trim();
  const shown = clip(description, 4096);
  return [
    ...(request.has_conflicts === true && request.state === 'opened'
      ? [{ type: 'notice' as const, tone: 'caution' as const, title: 'This branch has conflicts', text: 'Resolve them in the branch before it can merge.' }] : []),
    ...(shown ? [{ type: 'text' as const, text: shown, markdown: true }] : []),
    ...(shown !== description ? [{ type: 'text' as const, text: 'The rest is in GitLab.' }] : []),
    ...(rows.length ? [{ type: 'list' as const, id: 'checks', label: 'Checks', rows }] : []),
  ];
}

async function changes(read: Read, at: string, open: string | undefined, link: string | undefined): Promise<ViewBlock[]> {
  const files = records(await read(`${at}/diffs?per_page=100`)).slice(0, 100);
  let large = false;
  const paths = files.map((file, index) => named(file.new_path, `File ${index + 1}`, 256));
  // The open diff gets what the rows leave of the screen's limit. Each path is sent twice.
  const room = 88_000 - paths.reduce((used, path) => used + 2 * Buffer.byteLength(JSON.stringify(path)) + 100, 0);
  const rows = files.map((file, index): ViewRow => {
    const path = paths[index]!;
    const diff = string(file.diff);
    const lines = diff.split('\n');
    // Measured as it is sent, where a new line or a tab takes two bytes.
    const tooLarge = file.too_large === true || file.collapsed === true || Buffer.byteLength(JSON.stringify(diff)) > Math.min(61_440, room);
    const chosen = open === path;
    if (chosen && tooLarge) large = true;
    return {
      id: `f${index}`, title: path, open: { id: 'file', args: path },
      lines: { added: lines.filter((line) => line.startsWith('+')).length, removed: lines.filter((line) => line.startsWith('-')).length },
      ...(tooLarge ? { meta: 'This file is too large to show' } : !diff ? { meta: 'No text changes' } : chosen ? { diff } : {}),
    };
  });
  const listed = fitting(rows, 90_000);
  return [
    listed.length ? { type: 'list', id: 'files', label: 'Files', rows: listed } : empty('No changes', 'This request changes no files.'),
    ...(large && link ? [{ type: 'actions' as const, actions: [{ id: 'gitlab', label: 'Open in GitLab', link }] }] : []),
    ...(files.length === 100 || listed.length < rows.length
      ? [{ type: 'text' as const, text: `Only the first ${listed.length} files are shown.` }] : []),
  ];
}

/** `taken` is what the typed comment needs of the screen. */
async function comments(read: Read, at: string, taken: number): Promise<ViewBlock[]> {
  const discussions: Record_[] = [];
  let more = true;
  // Oldest first, so all of them are read. ponytail: ten pages; past that the screen says newer ones are missing.
  for (let index = 1; more && index <= 10; index++) {
    const page = records(await read(`${at}/discussions?per_page=100&page=${index}`));
    discussions.push(...page);
    more = page.length === 100;
  }
  const notes = discussions.flatMap((item) => records(item.notes)).filter((item) => item.system !== true)
    .sort((a, b) => string(a.created_at).localeCompare(string(b.created_at)));
  if (!notes.length) return [{ type: 'empty', title: 'No comments yet' }];
  const newest = notes.slice(-30).reverse().map((item): ViewBlock => {
    const position = item.position && typeof item.position === 'object' ? item.position as Record_ : undefined;
    const file = string(position?.new_path);
    const line = number(position?.new_line);
    const body = string(item.body);
    const text = clip(body, 2000);
    // A cut that lands inside a code block is closed, so the note after it reads as a note.
    const fence = (text.match(/^ {0,3}```/gm)?.length ?? 0) % 2 ? '\n```' : '';
    return { type: 'comment', markdown: true, author: named(username(item.author), 'unknown'), time: age(item.created_at),
      ...(file && { file: clip(line ? `${file}:${line}` : file, 1024) }), text: text === body ? text : `${text}${fence}\n\nThe rest is in GitLab.` };
  });
  const shown = fitting(newest, Math.max(0, 80_000 - taken)).reverse();
  return [
    ...(more ? [{ type: 'text' as const, text: 'Some newer comments are in GitLab.' }]
      : shown.length < notes.length ? [{ type: 'text' as const, text: `Only the newest ${shown.length} are shown.` }] : []),
    ...shown,
  ];
}
