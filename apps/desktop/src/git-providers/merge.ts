/** Merging a request: the dialog that says what is merged and asks how, and the merge itself. */
import type { Preferences, ViewActionResult, ViewBlock } from '@yokai/workbench-contract';
import type { Data } from './data';
import { ProviderProblem, WriteProblem } from './provider';
import type { GitProvider, MergeMethod, Merging, Request } from './provider';
import { clip, named } from './text';

type Values = Record<string, string | boolean>;
type Form = { request: Request; merging: Merging; about: { checks?: string; approved?: string }; method: MergeMethod; title: string; description: string; remove: boolean };
type State = {
  form?: Form;
  running?: boolean;
  problem?: { tone: 'danger' | 'caution'; title: string; text: string; action?: { id: string; label: string } };
  /** New commits arrived while merging, and have not been looked at. */
  unread?: boolean;
  /** What became of the branch, once merged here. */
  branch?: 'deleted' | 'left';
};

const limitMs = 60_000;
const titleLength = 255;
const descriptionBytes = 8_000;

function outcome({ merging: { commits }, method, request: { target } }: Form) {
  const all = commits ? `${commits} ${commits === 1 ? 'commit' : 'commits'}` : 'The commits';
  const one = commits === 1;
  return method === 'squash' ? `${all} ${one ? 'becomes' : 'become'} one on ${target}.`
    : method === 'rebase' ? `${all} ${one ? 'is' : 'are'} added to the end of ${target}.` : `${all} ${one ? 'is' : 'are'} kept and joined to ${target}.`;
}

