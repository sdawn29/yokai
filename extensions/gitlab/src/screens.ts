/** What the Merge requests tab shows. GitLab's text is untrusted: it is shown as text, or as markdown the window cleans. */
import type { ViewBlock, ViewFact, ViewRow, ViewState } from '@yokai/sdk';
import type { Acting } from './act';
import type { Known } from './cache';
import type { Approvals, Comments, Data, Diffs, Pipeline, ProjectData, Request, Thread } from './data';
import { GitLabProblem } from './gitlab';
import type { Project } from './gitlab';
import { snippet } from './review';
import type { Reviewing } from './review';
import { age, clip, named } from './text';

export type Place = { whose: 'review' | 'yours'; tab: 'overview' | 'changes'; open?: number; file?: string;
  /** The commit whose changes are being read. Newer ones wait to be asked for. */
  sha?: string;
  /** The branch whose new request form is shown. */
  create?: string;
  /** The request just created from it. */
  created?: number;
};
export type Creating = { blocks(folder: string, branch: string): ViewBlock[] | undefined };
type Parts = { data: Data; review: Reviewing; act: Acting; create: Creating };

/** As many items as fit in a screen beside everything else on it. */
function fitting<T>(items: T[], bytes: number) {
  let used = 0;
  const end = items.findIndex((item) => (used += Buffer.byteLength(JSON.stringify(item)) + 1) > bytes);
  return end < 0 ? items : items.slice(0, end);
}

const pipelines: Record<string, ViewState> = {
  success: 'on', failed: 'failed', running: 'running', pending: 'running', preparing: 'running', created: 'running',
  waiting_for_resource: 'running', manual: 'attention', scheduled: 'attention', canceled: 'off', canceling: 'off', skipped: 'off',
};
const words: Record<string, string> = { success: 'passed', waiting_for_resource: 'waiting', canceling: 'canceled' };
function pipelineFact(status = ''): ViewFact | undefined {
  return Object.hasOwn(pipelines, status) ? { text: `Pipeline ${words[status] ?? status}`, state: pipelines[status]! } : undefined;
}

const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const and = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const column = (blocks: Extract<ViewBlock, { type: 'column' | 'row' }>['blocks'], gap: 4 | 8 | 16 = 8) => ({ type: 'column' as const, gap, blocks });
const empty = (title: string, description: string, retry?: string): ViewBlock =>
  ({ type: 'empty', title, description, ...(retry && { actions: [{ id: 'refresh', label: retry }] }) });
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

/** How old the oldest of these is, whether any is on its way, and what went wrong with one. */
function together(parts: Known<unknown>[]) {
  const times = parts.flatMap((part) => part.at ?? []);
  return {
    refresh: { id: 'refresh', busy: parts.some((part) => part.busy), ...(times.length && { at: Math.min(...times) }) },
    late: late(parts),
  };
}

/** What is shown stays when an update fails, and this says that it is old. */
function late(parts: Known<unknown>[]): ViewBlock[] {
  const failed = parts.filter((part) => part.problem !== undefined);
  if (!failed.length) return [];
  const problems = failed.map((part) => part.problem).filter((problem) => problem instanceof GitLabProblem);
  const signin = problems.find((problem) => problem.problem === 'signin');
  const partial = failed.some((part) => part.value === undefined);
  return [{ type: 'notice', tone: 'caution', title: partial ? 'Some of this could not be loaded' : 'Could not update',
    text: signin ? `You are signed out. Run glab auth login --hostname ${signin.host} in a terminal.`
      : problems.some((problem) => problem.problem === 'no-tool') ? 'The glab tool was not found.'
        : partial ? 'GitLab did not answer.' : 'GitLab did not answer. This is what it said last.',
    actions: [{ id: 'retry', label: 'Try again' }] }];
}

export async function screen(folder: string | undefined, place: Place, signal: AbortSignal, parts: Parts): Promise<ViewBlock[]> {
  const form = place.create ? parts.create.blocks(folder ?? '', place.create) : undefined;
  if (form) return form;
  try {
    const project = await parts.data.open(folder, signal);
    return place.open ? await detail(project, place, place.open, folder!, signal, parts) : await list(project, place, signal);
  } catch (error) {
    if (error instanceof GitLabProblem) return problemScreen(error, place);
    throw error;
  }
}

type Open = Known<Project> & { value: Project; data: ProjectData };

