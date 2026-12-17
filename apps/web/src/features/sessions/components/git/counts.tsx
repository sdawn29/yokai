import type { ChangedFile } from './types';

export function Counts({ added, removed }: { added?: number; removed?: number }) {
  if (added === undefined || removed === undefined) return null;
  return <span className="shrink-0 tabular-nums">
    <span className="text-positive">+{added}</span> <span className="text-danger">−{removed}</span>
  </span>;
}

export function Totals({ files }: { files: readonly ChangedFile[] }) {
  const counted = files.filter((file) => file.added !== undefined);
  if (!counted.length) return null;
  return <Counts added={counted.reduce((total, file) => total + file.added!, 0)} removed={counted.reduce((total, file) => total + file.removed!, 0)} />;
}
