// Errors of a page or the dev server, added to the message. A: a count in the address row that opens a list. B: a strip under the address row.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, Button, CircleXIcon, CodeIcon, CopyIcon, DiffIcon, EllipsisIcon, EmptyState, FitWidthIcon, GlobeIcon, IconButton, ImageIcon, Input, LaptopIcon,
  MessageIcon, Modal, Notice, PaneTabs, PanelRightCloseIcon, PickElementIcon, PlayIcon, PlusIcon, Popover, PopoverContent, PopoverTitle, PopoverTrigger, RetryIcon, RotateIcon, Segments, ServerIcon,
  StopIcon, TerminalIcon, TextareaField, TrashIcon, XIcon,
} from '../../src';
import './style.css';

const pick = <const T extends Record<string, string>>(names: T) => Object.entries(names).map(([value, label]) => ({ value: value as keyof T & string, label }));
const designs = pick({ a: 'A · Count in the row', b: 'B · Strip' });
const states = pick({ none: 'No errors', few: 'Few', many: 'Many', server: 'Server failed' });
const themes = pick({ dark: 'Dark', light: 'Light' });
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];
type Tab = 'page' | 'output';

interface PageError { id: string; title: string; where: string; times?: number; text: string }
interface Attached { id: string; name: string; from: string; text: string }

const few: PageError[] = [
  { id: 'total', title: 'TypeError: Cannot read properties of undefined (reading \'price\')', where: 'src/cart/total.ts:14', times: 3, text: 'Console error, 3 times\nTypeError: Cannot read properties of undefined (reading \'price\')\n  at src/cart/total.ts:14' },
  { id: 'discount', title: 'POST /api/discount', where: '500', text: 'Request failed\nPOST http://localhost:5173/api/discount (fetch): 500' },
];
const many: PageError[] = [...few, ...Array.from({ length: 12 }, (_, at) => ({
  id: `image-${at}`, title: `GET /images/products/canvas-bag-in-natural-cotton-${at + 1}.jpg`, where: '404', text: `Request failed\nGET http://localhost:5173/images/products/canvas-bag-in-natural-cotton-${at + 1}.jpg (image): 404`,
}))];
const output = '$ pnpm dev\n\n> storefront@0.4.0 dev\n> vite\n\nerror when starting dev server:\nError: Cannot find module \'./theme\'\n  at vite.config.ts:3:22';
const page = 'localhost:5173/checkout';
const counted = (count: number) => `${count} page ${count === 1 ? 'error' : 'errors'}`;
const bundle = (errors: PageError[]): Attached => ({ id: 'page', name: counted(errors.length), from: page, text: `Errors on http://${page}\n\n${errors.map(({ text }) => text).join('\n\n')}` });
const serverError: Attached = { id: 'server', name: 'Dev server error', from: 'Ended with code 1', text: `The dev server ended with code 1.\n\n${output}` };

/** Each error on its own row, with the way to add only that one. */
function Errors({ errors, add }: { errors: PageError[]; add(errors: PageError[]): void }) {
  return <ul role="list" aria-label="Page errors" className="ui-dividers m-0 max-h-64 list-none overflow-y-auto p-0" tabIndex={0}>
    {errors.map((error) => <li key={error.id} className="flex min-w-0 items-center gap-2 py-1 ps-3 pe-2">
      <span className="grid min-w-0 flex-1 text-xs">
        <span className="line-clamp-3 text-ink wrap-anywhere">{error.title}</span>
        <span className="font-mono text-subtle wrap-anywhere">{error.where}{error.times && ` · ${error.times} times`}</span>
      </span>
      <IconButton label="Add this error to message" onClick={() => add([error])}><PlusIcon size={16} /></IconButton>
    </li>)}
  </ul>;
}

