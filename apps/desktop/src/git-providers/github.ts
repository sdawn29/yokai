/** GitHub and GitHub Enterprise, through the person's signed in `gh`. */
import { setTimeout as wait } from 'node:timers/promises';
import type { Check, Comments, File, GitProvider, MergeMethod, Merging, Project, Request, Thread } from './provider';
import { WriteProblem } from './provider';
import { ask, created, parse, readProblem, writeProblem } from './tool';
import { clip, fits, list, named, number, optional, record, records, string, webLink } from './text';
import type { Record_ } from './text';

/** GitHub names no author when the account is gone, and shows it as this one. */
const user = (value: unknown) => string(optional(value).login) || 'ghost';
const nodes = (value: unknown) => list(optional(value).nodes).map(optional);

async function get(at: Project, endpoint: string, signal: AbortSignal) {
  const answer = await ask('gh', ['api', endpoint, '--hostname', at.host], signal);
  if (!answer.ok) throw readProblem(answer, github, at.host);
  return parse(answer.out, github, at.host);
}

/** One write under the repository, never tried again. `-f` sends text as it is, and `-F` a yes or no. */
async function send(at: Project, endpoint: string, fields: Record<string, string | boolean>, signal: AbortSignal, method: 'POST' | 'PUT' | 'DELETE' = 'POST') {
  const answer = await ask('gh', ['api', `repos/${at.path}/${endpoint}`, '--hostname', at.host, '--method', method,
    ...Object.entries(fields).flatMap(([name, value]) => [typeof value === 'string' ? '-f' : '-F', `${name}=${value}`])], signal);
  if (!answer.ok) throw writeProblem(answer, github, at.host);
  return answer.out;
}

type Variables = Record<string, string | number>;
const types = { string: 'String!', number: 'Int!' } as const;

/** Reads fields of the repository. `gh` fails when any part was refused, so what did arrive is still used. */
async function query(at: Project, fields: string, variables: Variables, signal: AbortSignal): Promise<Record_> {
  const [owner = '', name = ''] = at.path.split('/');
  const all: Variables = { owner, name, ...variables };
  const declared = Object.entries(all).map(([key, value]) => `$${key}: ${types[typeof value as 'string' | 'number']}`).join(', ');
  const answer = await ask('gh', ['api', 'graphql', '--hostname', at.host,
    '-f', `query=query(${declared}) { repository(owner: $owner, name: $name) { ${fields} } }`,
    ...Object.entries(all).flatMap(([key, value]) => [typeof value === 'string' ? '-f' : '-F', `${key}=${value}`])], signal);
  let data: unknown;
  try {
    data = optional(optional(JSON.parse(answer.out)).data).repository;
  } catch { /* Said below. */ }
  if (data && typeof data === 'object') return record(data);
  throw readProblem(answer, github, at.host);
}

/** Fields of one request. */
async function pull(at: Project, number: number, fields: string, signal: AbortSignal) {
  return record((await query(at, `pullRequest(number: $number) { ${fields} }`, { number }, signal)).pullRequest);
}

const base = `number title state isDraft url body createdAt updatedAt headRefName headRefOid baseRefName isCrossRepository totalCommentsCount
  author { login } reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } } } }`;
// Asked for on its own page only: working out conflicts for a whole list is slow.
const whole = `${base} mergeable changedFiles mergedAt mergedBy { login } mergeCommit { abbreviatedOid } labels(first: 20) { nodes { name } }`;
const rollup = 'commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }';

