import { useMemo, useState } from 'react';
import { PatchView } from '../changed-files';
import { diffLines, textLines } from '@yokai/workbench-contract';
import { contextSections, diffSyntax, DiffTable } from '../tool-diff';
import type { ChangedFile, FileDiff as Edit } from './types';

/** Longer files are cut here; their diff says so. */
export const lineLimit = 2000;
const skippedText = { binary: 'Binary file, not shown.', large: 'Too large to show.', unreadable: 'This file could not be read.' };

interface Look { view: 'unified' | 'split'; wrap: boolean }

/** One recorded or uncommitted edit, with its unchanged lines folded. */
function Diff({ path, view, wrap, before, after, truncated, startLine }: Edit & { path: string } & Look) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const { lines, changeCount, limited } = useMemo(() => {
    const previous = textLines(before ?? '');
    const current = textLines(after);
    return { ...diffLines(previous.slice(0, lineLimit), current.slice(0, lineLimit)), limited: previous.length > lineLimit || current.length > lineLimit };
  }, [before, after]);
  const sections = useMemo(() => contextSections(lines, changeCount > 0), [lines, changeCount]);
  const syntax = useMemo(() => diffSyntax(path, textLines(before ?? '').slice(0, lineLimit), textLines(after).slice(0, lineLimit)),
    [path, before, after]);
  return <>
    {lines.length ? <DiffTable view={view} wrap={wrap} sections={sections} expanded={expanded} activeChange={-1} syntax={syntax} startLine={startLine} toggle={(key) => setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    })} /> : <p className="px-3 py-1 text-xs text-muted">This file is empty.</p>}
    {(truncated || limited) && <p className="rule-t px-3 py-1 text-xs text-muted">Diff preview truncated.</p>}
  </>;
}

export function FileDiff({ file, view, wrap }: { file: ChangedFile } & Look) {
  return <div role="region" aria-label={`Changes to ${file.name}`} tabIndex={0} className="overflow-x-auto py-1">
    {file.partlyStaged && <p className="px-3 py-1 text-xs text-caution">Partly staged. Committing takes the whole file.</p>}
    {file.patch ? <PatchView patch={file.patch} view={view} wrap={wrap} /> : file.skipped ? <p className="px-3 py-1 text-xs text-muted">{skippedText[file.skipped]}</p>
      : file.diffs.map((diff, index) => <div key={index} className={`${index ? 'rule-t' : ''} ${view === 'split' ? 'min-w-[28rem]' : ''}`}>
        {file.diffs.length > 1 && <p className="px-3 py-1 text-caption text-subtle">Edit {index + 1} of {file.diffs.length}</p>}
        <Diff {...diff} path={file.path} view={view} wrap={wrap} />
      </div>)}
  </div>;
}
