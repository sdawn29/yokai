import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { plainMentions } from '@yokai/workbench-contract';
import type { AgentSessionView, UndoFile } from '@yokai/workbench-contract';
import { Checkbox, CheckboxIndicator, ConfirmDialog, FileTypeIcon, InfoIcon, Loading, Notice } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { useAgentSnapshot } from '../data/agent-queries';
import { Counts, nameStart } from './changed-files';

const effects = { restore: 'Put back', delete: 'Deleted', none: 'Can’t be undone' };
/** A file someone else changed since starts unticked, so their work is kept unless you say so. */
const offered = ({ since, effect }: UndoFile) => !since && effect !== 'none';
/** A longer command is only counted. */
const shownCommand = 80;

/** Files change without the thread doing so, which is all the panes would otherwise go by. */
export function useRereadFiles() {
  const client = useQueryClient();
  return () => Promise.all([client.invalidateQueries({ queryKey: ['git'] }), client.invalidateQueries({ queryKey: ['workspace-changes'] })]);
}

function Files({ files, picked, disabled, onPick }: { files: readonly UndoFile[]; picked: ReadonlySet<string>; disabled: boolean; onPick(path: string): void }) {
  const names = files.map(({ path }) => path.slice(nameStart(path)));
  return <ul aria-label="Files to put back" className="-mx-2 my-0 grid list-none p-0 text-xs">
    {files.map(({ path, effect, since, added, removed }, index) => {
      const name = names[index]!;
      const shared = names.indexOf(name) !== names.lastIndexOf(name);
      const parent = path.slice(0, nameStart(path)).split('/').at(-2);
      const on = picked.has(path);
      return <li key={path} title={path}>
        <label className="flex min-h-7.5 min-w-0 items-center gap-2 rounded-control px-2 py-1 hover:bg-raised">
          <Checkbox aria-label={`Put back ${name}`} checked={on} disabled={disabled || effect === 'none'} onCheckedChange={() => onPick(path)} className="shrink-0"><CheckboxIndicator /></Checkbox>
          <FileTypeIcon path={path} />
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
            <code className="min-w-0 truncate bg-transparent p-0 font-mono">{shared && <span className="text-subtle">{parent}/</span>}{name}</code>
            {since && <span className="min-w-0 wrap-anywhere text-caution">{since.thread ? `Changed by “${since.thread}”` : 'You edited it since'}</span>}
          </span>
          <span className="shrink-0 text-subtle">{on || effect === 'none' ? effects[effect] : 'Kept'}</span>
          <span className="flex w-16 shrink-0 justify-end">{on && added !== undefined && removed !== undefined && <Counts added={added} removed={removed} />}</span>
        </label>
      </li>;
    })}
  </ul>;
}

/** Asks which files go back to how they were before a turn. The turns after it are undone with it. */
export function UndoDialog({ session, turnId, onClose, onUndone }: { session: AgentSessionView; turnId: string; onClose(): void; onUndone(): void }) {
  const reread = useRereadFiles();
  // Who is at work decides whether this can go ahead, so it is asked again when that changes.
  const running = useAgentSnapshot().data?.sessions.filter(({ turns }) => turns.at(-1)?.status === 'running').map(({ id }) => id).join();
  const found = useQuery({
    queryKey: ['undo', session.id, turnId, running], retry: false, gcTime: 0, staleTime: 0,
    queryFn: ({ signal }) => workbenchClient.agents.previewUndo({ sessionId: session.id, turnId }, { signal }),
    placeholderData: (previous) => previous,
  });
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const files = found.data?.files ?? [];
  const chosen = files.filter((file) => file.effect !== 'none' && offered(file) !== flipped.has(file.path));
  const undo = useMutation({
    mutationFn: () => workbenchClient.agents.undo({ sessionId: session.id, turnId, files: chosen.map(({ path, version }) => ({ path, version })) }),
    onSuccess: onUndone,
    // The files may be the reason, so the list is read again before another try.
    onError: () => found.refetch(),
    onSettled: reread,
  });
  const turns = session.turns.slice(session.turns.findIndex(({ id }) => id === turnId));
  const [line = ''] = plainMentions(turns[0]?.prompt ?? '').trim().split('\n');
  const message = line.trim().replace(/\.$/, '');
  const commands = turns.flatMap(({ toolCalls }) => toolCalls ?? []).flatMap(({ kind, command, status }) =>
    kind === 'execute' && command && (status === 'completed' || status === 'failed') ? [command] : []);
  const [command = ''] = commands;
  const busy = found.data?.busy;
  const failure = undo.error ?? found.error;
  return <ConfirmDialog open danger={false} long={files.length > 10} title={turns.length === 1 ? 'Undo the last turn’s changes?' : `Undo the last ${turns.length} turns’ changes?`}
    description={`Files go back to how they were before ${message ? `“${message.length > 60 ? `${message.slice(0, 60).trimEnd()}…` : message}”` : 'this message'}. The conversation stays.`}
    confirm={undo.error ? 'Try again' : `Undo ${chosen.length} ${chosen.length === 1 ? 'file' : 'files'}`} pending={undo.isPending} disabled={!chosen.length || Boolean(busy) || found.isFetching}
    onCancel={onClose} onConfirm={() => undo.mutate()}>
    <div className="mt-3 grid gap-3">
      {busy && <Notice tone="caution">“{busy}” is working in this folder. Wait for it to finish.</Notice>}
      {failure && <Notice>{failure.message}</Notice>}
      {found.isPending ? <Loading size="line">Reading the files</Loading>
        : found.data && (files.length ? <Files files={files} picked={new Set(chosen.map(({ path }) => path))} disabled={Boolean(busy) || undo.isPending} onPick={(path) => setFlipped((current) => {
          const next = new Set(current);
          if (!next.delete(path)) next.add(path);
          return next;
        })} /> : <p className="text-xs text-muted">These files are already as they were.</p>)}
      {found.data && commands.length > 0 && <p className="flex min-w-0 items-start gap-2 text-xs text-muted"><InfoIcon size={12} className="mt-[3px] shrink-0" />
        <span className="min-w-0 wrap-anywhere">{commands.length > 1 ? `${commands.length} commands ran. What they did outside these files stays.`
          : command.length > shownCommand || command.includes('\n') ? 'A command ran. What it did outside these files stays.'
            : <><code className="bg-transparent p-0 font-mono text-ink">{command}</code> ran. What it did outside these files stays.</>}</span></p>}
    </div>
  </ConfirmDialog>;
}
