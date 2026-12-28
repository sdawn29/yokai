import { changedFiles } from '@yokai/workbench-contract';
import type { AgentTurnView, TurnPatch } from '@yokai/workbench-contract';
import { Button, Card, FileTypeIcon, DiffIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { DiffTable } from './tool-diff';

function Counts({ added, removed }: { added: number; removed: number }) {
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
function nameStart(path: string) {
  return Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
}

export function ChangedFiles({ turn, onViewChanges }: { turn: AgentTurnView; onViewChanges(): void }) {
  const files: { path: string; added?: number; removed?: number }[] = turn.patches ?? changedFiles(turn.toolCalls ?? []);
  const limited = turn.patchesUnavailable;
  if (!files.length) return limited ? <p className="text-xs text-muted">Turn diff unavailable.</p> : null;
  const counted = files.filter((file) => file.added !== undefined);
  const names = files.map(({ path }) => path.slice(nameStart(path)));
  return <Card inset label="Changed files" title={files.length === 1 ? '1 file changed' : `${files.length} files changed`}
    meta={counted.length > 0 && <Counts added={counted.reduce((total, file) => total + file.added!, 0)}
      removed={counted.reduce((total, file) => total + file.removed!, 0)} />}
    actions={<Button variant="secondary" className="text-xs" onClick={onViewChanges}><DiffIcon size={16} />View changes</Button>}>
    {limited && <p className="px-3 pb-2 text-muted">Turn diff unavailable. Showing recorded edits.</p>}
    <ul className="px-1 pb-1">{files.map(({ path, added, removed }, index) => {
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
  </Card>;
}
