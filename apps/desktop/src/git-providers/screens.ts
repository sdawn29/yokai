/** What the Pull requests tab shows. The host's text is untrusted: it is shown as text, or as markdown the window cleans. */
import type { ViewBlock, ViewFact, ViewRow } from '@yokai/workbench-contract';
import type { Acting } from './act';
import type { Known } from './cache';
import type { Merges } from './merge';
import type { Data, ProjectData } from './data';
import { ProviderProblem } from './provider';
import type { Approvals, Check, Checks, Comments, Diffs, GitProvider, Project, Request, Thread } from './provider';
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
type Parts = { data: Data; review: Reviewing; act: Acting; merge: Merges; create: Creating };

/** As many items as fit in a screen beside everything else on it. */
function fitting<T>(items: T[], bytes: number) {
  let used = 0;
  const end = items.findIndex((item) => (used += Buffer.byteLength(JSON.stringify(item)) + 1) > bytes);
  return end < 0 ? items : items.slice(0, end);
}

const fact = ({ text, state }: Check): ViewFact => ({ text, state });
const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const and = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
type Leaf = Exclude<ViewBlock, { type: 'column' | 'row' | 'columns' | 'footer' }>;
type Column = { type: 'column'; gap: 4 | 8 | 16; blocks: Leaf[] };
const column = <T extends Leaf | Column = Leaf>(blocks: T[], gap: Column['gap'] = 8) => ({ type: 'column' as const, gap, blocks });
const empty = (title: string, description: string, retry?: string): ViewBlock =>
  ({ type: 'empty', title, description, ...(retry && { actions: [{ id: 'refresh', label: retry }] }) });
const command = (text: string): ViewBlock => ({ type: 'text', text, copy: true });

const signIn = (provider: GitProvider, host: string) => `${provider.tool} auth login --hostname ${host}`;

function problemScreen({ problem, at }: Pick<ProviderProblem, 'problem' | 'at'>, place: Place): ViewBlock[] {
  const name = at?.provider.name ?? 'The host';
  switch (problem) {
    case 'no-project': return [empty('Open a project', 'Pull requests are shown for a project in a Git repository.')];
    case 'unsupported': return [empty('No GitHub or GitLab remote', 'The origin remote of this project does not point at either.')];
    case 'no-tool': return [empty(`The ${at?.provider.tool} tool is not installed`, `Yokai reads ${name} through ${at?.provider.tool}.`, 'Check again'),
      command(`brew install ${at?.provider.tool}`)];
    case 'signin': return [empty(`Sign in to ${name}`, 'Run this in a terminal. Yokai stores no token.', 'Check again'),
      ...(at ? [command(signIn(at.provider, at.host))] : [])];
    case 'failed': return place.open
      ? [{ type: 'heading', title: `${at?.provider.mark ?? '#'}${place.open}`, back: { id: 'back' } }, empty('This request could not be loaded', `${name} did not answer.`, 'Try again')]
      : [empty('Requests could not be loaded', `${name} did not answer. Check your connection.`, 'Try again')];
  }
}

/** How old the oldest of these is, whether any is on its way, and what went wrong with one. */
function together(provider: GitProvider, parts: Known<unknown>[]) {
  const times = parts.flatMap((part) => part.at ?? []);
  return {
    refresh: { id: 'refresh', busy: parts.some((part) => part.busy), ...(times.length && { at: Math.min(...times) }) },
    late: late(provider, parts),
  };
}

/** What is shown stays when an update fails, and this says that it is old. */
function late({ name, tool }: GitProvider, parts: Known<unknown>[]): ViewBlock[] {
  const failed = parts.filter((part) => part.problem !== undefined);
  if (!failed.length) return [];
  const problems = failed.map((part) => part.problem).filter((problem) => problem instanceof ProviderProblem);
  const signin = problems.find((problem) => problem.problem === 'signin');
  const partial = failed.some((part) => part.value === undefined);
  return [{ type: 'notice', tone: 'caution', title: partial ? 'Some of this could not be loaded' : 'Could not update',
    text: signin ? `You are signed out. Run ${signin.at ? signIn(signin.at.provider, signin.at.host) : `${tool} auth login`} in a terminal.`
      : problems.some((problem) => problem.problem === 'no-tool') ? `The ${tool} tool was not found.`
        : partial ? `${name} did not answer.` : `${name} did not answer. This is what it said last.`,
    actions: [{ id: 'retry', label: 'Try again' }] }];
}

