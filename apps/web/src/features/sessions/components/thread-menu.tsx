import { ArchiveIcon, CircleIcon, CornerDownLeftIcon, PencilIcon, PinIcon, TrashIcon, WorktreeIcon } from '@yokai/ui';
import type { ActionMenuItem } from '@yokai/ui';
import type { AgentSessionView } from '@yokai/workbench-contract';
import { threadCommandBlock } from '../thread-commands';
import type { ThreadCommand, useThreadCommands } from '../thread-commands';

const icons = { reply: CornerDownLeftIcon, rename: PencilIcon, pin: PinIcon, unread: CircleIcon, archive: ArchiveIcon, 'remove-worktree': WorktreeIcon, delete: TrashIcon };

/** One thread command as a menu row, off and saying why when it cannot run. */
export function threadMenuItem(session: AgentSessionView, command: ThreadCommand, thread: ReturnType<typeof useThreadCommands>): ActionMenuItem {
  const Icon = icons[command];
  const label = command === 'reply' ? 'Send follow-up' : command === 'rename' ? 'Rename' : command === 'pin' ? (session.pinned ? 'Unpin' : 'Pin')
    : command === 'unread' ? 'Mark unread' : command === 'archive' ? (session.archived ? 'Unarchive' : 'Archive') : command === 'remove-worktree' ? 'Remove worktree' : 'Delete thread';
  const detail = threadCommandBlock(session, command);
  return { value: command, label, icon: <Icon size={16} />, shortcut: thread.shortcuts[command], disabled: Boolean(detail), detail,
    separated: command === 'archive', danger: command === 'delete' };
}