function ErrorCount({ errors, add }: { errors: PageError[]; add(errors: PageError[]): void }) {
  const [open, setOpen] = useState(false);
  const send = (chosen: PageError[]) => { setOpen(false); add(chosen); };
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger render={<IconButton label={counted(errors.length)} side="bottom" data-open={open || undefined} className="w-auto! px-2!">
      <span className="flex items-center gap-1 text-danger"><CircleXIcon size={16} /><span className="text-xs tabular-nums">{errors.length}</span></span>
    </IconButton>} />
    <PopoverContent side="bottom" align="end" sideOffset={4} collisionPadding={8}
      className="ui-overlay-surface ui-popup-motion ui-edge z-50 grid w-80 max-w-[calc(100vw-1rem)] gap-0! overflow-hidden rounded-overlay p-0! text-xs shadow-overlay">
      <div className="rule-b flex items-center gap-2 py-2 ps-3 pe-2">
        <PopoverTitle className="m-0 min-w-0 flex-1 text-ui font-semibold text-ink">{counted(errors.length)}</PopoverTitle>
        <Button variant="secondary" onClick={() => send(errors)}><MessageIcon size={16} />{errors.length > 1 ? 'Add all to message' : 'Add to message'}</Button>
      </div>
      <Errors errors={errors} add={send} />
    </PopoverContent>
  </Popover>;
}

function ErrorStrip({ errors, add, dismiss }: { errors: PageError[]; add(errors: PageError[]): void; dismiss(): void }) {
  const [open, setOpen] = useState(false);
  return <div className="rule-b shrink-0">
    <Notice form="strip" actions={<span className="flex flex-wrap items-center gap-1">
      <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</Button>
      <Button variant="secondary" onClick={() => add(errors)}><MessageIcon size={16} />Add to message</Button>
      <IconButton label="Dismiss" onClick={dismiss}><XIcon size={16} /></IconButton></span>}>{counted(errors.length)}</Notice>
    {open && <Errors errors={errors} add={add} />}
  </div>;
}

function ServerMenu({ failed, addServer, showOutput, start }: { failed: boolean; addServer(): void; showOutput(): void; start(): void }) {
  return <ActionMenu label="Dev server" hint={`Dev server: ${failed ? 'failed' : 'running'}`} onAction={(value) => { if (value === 'add') addServer(); else if (value === 'output') showOutput(); else if (value === 'start') start(); }}
    items={failed ? [
      { value: 'start', label: 'Start again', detail: 'pnpm dev', icon: <PlayIcon size={16} /> },
      { value: 'output', label: 'Show output', icon: <TerminalIcon size={16} /> },
      { value: 'add', label: 'Add error to message', icon: <MessageIcon size={16} /> },
    ] : [
      { value: 'open', label: 'Open page', detail: 'localhost:5173', icon: <GlobeIcon size={16} /> },
      { value: 'output', label: 'Show output', icon: <TerminalIcon size={16} /> },
      { value: 'restart', label: 'Restart', icon: <RetryIcon size={16} />, separated: true },
      { value: 'stop', label: 'Stop', icon: <StopIcon size={16} /> },
    ]}
    trigger={failed ? <span className="flex items-center gap-1 text-danger"><CircleXIcon size={16} /><span className="text-xs">Failed</span></span>
      : <span className="flex items-center gap-1"><ServerIcon size={16} className="text-positive" /><span className="text-xs text-ink tabular-nums">5173</span></span>} />;
}

