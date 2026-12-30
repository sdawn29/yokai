// The Terminal tab, design B · Bare: only output, with actions floating over it. The agent has no access to a terminal, and nothing here sends a message:
// a failed command, a selection or a paste fills the message box, as an attachment and at most a few words, for the person to send.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Eraser } from 'lucide-react';
import {
  ActionMenu, ArrowDownIcon, ArrowUpIcon, Button, Chevron, CircleXIcon, CopyIcon, DiffIcon, EllipsisIcon, EmptyState, ExpandIcon, FileTypeIcon, IconButton,
  MessageIcon, Modal, Notice, PaneTabs, PanelRightCloseIcon, PlainButton, RetryIcon, SearchField, SearchIcon, Segments, SettingsIcon, TerminalIcon, TextareaField, XIcon,
} from '../../src';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg?inline';
import './style.css';

const pick = <const T extends Record<string, string>>(names: T) => Object.entries(names).map(([value, label]) => ({ value: value as keyof T & string, label }));
const states = pick({ failed: 'Failed command', pasted: 'In message', sent: 'Sent', long: 'Long output', fresh: 'New', exited: 'Exited' });
const themes = pick({ dark: 'Dark', light: 'Light' });
type State = (typeof states)[number]['value'];

type Tone = 'red' | 'green' | 'yellow' | 'blue' | 'dim';
/** A piece of output: its text, its color and the file it names. */
type Part = string | [text: string, tone?: Tone, file?: string];
type Line = Part[];
interface Shell { id: string; /** The program in the foreground, or nothing at a prompt. */ program?: string; lines: Line[]; /** The last command, when it failed. */ failed?: { command: string; code: number }; exit?: number }
/** Terminal text on its way to the agent, named for the command that printed it. */
interface Attachment { command: string; text: string; code?: number }
interface Message { by: 'you' | 'claude' | 'did'; text: string; attached?: Attachment[] }

const Claude = () => <img src={claudeLogo} alt="" width={16} height={16} className="size-4 shrink-0 object-contain" />;
const EraserIcon = () => <Eraser size={16} strokeWidth={1.5} aria-hidden="true" />;
const prompt = (command = ''): Line => [['storefront', 'blue'], [' $ ', 'dim'], command];
const top: Line[] = [[''], [['> storefront@0.4.0 test', 'dim']], [['> vitest run', 'dim']], ['']];
const passed = (name: string, count: number, ms: number): Line => [[' ✓ ', 'green'], [`src/${name}`, undefined, `src/${name}`], [` (${count} tests) ${ms}ms`, 'dim']];
const failedRun: Line[] = [
  prompt('pnpm test'), ...top, passed('cart.test.ts', 6, 12), passed('discount.test.ts', 4, 8),
  [[' ✗ ', 'red'], ['src/total.test.ts', undefined, 'src/total.test.ts'], [' (3 tests | 1 failed) 15ms', 'dim']], [''],
  [['AssertionError: expected -5 to be 0', 'red']], [[' at ', 'dim'], ['src/total.ts:12:5', undefined, 'src/total.ts']], [[' at ', 'dim'], ['src/total.test.ts:21:28', undefined, 'src/total.test.ts']], [''],
  [' Tests  ', ['1 failed', 'red'], ' | ', ['12 passed', 'green'], ' (13)'], [''],
];
const logs: Line[] = [prompt('docker compose logs -f'), ...Array.from({ length: 160 }, (_, at): Line => [
  ['db-1   | ', 'blue'], [`14:${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')} `, 'dim'],
  ...(at % 23 === 7 ? [['ERROR: ', 'red'], 'duplicate key value violates unique constraint "discount_codes_code_key"'] as Line : [`LOG: checkpoint complete: wrote ${at * 3 + 11} buffers`]),
])];

const opening: Message[] = [{ by: 'you', text: 'Add discount codes to checkout' }, { by: 'claude', text: 'Codes are read from the cart, then taken off the total.' }];
const output: Attachment = { command: 'pnpm test', text: failedRun.map(textOf).join('\n').trim(), code: 1 };
const fixes: Message[] = [{ by: 'did', text: 'Edited total.ts, ran pnpm test' }, { by: 'claude', text: 'A discount larger than the total made it negative. It now stops at zero, and all 13 tests pass.' }];

