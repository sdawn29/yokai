/** Comments and approvals. Nothing is written unless its button was pressed. */
import type { ViewActionResult, ViewBlock } from '@yokai/sdk';
import type { Data, ProjectData } from './data';
import { send, WriteProblem } from './gitlab';
import type { Project } from './gitlab';

type Values = Record<string, string | boolean>;
/** A comment that is on its way, or did not arrive. It stays on screen until GitLab's own list has it. */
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

const unanswered = 'GitLab did not answer. It may have gone through, so check before trying again.';
const unreached = 'GitLab could not be reached. Nothing was posted.';
const reason = (error: unknown, refused: string) => !(error instanceof WriteProblem) ? unreached : error.why === 'unknown' ? unanswered : refused;

export function acts(data: Data, refresh: () => void) {
  const all = new Map<string, Acts>();
  const of = (folder: string, iid: number) => {
    const key = `${folder}\n${iid}`;
    const found = all.get(key) ?? { taken: 0, note: '' };
    all.set(key, found);
    return found;
  };
  const field = (now: Acts) => `note${now.taken}`;

  /** Not awaited by the action, so the screen answers at once and says how it went when it is known. */
  async function write(folder: string, path: string, fields: Record<string, string>) {
    const signal = AbortSignal.timeout(45_000);
    const { value, data: known } = await data.open(folder, signal);
    await send(value as Project, path, fields, signal);
    return known;
  }

  async function post(folder: string, iid: number, now: Acts, outgoing: Outgoing) {
    try {
      const known: ProjectData = await write(folder, `merge_requests/${iid}/notes`, { body: outgoing.text });
      outgoing.status = 'sent';
      refresh();
      await known.comments(iid).renew();
      if (now.outgoing === outgoing) now.outgoing = undefined;
    } catch (error) {
      outgoing.status = 'failed';
      outgoing.why = reason(error, 'GitLab refused the comment.');
    }
    refresh();
  }

  async function approve(folder: string, iid: number, now: Acts, id: 'approve' | 'unapprove', commit: unknown) {
    try {
      const known = await write(folder, `merge_requests/${iid}/${id}`, id === 'approve' ? { sha: String(commit) } : {});
      await known.approvals(iid).renew();
    } catch (error) {
      now.problem = error instanceof WriteProblem && error.why === 'conflict' && id === 'approve' ? 'New commits arrived. Read them, then approve again.'
        : reason(error, id === 'approve' ? 'GitLab refused the approval.' : 'GitLab refused to revoke the approval.');
      data.expire(folder);
    }
    now.approving = false;
    refresh();
  }

  return {
    /** Called on every press on a request, before the screen changes. */
    keep(folder: string, iid: number, values: Values) {
      const now = of(folder, iid);
      const note = values[field(now)];
      if (typeof note === 'string') now.note = note;
      now.problem = undefined;
    },

    note: (folder: string, iid: number) => of(folder, iid).note,
    approving: (folder: string, iid: number) => Boolean(of(folder, iid).approving),

    action(folder: string, iid: number, id: string, args: unknown): ViewActionResult {
      const now = of(folder, iid);
      if (id === 'post') {
        if (!now.note.trim()) return { message: 'Write a comment first.' };
        if (now.outgoing) return { message: now.outgoing.status === 'failed' ? 'Try the last comment again or discard it first.' : 'Your last comment is still on its way.' };
        now.outgoing = { text: now.note, status: 'sending' };
        now.note = '';
        now.taken++;
        void post(folder, iid, now, now.outgoing);
      }
      if (id === 'repost' && now.outgoing?.status === 'failed') {
        now.outgoing = { text: now.outgoing.text, status: 'sending' };
        void post(folder, iid, now, now.outgoing);
      }
      if (id === 'discard' && now.outgoing?.status === 'failed') now.outgoing = undefined;
      if ((id === 'approve' || id === 'unapprove') && !now.approving) {
        now.approving = true;
        void approve(folder, iid, now, id, args);
      }
      return {};
    },

    /** Why an approval did not happen, until the next press. */
    problem(folder: string, iid: number): ViewBlock[] {
      const { problem } = of(folder, iid);
      return problem ? [{ type: 'notice', tone: 'danger', title: 'The approval did not go through', text: problem }] : [];
    },

    /** The comment on its way, in place of the one GitLab will list. */
    outgoing(folder: string, iid: number, me: string): ViewBlock[] {
      const { outgoing } = of(folder, iid);
      if (!outgoing) return [];
      return [
        { type: 'thread', comments: [{ author: me, time: outgoing.status === 'failed' ? 'not posted' : 'just now', text: outgoing.text,
          ...(outgoing.status === 'sending' && { sending: true }) }] },
        ...(outgoing.status === 'failed' ? [{ type: 'notice' as const, tone: 'danger' as const, title: 'Your comment was not posted', text: outgoing.why!,
          actions: [{ id: 'repost', label: 'Try again' }, { id: 'discard', label: 'Discard' }] }] : []),
      ];
    },

    comment(folder: string, iid: number): ViewBlock[] {
      const now = of(folder, iid);
      return [
        { type: 'field', id: field(now), label: 'Add a comment', kind: 'textarea', value: now.note },
        { type: 'actions', actions: [{ id: 'post', label: 'Post comment' }] },
      ];
    },
  };
}
export type Acting = ReturnType<typeof acts>;