function WebPage({ design, state, errors, add, addServer, showOutput, settle }: {
  design: Design; state: State; errors: PageError[]; add(errors: PageError[]): void; addServer(): void; showOutput(): void; settle(state: State): void;
}) {
  const failed = state === 'server';
  return <section aria-label="Web page" className="@container flex h-full min-w-0 flex-col">
    <div className="rule-b flex min-h-10 shrink-0 flex-wrap items-center gap-1 px-2 py-1">
      <span className="flex shrink-0">
        <IconButton label="Back" side="bottom" disabled><ArrowLeftIcon size={16} /></IconButton>
        <IconButton label="Forward" side="bottom" disabled><ArrowRightIcon size={16} /></IconButton>
        <IconButton label="Reload" side="bottom" onClick={() => settle('none')}><RetryIcon size={16} /></IconButton>
      </span>
      <form className="relative min-w-0 flex-1 @max-md:order-last @max-md:basis-full" onSubmit={(event) => event.preventDefault()}>
        <LaptopIcon size={16} className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-subtle" />
        <Input aria-label="Address" defaultValue={page} className="ui-input h-7 min-h-7 w-full min-w-0 truncate rounded-control ps-8 pe-2 text-xs" />
      </form>
      <span className="flex shrink-0 gap-1 @max-md:ms-auto">
        {design === 'a' && errors.length > 0 && <ErrorCount errors={errors} add={add} />}
        <IconButton label="Pick an element" side="bottom" disabled={failed}><PickElementIcon size={16} /></IconButton>
        <ServerMenu failed={failed} addServer={addServer} showOutput={showOutput} start={() => settle('none')} />
        <ActionMenu label="Page options" trigger={<EllipsisIcon size={16} />} onAction={() => {}} items={[
          { value: 'size', label: 'Page size', icon: <FitWidthIcon size={16} />, disabled: failed },
          { value: 'turn', label: 'Rotate', icon: <RotateIcon size={16} />, disabled: true },
          { value: 'picture', label: 'Add picture to message', icon: <ImageIcon size={16} />, separated: true, disabled: failed },
          { value: 'copy', label: 'Copy address', icon: <CopyIcon size={16} /> },
          { value: 'external', label: 'Open in default browser', icon: <GlobeIcon size={16} /> },
          { value: 'tools', label: 'Developer tools', icon: <CodeIcon size={16} />, disabled: failed },
          { value: 'clear', label: 'Clear browsing data', icon: <TrashIcon size={16} />, separated: true, danger: true },
        ]} />
      </span>
    </div>
    {design === 'b' && errors.length > 0 && <ErrorStrip errors={errors} add={add} dismiss={() => settle('none')} />}
    <div className="flex min-h-0 flex-1 flex-col overflow-auto bg-inset">
      {failed ? <EmptyState icon={<ServerIcon size={16} />} title="The dev server failed" description="It ended with code 1."
        action={<span className="flex flex-wrap justify-center gap-2"><Button variant="secondary" onClick={addServer}><MessageIcon size={16} />Add to message</Button>
          <Button variant="secondary" onClick={showOutput}>Show output</Button><Button variant="secondary" onClick={() => settle('none')}>Start again</Button></span>} />
        : <div className="site w-full"><h2>Checkout</h2><p><span>Canvas bag</span><span>$48.00</span></p><p><span>Enamel mug</span><span>$16.00</span></p><p><strong>Total</strong><strong>{errors.length ? '$NaN' : '$64.00'}</strong></p></div>}
    </div>
  </section>;
}

function Output({ failed, addServer, start }: { failed: boolean; addServer(): void; start(): void }) {
  return <section aria-label="Dev server output" className="flex h-full min-w-0 flex-col">
    <pre tabIndex={0} className="m-0 min-h-0 flex-1 overflow-auto p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere">{failed ? output : '$ pnpm dev\n\n  VITE  ready in 412 ms\n\n  Local:   http://localhost:5173/'}</pre>
    {failed && <Notice form="strip" actions={<span className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={addServer}><MessageIcon size={16} />Add to message</Button><Button variant="secondary" onClick={start}><PlayIcon size={16} />Start again</Button></span>}>
      The dev server ended with code 1.</Notice>}
  </section>;
}

/** What will be sent, to read and to take things out of. */
function ReadDialog({ item, onClose, onSave }: { item: Attached; onClose(): void; onSave(text: string): void }) {
  const [text, setText] = useState(item.text);
  return <Modal open title={item.name} onOpenChange={(open) => { if (!open) onClose(); }}>
    <form className="mt-3 grid gap-4" onSubmit={(event) => { event.preventDefault(); onSave(text); }}>
      <TextareaField autoFocus label="Sent with your message" rows={12} spellCheck={false} value={text} className="font-mono! text-xs!" onChange={(event) => setText(event.currentTarget.value)} />
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={!text.trim()}>Save</Button></div>
    </form>
  </Modal>;
}

