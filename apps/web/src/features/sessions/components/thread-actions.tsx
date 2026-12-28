import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ActionMenu, CheckIcon, ComposeIcon, CopyIcon, DiffIcon, EllipsisIcon, TitleIcon, FolderIcon, LaptopIcon, SummaryIcon } from '@yokai/ui';
import type { AgentSessionView } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { useHint, useShortcut } from '../../shortcuts';
import { remote as fromDevice, workbenchClient } from '../../../platform/client';
import { useAgentSnapshot } from '../data/agent-queries';
import { useSessionPreview } from '../preview-state';
import { movesTo } from '../thread-moves';
import { useThreadCommands } from '../thread-commands';
import type { ThreadCommand } from '../thread-commands';
import { threadMenuItem } from './thread-menu';

export function ThreadActions({ session, title, onShow, onSummary, onError }: {
  session: AgentSessionView;
  /** What opens the menu, in place of an icon. */
  title?: ReactNode;
  /** Set where the Summary has no button of its own. */
  onSummary?(): void;
  onShow(tab: 'changes' | 'files'): void;
  onError(message: string): void;
}) {
  const navigate = useNavigate();
  const thread = useThreadCommands();
  const setMoveRequest = useSessionPreview((state) => state.setMoveRequest);
  const places = movesTo(session, useAgentSnapshot().data?.machines);
  const moves = fromDevice ? [] : places.map(({ machineId, name }, index) =>
    ({ value: `move:${machineId ?? ''}`, label: `Continue on ${name}`, icon: <LaptopIcon size={16} />, separated: index === 0 }));
  const reply = [...session.turns].reverse().find((turn) => turn.response)?.response;
  // The menu is gone by the time the text is copied, so its button says that it was.
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy(text: string) {
    try {
      await workbenchClient.agents.copyReplyCode(text);
      setCopied(true);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not copy.');
    }
  }

  function act(value: string) {
    if (value === 'summary') onSummary?.();
    else if (value === 'changes' || value === 'files') onShow(value);
    else if (value.startsWith('move:')) setMoveRequest({ sessionId: session.id, ...(value.length > 5 && { machineId: value.slice(5) }) });
    else if (value === 'copy-title') void copy(session.title);
    else if (value === 'copy-reply' && reply) void copy(reply);
    else if (value === 'new') void navigate({ to: paths.home, search: { session: 'new', project: session.projectId } });
    else thread.run(session, value as ThreadCommand);
  }

  useShortcut('thread.copyReply', reply ? () => { void copy(reply); } : undefined);
  useShortcut('thread.copyTitle', () => { void copy(session.title); });
  const shortcuts = {
    new: useHint('thread.new').text, changes: useHint('side.changes').text, files: useHint('side.files').text,
    'copy-reply': useHint('thread.copyReply').text, 'copy-title': useHint('thread.copyTitle').text,
  };
  const command = (value: ThreadCommand) => threadMenuItem(session, value, thread);

  return <>
    <ActionMenu label="Thread actions" triggerId="thread-actions" trigger={copied ? <CheckIcon size={16} className="ui-feedback" /> : title ?? <EllipsisIcon size={16} />}
      items={[
        { value: 'new', shortcut: shortcuts.new, label: 'New thread', icon: <ComposeIcon size={16} /> },
        ...(onSummary ? [{ value: 'summary', label: 'Summary', icon: <SummaryIcon size={16} /> }] : []),
        command('reply'), command('rename'), command('pin'), command('unread'),
        ...moves,
        { value: 'changes', shortcut: shortcuts.changes, label: 'Review changes', icon: <DiffIcon size={16} />, separated: true },
        { value: 'files', shortcut: shortcuts.files, label: 'Browse files', icon: <FolderIcon size={16} /> },
        { value: 'copy-reply', shortcut: shortcuts['copy-reply'], label: 'Copy last reply', icon: <CopyIcon size={16} />, separated: true, disabled: !reply,
          detail: reply ? undefined : 'No reply yet' },
        { value: 'copy-title', shortcut: shortcuts['copy-title'], label: 'Copy title', icon: <TitleIcon size={16} /> },
        command('archive'), ...(session.worktree && !session.worktree.removed ? [command('remove-worktree')] : []), command('delete'),
      ]}
      onAction={act} />
    <span role="status" className="sr-only">{copied ? 'Copied' : ''}</span>
  </>;
}
