/** The Pull requests tab: what it shows for a folder, and what its buttons do. */
import { viewActionResult, viewContent, YokaiError } from '@yokai/workbench-contract';
import type { Confirmation, GitAction, ViewActionInput, ViewActionRequest, ViewActionResult } from '@yokai/workbench-contract';
import type { Reviews } from '../agents/review-run';
import { desktopLimits } from '../config/constants';
import { fitsJsonBudget } from '../shared/validation';
import { acts } from './act';
import { creating } from './create';
import { createData } from './data';
import { reviews } from './review';
import { about, screen } from './screens';
import type { Place } from './screens';
import { Screens } from './shown';

/** What fetches or pushes with the person's Git, whose own settings and hooks then run. */
const runsGit: Record<string, GitAction> = { create: { type: 'push' }, submit: { type: 'push' }, review: { type: 'fetch' } };
const refreshMs = 250;

export function createPullRequests({ agents, changed, trusted, confirm }: {
  agents: Reviews;
  /** Says that what is shown changed, so an open tab reads it again. */
  changed(): void;
  /** Asks the person to trust the folder when they have not. */
  trusted(folder: string, action: GitAction): Promise<boolean>;
  confirm(question: Confirmation): Promise<boolean>;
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
  const data = createData(refresh, closing.signal);
  const review = reviews(agents, data, refresh);
  const act = acts(data, refresh);
  const shown = new Screens();
  /** Where the person is, in each project. */
  const places = new Map<string, Place>();
  const place = (folder: string) => places.get(folder) ?? { whose: 'review', tab: 'overview' };
  const create = creating(agents, refresh, (folder, branch, number) => {
    data.expire(folder);
    // Someone who has left the form is not pulled away from what they are reading.
    if (place(folder).create === branch) places.set(folder, { whose: 'yours', tab: 'overview', open: number, created: number });
  });

  async function press(folder: string, { id, args, values, selected }: ViewActionInput, signal: AbortSignal): Promise<ViewActionResult> {
    const now = place(folder);
    if (now.open) act.keep(folder, now.open, values);
    if (now.create) {
      const { leave, ...result } = create.action(folder, now.create, id, values);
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

  return {
    /** Stops what is being read. What is being sent goes on, since stopping it would not say whether it arrived. */
    close: () => closing.abort(),

    /** Without a folder the screen asks for a project. */
    async view(folder: string | undefined, signal: AbortSignal) {
      const key = folder ?? '';
      const blocks = await limited(signal, (each) => screen(folder, place(key), each, { data, review, act, create }));
      // A host's text can be anything, so a screen is checked before the window gets it.
      const content = viewContent.safeParse({ blocks });
      if (!content.success) throw new YokaiError('INVALID_OUTPUT', 'This screen could not be shown.');
      return { ...content.data, revision: shown.store(key, 'view', content.data.blocks) };
    },

    /** Questions are asked before the time an action has starts. */
    async action(folder: string | undefined, request: ViewActionRequest, signal: AbortSignal) {
      const key = folder ?? '';
      const { input, confirmation } = shown.resolve(key, request);
      if (!fitsJsonBudget(input, 126_976)) throw new YokaiError('INVALID_REQUEST', 'This is too much to send at once.');
      if (confirmation && !await confirm(confirmation)) return {};
      const git = runsGit[input.id];
      if (folder && git && !await trusted(folder, git)) throw new YokaiError('FORBIDDEN', 'Yokai fetches and pushes only in folders you trust.');
      signal.throwIfAborted();
      const result = viewActionResult.safeParse(await limited(signal, (each) => press(key, input, each)));
      if (!result.success) throw new YokaiError('INVALID_OUTPUT', 'This screen could not be shown.');
      const { dialog, ...rest } = result.data;
      if (rest.close) shown.closeDialog(key);
      return { ...rest, ...(dialog && { dialog: { ...dialog, revision: shown.store(key, 'dialog', dialog.blocks) } }) };
    },
  };
}
export type PullRequests = ReturnType<typeof createPullRequests>;
