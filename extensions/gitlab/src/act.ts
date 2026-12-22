/** Comments and approvals. Nothing is written unless its button was pressed. */
import type { ViewActionResult, ViewBlock } from '@yokai/sdk';
import { openProject, send, WriteProblem } from './gitlab';

const writes = {
  post: { path: 'notes', refused: 'GitLab refused the comment. Your text is kept.' },
  approve: { path: 'approve', refused: 'GitLab refused the approval.' },
  unapprove: { path: 'unapprove', refused: 'GitLab refused to revoke the approval.' },
};

export function acts() {
  /** How many comments were posted on a request. It names the field, so a posted one starts empty. */
  const posted = new Map<string, number>();
  const busy = new Set<string>();
  const key = (folder: string, iid: number) => `${folder}\n${iid}`;

  return {
    async action(folder: string, iid: number, id: string, args: unknown, values: Record<string, string | boolean>): Promise<ViewActionResult> {
      if (id !== 'post' && id !== 'approve' && id !== 'unapprove') return {};
      const at = key(folder, iid);
      const note = values[`note${posted.get(at) ?? 0}`];
      if (id === 'post' && (typeof note !== 'string' || !note.trim())) return { message: 'Write a comment first.' };
      if (busy.has(at)) return {};
      busy.add(at);
      try {
        // Under the host's limit on an action.
        const signal = AbortSignal.timeout(25_000);
        const project = await openProject(folder, signal);
        const fields: Record<string, string> = id === 'post' ? { body: note as string }
          : id === 'approve' ? { sha: String(args) } : {};
        await send(project, `merge_requests/${iid}/${writes[id].path}`, fields, signal);
        if (id === 'post') posted.set(at, (posted.get(at) ?? 0) + 1);
        return {};
      } catch (error) {
        if (!(error instanceof WriteProblem)) return { message: 'GitLab could not be reached. Nothing was posted.' };
        return { message: error.why === 'refused' ? writes[id].refused
          : error.why === 'conflict' ? 'New commits arrived. Refresh and approve again.'
            : 'GitLab did not answer. It may have gone through, so check before trying again.' };
      } finally {
        busy.delete(at);
      }
    },

    comment(folder: string, iid: number): ViewBlock[] {
      return [
        { type: 'field', id: `note${posted.get(key(folder, iid)) ?? 0}`, label: 'Comment', kind: 'textarea', value: '' },
        { type: 'actions', actions: [{ id: 'post', label: 'Post comment' }] },
      ];
    },
  };
}