export async function screen(folder: string | undefined, place: Place, signal: AbortSignal, parts: Parts): Promise<ViewBlock[]> {
  const form = place.create ? parts.create.blocks(folder ?? '', place.create) : undefined;
  if (form) return form;
  let at: ProviderProblem['at'];
  try {
    const project = await parts.data.open(folder, signal);
    at = project.value;
    return place.open ? await detail(project, place, place.open, folder!, signal, parts) : await list(project, place, signal);
  } catch (error) {
    if (error instanceof ProviderProblem) return problemScreen({ problem: error.problem, at: error.at ?? at }, place);
    throw error;
  }
}

type Open = Known<Project> & { value: Project; data: ProjectData };

async function list(project: Open, place: Place, signal: AbortSignal): Promise<ViewBlock[]> {
  const known = await project.data.list.read(signal);
  const { requests, checks, me, main, more, current, ahead } = known.value;
  const { branch, path, provider } = project.value;
  const { mark, noun } = provider;
  const row = (item: Request, group?: string): ViewRow => {
    const check = checks[item.sha];
    const facts: ViewFact[] = [...(check ? [fact(check)] : []), ...(item.conflicts ? [{ text: 'Conflicts', state: 'attention' as const }] : []),
      ...(item.comments ? [{ text: many(item.comments, 'comment'), icon: 'comment' as const }] : [])];
    return {
      id: `r${item.number}`, icon: 'branch', title: item.title, meta: `${mark}${item.number}, ${item.author}, ${age(item.created)}`,
      ...(facts.length && { facts }), ...(group && { group }),
      open: { id: 'open', args: item.number, page: { title: `${mark}${item.number}`, back: 'back', ...(item.link && { link: item.link }) } },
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
  const { refresh, late: old } = together(provider, [project, known]);
  return [
    { type: 'heading', title: path, icon: 'folder', refresh },
    ...old,
    ...(current ? [{ type: 'list' as const, id: 'branch', label: 'This branch', rows: [row(current)] }]
      : branch ? [{ type: 'row' as const, gap: 8 as const, blocks: [
        column([{ type: 'text', text: `${clip(branch, 256)} has no ${noun}` },
          ...(ahead ? [{ type: 'text' as const, quiet: true, text: `${many(ahead, 'commit')} ahead of ${clip(main, 256)}` }] : [])], 4),
        ...(branch === main ? [] : [{ type: 'actions' as const, actions: [{ id: 'create', label: `Create ${noun}`, style: 'primary' as const }] }])] }]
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
export async function about(data: Data, folder: string, number: number, signal: AbortSignal): Promise<ViewFact[]> {
  const project = await data.open(folder, signal);
  const { value: request } = await project.data.request(number).read(signal);
  const diffs = project.data.diffs(number, request.sha).peek().value;
  return [...(diffs ? [{ text: size(diffs), icon: 'diff' as const }] : []), { text: `Commit ${request.sha.slice(0, 7)}`, icon: 'branch' }];
}

async function detail(project: Open, place: Place, number: number, folder: string, signal: AbortSignal, { review, act, merge }: Parts): Promise<ViewBlock[]> {
  const { data } = project;
  const own = data.request(number);
  const { provider } = project.value;
  const { mark, noun, name } = provider;
  own.seed();
  const head = await own.read(signal);
  const request = head.value;
  const opened = request.state === 'opened';
  // Everything else is asked for together and shown as it arrives, so a slow part holds nothing back.
  const me = data.me.peek();
  const approvals = data.approvals(number).peek();
  const comments = data.comments(number).peek();
  const changing = place.tab === 'changes';
  // Changes being read are not swapped for newer ones until the person asks.
  const reading = changing && place.sha && place.sha !== request.sha ? data.diffs(number, place.sha).peek().value && place.sha : undefined;
  const sha = reading || request.sha;
  if (changing) place.sha = sha;
  const diffs = data.diffs(number, sha).peek();
  const checks = changing ? undefined : data.checks(number).peek();
  const merging = changing || !opened ? undefined : data.merging(number).peek();
  // Neither approvals nor checks are offered everywhere, so a request is shown without them.
  const { refresh } = together(provider, [project, head, approvals, comments, ...(checks ? [checks] : []), ...(merging ? [merging] : [])]);
  const old = late(provider, [project, head, changing ? diffs : comments]);
  const link = request.link;
  const state: ViewFact = request.state === 'merged' ? { text: 'Merged', state: 'on' } : { text: opened ? 'Open' : 'Closed', state: 'off' };
  const files = request.files ?? (diffs.value && !diffs.value.more ? String(diffs.value.files.length) : undefined);

  const mine = !me.value || request.author === me.value;
  const approve = !opened || mine || !approvals.value ? undefined : approving(provider, request, approvals.value, act.approving(folder, number));
  const top: ViewBlock[] = [
    { type: 'heading', title: `${mark}${number}`, back: { id: 'back' }, refresh, ...(link && { link }) },
    ...(place.created === number ? [{ type: 'notice' as const, tone: 'info' as const, title: `Created ${mark}${number}`, text: 'Reviewers can see it now.' }] : []),
    ...old, ...act.problem(folder, number), ...merge.problem(folder, number),
    column([{ type: 'text', text: request.title, strong: true },
      { type: 'facts', items: [state, { text: request.author, icon: 'user' }, { text: age(request.created), icon: 'clock' }] },
      { type: 'branches', source: named(request.source, 'unknown', 256), target: named(request.target, 'unknown', 256) }]),
    { type: 'field', id: 'tab', label: noun === 'pull request' ? 'Pull request' : 'Merge request', kind: 'tabs', value: place.tab, changes: true, options: [
      { value: 'overview', label: 'Overview', bones: 'text' }, { value: 'changes', label: 'Changes', bones: 'list', ...(files && { suffix: files }) }] },
  ];
  if (!changing) {
    const status = standing(request, { approvals: approvals.value, comments: comments.value, checks: checks?.value, me: me.value });
    const foot = opened ? merge.footer(folder, number, provider, request, merging?.value, { count: status.left.length, running: Boolean(checks?.value?.state === 'running') }) : undefined;
    const approval = foot?.busy ? undefined : approve;
    // What can be done now is the one that stands out: the merge when it is ready, and the approval before that.
    const actions = [...approval?.actions.map((item) => foot?.ready ? { ...item, style: undefined } : item) ?? [], ...foot?.actions ?? []];
    // One that is being sent says so. Then comes what the merge is at, unless an approval is what it waits for.
    const words = !act.approving(folder, number) && (foot?.busy || foot?.ready || foot && 'first' in foot) ? foot.text : (approval ?? foot)?.text ?? '';
    const stands = merging?.value && ['ready', 'optional'].includes(merging.value.state);
    return [...top, ...overview(provider, request, status, Boolean(stands), merge.branch(folder, number),
      { comments, diffs: diffs.value, me: me.value }, folder, act),
    ...(approve || foot ? [{ type: 'footer' as const, text: words, actions }] : [])];
  }
  const start = opened && !review.running(folder, number)
    ? [{ id: 'ask', label: review.reviewed(folder, number) ? 'Review again' : 'Review with agent', ...(mine && { style: 'primary' as const }) }] : [];
  const buttons = [...start, ...approve?.actions ?? []];
  return [...top,
    ...(reading ? [{ type: 'notice' as const, tone: 'info' as const, title: 'New commits', text: 'You are reading the changes as they were.',
      actions: [{ id: 'show', label: 'Show the new changes' }] }] : []),
    ...review.blocks(folder, number, sha),
    ...changes(diffs, place.file, review, folder, number),
    ...(!reading && buttons.length ? [{ type: 'footer' as const, text: approve?.text ?? `Nothing is posted to ${name}`, actions: buttons }] : []),
  ];
}

/** Approving is for someone else's request. It names the commit that was shown. */
function approving({ name, mark, revokes }: GitProvider, request: Request, { needed, left, by, mine, against }: Approvals, busy: boolean) {
  const text = busy ? `Sending to ${name}` : mine ? 'You approved this' : against.length ? named(`Changes requested by ${and(against)}`, 'Changes requested')
    : needed ? left ? `Needs ${many(left, 'approval')}` : 'Approval needed' : by.length ? named(`Approved by ${and(by)}`, 'Approved') : 'No approval needed';
  return { text, actions: busy || (mine && !revokes) ? [] : [mine ? { id: 'unapprove', label: 'Revoke approval' }
    : { id: 'approve', label: 'Approve', style: 'primary' as const, args: request.sha,
      confirm: { title: `Approve ${mark}${request.number}?`, details: [`Your approval is posted on ${name}, where others can see it.`], button: 'Approve' } }] };
}

/** What stops the merge, each with its next step, and what is fine. */
function standing(request: Request, { approvals, comments, checks, me }: { approvals?: Approvals; comments?: Comments; checks?: Checks | null; me?: string }) {
  const left: ViewRow[] = [];
  const fine: ViewFact[] = [];
  if (checks?.state === 'on') fine.push(fact(checks));
  else if (checks) {
    const failed = checks.failed.slice(0, 5).map((text): ViewFact => ({ text, state: 'failed' }));
    if (checks.failed.length > failed.length) failed.push({ text: `${checks.failed.length - failed.length} more` });
    left.push({ id: 'checks', icon: 'checks', title: checks.text, ...(failed.length && { facts: failed }),
      ...(checks.link && { actions: [{ id: 'checks', label: 'Open', link: checks.link }] }) });
  }
  if (approvals) {
    const you = (names: string[]) => names.map((name) => name === me ? 'you' : name);
    const who = you(request.reviewers.filter((name) => !approvals.by.includes(name)));
    const { against } = approvals;
    if (against.length) left.push({ id: 'against', icon: 'user', title: 'Changes requested', meta: clip(`By ${and(you(against))}`, 512) });
    else if (approvals.needed) {
      left.push({ id: 'approval', icon: 'user', title: approvals.left ? `${many(approvals.left, 'approval')} needed` : 'Approval needed',
        ...(who.length && { meta: clip(`Asked ${and(who)}`, 512) }) });
    }
    if (approvals.by.length) fine.push({ text: named(`Approved by ${and(you(approvals.by))}`, 'Approved', 256), state: 'on' });
  }
  const unresolved = comments?.threads.filter((thread) => thread.resolved === false) ?? [];
  if (unresolved.length) {
    const [first] = unresolved;
    left.push({ id: 'threads', icon: 'comment', title: many(unresolved.length, 'unresolved thread'), ...(first?.file && { meta: clip(place(first), 512) }),
      actions: [{ id: 'threads', label: 'Show', jump: 'comments' }] });
  }
  if (request.conflicts) left.push({ id: 'conflicts', icon: 'branch', title: named(`Conflicts with ${request.target}`, 'Conflicts', 256), meta: 'Resolve them in the branch' });
  else if (request.conflicts === false) fine.push({ text: 'No conflicts', state: 'on' });
  if (request.draft) left.push({ id: 'draft', icon: 'edit', title: 'Marked as draft' });
  return { left, fine };
}

/** What stops the merge comes first. What is fine is one quiet line. `stands` is when the host would merge it all the same. */
function overview(provider: GitProvider, request: Request, { left, fine }: ReturnType<typeof standing>, stands: boolean, branch: 'deleted' | 'left' | undefined,
  { comments, diffs, me }: { comments: Known<Comments>; diffs?: Diffs; me?: string }, folder: string, act: Acting): ViewBlock[] {
  const opened = request.state === 'opened';
  const { merged } = request;

  const details: ViewFact[] = [...(diffs ? [{ text: size(diffs), icon: 'diff' as const }] : []),
    ...(request.labels.length ? [{ text: named(`Labels: ${request.labels.join(', ')}`, 'Labels', 256) }] : []),
    ...(request.updated ? [{ text: `Updated ${age(request.updated)}`, icon: 'clock' as const }] : [])];
  const status = opened ? [
    ...(left.length ? [{ type: 'list' as const, id: 'left', label: stands ? 'Does not stop the merge' : `${many(left.length, 'thing')} left before it can merge`, rows: left }] : []),
    ...(fine.length ? [{ type: 'facts' as const, items: fine }] : [])]
    : merged ? [{ type: 'facts' as const, items: [{ text: named(`Merged by ${merged.by === me ? 'you' : merged.by} ${age(merged.at)}`, 'Merged', 256), icon: 'user' as const },
      ...(merged.commit ? [{ text: named(`${merged.commit} on ${request.target}`, merged.commit, 256), icon: 'branch' as const }] : []),
      ...(branch === 'deleted' ? [{ text: `Branch deleted on ${provider.name}` }] : [])] }] : [];
  const about = [
    ...(request.description ? [column([{ type: 'text' as const, label: true, text: 'Description' }, { type: 'text' as const, text: request.description, markdown: true },
      ...(request.cut ? [{ type: 'text' as const, quiet: true, text: `The rest is on ${provider.name}.` }] : [])])] : []),
    ...(details.length ? [column([{ type: 'text' as const, label: true, text: 'Details' }, { type: 'facts' as const, items: details }])] : []),
  ];
  return [
    ...(status.length && about.length ? [{ type: 'row' as const, gap: 16 as const, blocks: [column(status), column(about, 16)] }] : [...status, ...about]),
    ...discussion(provider, request, comments, diffs, folder, act, me ?? 'you'),
  ];
}

const place = (thread: Thread) => `${thread.file}${thread.line ? `:${thread.line}` : ''}`;

function discussion({ name }: GitProvider, request: Request, comments: Known<Comments>, diffs: Diffs | undefined, folder: string, act: Acting, me: string): ViewBlock[] {
  const write = request.state === 'opened' ? [column(act.comment(folder, request.number))] : [];
  const label = (text: string): ViewBlock => ({ type: 'text', id: 'comments', label: true, text });
  if (!comments.value) {
    return comments.problem ? write : [label('Comments'), { type: 'loading', text: 'Loading comments', bones: 'comments' }, ...write];
  }
  const { threads, more } = comments.value;
  const count = threads.reduce((total, thread) => total + thread.notes.length, 0);
  // The code stops at the line the thread is about.
  const block = (thread: Thread): ViewBlock => {
    const moved = thread.outdated === true || (thread.head !== undefined && thread.head !== '' && thread.head !== request.sha);
    const diff = !moved && thread.line ? snippet(diffs?.files.find((file) => file.path === thread.file)?.diff ?? '', thread.line, { before: 3, after: 0, old: thread.old }) : undefined;
    const notes = thread.notes.slice(-10);
    return {
      type: 'thread', ...(thread.file && { file: thread.file }), ...(thread.line && { line: thread.line }), ...(thread.resolved !== undefined && { resolved: thread.resolved }),
      ...(diff ? { diff } : moved && { outdated: true }),
      comments: notes.map(({ author, created, text, cut }) => {
        // A cut that lands inside a code block is closed, so the note after it reads as a note.
        const fence = (text.match(/^ {0,3}```/gm)?.length ?? 0) % 2 ? '\n```' : '';
        return { author, time: age(created), markdown: true, text: cut ? `${text}${fence}\n\nThe rest is on ${name}.` : text || 'No text' };
      }),
    };
  };
  const latest = (thread: Thread) => thread.notes.at(-1)!.created;
  const newest = [...threads].sort((a, b) => latest(b).localeCompare(latest(a))).slice(0, 30).map((thread) => ({ thread, block: block(thread) }));
  const shown = fitting(newest, Math.max(0, 72_000 - Buffer.byteLength(JSON.stringify(act.note(folder, request.number)))));
  // What waits for an answer comes first, then what was said, then what is settled.
  const order = ({ thread }: { thread: Thread }) => thread.resolved === false ? 0 : thread.resolved ? 2 : 1;
  const said = shown.reduce((total, { thread }) => total + Math.min(10, thread.notes.length), 0);
  return [
    label(count ? many(count, 'comment') : 'No comments yet'),
    ...(more ? [{ type: 'text' as const, quiet: true, text: `Some comments are only on ${name}.` }]
      : said < count ? [{ type: 'text' as const, quiet: true, text: `Only the newest ${said} are shown.` }] : []),
    ...shown.sort((a, b) => order(a) - order(b)).map((item) => item.block),
    ...act.outgoing(folder, request.number, me),
    ...write,
  ];
}

function changes(known: Known<Diffs>, open: string | undefined, review: Reviewing, folder: string, number: number): ViewBlock[] {
  if (!known.value) return known.problem ? [] : [{ type: 'loading', text: 'Loading changes', bones: 'list' }];
  const { files, more } = known.value;
  const notes = review.notes(folder, number, 36_000);
  // The open diff gets what the rows and the findings leave of the screen's limit. Each path is sent twice.
  const room = 84_000 - Buffer.byteLength(JSON.stringify(notes)) - files.reduce((used, file) => used + 2 * Buffer.byteLength(JSON.stringify(file.path)) + 140, 0);
  const rows = files.map((file, index): ViewRow => {
    const cut = file.path.lastIndexOf('/');
    const chosen = open === file.path;
    // Measured as it is sent, where a new line or a tab takes two bytes.
    const large = file.large || (chosen && Buffer.byteLength(JSON.stringify(file.diff)) > room);
    return {
      id: `f${index}`, title: named(file.path.slice(cut + 1), named(file.path, 'File', 256), 256), ...(cut > 0 && { meta: clip(file.path.slice(0, cut), 512) }),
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