function sample(state: State): { shells: Shell[]; messages: Message[]; attached: Attachment[] } {
  const quiet = (shell: Omit<Shell, 'id'>, messages = opening, attached: Attachment[] = []) => ({ shells: [{ id: '1', ...shell }, { id: '2', lines: [] }], messages, attached });
  if (state === 'pasted') return quiet({ lines: failedRun }, opening, [output]);
  if (state === 'sent') return quiet({ lines: failedRun }, [...opening, { by: 'you', text: 'Fix this error', attached: [output] }, ...fixes]);
  if (state === 'long') return quiet({ program: 'docker compose', lines: logs });
  if (state === 'fresh') return quiet({ lines: [] });
  if (state === 'exited') return quiet({ lines: [prompt('exit 3')], exit: 3 });
  return quiet({ lines: failedRun, failed: { command: 'pnpm test', code: 1 } });
}

function textOf(line: Line) { return line.map((part) => typeof part === 'string' ? part : part[0]).join(''); }
const nameOf = (shell: Shell) => shell.program ?? 'Terminal';

/** The last command typed, which names what is taken from the output. */
const commandOf = (shell: Shell) => shell.lines.map(textOf).findLast((line) => /^storefront \$ ./.test(line))?.slice('storefront $ '.length);
/** What was last copied in a terminal. A paste of the same text is known to be from there; any other paste stays as it is. */
let copied: Attachment | undefined;

interface Actions { change(id: string, patch: Partial<Shell>): void; /** Puts terminal text in the message box, with words to go with it, and moves the keyboard there. */ fill(item: Attachment, words?: string): void; openFile(path: string): void }

