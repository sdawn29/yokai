/** Comments and approvals. Nothing is written unless its button was pressed. */
import type { ViewActionResult, ViewBlock } from '@yokai/workbench-contract';
import type { Data } from './data';
import { ProviderProblem, WriteProblem } from './provider';

type Values = Record<string, string | boolean>;
/** A comment that is on its way, or did not arrive. It stays on screen until the host's own list has it. */
type Outgoing = { text: string; status: 'sending' | 'sent' | 'failed'; why?: string };
type Acts = {
  /** How many comments were taken. It names the field, so the next one starts empty. */
  taken: number;
  /** What is typed and not yet posted. The window forgets a field that leaves the screen. */
  note: string;
  outgoing?: Outgoing;
  approving?: boolean;
  problem?: string;
};

const reason = (error: unknown, host: string, refused: string) => !(error instanceof WriteProblem)
  ? `${error instanceof ProviderProblem && error.at ? error.at.provider.name : host} could not be reached. Nothing was posted.`
  : error.why === 'unknown' ? `${host} did not answer. It may have gone through, so check before trying again.` : refused;

const limitMs = 45_000;

export function acts(data: Data, refresh: () => void) {
  const all = new Map<string, Acts>();
  const of = (folder: string, number: number) => {
    const key = `${folder}\n${number}`;
    const found = all.get(key) ?? { taken: 0, note: '' };
    all.set(key, found);
    return found;
  };
  const field = (now: Acts) => `note${now.taken}`;

  /** Not awaited by the action, so the screen answers at once and says how it went when it is known. */
  async function post(folder: string, number: number, now: Acts, outgoing: Outgoing) {
    const signal = AbortSignal.timeout(limitMs);
    let host = 'The host';
    try {
      const { value: at, data: known } = await data.open(folder, signal);
      host = at.provider.name;
      await at.provider.comment(at, number, outgoing.text, signal);
      outgoing.status = 'sent';
      refresh();
      await known.comments(number).renew();
      if (now.outgoing === outgoing) now.outgoing = undefined;
    } catch (error) {
      outgoing.status = 'failed';
      outgoing.why = reason(error, host, `${host} refused the comment.`);
    }
    refresh();
  }

  async function approve(folder: string, number: number, now: Acts, id: 'approve' | 'unapprove', commit: unknown) {
    const signal = AbortSignal.timeout(limitMs);
    let host = 'The host';
    try {
      const { value: at, data: known } = await data.open(folder, signal);
      host = at.provider.name;
      await (id === 'approve' ? at.provider.approve(at, number, String(commit), signal) : at.provider.revoke(at, number, signal));
      await known.approvals(number).renew();
      // It may be what a merge was waiting for.
      data.expire(folder);
    } catch (error) {
      now.problem = error instanceof WriteProblem && error.why === 'conflict' && id === 'approve' ? 'New commits arrived. Read them, then approve again.'
        : reason(error, host, id === 'approve' ? `${host} refused the approval.` : `${host} refused to revoke the approval.`);
      data.expire(folder);
    }
    now.approving = false;
    refresh();
  }

  return {
    /** Called on every press on a request, before the screen changes. */
    keep(folder: string, number: number, values: Values) {
      const now = of(folder, number);
      const note = values[field(now)];
      if (typeof note === 'string') now.note = note;
      now.problem = undefined;
    },

    note: (folder: string, number: number) => of(folder, number).note,
    approving: (folder: string, number: number) => Boolean(of(folder, number).approving),

    action(folder: string, number: number, id: string, args: unknown): ViewActionResult {
      const now = of(folder, number);
      if (id === 'post') {
        if (!now.note.trim()) return { message: 'Write a comment first.' };
        if (now.outgoing) return { message: now.outgoing.status === 'failed' ? 'Try the last comment again or discard it first.' : 'Your last comment is still on its way.' };
        now.outgoing = { text: now.note, status: 'sending' };
        now.note = '';
        now.taken++;
        void post(folder, number, now, now.outgoing);
      }
      if (id === 'repost' && now.outgoing?.status === 'failed') {
        now.outgoing = { text: now.outgoing.text, status: 'sending' };
        void post(folder, number, now, now.outgoing);
      }
      if (id === 'discard' && now.outgoing?.status === 'failed') now.outgoing = undefined;
      if ((id === 'approve' || id === 'unapprove') && !now.approving) {
        now.approving = true;
        void approve(folder, number, now, id, args);
      }
      return {};
    },

    /** Why an approval did not happen, until the next press. */
    problem(folder: string, number: number): ViewBlock[] {
      const { problem } = of(folder, number);
      return problem ? [{ type: 'notice', tone: 'danger', title: 'The approval did not go through', text: problem }] : [];
    },

    /** The comment on its way, in place of the one the host will list. */
    outgoing(folder: string, number: number, me: string): ViewBlock[] {
      const { outgoing } = of(folder, number);
      if (!outgoing) return [];
      return [
        { type: 'thread', comments: [{ author: me, time: outgoing.status === 'failed' ? 'not posted' : 'just now', text: outgoing.text,
          ...(outgoing.status === 'sending' && { sending: true }) }] },
        ...(outgoing.status === 'failed' ? [{ type: 'notice' as const, tone: 'danger' as const, title: 'Your comment was not posted', text: outgoing.why!,
          actions: [{ id: 'repost', label: 'Try again' }, { id: 'discard', label: 'Discard' }] }] : []),
      ];
    },

    comment(folder: string, number: number): Extract<ViewBlock, { type: 'field' | 'actions' }>[] {
      const now = of(folder, number);
      return [
        { type: 'field', id: field(now), label: 'Add a comment', kind: 'textarea', value: now.note },
        { type: 'actions', actions: [{ id: 'post', label: 'Post comment' }] },
      ];
    },
  };
}
export type Acting = ReturnType<typeof acts>;
