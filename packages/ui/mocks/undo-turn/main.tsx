// Putting back the files a turn changed. A undoes from the changed files card and asks in a dialog, B picks a message
// to go back to and asks in the status line, and C lists the points in a pane beside the conversation.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Redo2 } from 'lucide-react';
import {
  Button, Card, Checkbox, CheckboxIndicator, CircleXIcon, ClockIcon, ComposeIcon, ConfirmDialog, CopyButton, CornerDownLeftIcon, DiffIcon, FileTypeIcon, HandIcon,
  IconButton, InfoIcon, Listbox, ListboxItem, Notice, PlusIcon, Popover, PopoverContent, PopoverTitle, PopoverTrigger, RetryIcon, Segments, Textarea,
  UndoIcon, XIcon,
} from '../../src';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg?inline';
import './style.css';

const designs = [{ value: 'a', label: 'A · On the card' }, { value: 'b', label: 'B · On the message' }, { value: 'c', label: 'C · Beside the chat' }] as const;
const states = [{ value: 'ready', label: 'Ready' }, { value: 'mixed', label: 'Edited since' }, { value: 'busy', label: 'Folder in use' },
  { value: 'failed', label: 'Failed' }, { value: 'undone', label: 'Undone' }] as const;
const widths = [{ value: '100%', label: 'Wide' }, { value: '30rem', label: 'Narrow' }, { value: '24rem', label: 'Phone' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];

interface Change { path: string; added: number; removed: number; created?: boolean }
interface Turn { prompt: string; short: string; reply: string; age: string; files: Change[]; ran?: string }
const turns: Turn[] = [
  { prompt: 'Tax is off by a cent on some orders. Fix it.', short: 'Tax is off by a cent on some orders', age: '42 min ago',
    reply: 'Tax was rounded once on the order total. It is now rounded for each line.',
    files: [{ path: 'src/tax.ts', added: 9, removed: 4 }, { path: 'test/tax.test.ts', added: 21, removed: 0 }] },
  { prompt: 'Cover refunds with the same rounding.', short: 'Cover refunds with the same rounding', age: '18 min ago',
    reply: 'Refunds now round each line as orders do. The shared rounding moved to a file of its own.',
    files: [{ path: 'src/rounding.ts', added: 14, removed: 0, created: true }, { path: 'src/refund.ts', added: 12, removed: 7 }, { path: 'src/tax.ts', added: 2, removed: 8 }] },
  { prompt: 'Add a currency package and use it for the labels.', short: 'Add a currency package', age: '3 min ago',
    reply: 'I installed currency.js and the price labels use it. All 44 tests pass.', ran: 'pnpm add currency.js',
    files: [{ path: 'package.json', added: 1, removed: 0 }, { path: 'src/labels.ts', added: 6, removed: 11 }] },
];
const last = turns.length - 1;
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** What going back to before a turn does to each file. */
interface Effect { path: string; does: string; added: number; removed: number; caution?: string; kept?: boolean }
function effects(from: number, state: State): Effect[] {
  const files = new Map<string, Effect>();
  for (const { files: changes } of turns.slice(from)) for (const { path, added, removed, created } of changes) {
    const seen = files.get(path);
    // Going back takes away what was added.
    files.set(path, { path, does: seen?.does ?? (created ? 'Deleted' : 'Put back'), added: (seen?.added ?? 0) + removed, removed: (seen?.removed ?? 0) + added });
  }
  return [...files.values()].map((file) => state !== 'mixed' ? file
    : file.path === 'src/labels.ts' ? { ...file, caution: 'You edited it since', kept: true }
    : file.path === 'src/refund.ts' ? { ...file, caution: 'Changed by “Speed up search”', kept: true } : file);
}

function Counts({ added, removed }: { added: number; removed: number }) {
  return <span className="shrink-0 tabular-nums"><span className="text-positive">+{added}</span> <span className="text-danger">−{removed}</span></span>;
}

/** One list for every design. A file someone else changed starts unticked, so their work is kept unless you say so. */
function Files({ files, picked, disabled, onPick }: { files: Effect[]; picked: ReadonlySet<string>; disabled?: boolean; onPick(path: string): void }) {
  return <ul aria-label="Files to put back" className="m-0 grid list-none p-0 text-xs">
    {files.map(({ path, does, caution, added, removed }) => <li key={path} title={path}>
      <label className="flex min-h-7.5 min-w-0 items-center gap-2 rounded-control px-2 py-1 hover:bg-raised">
        <Checkbox aria-label={`Put back ${nameOf(path)}`} checked={picked.has(path)} disabled={disabled} onCheckedChange={() => onPick(path)} className="shrink-0"><CheckboxIndicator /></Checkbox>
        <FileTypeIcon path={path} />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <code className="min-w-0 truncate bg-transparent p-0 font-mono">{nameOf(path)}</code>
          {caution && <span className="text-caution">{caution}</span>}
        </span>
        <span className="shrink-0 text-subtle">{picked.has(path) ? does : 'Kept'}</span>
        <span className="flex w-16 shrink-0 justify-end">{picked.has(path) && <Counts added={added} removed={removed} />}</span>
      </label>
    </li>)}
  </ul>;
}

function usePicks(files: Effect[]) {
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const picked = new Set(files.filter(({ path, kept }) => Boolean(kept) === flipped.has(path)).map(({ path }) => path));
  const pick = (path: string) => setFlipped((current) => {
    const next = new Set(current);
    if (!next.delete(path)) next.add(path);
    return next;
  });
  return { picked, pick };
}

/** What stays as it is, said only when it applies. */
function Limits({ from }: { from: number }) {
  const ran = turns.slice(from).flatMap((turn) => turn.ran ?? []);
  return <div className="grid gap-1 text-xs text-muted">
    {ran.map((command) => <p key={command} className="flex min-w-0 items-start gap-2"><InfoIcon size={12} className="mt-[3px] shrink-0" />
      <span className="min-w-0 wrap-anywhere"><code className="bg-transparent p-0 font-mono text-ink">{command}</code> ran. What it did outside these files stays.</span></p>)}
  </div>;
}

const inUse = '“Speed up search” is working in this folder. Wait for it to finish.';
const failure = 'labels.ts could not be written. No file was changed.';
const small = 'min-h-6! text-xs';
const redoIcon = <Redo2 size={16} strokeWidth={1.5} aria-hidden="true" />;

function Ask({ from, state, onCancel, onDone }: { from: number; state: State; onCancel(): void; onDone(paths: string[]): void }) {
  const files = effects(from, state);
  const { picked, pick } = usePicks(files);
  const count = turns.length - from;
  const [retried, setRetried] = useState(false);
  const failed = state === 'failed' && !retried;
  return <ConfirmDialog open danger={false} title={count === 1 ? 'Undo the last turn’s changes?' : `Undo the last ${count} turns’ changes?`}
    description={`Files go back to how they were before “${turns[from]!.short}”. The conversation stays.`}
    confirm={failed ? 'Try again' : `Undo ${plural(picked.size, 'file')}`} disabled={!picked.size || state === 'busy'} onCancel={onCancel}
    onConfirm={() => { if (failed) setRetried(true); else onDone([...picked]); }}>
    <div className="mt-3 grid gap-3">
      {state === 'busy' && <Notice tone="caution">{inUse}</Notice>}
      {failed && <Notice>{failure}</Notice>}
      <div className="-mx-2"><Files files={files} picked={picked} disabled={state === 'busy'} onPick={pick} /></div>
      <Limits from={from} />
    </div>
  </ConfirmDialog>;
}

function Line({ icon, alert, text, children }: { icon: ReactNode; alert?: boolean; text: string; children?: ReactNode }) {
  return <div className="composer-status ui-squircle mb-2 rounded-field border border-solid border-line p-1 text-xs">
    <div role={alert ? 'alert' : 'status'} className="flex min-h-control min-w-0 flex-wrap items-center gap-x-2 ps-3 pe-1">
      <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">{icon}</span>
      <p className="min-w-0 flex-1 basis-40 py-1 wrap-anywhere">{text}</p>
      <span className="ms-auto flex shrink-0 items-center gap-1">{children}</span>
    </div>
  </div>;
}

/** B asks where every other message above the composer is. */
function AskLine({ from, state, onCancel, onDone }: { from: number; state: State; onCancel(): void; onDone(paths: string[]): void }) {
  const files = effects(from, state);
  const { picked, pick } = usePicks(files);
  const [retried, setRetried] = useState(false);
  const failed = state === 'failed' && !retried;
  const held = files.filter(({ caution }) => caution).length;
  const text = state === 'busy' ? inUse : failed ? failure
    : `Go back to before “${turns[from]!.short}”?${held ? ` ${plural(held, 'file')} changed since.` : ''}`;
  return <Line alert={failed} text={text} icon={failed ? <CircleXIcon size={16} className="text-danger" /> : <UndoIcon size={16} className={held || state === 'busy' ? 'text-caution' : 'text-subtle'} />}>
    <Popover presentation="auto">
      <PopoverTrigger render={<Button variant="ghost" className={small}>{plural(picked.size, 'file')}</Button>} />
      <PopoverContent side="top" align="end" sideOffset={8} collisionPadding={12}
        className="ui-overlay-surface ui-popup-motion ui-edge z-50 grid w-96 max-w-[calc(100vw-1.5rem)] gap-2 rounded-overlay p-3 text-xs shadow-overlay">
        <PopoverTitle className="m-0 text-ui font-semibold text-ink">Files to put back</PopoverTitle>
        <div className="-mx-2"><Files files={files} picked={picked} disabled={state === 'busy'} onPick={pick} /></div>
        <Limits from={from} />
      </PopoverContent>
    </Popover>
    <Button variant="secondary" className={small} disabled={!picked.size || state === 'busy'}
      onClick={() => { if (failed) setRetried(true); else onDone([...picked]); }}>{failed ? 'Try again' : 'Go back'}</Button>
    <IconButton label="Cancel" onClick={onCancel}><XIcon size={16} /></IconButton>
  </Line>;
}

/** C keeps the points, what each does and the button in one place. */
function Points({ state, undone, onClose, onDone, onRedo }: { state: State; undone?: Undone; onClose(): void; onDone(from: number, paths: string[]): void; onRedo(): void }) {
  const [from, setFrom] = useState(state === 'mixed' ? 1 : last);
  return <aside aria-label="File history" className="files-history flex min-h-0 min-w-0 flex-col">
    <div className="workspace-header"><h2 className="min-w-0 flex-1 truncate text-ui font-semibold">File history</h2>
      <IconButton label="Close file history" onClick={onClose}><XIcon size={16} /></IconButton></div>
    <div className="min-h-0 shrink overflow-auto p-2">
      <Listbox aria-label="Go back to before" value={String(from)} onValueChange={(value) => { if (typeof value === 'string') setFrom(Number(value)); }} className="grid w-full! max-w-none! rounded-none! border-0! bg-transparent! p-0! shadow-none!">
        {turns.map((turn, index) => ({ turn, index })).reverse().map(({ turn, index }) => <ListboxItem key={index} value={String(index)}
          className="ui-press flex h-7.5 min-w-0 cursor-default items-center gap-2 rounded-control px-2 text-xs hover:bg-raised data-selected:bg-selected">
          <span className={`min-w-0 flex-1 truncate ${undone && index >= undone.from ? 'text-subtle line-through' : ''}`}>{turn.short}</span>
          <span className="shrink-0 text-subtle">{turn.age}</span>
        </ListboxItem>)}
      </Listbox>
    </div>
    <PointFiles key={from} from={from} state={state} undone={undone} onDone={(paths) => onDone(from, paths)} onRedo={onRedo} />
  </aside>;
}

function PointFiles({ from, state, undone, onDone, onRedo }: { from: number; state: State; undone?: Undone; onDone(paths: string[]): void; onRedo(): void }) {
  const files = effects(from, state);
  const { picked, pick } = usePicks(files);
  const [retried, setRetried] = useState(false);
  const failed = state === 'failed' && !retried;
  return <section aria-label="Files to put back" className="rule-t grid shrink-0 gap-2 p-2">
    {undone ? <p className="flex items-center gap-2 px-2 text-xs text-muted"><UndoIcon size={16} />{plural(undone.paths.length, 'file')} undone</p> : <>
      {state === 'busy' && <Notice tone="caution">{inUse}</Notice>}
      {failed && <Notice>{failure}</Notice>}
      <Files files={files} picked={picked} disabled={state === 'busy'} onPick={pick} />
      <div className="px-2"><Limits from={from} /></div>
    </>}
    <div className="flex justify-end">
      {undone ? <Button variant="secondary" onClick={onRedo}>{redoIcon}Redo</Button>
        : <Button variant="primary" disabled={!picked.size || state === 'busy'} onClick={() => { if (failed) setRetried(true); else onDone([...picked]); }}>
          {failed ? <RetryIcon size={16} /> : <UndoIcon size={16} />}{failed ? 'Try again' : `Undo ${plural(picked.size, 'file')}`}</Button>}
    </div>
  </section>;
}

interface Undone { from: number; paths: string[] }

function ChangedFiles({ turn, index, design, undone, onUndo, onRedo }: { turn: Turn; index: number; design: Design; undone?: Undone; onUndo(): void; onRedo(): void }) {
  const gone = undone && index >= undone.from;
  const isGone = (path: string) => Boolean(gone && undone.paths.includes(path));
  const back = turn.files.filter(({ path }) => isGone(path)).length;
  const total = turn.files.reduce((sum, { added, removed }) => ({ added: sum.added + added, removed: sum.removed + removed }), { added: 0, removed: 0 });
  const later = index < last;
  return <Card inset label="Changed files" title={plural(turn.files.length, 'file') + ' changed'}
    meta={gone ? back === turn.files.length ? 'Undone' : `${back} undone` : <Counts {...total} />}
    actions={<>
      {design === 'a' && !undone && <Button variant="ghost" className="text-xs" aria-label={later ? 'Undo from here' : 'Undo changes'} onClick={onUndo}><UndoIcon size={16} /><span>Undo{later && <span className="@max-md:hidden"> from here</span>}</span></Button>}
      {design === 'a' && undone?.from === index && <Button variant="ghost" className="text-xs" onClick={onRedo}>{redoIcon}Redo</Button>}
      <Button variant="secondary" className="text-xs" aria-label="View changes"><DiffIcon size={16} /><span className="@max-md:hidden">View changes</span></Button>
    </>}>
    <ul className="px-1 pb-1">{turn.files.map(({ path, added, removed }) => <li key={path} title={path} className="flex h-7.5 min-w-0 items-center gap-2 px-2">
      <FileTypeIcon path={path} />
      <code className={`min-w-0 truncate bg-transparent p-0 font-mono ${isGone(path) ? 'text-subtle line-through' : ''}`}>{nameOf(path)}</code>
      <span className="ms-auto">{isGone(path) ? back < turn.files.length && <span className="text-subtle">Undone</span> : <Counts added={added} removed={removed} />}</span>
    </li>)}</ul>
  </Card>;
}

function Thread({ design, state }: { design: Design; state: State }) {
  const start = state === 'mixed' ? 1 : last;
  const [asking, setAsking] = useState<number | undefined>(state === 'ready' || state === 'undone' ? undefined : start);
  const [undone, setUndone] = useState<Undone | undefined>(state === 'undone' ? { from: 1, paths: effects(1, 'ready').map(({ path }) => path) } : undefined);
  const [open, setOpen] = useState(design === 'c');
  const [draft, setDraft] = useState('');
  const log = useRef<HTMLDivElement>(null);
  // Once the fonts and the width have settled, and again when the width changes.
  useEffect(() => {
    const node = log.current!;
    const observer = new ResizeObserver(() => node.scrollTo({ top: node.scrollHeight }));
    observer.observe(node);
    observer.observe(node.firstElementChild!);
    return () => observer.disconnect();
  }, []);
  const done = (from: number, paths: string[]) => { setUndone({ from, paths }); setAsking(undefined); };
  const redo = () => setUndone(undefined);
  // B shows what would go while it asks.
  const leaving = design === 'b' ? asking ?? undone?.from : undefined;

  return <div className="@container h-full"><div className={`thread-and-history h-full ${open ? 'has-history' : ''}`}>
    <div className="workspace-main h-full min-h-0">
      <div className="workspace-header"><h2 className="min-w-0 flex-1 truncate text-ui font-semibold">Round tax per line</h2>
        {design === 'c' && <IconButton label="File history" aria-pressed={open} onClick={() => setOpen(!open)}><ClockIcon size={16} /></IconButton>}</div>
      <div ref={log} className="conversation-scroll min-h-0 flex-1 overflow-auto"><div className="conversation-column flex flex-col gap-8 py-6 text-chat">
        {turns.map((turn, index) => <article key={turn.prompt} aria-label="Conversation turn" className={`group/message flex min-w-0 flex-col gap-4 ${leaving !== undefined && index >= leaving ? 'text-subtle' : ''}`}>
          <div className="flex w-full min-w-0 flex-col items-end"><div role="group" aria-label="You" className="flex min-w-0 max-w-[80%] flex-col items-end">
            <p className="conversation-message">{turn.prompt}</p>
            <div className="-me-1.5 -mb-4 mt-1 flex items-center gap-1">
              <span className="px-1 text-caption text-subtle">{turn.age}</span>
              {design === 'b' && !undone && <IconButton label="Go back to before this message" onClick={() => setAsking(index)}><UndoIcon size={16} /></IconButton>}
              <IconButton label="Edit and resend"><ComposeIcon size={16} /></IconButton>
              <CopyButton label="Copy message" onCopy={async () => {}} />
            </div>
          </div></div>
          <div className="@container grid min-w-0 gap-4">
            {index === 0 && <p className="flex items-center gap-2 text-xs text-subtle"><img src={claudeLogo} alt="" className="size-3.5" />Claude Code<span>Opus 5.6</span></p>}
            <div>{turn.reply}</div>
            <ChangedFiles turn={turn} index={index} design={design} undone={undone} onUndo={() => setAsking(index)} onRedo={redo} />
          </div>
        </article>)}
      </div></div>
      <div className="conversation-column shrink-0 pb-3"><section aria-label="Message composer" className="@container">
        {design === 'b' && asking !== undefined && <AskLine key={asking} from={asking} state={state} onCancel={() => setAsking(undefined)} onDone={(paths) => done(asking, paths)} />}
        {undone && <Line icon={<UndoIcon size={16} className="text-subtle" />} text={`${plural(undone.paths.length, 'file')} undone. Claude Code is told with your next message.`}>
          {design === 'b' && <Button variant="secondary" className={small} onClick={redo}>{redoIcon}Redo</Button>}</Line>}
        <form className="composer-box ui-squircle ui-focus-proxy rounded-surface bg-raised" onSubmit={(event) => event.preventDefault()}>
          <div className="flex min-w-0 items-end gap-1 p-2">
            <IconButton label="Add"><PlusIcon size={16} /></IconButton>
            <Textarea aria-label="Message" rows={1} value={draft} placeholder="Reply" onChange={(event) => setDraft(event.target.value)}
              className="ui-focus-delegate field-sizing-content max-h-40 min-h-control! min-w-0 flex-1 resize-none border-0 bg-transparent px-1! py-1! text-ui text-ink placeholder:text-subtle" />
            <Button type="submit" aria-label="Send message" variant={draft.trim() ? 'primary' : 'secondary'} disabled={!draft.trim()} className="size-control shrink-0 p-0!"><CornerDownLeftIcon size={16} /></Button>
          </div>
        </form>
        <div className="flex min-w-0 items-center gap-1 px-2 pt-1"><IconButton label="Access: Auto-edit"><HandIcon size={16} /></IconButton></div>
      </section></div>
    </div>
    {design === 'c' && open && <Points state={state} undone={undone} onClose={() => setOpen(false)} onDone={done} onRedo={redo} />}
    {design === 'a' && asking !== undefined && <Ask from={asking} state={state} onCancel={() => setAsking(undefined)} onDone={(paths) => done(asking, paths)} />}
  </div></div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('ready');
  const [run, setRun] = useState(0);
  const [width, setWidth] = useState<(typeof widths)[number]['value']>('100%');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex min-w-0 flex-wrap items-center gap-2 overflow-x-auto px-4 py-2">
      <Segments label="Design" value={design} options={designs} onChange={(next) => { setDesign(next); setRun(run + 1); }} />
      <Segments label="State" value={state} options={states} onChange={(next) => { setState(next); setRun(run + 1); }} />
      <Segments label="Width" value={width} options={widths} onChange={(next) => setWidth(next)} />
      <Segments label="Theme" value={theme} options={themes} onChange={(next) => setTheme(next)} />
    </header>
    <div className="mx-auto min-h-0 w-full" style={{ maxWidth: width }}><Thread key={run} design={design} state={state} /></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