async function list(project: Open, place: Place, signal: AbortSignal): Promise<ViewBlock[]> {
  const known = await project.data.list.read(signal);
  const { requests, pipelines: runs, me, main, more, current, ahead } = known.value;
  const { branch, path } = project.value;
  const row = (item: Request, group?: string): ViewRow => {
    const pipeline = pipelineFact(runs[item.sha]);
    const facts: ViewFact[] = [...(pipeline ? [pipeline] : []), ...(item.conflicts ? [{ text: 'Conflicts', state: 'attention' as const }] : []),
      ...(item.comments ? [{ text: many(item.comments, 'comment'), icon: 'comment' as const }] : [])];
    return {
      id: `mr${item.iid}`, icon: 'branch', title: item.title, meta: `!${item.iid}, ${item.author}, ${age(item.created)}`,
      ...(facts.length && { facts }), ...(group && { group }),
      open: { id: 'open', args: item.iid, page: { title: `!${item.iid}`, back: 'back', ...(item.link && { link: item.link }) } },
    };
  };
  const yours = requests.filter((item) => item.author === me);
  const others = requests.filter((item) => item.author !== me);
  const asked = others.filter((item) => item.reviewers.includes(me));
  const rows = place.whose === 'yours' ? yours.map((item) => row(item))
    // Without anyone waiting for you there is nothing to tell apart.
    : asked.length ? [...asked.map((item) => row(item, 'Waiting for your review')), ...others.filter((item) => !asked.includes(item)).map((item) => row(item, 'Others'))]
      : others.map((item) => row(item));
  const listed = fitting(rows.slice(0, 200), 80_000);
  const { refresh, late: old } = together([project, known]);
  return [
    { type: 'heading', title: path, icon: 'folder', refresh },
    ...old,
    ...(current ? [{ type: 'list' as const, id: 'branch', label: 'This branch', rows: [row(current)] }]
      : branch ? [{ type: 'row' as const, gap: 8 as const, blocks: [
        column([{ type: 'text', text: `${clip(branch, 256)} has no merge request` },
          ...(ahead ? [{ type: 'text' as const, quiet: true, text: `${many(ahead, 'commit')} ahead of ${clip(main, 256)}` }] : [])], 4),
        ...(branch === main ? [] : [{ type: 'actions' as const, actions: [{ id: 'create', label: 'Create merge request', style: 'primary' as const }] }])] }]
        : []),
    { type: 'field', id: 'whose', label: 'Whose requests', kind: 'tabs', value: place.whose, changes: true,
      options: [{ value: 'review', label: 'For review', bones: 'list', suffix: String(others.length) },
        { value: 'yours', label: 'Yours', bones: 'list', suffix: String(yours.length) }] },
    listed.length ? { type: 'list', id: 'requests', label: 'Open requests', searchable: true, rows: listed }
      : place.whose === 'yours' ? empty('No requests of yours', 'Requests you open appear here.') : empty('Nothing to review', 'New requests from others appear here.'),
    ...(more || listed.length < rows.length
      ? [{ type: 'text' as const, quiet: true, text: `Only the newest ${listed.length < rows.length ? listed.length : 200} are shown.` }] : []),
  ];
}

const size = ({ files, more }: Diffs) => {
  const sum = (side: 'added' | 'removed') => files.reduce((total, file) => total + file[side], 0);
  return `${more ? 'The first ' : ''}${many(files.length, 'file')}, ${sum('added')} added, ${sum('removed')} removed`;
};

/** What a review would read, for the question before it. Only from what is already known. */
export async function about(data: Data, folder: string, iid: number, signal: AbortSignal): Promise<ViewFact[]> {
  const project = await data.open(folder, signal);
  const { value: request } = await project.data.request(iid).read(signal);
  const diffs = project.data.diffs(iid, request.sha).peek().value;
  return [...(diffs ? [{ text: size(diffs), icon: 'diff' as const }] : []), { text: `Commit ${request.sha.slice(0, 7)}`, icon: 'branch' }];
}

