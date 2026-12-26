/** Lines added and removed. A side with none is left out, and a file that cannot be counted shows nothing. */
export function Counts({ added = 0, removed = 0 }: { added?: number; removed?: number }) {
  if (!added && !removed) return null;
  return <span className="flex shrink-0 gap-1 text-caption tabular-nums">
    {added > 0 && <span className="text-positive">+{added}</span>}
    {removed > 0 && <span className="text-danger">−{removed}</span>}
  </span>;
}

export function Totals({ files }: { files: readonly { added?: number; removed?: number }[] }) {
  return <Counts added={files.reduce((total, file) => total + (file.added ?? 0), 0)} removed={files.reduce((total, file) => total + (file.removed ?? 0), 0)} />;
}