/** Everything one shell can do. */
function useShell(shell: Shell, actions: Actions) {
  const screen = useRef<HTMLDivElement>(null);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const [selection, setSelection] = useState('');
  useEffect(() => {
    const read = () => {
      const chosen = document.getSelection();
      setSelection(chosen && !chosen.isCollapsed && screen.current?.contains(chosen.anchorNode) ? chosen.toString().trim() : '');
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, []);
  const needle = finding ? query.trim().toLowerCase() : '';
  const count = needle ? shell.lines.reduce((sum, line) => sum + textOf(line).toLowerCase().split(needle).length - 1, 0) : 0;
  const now = count ? at % count : 0;
  useEffect(() => { screen.current?.querySelector('[data-now]')?.scrollIntoView({ block: 'center' }); }, [needle, now]);
  const focus = () => screen.current?.querySelector('input')?.focus();
  const recent = () => shell.lines.slice(-20).map(textOf).join('\n').trim();
  const command = commandOf(shell) ?? 'Terminal output';
  const take = (text: string): Attachment => ({ command, text, ...(shell.failed && { code: shell.failed.code }) });
  const copy = (text: string) => { copied = take(text); return text; };
  return {
    shell, actions, screen, finding, query, needle, count, now, selection, focus, take, copy,
    find: () => setFinding(true), closeFind: () => { setFinding(false); setQuery(''); requestAnimationFrame(focus); },
    search: (value: string) => { setQuery(value); setAt(0); }, step: (by: number) => { if (count) setAt((now + by + count) % count); },
    attach: () => actions.fill(take(selection || recent())),
    copyNow: () => { void navigator.clipboard?.writeText(copy(selection || shell.lines.map(textOf).join('\n').trim())); },
    quick: (text: string) => { actions.change(shell.id, { failed: undefined }); actions.fill(take(recent()), text); },
    clear: () => { actions.change(shell.id, { lines: [], failed: undefined }); focus(); },
    restart: () => actions.change(shell.id, { exit: undefined, program: undefined, lines: [] }),
  };
}
type Live = ReturnType<typeof useShell>;

function Marked({ text, live, from }: { text: string; live: Live; from: number }) {
  if (!live.needle) return text;
  const out: ReactNode[] = [];
  let start = 0;
  let nth = from;
  for (let hit = text.toLowerCase().indexOf(live.needle); hit >= 0; hit = text.toLowerCase().indexOf(live.needle, start)) {
    out.push(text.slice(start, hit), <mark key={hit} data-now={nth === live.now ? '' : undefined}>{text.slice(hit, hit + live.needle.length)}</mark>);
    start = hit + live.needle.length;
    nth++;
  }
  return <>{out}{text.slice(start)}</>;
}

function Screen({ live }: { live: Live }) {
  const { shell, actions } = live;
  const [typed, setTyped] = useState('');
  useEffect(() => { const element = live.screen.current; if (element) element.scrollTop = element.scrollHeight; }, [shell.lines, shell.failed, live.screen]);
  let seen = 0;
  const run = () => {
    const command = typed.trim();
    setTyped('');
    if (command === 'clear') return actions.change(shell.id, { lines: [], failed: undefined });
    const line = prompt(command);
    if (/^exit\b/.test(command)) return actions.change(shell.id, { lines: [...shell.lines, line], failed: undefined, exit: Number(command.slice(5)) || 0 });
    if (command === 'pnpm test') return actions.change(shell.id, { lines: [...shell.lines, ...failedRun], failed: { command, code: 1 } });
    actions.change(shell.id, { lines: [...shell.lines, line, ...(command ? [[`zsh: command not found: ${command.split(' ')[0]}`]] : [])], failed: command ? { command, code: 127 } : undefined });
  };
  return <div ref={live.screen} className="screen min-h-0 flex-1 overflow-y-auto px-3 py-2" onCopy={() => { if (live.selection) live.copy(live.selection); }} onClick={() => { if (document.getSelection()?.isCollapsed) live.focus(); }}>
    {shell.lines.map((line, row) => <div key={row}>{line.map((part, column) => {
      const [text, tone, file] = typeof part === 'string' ? [part] : part;
      const from = seen;
      if (live.needle) seen += text.toLowerCase().split(live.needle).length - 1;
      const shown = <Marked text={text} live={live} from={from} />;
      return file ? <PlainButton key={column} className="cursor-pointer border-0 bg-transparent p-0 text-start underline decoration-dotted underline-offset-4 hover:text-link" onClick={(event) => { event.stopPropagation(); actions.openFile(file); }}>{shown}</PlainButton>
        : <span key={column} className={tone}>{shown}</span>;
    })}{!textOf(line) && '\u00a0'}</div>)}
    {!shell.program && shell.exit === undefined && <div className="flex"><span className="blue">storefront</span><span className="dim whitespace-pre"> $ </span>
      <input aria-label="Terminal input" value={typed} spellCheck={false} autoComplete="off" onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') run(); }} /></div>}
  </div>;
}

function Find({ live }: { live: Live }) {
  const { count, now, query } = live;
  return <div role="search" aria-label="Find in terminal" className="flex min-w-0 flex-1 items-center gap-1" onKeyDown={(event) => {
    if (event.key === 'Escape') live.closeFind();
    else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) live.step(event.shiftKey ? -1 : 1);
    else return;
    event.preventDefault();
  }}>
    <SearchIcon size={16} className="ms-1 shrink-0 text-subtle" />
    <SearchField autoFocus label="Find in terminal" value={query} spellCheck={false} autoComplete="off" className="min-w-0 flex-1 border-0! bg-transparent!" onValueChange={live.search} />
    <span aria-live="polite" className={`min-w-10 text-center text-xs tabular-nums ${query.trim() && !count ? 'text-danger' : 'text-subtle'}`}>{query.trim() ? `${count ? now + 1 : 0}/${count}` : ''}</span>
    <IconButton label="Previous match" side="bottom" disabled={!count} onClick={() => live.step(-1)}><ArrowUpIcon size={16} /></IconButton>
    <IconButton label="Next match" side="bottom" disabled={!count} onClick={() => live.step(1)}><ArrowDownIcon size={16} /></IconButton>
    <IconButton label="Close find" side="bottom" onClick={live.closeFind}><XIcon size={16} /></IconButton>
  </div>;
}

/** Pressing a button must not lose what is selected in the output. */
const keep = (event: { preventDefault(): void }) => event.preventDefault();

/** With a selection, Copy takes the place of Find. */
function Tools({ live }: { live: Live }) {
  const empty = !live.shell.lines.length;
  const { selection } = live;
  return <div className="ui-overlay-surface ui-edge absolute top-2 right-4 z-10 flex rounded-control">
    <IconButton label={selection ? 'Add selection to message' : 'Add output to message'} side="bottom" disabled={empty} onMouseDown={keep} onClick={live.attach}><MessageIcon size={16} /></IconButton>
    {selection ? <IconButton label="Copy selection" side="bottom" onMouseDown={keep} onClick={live.copyNow}><CopyIcon size={16} /></IconButton>
      : <IconButton label="Find in terminal" shortcut="⌘F" side="bottom" disabled={empty} onClick={live.find}><SearchIcon size={16} /></IconButton>}
    <ActionMenu label="Terminal options" trigger={<EllipsisIcon size={16} />} items={[
      { value: 'copy', label: 'Copy all output', icon: <CopyIcon size={16} />, disabled: empty },
      { value: 'clear', label: 'Clear', icon: <EraserIcon />, disabled: empty },
      { value: 'settings', label: 'Terminal settings', icon: <SettingsIcon size={16} />, separated: true },
    ]} onAction={(value) => { ({ copy: live.copyNow, clear: live.clear } as Record<string, () => void>)[value]?.(); }} />
  </div>;
}

function Terminal({ shell, actions }: { shell: Shell; actions: Actions }) {
  const live = useShell(shell, actions);
  const { failed, exit } = shell;
  return <section aria-label={nameOf(shell)} className="flex h-full min-w-0 flex-col" onKeyDown={(event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'f') { event.preventDefault(); live.find(); }
  }}>
    <div className="relative flex min-h-0 flex-1 flex-col">
      {live.finding ? <div className="ui-thread-find absolute top-2 right-2 z-10 w-[min(22rem,calc(100%-1rem))]"><Find live={live} /></div> : <Tools live={live} />}
      <Screen live={live} />
    </div>
    {exit !== undefined ? <Notice form="strip" tone={exit ? 'danger' : 'info'} actions={<Button variant="secondary" onClick={live.restart}><RetryIcon size={16} />Restart</Button>}>{`The shell exited${exit ? ` with code ${exit}` : ''}.`}</Notice>
      : failed && <Notice form="strip" actions={<span className="flex items-center gap-1">
        <Button variant="secondary" onClick={() => live.quick('Explain this error')}><Claude />Explain</Button>
        <Button variant="secondary" onClick={() => live.quick('Fix this error')}><Claude />Fix</Button>
        <IconButton label="Dismiss" onClick={() => actions.change(shell.id, { failed: undefined })}><XIcon size={16} /></IconButton></span>}>
        <code className="font-mono text-xs">{failed.command}</code> failed with code {failed.code}.</Notice>}
  </section>;
}

const linesOf = ({ text }: Attachment) => text.split('\n').length;
const countOf = (item: Attachment) => `${linesOf(item)} ${linesOf(item) === 1 ? 'line' : 'lines'}`;
const signOf = (item: Attachment) => item.code ? <CircleXIcon size={16} className="shrink-0 text-danger" /> : <TerminalIcon size={16} className="shrink-0 text-subtle" />;

/** Waiting in the message box: the app's own 56 px tile. Pressing it opens the text to read and edit. */
function Tile({ item, onOpen, onRemove }: { item: Attachment; onOpen(): void; onRemove(): void }) {
  return <li className="attachment-chip ui-squircle relative flex h-14 max-w-48 min-w-0 grow basis-36 items-center gap-1 overflow-hidden rounded-field bg-selected pe-1">
    <PlainButton aria-label={`Read ${item.command}`} className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-field border-0 bg-transparent ps-3 text-start text-xs" onClick={onOpen}>
      {signOf(item)}<span className="grid min-w-0 flex-1"><span className="truncate font-mono">{item.command}</span><span className="truncate text-subtle">{countOf(item)}</span></span></PlainButton>
    <span className="attachment-remove self-start pt-1"><IconButton label={`Remove ${item.command}`} onClick={onRemove}><XIcon size={12} /></IconButton></span>
  </li>;
}

const shown = 4;
/** Sent with a message: the command, then its last lines, which say how it ended. */
function Sent({ item }: { item: Attachment }) {
  const [open, setOpen] = useState(false);
  const lines = item.text.split('\n');
  const long = lines.length > shown;
  const head = <>{signOf(item)}<code className="min-w-0 truncate font-mono text-ink">{item.command}</code><span className="ms-auto shrink-0 text-subtle">{item.code ? `Failed with code ${item.code} · ` : ''}{countOf(item)}</span></>;
  const row = 'flex min-h-9 w-full min-w-0 items-center gap-2 border-0 bg-transparent px-3 text-start text-xs';
  return <section aria-label={`Output of ${item.command}`} className="ui-squircle w-full max-w-md min-w-0 overflow-hidden rounded-field bg-raised">
    {long ? <PlainButton aria-expanded={open} className={`${row} cursor-pointer`} onClick={() => setOpen(!open)}>{head}<Chevron open={open} /></PlainButton> : <div className={row}>{head}</div>}
    <pre tabIndex={0} className="rule-t m-0 max-h-72 overflow-auto px-3 py-2 font-mono text-xs whitespace-pre-wrap text-muted wrap-anywhere">{(open ? lines : lines.slice(-shown)).join('\n')}</pre>
  </section>;
}

function EditText({ item, onClose, onSave }: { item: Attachment; onClose(): void; onSave(text: string): void }) {
  const [draft, setDraft] = useState(item.text);
  return <Modal open title={item.command} onOpenChange={(open) => { if (!open) onClose(); }}>
    <form className="mt-3 grid gap-4" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) onSave(draft); }}>
      <TextareaField autoFocus label="Sent with your message" rows={12} spellCheck={false} value={draft} className="font-mono! text-xs!" onChange={(event) => setDraft(event.currentTarget.value)} />
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={!draft.trim()}>Save</Button></div>
    </form>
  </Modal>;
}

