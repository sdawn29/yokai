import { changedFiles } from '@yokai/workbench-contract';
import { useMemo, useState } from 'react';
import type { AgentTurn } from '@yokai/workbench-contract';
import { Button, ChevronRightIcon, FileTypeIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { turnPatches } from './turn-diff';
import type { TurnPatch } from './turn-diff';
import { countChanges, DiffTable, DiffViewSwitch } from './tool-diff';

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

export function PatchRow({ patch }: { patch: TurnPatch }) {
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
      <div tabIndex={0} role="region" aria-label={`Turn diff for ${patch.path}`} className="max-h-80 overflow-auto">
        <PatchView patch={patch} />
      </div>
    </div>}
  </li>;
}

export function ChangedFiles({ turn, onOpen }: { turn: AgentTurn; onOpen(toolCallId: string, path: string): void }) {
  const patches = useMemo(() => turnPatches(turn.turnDiff), [turn.turnDiff]);
  const fallback = patches ? [] : changedFiles(turn.toolCalls ?? [], countChanges);
  const files = patches ?? fallback;
  const limited = turn.turnDiff !== undefined && !patches;
  if (!files.length) return limited ? <p className="text-xs text-muted">Turn diff unavailable.</p> : null;
  const counted = files.filter((file) => file.added !== undefined);
  return <section aria-label="Changed files" className="min-w-0 overflow-hidden rounded-field bg-panel text-xs">
    <p className="rule-b flex items-center gap-2 px-3 py-1.5">
      <span className="font-semibold">{files.length === 1 ? '1 file changed' : `${files.length} files changed`}</span>
      {counted.length > 0 && <Counts added={counted.reduce((total, file) => total + file.added!, 0)}
        removed={counted.reduce((total, file) => total + file.removed!, 0)} />}
    </p>
    {limited && <p className="px-3 py-1 text-muted">Turn diff unavailable. Showing recorded edits.</p>}
    <ul className="p-1">{patches ? patches.map((patch) => <PatchRow key={patch.path} patch={patch} />) : fallback.map(({ path, toolCallId, added, removed }) => {
      const name = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
      return <li key={path} className="min-w-0">
        <Button title={path} className="w-full min-w-0 justify-start gap-2 px-2 text-start text-xs font-normal"
          onClick={() => onOpen(toolCallId, path)}>
          <FileTypeIcon path={path} />
          <code className="min-w-0 truncate bg-transparent p-0 font-mono">
            <span className="text-subtle">{path.slice(0, name)}</span>{path.slice(name)}
          </code>
          {added !== undefined && removed !== undefined && <span className="ms-auto"><Counts added={added} removed={removed} /></span>}
        </Button>
      </li>;
    })}</ul>
  </section>;
}