function Chat({ items, open, remove }: { items: Attached[]; open(item: Attached): void; remove(id: string): void }) {
  return <section aria-label="Conversation" className="flex h-full min-w-0 flex-col">
    <header className="rule-b flex h-toolbar shrink-0 items-center px-4 text-ui font-semibold">Checkout layout</header>
    <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-4">
      <p className="conversation-message justify-self-end">Take the discount off the total.</p><p className="text-chat">Done. The discount now comes off the total on the checkout page.</p>
    </div>
    <div className="shrink-0 p-3"><div className="grid gap-2 rounded-surface bg-raised p-2">
      {items.length > 0 && <ul role="list" aria-label="Attachments" className="m-0 flex list-none flex-wrap gap-2 p-0">
        {items.map((item) => <li key={item.id} className="attachment-chip ui-squircle flex h-14 max-w-48 min-w-0 grow basis-36 items-center gap-1 overflow-hidden rounded-field bg-selected pe-1">
          <button type="button" title="Read or edit what is sent" className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-field border-0 bg-transparent ps-3 text-start text-xs text-ink" onClick={() => open(item)}>
            <CircleXIcon size={16} className="shrink-0 text-danger" /><span className="grid min-w-0 flex-1"><span className="truncate">{item.name}</span><span className="truncate text-subtle">{item.from}</span></span>
          </button>
          <span className="attachment-remove self-start pt-1"><IconButton label={`Remove ${item.name}`} onClick={() => remove(item.id)}><XIcon size={12} /></IconButton></span>
        </li>)}
      </ul>}
      <div className="flex items-end gap-2 ps-2"><textarea aria-label="Message" rows={1} placeholder="Reply" className="min-w-0 flex-1 resize-none border-0 bg-transparent! p-0 py-1 text-ui text-ink outline-none placeholder:text-subtle" />
        <IconButton label="Send message"><ArrowUpIcon size={16} /></IconButton></div>
    </div></div>
  </section>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('few');
  const [theme, setTheme] = useState<(typeof themes)[number]['value']>('dark');
  const [tab, setTab] = useState<Tab>('page');
  const [items, setItems] = useState<Attached[]>([]);
  const [reading, setReading] = useState<Attached>();
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  // Added again, it replaces what was there, so nothing is sent twice.
  const put = (item: Attached) => {
    setItems((all) => all.some(({ id }) => id === item.id) ? all.map((old) => old.id === item.id ? item : old) : [...all, item]);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('textarea[aria-label=Message]')?.focus());
  };
  const errors = state === 'few' ? few : state === 'many' ? many : [];
  const settle = (next: State) => { setState(next); if (next !== 'server') setTab('page'); };
  const addServer = () => put(serverError);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2 *:max-w-full *:overflow-x-auto">
      <h1 className="m-0 me-auto text-ui font-semibold">Send errors to the agent</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Segments label="Errors" value={state} options={states} onChange={settle} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {reading && <ReadDialog item={reading} onClose={() => setReading(undefined)} onSave={(text) => { put({ ...reading, text }); setReading(undefined); }} />}
    <div className="stage">
      <Chat items={items} open={setReading} remove={(id) => setItems((all) => all.filter((item) => item.id !== id))} />
      <div className="pane"><PaneTabs<Tab> label="Open tabs" value={tab} onChange={setTab} onClose={() => {}} onAdd={() => {}} tabs={[
        { value: 'page', label: 'Checkout', icon: <GlobeIcon size={16} />, content: <WebPage design={design} state={state} errors={errors} add={(chosen) => put(bundle(chosen))} addServer={addServer} showOutput={() => setTab('output')} settle={settle} /> },
        { value: 'output', label: 'Dev server', icon: <ServerIcon size={16} />, content: <Output failed={state === 'server'} addServer={addServer} start={() => settle('none')} /> },
      ]} additions={[{ value: 'page', label: 'Changes', icon: <DiffIcon size={16} /> }]} actions={<IconButton label="Collapse right sidebar" side="bottom"><PanelRightCloseIcon size={16} /></IconButton>} /></div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
