import { changedFiles, turnPatches } from '@yokai/workbench-contract';
import { useMemo, useState } from 'react';
import type { AgentTurnView, TurnPatch } from '@yokai/workbench-contract';
import { Button, ChevronRightIcon, FileTypeIcon, Notice, Loading } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { turnStamp, useTurnDetails } from '../data/turn-details';
import { DiffTable, DiffViewSwitch } from './tool-diff';

function Counts({ added, removed }: { added: number; removed: number }) {
  return <span className="shrink-0 tabular-nums">
    <span className="text-positive">+{added}</span> <span className="text-danger">−{removed}</span>
  </span>;
}

export function PatchView({ patch, view: forced }: { patch: TurnPatch; view?: 'unified' | 'split' }) {
  const chosen = useLayout((state) => state.diffView);
  const view = forced ?? chosen;
  return <>
    {patch.metadata.map((line) => <p key={line} className="px-3 py-1 text-xs wrap-anywhere text-muted">{line}</p>)}
    {patch.hunks.map(({ key, lines }) => <div key={key}>
      <p className="bg-raised px-3 py-1 font-mono text-caption wrap-anywhere text-subtle">{key}</p>
      <DiffTable view={view} sections={[{ key, lines }]} expanded={new Set()} toggle={() => undefined} activeChange={-1} />
    </div>)}
  </>;
}

type PatchSummary = NonNullable<AgentTurnView['patches']>[number];

function PatchLines({ sessionId, turn, path }: { sessionId: string; turn: AgentTurnView; path: string }) {
  const details = useTurnDetails({ sessionId, turnId: turn.id }, turnStamp(turn), true);
  const patch = useMemo(() => turnPatches(details.data?.turnDiff)?.find((entry) => entry.path === path), [details.data, path]);
  if (!patch) return details.error ? <Notice role="status" form="line" className="px-3 py-1">Couldn’t load these changes. {details.error.message}</Notice>
    : <Loading size="line" className="px-3 py-1">Loading changes</Loading>;
  return <div tabIndex={0} role="region" aria-label={`Turn diff for ${path}`} className="max-h-80 overflow-auto">
    <PatchView patch={patch} />
  </div>;
}

export function PatchRow({ sessionId, turn, patch }: { sessionId: string; turn: AgentTurnView; patch: PatchSummary }) {
  const [open, setOpen] = useState(false);
  return <li className="min-w-0">
    <Button title={patch.path} aria-label={`Changes in ${patch.path}`} aria-expanded={open} onClick={() => setOpen(!open)}
      className="w-full min-w-0 justify-start gap-2 px-2 text-start text-xs font-normal">
      <ChevronRightIcon size={12} className={`motion-safe:transition-transform ${open ? 'rotate-90' : ''}`} />
      <FileTypeIcon path={patch.path} />
      <code className="min-w-0 truncate bg-transparent p-0 font-mono">{patch.path}</code>
      {patch.status !== 'M' && <span className="text-subtle">{patch.status === 'A' ? 'New' : 'Deleted'}</span>}
      <span className="ms-auto"><Counts added={patch.added} removed={patch.removed} /></span>
    </Button>
    {open && <div className="reveal-detail min-w-0">
      <div className="px-2 py-1"><DiffViewSwitch /></div>
      <PatchLines sessionId={sessionId} turn={turn} path={patch.path} />
    </div>}
  </li>;
}

/** Splits a path at its file name, whichever separator it uses. */
function nameStart(path: string) {
  return Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
}

export function ChangedFiles({ turn, onViewChanges }: { turn: AgentTurnView; onViewChanges(): void }) {
  const files: { path: string; added?: number; removed?: number }[] = turn.patches ?? changedFiles(turn.toolCalls ?? []);
  const limited = turn.patchesUnavailable;
  if (!files.length) return limited ? <p className="text-xs text-muted">Turn diff unavailable.</p> : null;
  const counted = files.filter((file) => file.added !== undefined);
  const names = files.map(({ path }) => path.slice(nameStart(path)));
  return <section aria-label="Changed files" className="min-w-0 overflow-hidden rounded-field bg-panel text-xs">
    <div className="rule-b flex min-h-9 items-center gap-2 px-3 py-1">
      <span className="font-semibold">{files.length === 1 ? '1 file changed' : `${files.length} files changed`}</span>
      {counted.length > 0 && <Counts added={counted.reduce((total, file) => total + file.added!, 0)}
        removed={counted.reduce((total, file) => total + file.removed!, 0)} />}
      <Button variant="secondary" className="ms-auto h-6 min-h-6 shrink-0 px-2 text-xs" onClick={onViewChanges}>View changes</Button>
    </div>
    {limited && <p className="px-3 py-1 text-muted">Turn diff unavailable. Showing recorded edits.</p>}
    <ul className="p-1">{files.map(({ path, added, removed }, index) => {
      // A folder is shown only to tell apart two files of the same name.
      const shared = names.indexOf(names[index]!) !== names.lastIndexOf(names[index]!);
      return <li key={path} title={path} className="flex h-7.5 min-w-0 items-center gap-2 px-2">
        <FileTypeIcon path={path} />
        <code className="min-w-0 truncate bg-transparent p-0 font-mono">
          {shared && <span className="text-subtle">{path.slice(0, nameStart(path))}</span>}{names[index]}
        </code>
        {added !== undefined && removed !== undefined && <span className="ms-auto"><Counts added={added} removed={removed} /></span>}
      </li>;
    })}</ul>
  </section>;
}