function request(item: Record_): Request {
  const id = number(item.number);
  const description = string(item.body).trim();
  const shown = clip(description, 4096);
  const link = webLink(item.url);
  const mergedAt = string(item.mergedAt);
  return {
    number: id, title: named(item.title, `#${id}`, 256), author: named(user(item.author), 'ghost'),
    state: item.state === 'MERGED' ? 'merged' : item.state === 'CLOSED' ? 'closed' : 'opened', sha: string(item.headRefOid),
    source: string(item.headRefName), target: string(item.baseRefName), created: string(item.createdAt), updated: string(item.updatedAt),
    comments: number(item.totalCommentsCount), description: shown, cut: shown !== description, draft: item.isDraft === true,
    ...((item.mergeable === 'CONFLICTING' || item.mergeable === 'MERGEABLE') && { conflicts: item.mergeable === 'CONFLICTING' }),
    ...(typeof item.changedFiles === 'number' && { files: String(item.changedFiles) }), ...(link && { link }),
    ...(mergedAt && { merged: { at: mergedAt, by: named(user(item.mergedBy), 'ghost'), commit: string(optional(item.mergeCommit).abbreviatedOid).slice(0, 12) } }),
    labels: nodes(item.labels).map(({ name }) => string(name)).filter(Boolean),
    // A team asked for a review has no login.
    reviewers: nodes(item.reviewRequests).map(({ requestedReviewer }) => string(optional(requestedReviewer).login)).filter(Boolean),
    fork: item.isCrossRepository === true,
  };
}

const states: Record<string, Check> = {
  SUCCESS: { text: 'Checks passed', state: 'on' }, FAILURE: { text: 'Checks failed', state: 'failed' }, ERROR: { text: 'Checks failed', state: 'failed' },
  PENDING: { text: 'Checks running', state: 'running' }, EXPECTED: { text: 'Checks expected', state: 'running' },
};
const failures = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'STARTUP_FAILURE', 'ACTION_REQUIRED', 'CANCELLED']);
const rollupOf = (item: Record_) => optional(optional(nodes(item.commits)[0]?.commit).statusCheckRollup);
const checkOf = (item: Record_): Check | undefined => {
  const state = string(rollupOf(item).state);
  return Object.hasOwn(states, state) ? states[state] : undefined;
};

function file(item: Record_, index: number): File {
  const diff = string(item.patch);
  const added = number(item.additions);
  const removed = number(item.deletions);
  // GitHub leaves the patch out when it is too large, and also when there is no text to show.
  const large = !diff ? added + removed > 0 : !fits(diff);
  return { path: named(item.filename, `File ${index + 1}`, 1024), diff: large ? '' : diff, large, added, removed, deleted: item.status === 'removed' };
}

function note(item: Record_) {
  const body = string(item.body);
  const text = clip(body, 2000);
  return { author: named(user(item.author), 'ghost'), created: string(item.submittedAt) || string(item.createdAt), text, cut: text !== body };
}

function thread(item: Record_): Thread | undefined {
  // Those of a review the person has not sent yet are theirs alone.
  const notes = nodes(item.comments).filter(({ state }) => state !== 'PENDING').map(note);
  if (!notes.length) return undefined;
  const line = item.subjectType === 'FILE' ? 0 : number(item.line) || number(item.originalLine);
  const path = string(item.path);
  return { resolved: item.isResolved === true, notes, ...(item.isOutdated === true && { outdated: true }),
    ...(path && { file: clip(path, 1024), ...(line && { line }), ...(line && item.diffSide === 'LEFT' && { old: true }) }) };
}

/** `HAS_HOOKS` is ready too. One that is behind has to take in its target first. */
const mergeStates: Record<string, Merging['state']> = { CLEAN: 'ready', HAS_HOOKS: 'ready', UNSTABLE: 'optional', UNKNOWN: 'unknown' };
const mayMerge = new Set(['WRITE', 'MAINTAIN', 'ADMIN']);
const mergeFields = `defaultBranchRef { name } squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed viewerDefaultMergeMethod deleteBranchOnMerge viewerPermission
  pullRequest(number: $number) { mergeStateStatus isMergeQueueEnabled headRefOid headRefName isCrossRepository commits { totalCount }
    viewerMergeHeadlineText(mergeType: SQUASH) viewerMergeBodyText(mergeType: SQUASH) }`;