async function detail(project: Open, place: Place, iid: number, folder: string, signal: AbortSignal, { review, act }: Parts): Promise<ViewBlock[]> {
  const { data } = project;
  const own = data.request(iid);
  own.seed();
  const head = await own.read(signal);
  const request = head.value;
  const opened = request.state === 'opened';
  // Everything else is asked for together and shown as it arrives, so a slow part holds nothing back.
  const me = data.me.peek();
  const approvals = data.approvals(iid).peek();
  const comments = data.comments(iid).peek();
  const changing = place.tab === 'changes';
  // Changes being read are not swapped for newer ones until the person asks.
  const reading = changing && place.sha && place.sha !== request.sha ? data.diffs(iid, place.sha).peek().value && place.sha : undefined;
  const sha = reading || request.sha;
  if (changing) place.sha = sha;
  const diffs = data.diffs(iid, sha).peek();
  const pipeline = changing ? undefined : data.pipeline(iid).peek();
  // Neither approvals nor pipelines are offered everywhere, so a request is shown without them.
  const { refresh } = together([project, head, approvals, comments, ...(pipeline ? [pipeline] : [])]);
  const old = late([project, head, changing ? diffs : comments]);
  const link = request.link;
  const state: ViewFact = request.state === 'merged' ? { text: 'Merged', state: 'on' } : { text: opened ? 'Open' : 'Closed', state: 'off' };
  const files = request.files ?? (diffs.value && !diffs.value.more ? String(diffs.value.files.length) : undefined);

  const mine = !me.value || request.author === me.value;
  const approve = !opened || mine || !approvals.value ? undefined : approving(request, approvals.value, act.approving(folder, iid));
  const top: ViewBlock[] = [
    { type: 'heading', title: `!${iid}`, back: { id: 'back' }, refresh, ...(link && { link }) },
    ...(place.created === iid ? [{ type: 'notice' as const, tone: 'info' as const, title: `Created !${iid}`, text: 'Reviewers can see it now.' }] : []),
    ...old, ...act.problem(folder, iid),
    column([{ type: 'text', text: request.title, strong: true },
      { type: 'facts', items: [state, { text: request.author, icon: 'user' }, { text: age(request.created), icon: 'clock' }] },
      { type: 'branches', source: named(request.source, 'unknown', 256), target: named(request.target, 'unknown', 256) }]),
    { type: 'field', id: 'tab', label: 'Merge request', kind: 'tabs', value: place.tab, changes: true, options: [
      { value: 'overview', label: 'Overview', bones: 'text' }, { value: 'changes', label: 'Changes', bones: 'list', ...(files && { suffix: files }) }] },
  ];
  if (!changing) {
    return [...top, ...overview(request, { approvals: approvals.value, comments, diffs: diffs.value, pipeline: pipeline?.value, me: me.value }, folder, act),
      ...(approve ? [{ type: 'footer' as const, ...approve }] : [])];
  }
  const start = opened && !review.running(folder, iid)
    ? [{ id: 'ask', label: review.reviewed(folder, iid) ? 'Review again' : 'Review with agent', ...(mine && { style: 'primary' as const }) }] : [];
  const buttons = [...start, ...approve?.actions ?? []];
  return [...top,
    ...(reading ? [{ type: 'notice' as const, tone: 'info' as const, title: 'New commits', text: 'You are reading the changes as they were.',
      actions: [{ id: 'show', label: 'Show the new changes' }] }] : []),
    ...review.blocks(folder, iid, sha),
    ...changes(diffs, place.file, review, folder, iid),
    ...(!reading && buttons.length ? [{ type: 'footer' as const, text: approve?.text ?? 'Nothing is posted to GitLab', actions: buttons }] : []),
  ];
}

/** Approving is for someone else's request. It names the commit that was shown. */
function approving(request: Request, { left, by, mine }: Approvals, busy: boolean) {
  const text = busy ? 'Sending to GitLab' : mine ? 'You approved this' : left ? `Needs ${many(left, 'approval')}`
    : by.length ? named(`Approved by ${and(by)}`, 'Approved') : 'No approval needed';
  return { text, actions: busy ? [] : [mine ? { id: 'unapprove', label: 'Revoke approval' }
    : { id: 'approve', label: 'Approve', style: 'primary' as const, args: request.sha,
      confirm: { title: `Approve !${request.iid}?`, details: ['Your approval is posted on GitLab, where others can see it.'], button: 'Approve' } }] };
}

type Shown = { approvals?: Approvals; comments: Known<Comments>; diffs?: Diffs; pipeline?: Pipeline | null; me?: string };

