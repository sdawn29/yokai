import { useState } from 'react';
import { Chevron, CircleXIcon, PlainButton, TerminalIcon } from '@yokai/ui';
import type { AttachedFile } from '@yokai/workbench-contract';
import { lineCount } from '../data/output-attachments';

/** How many of the last lines show, as those say how it ended. */
const ending = 4;

/** Whether the command that printed it failed. */
export function OutputIcon({ code }: { code?: number }) {
  return code === undefined ? <TerminalIcon size={16} className="shrink-0 text-subtle" /> : <CircleXIcon size={16} className="shrink-0 text-danger" />;
}

/** Terminal output that went with a message. */
export function SentOutput({ name, output: { command, code, text, lines } }: { name: string; output: NonNullable<AttachedFile['terminal']> }) {
  const [open, setOpen] = useState(false);
  const all = text.split('\n');
  const row = 'flex min-h-9 w-full min-w-0 items-center gap-2 border-0 bg-transparent px-3 text-start text-xs';
  const head = <>
    <OutputIcon code={code} />
    <span title={name} className={`min-w-0 truncate text-ink ${command ? 'font-mono' : ''}`}>{name}</span>
    <span className="ms-auto shrink-0 text-subtle">{code === undefined ? '' : `Failed with code ${code} · `}{lineCount(lines)}</span>
  </>;
  return <section aria-label={command ? `Output of ${name}` : name} className="ui-squircle w-full max-w-md min-w-0 self-end overflow-hidden rounded-field bg-raised">
    {all.length > ending ? <PlainButton aria-expanded={open} className={`${row} cursor-pointer`} onClick={() => setOpen(!open)}>{head}<Chevron open={open} /></PlainButton>
      : <div className={row}>{head}</div>}
    <pre tabIndex={0} aria-label="Output" className="rule-t m-0 max-h-72 overflow-auto px-3 py-2 font-mono text-xs whitespace-pre-wrap text-muted wrap-anywhere">
      {open && all.length < lines && <span className="text-subtle">{`Only the last ${lineCount(all.length)} are saved.\n`}</span>}
      {(open ? all : all.slice(-ending)).join('\n')}</pre>
  </section>;
}
