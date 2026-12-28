import { useNavigate } from '@tanstack/react-router';
import type { AgentSessionView } from '@yokai/workbench-contract';
import { paths } from '../../config/constants';
import { useHint } from '../shortcuts';
import { useUpdateAgentSession } from './data/agent-mutations';
import { useSessionPreview } from './preview-state';
import { isAsking } from './thread-status';

export type ThreadCommand = 'reply' | 'rename' | 'pin' | 'unread' | 'archive' | 'remove-worktree' | 'delete';

/** What a thread's row can do to it, in order. */
export const threadCommands = (session: AgentSessionView): ThreadCommand[] => ['reply', 'rename', 'pin', 'unread', 'archive',
  ...(session.worktree && !session.worktree.removed ? ['remove-worktree' as const] : []), 'delete'];

/** Why a command cannot act on this thread now. */
export function threadCommandBlock(session: AgentSessionView, command: ThreadCommand): string | undefined {
  const turn = session.turns.at(-1);
  const running = turn?.status === 'running';
  if (command === 'reply' && isAsking(turn)) return 'Answer the request first';
  if (command === 'archive' && running && !session.archived) return 'Stop the response first';
  if ((command === 'delete' || command === 'remove-worktree') && running) return 'Stop the response first';
  return undefined;
}

/** What a thread's menus and keys can do to it. */
export function useThreadCommands() {
  const navigate = useNavigate();
  const update = useUpdateAgentSession();
  const shortcuts: Partial<Record<ThreadCommand, string>> = {
    reply: useHint('thread.reply').text, rename: useHint('thread.rename').text, pin: useHint('thread.pin').text,
    unread: useHint('thread.unread').text, archive: useHint('thread.archive').text, delete: useHint('thread.delete').text,
  };

  function run(session: AgentSessionView, command: ThreadCommand) {
    if (threadCommandBlock(session, command)) return;
    const { setRenameRequest, setDeleteRequest, noteArchived } = useSessionPreview.getState();
    const sessionId = session.id;
    if (command === 'rename') setRenameRequest(sessionId);
    else if (command === 'delete') setDeleteRequest(sessionId);
    else if (command === 'remove-worktree') useSessionPreview.getState().setRemoveRequest(sessionId);
    else if (command === 'pin') update.mutate({ sessionId, pinned: !session.pinned });
    else if (command === 'unread') {
      useSessionPreview.getState().setKeptUnread(sessionId);
      update.mutate({ sessionId, unread: true });
    }
    else if (command === 'archive') {
      update.mutate({ sessionId, archived: !session.archived });
      if (!session.archived) noteArchived({ id: sessionId, title: session.title });
    } else {
      // The composer owns sending: it knows whether this agent can be resumed, queued or steered.
      void navigate({ to: paths.home, search: { session: sessionId } }).then(() => setTimeout(() =>
        document.querySelector<HTMLElement>('[aria-label="Message composer"] [role="textbox"]')?.focus(), 50));
    }
  }

  return { run, shortcuts, update };
}