function Chat({ messages, busy, draft, setDraft, attached, setAttached, send }: { messages: Message[]; busy: boolean; draft: string; setDraft(text: string): void; attached: Attachment[]; setAttached(items: Attachment[]): void; send(text: string): void }) {
  const [reading, setReading] = useState<number>();
  const plain = useRef(false);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [messages, busy]);
  const submit = () => { if (busy || !draft.trim() && !attached.length) return; send(draft.trim()); setDraft(''); };
  return <section aria-label="Conversation" className="flex min-h-0 min-w-0 flex-col">
    <div ref={log} className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
      {messages.map(({ by, text, attached: items }, at) => by === 'you' ? <div key={at} className="flex shrink-0 flex-col items-end gap-2">{items?.map((item, index) => <Sent key={index} item={item} />)}{text && <p className="conversation-message">{text}</p>}</div>
        : by === 'did' ? <p key={at} className="flex items-center gap-2 text-ui text-muted"><DiffIcon size={16} />{text}</p>
        : <p key={at} className="text-chat">{text}</p>)}
      {busy && <p role="status" className="text-ui"><span className="activity-shimmer">Thinking</span></p>}
    </div>
    {reading !== undefined && attached[reading] && <EditText item={attached[reading]} onClose={() => setReading(undefined)}
      onSave={(text) => { setAttached(attached.map((item, at) => at === reading ? { ...item, text } : item)); setReading(undefined); }} />}
    <div className="shrink-0 p-3"><div className="grid gap-2 rounded-surface bg-raised p-2">
      {attached.length > 0 && <ul aria-label="Attachments" className="m-0 flex list-none flex-wrap gap-2 p-0">{attached.map((item, at) => <Tile key={at} item={item} onOpen={() => setReading(at)} onRemove={() => setAttached(attached.filter((_, index) => index !== at))} />)}</ul>}
      <div className="flex items-end gap-2 ps-2"><textarea aria-label="Message" rows={Math.min(draft.split('\n').length, 8)} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Reply"
        onPaste={(event) => {
          // Shift with the paste key keeps it as text.
          if (plain.current || !copied || event.clipboardData.getData('text/plain').trim() !== copied.text) return;
          event.preventDefault();
          setAttached([...attached, copied]);
        }}
        onKeyUp={() => { plain.current = false; }}
        onKeyDown={(event) => { plain.current = event.shiftKey; if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); } }}
        className="min-w-0 flex-1 resize-none border-0 bg-transparent! p-0 py-1 text-ui text-ink outline-none placeholder:text-subtle" />
        <IconButton label="Send message" onClick={submit}><ArrowUpIcon size={16} /></IconButton></div></div></div>
  </section>;
}

