import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ActionMenu, Button, Modal, CheckIcon, ComposeIcon, CopyIcon, DiffIcon, EllipsisIcon, FileTextIcon, TitleIcon,
  TrashIcon } from '@yokai/ui';
import type { AgentSession } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { usePreferences } from '../../../app/preferences';
import { useHint, useShortcut } from '../../shortcuts';
import { workbenchClient } from '../../../platform/client';
import { useDeleteAgentSession } from '../data/agent-mutations';
import { useSessionPreview } from '../preview-state';

export function ThreadActions({ session, onShow, onError }: {
  session: AgentSession;
  onShow(tab: 'changes' | 'files'): void;
  onError(message: string): void;
}) {
  const navigate = useNavigate();
  const remove = useDeleteAgentSession();
  const [menuOpen, setOpen] = useState(false);
  const requested = useSessionPreview((state) => state.deleteRequest === session.id);
  const setDeleteRequest = useSessionPreview((state) => state.setDeleteRequest);
  const { confirmDelete } = usePreferences();
  const open = confirmDelete && (menuOpen || requested);
  const running = session.turns.at(-1)?.status === 'running';
  const cancelId = 'delete-thread-cancel';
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
    if (value === 'delete') requestDelete();
    else if (value === 'changes' || value === 'files') onShow(value);
    else if (value === 'copy-title') void copy(session.title);
    else if (value === 'copy-reply' && reply) void copy(reply);
    else if (value === 'new') void navigate({ to: paths.home, search: { session: 'new', project: session.projectId } });
  }

  useShortcut('thread.copyReply', reply ? () => { void copy(reply); } : undefined);
  useShortcut('thread.copyTitle', () => { void copy(session.title); });
  useShortcut('thread.delete', running ? undefined : requestDelete);
  // Asked for outside this menu, with confirming turned off.
  useEffect(() => {
    if (!requested || confirmDelete) return;
    setDeleteRequest(undefined);
    if (!running) void deleteThread();
  });
  const shortcuts = {
    new: useHint('thread.new').text, changes: useHint('side.changes').text, files: useHint('side.files').text,
    'copy-reply': useHint('thread.copyReply').text, 'copy-title': useHint('thread.copyTitle').text, delete: useHint('thread.delete').text,
  };

  function close() {
    setOpen(false);
    setDeleteRequest(undefined);
    remove.reset();
  }

  function requestDelete() {
    if (confirmDelete) setOpen(true);
    else void deleteThread();
  }

  async function deleteThread() {
    try {
      await remove.mutateAsync({ sessionId: session.id });
      await navigate({ to: paths.home, search: { session: 'new', project: session.projectId }, replace: true });
    } catch (error) {
      // The dialog renders the error; without one, the page does.
      if (!confirmDelete) onError(error instanceof Error ? error.message : 'Could not delete the thread.');
    }
  }

  const triggerId = 'thread-actions';

  return <>
    <ActionMenu label="Thread actions" triggerId={triggerId} trigger={copied ? <CheckIcon size={16} className="ui-feedback" /> : <EllipsisIcon size={16} />}
      items={[
        { value: 'new', shortcut: shortcuts.new, label: 'New thread', icon: <ComposeIcon size={15} /> },
        { value: 'changes', shortcut: shortcuts.changes, label: 'Review changes', icon: <DiffIcon size={15} />, separated: true },
        { value: 'files', shortcut: shortcuts.files, label: 'Browse files', icon: <FileTextIcon size={15} /> },
        { value: 'copy-reply', shortcut: shortcuts['copy-reply'], label: 'Copy last reply', icon: <CopyIcon size={15} />, separated: true, disabled: !reply,
          detail: reply ? undefined : 'No reply yet' },
        { value: 'copy-title', shortcut: shortcuts['copy-title'], label: 'Copy title', icon: <TitleIcon size={15} /> },
        { value: 'delete', shortcut: shortcuts.delete, label: 'Delete thread', icon: <TrashIcon size={15} />, separated: true, danger: true, disabled: running,
          detail: running ? 'Stop the response first' : undefined },
      ]}
      onAction={act} />
    <span role="status" className="sr-only">{copied ? 'Copied' : ''}</span>
    <Modal title="Delete thread?" open={open} initialFocus={'#' + cancelId} finalFocus={'#' + triggerId} dismissible={!remove.isPending}
      onOpenChange={(next) => { if (!next) close(); }}>
      <p className="mt-3 text-ui text-muted wrap-anywhere">
        “{session.title}” and its saved messages will be permanently deleted. Project files stay on disk.
      </p>
      {remove.error && <p role="alert" className="mt-2 text-ui">{remove.error.message}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button id={cancelId} variant="secondary" disabled={remove.isPending} onClick={close}>Cancel</Button>
        <Button variant="danger" disabled={remove.isPending || running} onClick={() => { void deleteThread(); }}>Delete</Button>
      </div>
    </Modal>
  </>;
}
