/** The Pull requests tab: what it shows for a folder, and what its buttons do. */
import { defaultPreferences, openWorkLimits, viewActionResult, viewContent, YokaiError } from '@yokai/workbench-contract';
import type { Confirmation, FailedRequest, GitAction, Preferences, ViewActionInput, ViewActionRequest, ViewActionResult } from '@yokai/workbench-contract';
import type { Reviews } from '../agents/review-run';
import { desktopLimits } from '../config/constants';
import { fitsJsonBudget } from '../shared/validation';
import { acts } from './act';
import { creating } from './create';
import { createData } from './data';
import { mergeActions, merges } from './merge';
import { reviews } from './review';
import { about, screen } from './screens';
import type { Place } from './screens';
import { Screens } from './shown';
import { ProviderProblem } from './provider';
import { clip } from './text';

/** What fetches or pushes with the person's Git, whose own settings and hooks then run. */
const runsGit: Record<string, GitAction> = { create: { type: 'push' }, submit: { type: 'push' }, review: { type: 'fetch' } };
const refreshMs = 250;

export function createPullRequests({ agents, changed, created, outdated, trusted, confirm, preferences = () => defaultPreferences }: {
  agents: Reviews;
  /** Says that what is shown changed, so an open tab reads it again. */
  changed(): void;
  /** Says that a request was opened with the form, and in which thread. */
  created?(folder: string, number: number, thread: string | undefined): void;
  /** Says that what the host said of a folder is old, as after a write. */
  outdated?(folder: string): void;
  /** Asks the person to trust the folder when they have not. */
  trusted(folder: string, action: GitAction): Promise<boolean>;
  confirm(question: Confirmation): Promise<boolean>;
  /** What the create and merge forms start with. */
  preferences?(): Preferences;
}) {
  let waiting: { again: boolean } | undefined;
  /** At once, then at most every 250 ms, so a screen that asks for another cannot spin. */
  const refresh = () => {
    if (waiting) {
      waiting.again = true;
      return;
    }
    const entry = waiting = { again: false };
    changed();
    setTimeout(() => {
      waiting = undefined;
      if (entry.again) refresh();
    }, refreshMs).unref();
  };

  const closing = new AbortController();
  const kept = createData(refresh, closing.signal);
  const data = { ...kept, expire(folder: string) {
    kept.expire(folder);
    outdated?.(folder);
  } };
  const review = reviews(agents, data, refresh);
  const act = acts(data, refresh);
  const merge = merges(data, refresh, preferences);
  const shown = new Screens();
  /** Where the person is, in each project. */
  const places = new Map<string, Place>();
  const place = (folder: string) => places.get(folder) ?? { whose: 'review', tab: 'overview' };
  const create = creating(agents, refresh, (folder, branch, number, thread) => {
    data.expire(folder);
    created?.(folder, number, thread);
    // Someone who has left the form is not pulled away from what they are reading.
    if (place(folder).create === branch) places.set(folder, { whose: 'yours', tab: 'overview', open: number, created: number });
  }, preferences);

  async function press(folder: string, { id, args, values, selected }: ViewActionInput, signal: AbortSignal, thread?: string): Promise<ViewActionResult> {
    const now = place(folder);
    if (now.open) {
      act.keep(folder, now.open, values);
      merge.clear(folder, now.open);
    }
    if (now.create) {
      const { leave, ...result } = create.action(folder, now.create, id, values, thread);
      if (leave) places.set(folder, { whose: now.whose, tab: 'overview' });
      return result;
    }
    if (id === 'create') {
      const branch = await create.open(folder, signal);
      if (branch) places.set(folder, { ...now, create: branch });
      return branch ? {} : { message: 'There is no branch to create a request from.' };
    }
    if (id === 'refresh' || id === 'retry') data.expire(folder);
    if (id === 'open' && typeof args === 'number') places.set(folder, { whose: now.whose, tab: 'overview', open: args });
    if (id === 'back') places.set(folder, { whose: now.whose, tab: 'overview' });
    if (id === 'whose') places.set(folder, { ...now, whose: values.whose === 'yours' ? 'yours' : 'review' });
    if (id === 'tab') places.set(folder, { ...now, tab: values.tab === 'changes' ? 'changes' : 'overview', sha: undefined });
    if (id === 'show') places.set(folder, { ...now, sha: undefined });
    if (id === 'file' && typeof args === 'string') places.set(folder, { ...now, file: now.file === args ? undefined : args });
    if (!now.open) return {};
    if (mergeActions.includes(id)) return merge.action(folder, now.open, id, args, values, signal);
    if (['post', 'repost', 'discard', 'approve', 'unapprove'].includes(id)) return act.action(folder, now.open, id, args);
    const facts = id === 'ask' || id === 'agent' ? await about(data, folder, now.open, signal).catch(() => []) : [];
    const { value: { provider } } = await data.open(folder, signal);
    return review.action(provider, folder, now.open, id, args, values, selected, facts);
  }

  /** Ends a call that takes too long. What it started goes on behind the screen. */
  async function limited<T>(signal: AbortSignal, call: (signal: AbortSignal) => Promise<T>) {
    const limit = AbortSignal.timeout(desktopLimits.viewCallMs);
    try {
      return await call(AbortSignal.any([signal, limit]));
    } catch (error) {
      if (signal.aborted) throw new YokaiError('CANCELLED', 'Operation cancelled');
      if (limit.aborted) throw new YokaiError('TIMEOUT', 'This took too long. Try again.');
      throw error;
    }
  }

  // Failures met before the tab was ever looked at. Its first look asks again, since a sign-in may have come between.
  // Only the first, or the tab and the new thread page would each keep setting the other off.
  const viewed = new Set<string>(), failedBefore = new Set<string>();

  return {
    /** Stops what is being read. What is being sent goes on, since stopping it would not say whether it arrived. */
    close: () => closing.abort(),

    /** Turns the tab to a request, as when a link to it is pressed. */
    show(folder: string, number: number) {
      places.set(folder, { whose: place(folder).whose, tab: 'overview', open: number });
      changed();
    },

    /** Without a folder the screen asks for a project. */
    async view(folder: string | undefined, signal: AbortSignal) {
      const key = folder ?? '';
      viewed.add(key);
      if (folder && failedBefore.delete(folder)) data.expire(folder);
      const blocks = await limited(signal, (each) => screen(folder, place(key), each, { data, review, act, merge, create }));
      // A host's text can be anything, so a screen is checked before the window gets it.
      const content = viewContent.safeParse({ blocks });
      if (!content.success) throw new YokaiError('INVALID_OUTPUT', 'This screen could not be shown.');
      return { ...content.data, revision: shown.store(key, 'view', content.data.blocks) };
    },

    /** The person's own open requests whose checks failed. A folder with no host that can be read has none. */
    async failed(folder: string | undefined, signal: AbortSignal): Promise<FailedRequest[]> {
      try {
        return await limited(signal, async (each) => {
          const { value: { provider }, data: project } = await data.open(folder, each);
          const { value: { requests, checks, me } } = await project.list.read(each);
          return requests.flatMap((item) => {
            const check = checks[item.sha];
            return item.author === me && check?.state === 'failed'
              ? [{ number: item.number, label: `${provider.mark}${item.number}`, noun: provider.noun, title: clip(item.title, 256), state: clip(check.text, 256) }] : [];
          }).slice(0, openWorkLimits.requests);
        });
      } catch (error) {
        if (folder && !viewed.has(folder)) failedBefore.add(folder);
        if (error instanceof ProviderProblem) return [];
        throw error;
      }
    },

    /** Questions are asked before the time an action has starts. */
    async action(folder: string | undefined, request: ViewActionRequest, signal: AbortSignal, thread?: string) {
      const key = folder ?? '';
      const { input, confirmation } = shown.resolve(key, request);
      if (!fitsJsonBudget(input, 126_976)) throw new YokaiError('INVALID_REQUEST', 'This is too much to send at once.');
      if (confirmation && !await confirm(confirmation)) return {};
      const git = runsGit[input.id];
      if (folder && git && !await trusted(folder, git)) throw new YokaiError('FORBIDDEN', 'Yokai fetches and pushes only in folders you trust.');
      signal.throwIfAborted();
      const result = viewActionResult.safeParse(await limited(signal, (each) => press(key, input, each, thread)));
      if (!result.success) throw new YokaiError('INVALID_OUTPUT', 'This screen could not be shown.');
      const { dialog, ...rest } = result.data;
      if (rest.close) shown.closeDialog(key);
      return { ...rest, ...(dialog && { dialog: { ...dialog, revision: shown.store(key, 'dialog', dialog.blocks) } }) };
    },
  };
}
export type PullRequests = ReturnType<typeof createPullRequests>;
