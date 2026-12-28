import { useState } from 'react';
import { Button, IconButton, Loading, Modal, Notice, PencilIcon, Textarea, TextField, CheckIcon } from '@yokai/ui';
import type { GitAction, WorkspaceScope } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../../platform/client';

export interface CommitOptions { push?: boolean; newBranch?: string }

/** The message being written for the next commit, and the commit itself. */
export function useCommit(scope: WorkspaceScope, folder: string | undefined, run: (folder: string, action: GitAction) => Promise<boolean>) {
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();
  /** An agent can write the message when it is left empty. */
  const canWrite = scope.kind === 'thread';

  /** Without files, for all the thread's work. */
  async function write(paths?: string[]) {
    if (!folder || scope.kind !== 'thread') return undefined;
    setError(undefined);
    setPending('The agent is writing the message');
    try {
      const written = await workbenchClient.agents.writeCommitMessage({ sessionId: scope.sessionId, folder, ...(paths && { paths }) });
      setMessage(written);
      return written;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The message could not be written.');
      return undefined;
    } finally {
      setPending(undefined);
    }
  }
  /** Whether the files were committed. */
  async function commit(paths: string[], { push, newBranch }: CommitOptions = {}) {
    if (!folder || pending) return false;
    const text = message.trim() || await write(paths);
    if (!text) return false;
    setError(undefined);
    setPending('Committing');
    const done = await run(folder, { type: 'commit', paths, message: text, push, newBranch });
    setPending(undefined);
    if (done) setMessage('');
    return done;
  }
  return { message, setMessage, pending, error, canWrite, write, commit };
}

export function CommitBox({ commit, disabled, tall, onWrite, onCommit }: {
  commit: ReturnType<typeof useCommit>;
  /** For a phone, where the text is larger. */
  tall?: boolean;
  /** No file is included. */
  disabled: boolean;
  onWrite(): void;
  onCommit(): void;
}) {
  const waiting = Boolean(commit.pending);
  return <div className="grid gap-1">
    <div className="relative">
      <Textarea aria-label="Commit message" rows={2} value={commit.message} readOnly={waiting} onChange={(event) => commit.setMessage(event.currentTarget.value)}
        className={`${tall ? 'h-24!' : 'h-14!'} min-h-0! text-xs ${commit.canWrite ? 'pe-9!' : ''}`} placeholder={commit.canWrite ? 'Message, or leave empty for the agent to write' : 'Message'}
        onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); onCommit(); } }} />
      {commit.canWrite && <IconButton label="Write the message now" className="absolute! end-1 top-1" disabled={disabled || waiting} onClick={onWrite}><PencilIcon size={16} /></IconButton>}
    </div>
    {commit.pending && <Loading size="line" className="px-1">{commit.pending}</Loading>}
    {commit.error && <Notice form="line" className="px-1">{commit.error}</Notice>}
  </div>;
}

export function NewBranchDialog({ open, onClose, onCommit }: { open: boolean; onClose(): void; onCommit(name: string): void }) {
  const [name, setName] = useState('');
  const submit = () => { if (name.trim()) { onCommit(name.trim()); setName(''); } };
  return <Modal title="Commit to a new branch" open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <div className="mt-3"><TextField label="Branch name" value={name} autoFocus onChange={(event) => setName(event.currentTarget.value)}
      onKeyDown={(event) => { if (event.key === 'Enter') submit(); }} /></div>
    <div className="mt-4 flex justify-end gap-2">
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={!name.trim()} onClick={submit}><CheckIcon size={16} />Commit</Button>
    </div>
  </Modal>;
}
