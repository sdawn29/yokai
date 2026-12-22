/** Comments and approvals. Nothing is written unless its button was pressed. */
import type { ViewActionResult, ViewBlock } from '@yokai/sdk';
import { openProject, send, WriteProblem } from './gitlab';

const writes = {
  post: { path: 'notes', refused: 'GitLab refused the comment. Your text is kept.' },
  approve: { path: 'approve', refused: 'GitLab refused the approval.' },
  unapprove: { path: 'unapprove', refused: 'GitLab refused to revoke the approval.' },
};

export function acts(refresh: () => void) {
  /** How many comments were posted on a request. It names the field, so a posted one starts empty. */
  const posted = new Map<string, number>();
  /** What is typed and not yet posted. The window forgets a field that leaves the screen. */
  const notes = new Map<string, string>();
  const busy = new Set<string>();
  const key = (folder: string, iid: number) => `${folder}\n${iid}`;
  const field = (at: string) => `note${posted.get(at) ?? 0}`;

  return {
    /** Called on every press on a request, before the screen changes. */
    keep(folder: string, iid: number, values: Record<string, string | boolean>) {
      const at = key(folder, iid);
      const note = values[field(at)];
      if (typeof note === 'string') notes.set(at, note);
    },

    note: (folder: string, iid: number) => notes.get(key(folder, iid)) ?? '',

    async action(folder: string, iid: number, id: string, args: unknown, values: Record<string, string | boolean>,
      cancelled: AbortSignal): Promise<ViewActionResult> {
      if (id !== 'post' && id !== 'approve' && id !== 'unapprove') return {};
      const at = key(folder, iid);
      const note = values[field(at)];
      if (id === 'post' && (typeof note !== 'string' || !note.trim())) return { message: 'Write a comment first.' };
      if (busy.has(at)) return {};
      busy.add(at);
      try {
        // Under the host's limit on an action.
        const signal = AbortSignal.timeout(25_000);
        const project = await openProject(folder, signal);
        const fields: Record<string, string> = id === 'post' ? { body: note as string }
          : id === 'approve' ? { sha: String(args) } : {};
        // Cancelled before it left.
        if (cancelled.aborted) return {};
        await send(project, `merge_requests/${iid}/${writes[id].path}`, fields, signal);
        if (id === 'post') {
          posted.set(at, (posted.get(at) ?? 0) + 1);
          notes.delete(at);
        }
        // A window that gave up on the action has to be told that it went through.
        if (cancelled.aborted) refresh();
        return {};
      } catch (error) {
        if (!(error instanceof WriteProblem)) return { message: 'GitLab could not be reached. Nothing was posted.' };
        return { message: error.why === 'unknown' ? 'GitLab did not answer. It may have gone through, so check before trying again.'
          : error.why === 'conflict' && id === 'approve' ? 'New commits arrived. Refresh and approve again.' : writes[id].refused };
      } finally {
        busy.delete(at);
      }
    },

    comment(folder: string, iid: number): ViewBlock[] {
      const at = key(folder, iid);
      return [
        { type: 'field', id: field(at), label: 'Comment', kind: 'textarea', value: notes.get(at) ?? '' },
        { type: 'actions', actions: [{ id: 'post', label: 'Post comment' }] },
      ];
    },
  };
}
