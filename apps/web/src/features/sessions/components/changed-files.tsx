import { changedFiles } from '@yokai/workbench-contract';
import type { AgentToolCall } from '@yokai/workbench-contract';
import { Button, FileCodeIcon } from '@yokai/ui';
import { countChanges } from './tool-diff';

function Counts({ added, removed }: { added: number; removed: number }) {
  return <span className="shrink-0 tabular-nums">
    <span className="text-positive">+{added}</span> <span className="text-danger">−{removed}</span>
  </span>;
}

/** What a finished turn edited. Files changed by commands are not reported as edits, so they are not listed. */
export function ChangedFiles({ calls, onOpen }: { calls: AgentToolCall[]; onOpen(toolCallId: string, path: string): void }) {
  const files = changedFiles(calls, countChanges);
  if (!files.length) return null;
  const counted = files.filter((file) => file.added !== undefined);
  return <section aria-label="Changed files" className="min-w-0 overflow-hidden rounded-field bg-panel text-xs">
    <p className="rule-b flex items-center gap-2 px-3 py-1.5">
      <span className="font-semibold">{files.length === 1 ? '1 file changed' : `${files.length} files changed`}</span>
      {counted.length > 0 && <Counts added={counted.reduce((total, file) => total + file.added!, 0)}
        removed={counted.reduce((total, file) => total + file.removed!, 0)} />}
    </p>
    <ul className="p-1">{files.map(({ path, toolCallId, added, removed }) => {
      const name = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
      return <li key={path} className="min-w-0">
        <Button title={path} className="w-full min-w-0 justify-start gap-2 px-2 text-start text-xs font-normal"
          onClick={() => onOpen(toolCallId, path)}>
          <FileCodeIcon size={14} className="shrink-0 text-subtle" />
          <code className="min-w-0 truncate bg-transparent p-0 font-mono">
            <span className="text-subtle">{path.slice(0, name)}</span>{path.slice(name)}
          </code>
          {added !== undefined && removed !== undefined && <span className="ms-auto"><Counts added={added} removed={removed} /></span>}
        </Button>
      </li>;
    })}</ul>
  </section>;
}