export function merges(data: Data, refresh: () => void, preferences: () => Preferences) {
  const all = new Map<string, State>();
  const of = (folder: string, number: number) => {
    const key = `${folder}\n${number}`;
    const found = all.get(key) ?? {};
    all.set(key, found);
    return found;
  };

  function dialog(provider: GitProvider, number: number, form: Form): ViewActionResult {
    const { request, merging, about, method } = form;
    const { branch, commits, state } = merging;
    const blocks: ViewBlock[] = [
      { type: 'list', id: 'what', label: 'What is merged', rows: [
        { id: 'branch', icon: 'branch', title: named(request.source, 'Branch', 256), ...(commits && { meta: `${commits} ${commits === 1 ? 'commit' : 'commits'}` }) },
        ...(about.checks ? [{ id: 'checks', icon: 'checks' as const, title: about.checks }] : []),
        ...(about.approved ? [{ id: 'approved', icon: 'user' as const, title: about.approved }] : []),
      ] },
      ...(state === 'optional' ? [{ type: 'notice' as const, tone: 'caution' as const, title: 'Not every check has passed', text: `${clip(request.target, 256)} does not require the ones that have not.` }] : []),
      { type: 'column', gap: 4, blocks: [
        ...(merging.methods.length > 1 ? [{ type: 'field' as const, id: 'method', label: 'How', kind: 'segments' as const, value: method, changes: true,
          options: merging.methods.map((value) => ({ value, label: provider.methods[value] })) }] : []),
        { type: 'text', quiet: true, text: clip(outcome(form), 1000) },
      ] },
      ...(method === 'squash' ? [{ type: 'field' as const, id: 'subject', label: 'Commit title', kind: 'text' as const, value: form.title },
        { type: 'field' as const, id: 'message', label: 'Description', kind: 'textarea' as const, value: form.description }] : []),
      ...(branch === 'ask' ? [{ type: 'field' as const, id: 'remove', label: 'Delete branch after merging', kind: 'switch' as const, value: form.remove,
        description: clip(`${request.source} on ${provider.name}. Your local branch stays.`, 500) }]
        : branch === 'deleted' ? [{ type: 'text' as const, quiet: true, text: `${provider.name} deletes the branch after merging. Your local branch stays.` }] : []),
      { type: 'footer', actions: [{ id: 'merge-cancel', label: 'Cancel' }, { id: 'merge-now', label: 'Merge', icon: 'merge', labelled: true, style: 'primary' }] },
    ];
    return { dialog: { title: named(`Merge ${provider.mark}${number} into ${request.target}`, 'Merge'), blocks } };
  }

  const keep = (form: Form, values: Values) => {
    const method = form.merging.methods.find((item) => item === values.method);
    if (method) form.method = method;
    if (typeof values.subject === 'string') form.title = values.subject.slice(0, titleLength);
    if (typeof values.message === 'string') form.description = clip(values.message, descriptionBytes);
    if (typeof values.remove === 'boolean') form.remove = values.remove;
  };

  /** Not awaited by the action, so the screen says at once that it runs, and how it went when that is known. */
  async function run(folder: string, number: number, now: State, form: Form) {
    const signal = AbortSignal.timeout(limitMs);
    let host = 'The host';
    const { request, merging, method, title, description } = form;
    try {
      const { value: at, data: known } = await data.open(folder, signal);
      host = at.provider.name;
      const removes = merging.branch === 'ask' && form.remove;
      const { left } = await at.provider.merge(at, number, { sha: request.sha, method, title: title.trim(), description, ...(removes && { remove: request.source }) }, signal);
      if (removes) now.branch = left ? 'left' : 'deleted';
      if (left) now.problem = { tone: 'caution', title: 'Merged, but the branch is still there', text: `${host} did not delete it.` };
      data.expire(folder);
      await known.request(number).renew();
    } catch (error) {
      const why = error instanceof WriteProblem ? error.why : undefined;
      now.unread = why === 'conflict';
      now.problem = why === 'conflict' ? { tone: 'danger', title: 'Not merged', text: 'New commits arrived. Read them, then merge again.', action: { id: 'merge-read', label: 'Show the new changes' } }
        : why === 'unknown' ? { tone: 'caution', title: `${host} did not answer`, text: 'It may have been merged. Check before trying again.', action: { id: 'merge-check', label: 'Check again' } }
          : { tone: 'danger', title: 'Not merged', text: error instanceof ProviderProblem ? `${error.at?.provider.name ?? host} could not be reached.`
            : `${host} refused the merge. The rules of ${clip(request.target, 256)} may have changed.` };
      data.expire(folder);
    }
    now.running = false;
    refresh();
  }

  return {
    /** Called on every press on a request, before the screen changes. */
    clear(folder: string, number: number) { of(folder, number).problem = undefined; },

    /** What the footer says and offers. `left` is how many things the page lists as in the way. */
    footer(folder: string, number: number, provider: GitProvider, request: Request, merging: Merging | undefined, left: { count: number; running: boolean }) {
      const { running, unread } = of(folder, number);
      const target = clip(request.target, 80);
      if (running) return { text: `Merging into ${target}`, busy: true, ready: false, actions: [] };
      // It is asked about apart from the page, so it can be of another commit for a moment.
      if (!merging || merging.sha !== request.sha) return undefined;
      const { state } = merging;
      if (state === 'denied') return { text: 'You need write access to merge', ready: false, actions: [] };
      if (state === 'queue') {
        return { text: `${target} merges through a queue`, ready: false, actions: request.link ? [{ id: 'queue', label: 'Open in browser', link: request.link }] : [] };
      }
      const why = unread ? 'Read the new commits first' : state === 'unknown' ? `${provider.name} is still checking this` : state === 'running' || (state === 'blocked' && left.running && left.count === 1) ? 'Waiting for required checks'
        : state !== 'blocked' && !request.draft ? '' : left.count ? `${left.count} ${left.count === 1 ? 'thing' : 'things'} left` : `${provider.name} does not allow it yet`;
      return { ...(unread && { first: true }), text: why || (state === 'optional' ? 'Can be merged' : 'Ready to merge'), ready: !why,
        actions: [{ id: 'merge', label: 'Merge', icon: 'merge' as const, labelled: true, ...(why ? { disabled: true } : { style: 'primary' as const }), args: request.sha }] };
    },

    problem(folder: string, number: number): ViewBlock[] {
      const { problem } = of(folder, number);
      return problem ? [{ type: 'notice', tone: problem.tone, title: problem.title, text: problem.text, ...(problem.action && { actions: [problem.action] }) }] : [];
    },

    branch: (folder: string, number: number) => of(folder, number).branch,

    async action(folder: string, number: number, id: string, args: unknown, values: Values, signal: AbortSignal): Promise<ViewActionResult> {
      const now = of(folder, number);
      if (id === 'merge-read') now.unread = false;
      if (id === 'merge-check' || id === 'merge-read') data.expire(folder);
      if (id === 'merge-cancel') return { close: true };
      if (now.running) return { close: true };
      const { value: { provider }, data: known } = await data.open(folder, signal);
      if (id === 'merge') {
        const [{ value: request }, { value: merging }] = await Promise.all([known.request(number).read(signal), known.merging(number).read(signal)]);
        if (request.sha !== args || merging.sha !== args || !merging.methods.length) return { message: 'This request changed. Look at it again.' };
        const checks = known.checks(number).peek().value;
        const by = known.approvals(number).peek().value?.by ?? [];
        const { requestMethod, requestDeleteBranch: remove } = preferences();
        now.form = { request, merging, method: merging.methods.find((method) => method === requestMethod) ?? merging.methods[0]!, title: named(merging.title, request.title, titleLength), description: clip(merging.description, descriptionBytes), remove,
          about: { ...(checks && { checks: checks.text }), ...(by.length && { approved: named(`Approved by ${by.join(', ')}`, 'Approved', 256) }) } };
        return dialog(provider, number, now.form);
      }
      const { form } = now;
      if (!form) return { close: true };
      if (id === 'method' || id === 'merge-now') keep(form, values);
      if (id === 'method') return dialog(provider, number, form);
      if (id === 'merge-now') {
        if (form.method === 'squash' && !form.title.trim()) return { message: 'Write a commit title first.' };
        now.form = undefined;
        now.running = true;
        void run(folder, number, now, form);
        return { close: true };
      }
      return {};
    },
  };
}
export type Merges = ReturnType<typeof merges>;
export const mergeActions = ['merge', 'method', 'merge-now', 'merge-cancel', 'merge-read', 'merge-check'];
