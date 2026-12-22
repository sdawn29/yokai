import { useState } from 'react';
import { BranchIcon, Button, Checkbox, CheckboxIndicator, FileTypeIcon, Modal, StatusLabel, TextareaField, TextField, Notice, Loading } from '@yokai/ui';
import { splitName } from '../workspace-names';
import { Counts, Totals } from './counts';
import type { ChangedFile } from './types';

export interface CommitRequest { message: string; push?: boolean; newBranch?: string }

export function CommitDialog({ open, onClose, agentWorking, branch, defaultBranch, canPush, canWrite, pending, error, files, included, onToggle, message, onMessage, onWrite, onCommit }: {
  open: boolean;
  onClose(): void;
  agentWorking: boolean;
  branch: string;
  defaultBranch: boolean;
  canPush: boolean;
  /** An agent can write the message when it is left empty. */
  canWrite: boolean;
  /** What is happening, while the dialog waits. */
  pending?: string;
  error?: string;
  files: readonly ChangedFile[];
  included(file: ChangedFile): boolean;
  onToggle(file: ChangedFile): void;
  message: string;
  onMessage(value: string): void;
  /** Has the agent put a message in the box, to read before committing. */
  onWrite(): void;
  onCommit(request: CommitRequest): void;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const chosen = files.filter(included);
  const blocked = Boolean(pending) || !chosen.length || (!canWrite && !message.trim()) || (naming && !name.trim());
  const commit = (push?: boolean) => { if (!blocked) onCommit({ message, push, newBranch: naming ? name.trim() : undefined }); };
  return <Modal title="Commit changes" open={open} onOpenChange={(next) => { if (!next) { setNaming(false); onClose(); } }}>
    <div className="mt-2 flex items-center gap-2 text-ui"><BranchIcon size={16} /><span className="min-w-0 truncate font-mono">{branch}</span>
      {defaultBranch && <StatusLabel indicator="attention" tint>Default branch</StatusLabel>}</div>
    {agentWorking && <p className="m-0 mt-2 text-xs text-caution">An agent is working here and may still be editing.</p>}
    <div className="mt-3 flex items-center justify-between text-xs text-subtle"><span>{chosen.length} of {files.length} files</span><Totals files={chosen} /></div>
    <ul aria-label="Files to commit" className="m-0 mt-1 max-h-40 list-none overflow-auto rounded-field border border-line p-0">
      {files.map((file, index) => <li key={file.path} className={`flex min-h-control items-center gap-2 px-3 text-xs ${index ? 'rule-t' : ''}`}>
        <Checkbox aria-label={`Include ${file.name}`} checked={included(file)} onCheckedChange={() => onToggle(file)} className="shrink-0"><CheckboxIndicator /></Checkbox>
        <FileTypeIcon path={file.name} />
        <span className="shrink-0 font-mono">{splitName(file.name).base}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-subtle">{splitName(file.name).folder}</span>
        <Counts added={file.added} removed={file.removed} />
      </li>)}
    </ul>
    {naming && <div className="mt-3"><TextField label="New branch name" value={name} autoFocus onChange={(event) => setName(event.currentTarget.value)} /></div>}
    <div className="mt-3"><TextareaField label={canWrite ? 'Message, optional' : 'Message'} placeholder={canWrite ? 'Leave empty to have the agent write it' : 'Describe the change'}
      rows={3} value={message} onChange={(event) => onMessage(event.currentTarget.value)}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) commit(); }} /></div>
    {canWrite && <div className="mt-2 flex justify-end">
      <Button variant="secondary" disabled={Boolean(pending) || !chosen.length} onClick={onWrite}>Write message</Button>
    </div>}
    {pending && <Loading size="line" className="mt-2">{pending}</Loading>}
    {error && <Notice className="mt-3" title="The commit failed">{error}</Notice>}
    <div className="mt-4 flex flex-wrap justify-end gap-2">
      <Button className="me-auto aria-pressed:bg-selected" aria-pressed={naming} disabled={Boolean(pending)} onClick={() => setNaming(!naming)}>New branch</Button>
      <Button variant="secondary" onClick={() => { setNaming(false); onClose(); }}>Cancel</Button>
      {canPush && <Button variant="secondary" disabled={blocked} onClick={() => commit(true)}>Commit and push</Button>}
      <Button variant="primary" disabled={blocked} onClick={() => commit()}>Commit</Button>
    </div>
  </Modal>;
}