export const github: GitProvider = {
  id: 'github', name: 'GitHub', tool: 'gh', noun: 'pull request', mark: '#', revokes: false,
  methods: { squash: 'Squash', merge: 'Merge commit', rebase: 'Rebase' },
  gone: 'GitHub no longer keeps this change.',
  headRef: (id) => `refs/pull/${id}/head`,

  async ready(at, signal) { await github.me(at, signal); },
  me: async (at, signal) => user(await get(at, 'user', signal)),
  main: async (at, signal) => string(optional((await query(at, 'defaultBranchRef { name }', {}, signal)).defaultBranchRef).name),

  async list(at, signal) {
    const page = (after?: string) => query(at, `defaultBranchRef { name } pullRequests(states: OPEN, first: 100${after ? ', after: $after' : ''},
      orderBy: { field: CREATED_AT, direction: DESC }) { pageInfo { hasNextPage endCursor } nodes { ${base} ${rollup} } }`, after ? { after } : {}, signal);
    const next = (from: Record_) => {
      const { hasNextPage, endCursor } = optional(optional(from.pullRequests).pageInfo);
      return hasNextPage === true ? string(endCursor) : '';
    };
    const first = await page();
    record(first.pullRequests);
    const second = next(first) ? await page(next(first)) : undefined;
    const items = [first, ...(second ? [second] : [])].flatMap((from) => nodes(from.pullRequests));
    const checks: Record<string, Check> = {};
    for (const item of items) {
      const check = checkOf(item);
      if (check) checks[string(item.headRefOid)] = check;
    }
    return { requests: items.map(request), checks, main: string(optional(first.defaultBranchRef).name), more: Boolean(second && next(second)) };
  },
  from: async (at, branch, signal) => nodes((await query(at,
    `pullRequests(states: OPEN, headRefName: $branch, first: 100) { nodes { ${base} } }`, { branch }, signal)).pullRequests).map(request),
  request: async (at, id, signal) => request(await pull(at, id, whole, signal)),

  async approvals(at, id, signal) {
    const [me, item] = await Promise.all([github.me(at, signal),
      pull(at, id, 'reviewDecision latestOpinionatedReviews(first: 100) { nodes { state author { login } } }', signal)]);
    const who = (state: string) => nodes(item.latestOpinionatedReviews).filter((review) => review.state === state).slice(0, 20).map((review) => user(review.author));
    const by = who('APPROVED');
    // GitHub says that one is missing, and not how many. Without a rule it says nothing.
    return { needed: item.reviewDecision === 'REVIEW_REQUIRED' || item.reviewDecision === 'CHANGES_REQUESTED', by, mine: by.includes(me), against: who('CHANGES_REQUESTED') };
  },
  async checks(at, id, signal) {
    const item = await pull(at, id, `commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { nodes {
      ... on CheckRun { name conclusion } ... on StatusContext { context state } } } } } } }`, signal);
    const check = checkOf(item);
    if (!check) return null;
    const failed = check.state === 'failed' ? nodes(rollupOf(item).contexts)
      .filter(({ conclusion, state }) => failures.has(string(conclusion) || string(state))).map(({ name, context }) => named(name ?? context, 'check')) : [];
    const link = webLink(`https://${at.host}/${at.path}/pull/${id}/checks`);
    return { ...check, failed, ...(link && { link }) };
  },
  async files(at, id, signal) {
    const files = records(await get(at, `repos/${at.path}/pulls/${id}/files?per_page=100`, signal));
    return { files: files.slice(0, 100).map(file), more: files.length >= 100 };
  },
  /** The newest hundred of each kind. ponytail: more would take a page at a time; the screen says some are missing. */
  async comments(at, id, signal): Promise<Comments> {
    const page = 'pageInfo { hasPreviousPage }';
    const item = await pull(at, id, `comments(last: 100) { ${page} nodes { body createdAt author { login } } }
      reviews(last: 100, states: [APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED]) { ${page} nodes { body createdAt submittedAt author { login } } }
      reviewThreads(last: 100) { ${page} nodes { isResolved isOutdated path line originalLine diffSide subjectType
        comments(last: 50) { nodes { body createdAt state author { login } } } } }`, signal);
    return {
      threads: [...nodes(item.comments).map((entry): Thread => ({ notes: [note(entry)] })),
        // One without words only holds the threads below, or an approval shown elsewhere.
        ...nodes(item.reviews).filter(({ body }) => string(body).trim()).map((entry): Thread => ({ notes: [note(entry)] })),
        ...nodes(item.reviewThreads).flatMap((entry) => thread(entry) ?? [])],
      more: [item.comments, item.reviews, item.reviewThreads].some((part) => optional(optional(part).pageInfo).hasPreviousPage === true),
    };
  },

  async merging(at, id, signal) {
    // GitHub works the answer out when it is first asked, which takes a moment.
    for (let tries = 0; ; tries++) {
      const answer = await query(at, mergeFields, { number: id }, signal);
      const item = record(answer.pullRequest);
      const said = mergeStates[string(item.mergeStateStatus)] ?? 'blocked';
      if (said === 'unknown' && tries < 3) {
        await wait(1500, undefined, { signal });
        continue;
      }
      const usual = string(answer.viewerDefaultMergeMethod).toLowerCase();
      const allowed: MergeMethod[] = [...(answer.squashMergeAllowed === true ? ['squash' as const] : []), ...(answer.mergeCommitAllowed === true ? ['merge' as const] : []),
        ...(answer.rebaseMergeAllowed === true ? ['rebase' as const] : [])];
      const source = string(item.headRefName);
      return {
        state: !mayMerge.has(string(answer.viewerPermission)) ? 'denied' : item.isMergeQueueEnabled === true ? 'queue' : allowed.length ? said : 'blocked',
        sha: string(item.headRefOid), methods: allowed.sort((a, b) => Number(b === usual) - Number(a === usual)),
        commits: number(optional(item.commits).totalCount), title: string(item.viewerMergeHeadlineText), description: string(item.viewerMergeBodyText),
        // A fork's branch is its owner's, and a default branch is not one to lose.
        branch: item.isCrossRepository === true || source === string(optional(answer.defaultBranchRef).name) ? 'kept' : answer.deleteBranchOnMerge === true ? 'deleted' : 'ask',
      };
    }
  },

  async comment(at, id, text, signal) { await send(at, `issues/${id}/comments`, { body: text }, signal); },
  /** GitHub takes an approval of an older commit, so the newest is asked for first. */
  async approve(at, id, sha, signal) {
    if (string((await pull(at, id, 'headRefOid', signal)).headRefOid) !== sha) throw new WriteProblem('conflict');
    await send(at, `pulls/${id}/reviews`, { event: 'APPROVE', commit_id: sha }, signal);
  },
  async merge(at, id, { sha, method, title, description, remove }, signal) {
    await send(at, `pulls/${id}/merge`, { sha, merge_method: method, ...(method === 'squash' && { commit_title: title, commit_message: description }) }, signal, 'PUT');
    if (!remove) return { left: false };
    // It is merged by now, so a branch that stays is no failure of that.
    return send(at, `git/refs/heads/${remove.split('/').map(encodeURIComponent).join('/')}`, {}, signal, 'DELETE').then(() => ({ left: false }), () => ({ left: true }));
  },
  /** Only a dismissal takes one back, which needs rights over the repository. The screen offers none. */
  async revoke() { throw new WriteProblem('refused'); },
  async create(at, { source, target, title, description, draft }, signal) {
    return created(await send(at, 'pulls', { head: source, base: target, title, body: description, draft }, signal), 'number');
  },
};