function App() {
  const [state, setState] = useState<State>('failed');
  const [theme, setTheme] = useState<(typeof themes)[number]['value']>('dark');
  const [{ shells, messages, attached }, setScene] = useState(() => sample('failed'));
  const [tab, setTab] = useState<string | undefined>('1');
  const [file, setFile] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const setAttached = (items: Attachment[]) => setScene((now) => ({ ...now, attached: items }));
  const thinking = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => () => clearTimeout(thinking.current), []);
  const patch = (id: string, change: Partial<Shell>) => (all: Shell[]) => all.map((shell) => shell.id === id ? { ...shell, ...change } : shell);

  const send = (text: string, items: Attachment[]) => {
    setScene((now) => ({ ...now, messages: [...now.messages, { by: 'you', text, attached: items }] }));
    setBusy(true);
    thinking.current = setTimeout(() => {
      setBusy(false);
      setScene((now) => ({ ...now, messages: [...now.messages, ...(/\bfix\b/i.test(text) ? fixes : [{ by: 'claude' as const, text: 'The discount is larger than the total, so the result goes below zero. src/total.ts line 12 subtracts it without a lower limit.' }])] }));
    }, 1400);
  };
  const actions: Actions = {
    change: (id, change) => setScene((now) => ({ ...now, shells: patch(id, change)(now.shells) })),
    fill: (item, words) => {
      // The same text is attached once. Words go after what was already typed.
      if (!attached.some(({ command, text }) => command === item.command && text === item.text)) setAttached([...attached, item]);
      if (words && !draft.includes(words)) setDraft([draft.trimEnd(), words].filter(Boolean).join('\n\n'));
      requestAnimationFrame(() => {
        const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]');
        box?.focus();
        box?.setSelectionRange(box.value.length, box.value.length);
      });
    },
    openFile: (path) => { setFile(path); setTab('file'); },
  };
  const add = () => {
    const id = ['1', '2', '3', '4'].find((value) => !shells.some((shell) => shell.id === value));
    if (!id) return;
    setScene((now) => ({ ...now, shells: [...now.shells, { id, lines: [] }] }));
    setTab(id);
  };
  const close = (id: string) => {
    if (id === 'file') { setFile(undefined); return setTab(shells[0]?.id); }
    const left = shells.filter((shell) => shell.id !== id);
    setScene((now) => ({ ...now, shells: left }));
    if (tab === id) setTab(left[0]?.id ?? (file && 'file'));
  };
  const plain = shells.filter((shell) => !shell.program);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2 *:max-w-full *:overflow-x-auto">
      <h1 className="m-0 me-auto text-ui font-semibold">Terminal, design B</h1>
      <Segments label="State" value={state} options={states} onChange={(next) => { clearTimeout(thinking.current); setState(next); setScene(sample(next)); setTab('1'); setFile(undefined); setBusy(false); setDraft(''); }} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="stage">
      <Chat messages={messages} busy={busy} draft={draft} setDraft={setDraft} attached={attached} setAttached={setAttached} send={(text) => { send(text, attached); setAttached([]); }} />
      <div className="pane"><PaneTabs<string> label="Open tabs" value={tab} onChange={setTab} onClose={close}
        tabs={[...shells.map((shell) => ({ value: shell.id, label: nameOf(shell), icon: shell.exit ? <CircleXIcon size={16} className="text-danger" /> : <TerminalIcon size={16} />,
          ...(!shell.program && plain.indexOf(shell) > 0 && { suffix: String(plain.indexOf(shell) + 1) }), content: <Terminal key={`${state}:${shell.id}`} shell={shell} actions={actions} /> })),
        ...(file ? [{ value: 'file', label: file.split('/').at(-1)!, icon: <FileTypeIcon path={file} size={16} />, content: <EmptyState icon={<FileTypeIcon path={file} size={16} />} title={file} /> }] : [])]}
        additions={[{ value: 'terminal', label: 'Terminal', icon: <TerminalIcon size={16} />, shortcut: '⌘J' }, { value: 'changes', label: 'Changes', icon: <DiffIcon size={16} /> }]}
        onAdd={(value) => { if (value === 'terminal') add(); }}
        actions={<><IconButton label="Full view" side="bottom"><ExpandIcon size={16} /></IconButton><IconButton label="Collapse right sidebar" side="bottom"><PanelRightCloseIcon size={16} /></IconButton></>} /></div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