/** What stops the merge comes first, each with its next step. What is fine is one quiet line. */
function overview(request: Request, { approvals, comments, diffs, pipeline, me }: Shown, folder: string, act: Acting): ViewBlock[] {
  const opened = request.state === 'opened';
  const left: ViewRow[] = [];
  const fine: ViewFact[] = [];
  const run = pipelineFact(pipeline?.status);
  if (pipeline && run) {
    const failed = pipeline.failed.slice(0, 5).map((text): ViewFact => ({ text, state: 'failed' }));
    if (pipeline.failed.length > failed.length) failed.push({ text: `${pipeline.failed.length - failed.length} more` });
    if (run.state === 'on') fine.push(run);
    else {
      left.push({ id: 'pipeline', icon: 'checks', title: run.text, ...(failed.length && { facts: failed }),
        ...(pipeline.link && { actions: [{ id: 'pipeline', label: 'Open', link: pipeline.link }] }) });
    }
  }
  if (approvals) {
    const who = request.reviewers.filter((name) => !approvals.by.includes(name)).map((name) => name === me ? 'you' : name);
    if (approvals.left) left.push({ id: 'approval', icon: 'user', title: `${many(approvals.left, 'approval')} needed`, ...(who.length && { meta: clip(`Asked ${and(who)}`, 512) }) });
    if (approvals.by.length) fine.push({ text: named(`Approved by ${and(approvals.by.map((name) => name === me ? 'you' : name))}`, 'Approved', 256), state: 'on' });
  }
  const unresolved = comments.value?.threads.filter((thread) => thread.resolved === false) ?? [];
  if (unresolved.length) {
    const [first] = unresolved;
    left.push({ id: 'threads', icon: 'comment', title: many(unresolved.length, 'unresolved thread'), ...(first?.file && { meta: clip(place(first), 512) }),
      actions: [{ id: 'threads', label: 'Show', jump: 'comments' }] });
  }
  if (request.conflicts) left.push({ id: 'conflicts', icon: 'branch', title: named(`Conflicts with ${request.target}`, 'Conflicts', 256), meta: 'Resolve them in the branch' });
  else fine.push({ text: 'No conflicts', state: 'on' });
  if (request.draft) left.push({ id: 'draft', icon: 'edit', title: 'Marked as draft' });

  const details: ViewFact[] = [...(diffs ? [{ text: size(diffs), icon: 'diff' as const }] : []),
    ...(request.labels.length ? [{ text: named(`Labels: ${request.labels.join(', ')}`, 'Labels', 256) }] : []),
    ...(request.updated ? [{ text: `Updated ${age(request.updated)}`, icon: 'clock' as const }] : [])];
  const status = opened ? [
    ...(left.length ? [{ type: 'list' as const, id: 'left', label: `${many(left.length, 'thing')} left before it can merge`, rows: left }] : []),
    ...(fine.length ? [{ type: 'facts' as const, items: fine }] : [])] : [];
  const about = [
    ...(request.description ? [column([{ type: 'text' as const, label: true, text: 'Description' }, { type: 'text' as const, text: request.description, markdown: true },
      ...(request.cut ? [{ type: 'text' as const, quiet: true, text: 'The rest is in GitLab.' }] : [])])] : []),
    ...(details.length ? [column([{ type: 'text' as const, label: true, text: 'Details' }, { type: 'facts' as const, items: details }])] : []),
  ];
  return [
    ...(status.length && about.length ? [{ type: 'row' as const, gap: 16 as const, blocks: [column(status), column(about, 16)] }] : [...status, ...about]),
    ...discussion(request, comments, diffs, folder, act, me ?? 'you'),
  ];
}

const place = (thread: Thread) => `${thread.file}${thread.line ? `:${thread.line}` : ''}`;

