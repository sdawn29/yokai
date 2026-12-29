import { changedFiles } from '@yokai/workbench-contract';
import type { AgentTurnView, TurnPatch } from '@yokai/workbench-contract';
import { Button, Card, FileTypeIcon, DiffIcon, RedoIcon, UndoIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { DiffTable } from './tool-diff';

export function Counts({ added, removed }: { added: number; removed: number }) {
  return <span className="shrink-0 tabular-nums">
    <span className="text-positive">+{added}</span> <span className="text-danger">−{removed}</span>
  </span>;
}

export function PatchView({ patch, view: forced, wrap }: { patch: TurnPatch; view?: 'unified' | 'split'; wrap?: boolean }) {
  const chosen = useLayout((state) => state.diffView);
  const view = forced ?? chosen;
  return <>
    {patch.metadata.map((line) => <p key={line} className="px-3 py-1 text-xs wrap-anywhere text-muted">{line}</p>)}
    {patch.hunks.map(({ key, lines }) => <div key={key}>
      <p className="bg-raised px-3 py-1 font-mono text-caption wrap-anywhere text-subtle">{key}</p>
      <DiffTable view={view} wrap={wrap} sections={[{ key, lines }]} expanded={new Set()} toggle={() => undefined} activeChange={-1} />
    </div>)}
  </>;
}

/** Splits a path at its file name, whichever separator it uses. */
export function nameStart(path: string) {
  return Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
}

export function ChangedFiles({ turn, undo, redo, onViewChanges }: {
  turn: AgentTurnView;
  /** Absent where Yokai has no files to go back to. `later` turns would be undone with this one. */
  undo?: { later: boolean; run(): void };
  redo?: { pending: boolean; run(): void };
  onViewChanges(): void;
}) {
  const files: { path: string; added?: number; removed?: number }[] = turn.patches ?? changedFiles(turn.toolCalls ?? []);
  const limited = turn.patchesUnavailable;
  if (!files.length) return limited ? <p className="text-xs text-muted">Turn diff unavailable.</p> : null;
  const counted = files.filter((file) => file.added !== undefined);
  const names = files.map(({ path }) => path.slice(nameStart(path)));
  // An agent may name a file by its path in the project.
  const isUndone = (path: string) => Boolean(turn.undone?.some((name) => name === path || name.endsWith(`/${path}`)));
  const undone = files.filter(({ path }) => isUndone(path)).length;
  const all = undone === files.length;
  return <Card inset label="Changed files" title={files.length === 1 ? '1 file changed' : `${files.length} files changed`}
    meta={undone > 0 ? all ? 'Undone' : `${undone} undone` : counted.length > 0 && <Counts added={counted.reduce((total, file) => total + file.added!, 0)}
      removed={counted.reduce((total, file) => total + file.removed!, 0)} />}
    actions={<>
      {undo && !all && <Button variant="ghost" className="text-xs" aria-label={undo.later ? 'Undo from here' : 'Undo changes'} onClick={undo.run}>
        <UndoIcon size={16} /><span>Undo{undo.later && <span className="@max-md:hidden"> from here</span>}</span></Button>}
      {redo && <Button variant="ghost" className="text-xs" disabled={redo.pending} onClick={redo.run}><RedoIcon size={16} />Redo</Button>}
      <Button variant="secondary" className="text-xs" aria-label="View changes" onClick={onViewChanges}><DiffIcon size={16} /><span className="@max-md:hidden">View changes</span></Button>
    </>}>
    {limited && <p className="px-3 pb-2 text-muted">Turn diff unavailable. Showing recorded edits.</p>}
    <ul className="px-1 pb-1">{files.map(({ path, added, removed }, index) => {
      // A folder is shown only to tell apart two files of the same name.
      const shared = names.indexOf(names[index]!) !== names.lastIndexOf(names[index]!);
      return <li key={path} title={path} className="flex h-7.5 min-w-0 items-center gap-2 px-2">
        <FileTypeIcon path={path} />
        <code className={`min-w-0 truncate bg-transparent p-0 font-mono ${isUndone(path) ? 'text-subtle line-through' : ''}`}>
          {shared && <span className="text-subtle">{path.slice(0, nameStart(path))}</span>}{names[index]}
        </code>
        {isUndone(path) ? !all && <span className="ms-auto text-subtle">Undone</span> : added !== undefined && removed !== undefined && <span className="ms-auto"><Counts added={added} removed={removed} /></span>}
      </li>;
    })}</ul>
  </Card>;
}