function discussion(request: Request, comments: Known<Comments>, diffs: Diffs | undefined, folder: string, act: Acting, me: string): ViewBlock[] {
  const write = request.state === 'opened' ? [column(act.comment(folder, request.iid) as Parameters<typeof column>[0])] : [];
  const label = (text: string): ViewBlock => ({ type: 'text', id: 'comments', label: true, text });
  if (!comments.value) {
    return comments.problem ? write : [label('Comments'), { type: 'loading', text: 'Loading comments', bones: 'comments' }, ...write];
  }
  const { threads, more } = comments.value;
  const count = threads.reduce((total, thread) => total + thread.notes.length, 0);
  // The code stops at the line the thread is about.
  const block = (thread: Thread): ViewBlock => {
    const moved = thread.head !== undefined && thread.head !== '' && thread.head !== request.sha;
    const diff = !moved && thread.line ? snippet(diffs?.files.find((file) => file.path === thread.file)?.diff ?? '', thread.line, { before: 3, after: 0, old: thread.old }) : undefined;
    const notes = thread.notes.slice(-10);
    return {
      type: 'thread', ...(thread.file && { file: thread.file }), ...(thread.line && { line: thread.line }), ...(thread.resolved !== undefined && { resolved: thread.resolved }),
      ...(diff ? { diff } : moved && { outdated: true }),
      comments: notes.map(({ author, created, text, cut }) => {
        // A cut that lands inside a code block is closed, so the note after it reads as a note.
        const fence = (text.match(/^ {0,3}```/gm)?.length ?? 0) % 2 ? '\n```' : '';
        return { author, time: age(created), markdown: true, text: cut ? `${text}${fence}\n\nThe rest is in GitLab.` : text || 'No text' };
      }),
    };
  };
  const latest = (thread: Thread) => thread.notes.at(-1)!.created;
  const newest = [...threads].sort((a, b) => latest(b).localeCompare(latest(a))).slice(0, 30).map((thread) => ({ thread, block: block(thread) }));
  const shown = fitting(newest, Math.max(0, 72_000 - Buffer.byteLength(JSON.stringify(act.note(folder, request.iid)))));
  // What waits for an answer comes first, then what was said, then what is settled.
  const order = ({ thread }: { thread: Thread }) => thread.resolved === false ? 0 : thread.resolved ? 2 : 1;
  const said = shown.reduce((total, { thread }) => total + Math.min(10, thread.notes.length), 0);
  return [
    label(count ? many(count, 'comment') : 'No comments yet'),
    ...(more ? [{ type: 'text' as const, quiet: true, text: 'Some newer comments are in GitLab.' }]
      : said < count ? [{ type: 'text' as const, quiet: true, text: `Only the newest ${said} are shown.` }] : []),
    ...shown.sort((a, b) => order(a) - order(b)).map((item) => item.block),
    ...act.outgoing(folder, request.iid, me),
    ...write,
  ];
}

function changes(known: Known<Diffs>, open: string | undefined, review: Reviewing, folder: string, iid: number): ViewBlock[] {
  if (!known.value) return known.problem ? [] : [{ type: 'loading', text: 'Loading changes', bones: 'list' }];
  const { files, more } = known.value;
  const notes = review.notes(folder, iid, 36_000);
  // The open diff gets what the rows and the findings leave of the screen's limit. Each path is sent twice.
  const room = 84_000 - Buffer.byteLength(JSON.stringify(notes)) - files.reduce((used, file) => used + 2 * Buffer.byteLength(JSON.stringify(file.path)) + 140, 0);
  const rows = files.map((file, index): ViewRow => {
    const cut = file.path.lastIndexOf('/');
    const chosen = open === file.path;
    // Measured as it is sent, where a new line or a tab takes two bytes.
    const large = file.large || (chosen && Buffer.byteLength(JSON.stringify(file.diff)) > room);
    return {
      id: `f${index}`, title: file.path.slice(cut + 1) || file.path, ...(cut > 0 && { meta: file.path.slice(0, cut) }),
      lines: { added: file.added, removed: file.removed },
      ...(large ? { facts: [{ text: 'Too large to show here' }] } : !file.diff ? { facts: [{ text: 'No text changes' }] }
        : { open: { id: 'file', args: file.path }, ...(chosen && { diff: file.diff }) }),
    };
  });
  const listed = fitting(rows, 88_000);
  listed.forEach((row, index) => {
    const own = notes.filter((item) => item.file === files[index]!.path).map((item) => item.note);
    if (own.length) row.notes = own;
  });
  const names = new Set(files.slice(0, listed.length).map((file) => file.path));
  const others = notes.filter((item) => !names.has(item.file));
  const elsewhere = [...new Set(others.map((item) => item.file))];
  return [
    listed.length ? { type: 'list', id: 'files', label: many(listed.length, 'file'), tree: 'closed', rows: listed } : empty('No changes', 'This request changes no files.'),
    ...(more || listed.length < rows.length ? [{ type: 'text' as const, quiet: true, text: `Only the first ${listed.length} files are shown.` }] : []),
    ...(elsewhere.length ? [{ type: 'list' as const, id: 'elsewhere', label: 'Findings on other files',
      rows: elsewhere.map((file, index): ViewRow => ({ id: `e${index}`, title: named(file, 'File', 256),
        notes: others.filter((item) => item.file === file).map((item) => item.note) })) }] : []),
  ];
}
