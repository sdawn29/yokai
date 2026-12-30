// Page sizes and picking an element in the Browser tab. A: a size menu in the address row. B: a row of sizes under it. Picking is the same in both.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react';
import { createRoot } from 'react-dom/client';
import { AppWindow, MoveHorizontal, RotateCwSquare, Smartphone, SquareMousePointer, Tablet } from 'lucide-react';
import {
  ActionMenu, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, Button, CodeIcon, CopyIcon, DiffIcon, EllipsisIcon, ExpandIcon, GlobeIcon, IconButton,
  ImageIcon, Input, LaptopIcon, PanelRightCloseIcon, PaneTabs, RetryIcon, Segments, TerminalIcon, TrashIcon, XIcon,
} from '../../src';
import './style.css';

const designs = [{ value: 'a', label: 'A · Size menu' }, { value: 'b', label: 'B · Size row' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];

const sizes = {
  fit: { label: 'Fit to pane', short: 'Fit', icon: <MoveHorizontal size={16} strokeWidth={1.75} />, width: 0, height: 0 },
  phone: { label: 'Phone', short: 'Phone', icon: <Smartphone size={16} strokeWidth={1.75} />, width: 390, height: 844 },
  tablet: { label: 'Tablet', short: 'Tablet', icon: <Tablet size={16} strokeWidth={1.75} />, width: 820, height: 1180 },
  desktop: { label: 'Desktop', short: 'Desktop', icon: <AppWindow size={16} strokeWidth={1.75} />, width: 1440, height: 900 },
};
type Size = keyof typeof sizes;
const sizeNames = Object.keys(sizes) as Size[];
interface Picked { name: string; selector: string }

/** A website keeps its own colors, whatever the theme. It reflows with the width it is given. */
function Shop({ picking, onPick }: { picking: boolean; onPick(picked: Picked): void }) {
  const part = (name: string, selector: string) => ({
    'data-part': name, ...(picking && { tabIndex: 0, onClick: (event: { preventDefault(): void; stopPropagation(): void }) => { event.preventDefault(); event.stopPropagation(); onPick({ name, selector }); },
      onKeyDown: (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); onPick({ name, selector }); } } }),
  });
  return <div className="site" data-picking={picking || undefined}>
    <header {...part('Header', 'header.top')}><strong>Storefront</strong><nav><span>Shop</span><span>Orders</span><span>Cart</span></nav></header>
    <div className="columns">
      <section>
        <h2 {...part('Checkout', 'main h2')}>Checkout</h2>
        <label>Email<input {...part('Email', 'input#email')} defaultValue="sam@example.com" /></label>
        <label>Address<input {...part('Address', 'input#address')} defaultValue="12 Mill Lane" /></label>
        <label>Discount code<span className="code"><input {...part('Discount code', 'input#code')} defaultValue="SAVE10" /><button type="button" {...part('Apply', 'form .code button')}>Apply</button></span></label>
      </section>
      <section {...part('Order summary', 'aside.summary')} className="summary">
        <dl><div><dt>Canvas bag</dt><dd>$48.00</dd></div><div><dt>Enamel mug</dt><dd>$16.00</dd></div><div className="total"><dt>Total</dt><dd>$64.00</dd></div></dl>
        <button type="button" className="pay" {...part('Continue to payment', 'button.pay')}>Continue to payment</button>
      </section>
    </div>
  </div>;
}

function useBox(ref: RefObject<HTMLElement | null>) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref]);
  return box;
}

const scaleFor = (size: Size, room: number) => size === 'fit' || !room ? 1 : Math.min(1, room / sizes[size].width);

function Viewport({ size, turned, onRoom, children }: { size: Size; turned: boolean; onRoom(width: number): void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useBox(ref);
  useEffect(() => onRoom(box.width), [box.width, onRoom]);
  const { width, height } = turned ? { width: sizes[size].height, height: sizes[size].width } : sizes[size];
  const scale = size === 'fit' || !box.width ? 1 : Math.min(1, box.width / width);
  // The page is as tall as the device, or as the room there is when that is less.
  const tall = Math.min(height, box.height / scale);
  return <div ref={ref} className="min-h-0 flex-1 overflow-hidden bg-inset">
    {size === 'fit' ? <div className="size-full overflow-auto">{children}</div>
      : <div className="mx-auto overflow-hidden" style={{ width: width * scale, height: tall * scale }}>
        <div className="overflow-auto" style={{ width, height: tall, transform: `scale(${scale})`, transformOrigin: '0 0' } as CSSProperties}>{children}</div>
      </div>}
  </div>;
}

const RotateIcon = () => <RotateCwSquare size={16} strokeWidth={1.75} />;

function WebPage({ design, size, setSize, picking, setPicking, onPick }: {
  design: Design; size: Size; setSize(size: Size): void; picking: boolean; setPicking(on: boolean): void; onPick(picked: Picked): void;
}) {
  const [room, setRoom] = useState(0);
  const [turned, setTurned] = useState(false);
  const [row, setRow] = useState(true);
  const turns = size === 'phone' || size === 'tablet';
  const { width, height } = sizes[size];
  const [across, down] = turned && turns ? [height, width] : [width, height];
  const percent = Math.round(100 * (room ? Math.min(1, room / (across || room)) : scaleFor(size, room)));
  const measure = size === 'fit' ? `${Math.round(room)} wide` : `${across} by ${down}${percent < 100 ? `, shown at ${percent}%` : ''}`;
  return <section aria-label="Web page" className="flex h-full min-w-0 flex-col" onKeyDown={(event) => { if (event.key === 'Escape') setPicking(false); }}>
    <div className="rule-b flex h-10 shrink-0 items-center gap-1 px-2">
      <span className="flex shrink-0">
        <IconButton label="Back" side="bottom"><ArrowLeftIcon size={16} /></IconButton>
        <IconButton label="Forward" side="bottom" disabled><ArrowRightIcon size={16} /></IconButton>
        <IconButton label="Reload" side="bottom"><RetryIcon size={16} /></IconButton>
      </span>
      <form className="relative min-w-0 flex-1" onSubmit={(event) => event.preventDefault()}>
        <LaptopIcon size={16} aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-subtle" />
        <Input aria-label="Address" defaultValue="localhost:5173/checkout" className="ui-input h-7 min-h-7 w-full min-w-0 truncate rounded-control ps-8 pe-2 text-xs" />
      </form>
      <IconButton label="Pick an element" side="bottom" aria-pressed={picking} className={picking ? 'bg-selected! text-ink!' : ''} onClick={() => setPicking(!picking)}><SquareMousePointer size={16} strokeWidth={1.75} /></IconButton>
      {design === 'a' ? <ActionMenu label="Page size" hint={`Page size: ${sizes[size].label}`} trigger={sizes[size].icon}
        items={[...sizeNames.map((value) => ({ value, label: sizes[value].label, icon: sizes[value].icon, checked: size === value,
          ...(value !== 'fit' && { detail: `${sizes[value].width} by ${sizes[value].height}` }) })),
          { value: 'turn', label: 'Rotate', icon: <RotateIcon />, separated: true, disabled: !turns }]}
        onAction={(value) => { if (value === 'turn') setTurned(!turned); else setSize(value as Size); }} />
        : <IconButton label="Page size" side="bottom" aria-pressed={row} className={row ? 'bg-selected! text-ink!' : ''} onClick={() => { setRow(!row); if (row) setSize('fit'); }}>{sizes.phone.icon}</IconButton>}
      <ActionMenu label="Page options" trigger={<EllipsisIcon size={16} />} items={[
        { value: 'picture', label: 'Add picture to message', icon: <ImageIcon size={16} /> },
        { value: 'copy', label: 'Copy address', icon: <CopyIcon size={16} /> },
        { value: 'external', label: 'Open in default browser', icon: <GlobeIcon size={16} /> },
        { value: 'tools', label: 'Developer tools', icon: <CodeIcon size={16} /> },
        { value: 'clear', label: 'Clear browsing data', icon: <TrashIcon size={16} />, separated: true, danger: true },
      ]} onAction={() => {}} />
    </div>
    {design === 'b' && row && <div className="rule-b flex min-h-9 shrink-0 flex-wrap items-center gap-2 px-2 py-1">
      <Segments label="Page size" value={size} options={sizeNames.map((value) => ({ value, label: sizes[value].short }))} onChange={setSize} />
      {turns && <IconButton label="Rotate" onClick={() => setTurned(!turned)}><RotateIcon /></IconButton>}
      <span className="ms-auto pe-1 text-xs text-muted tabular-nums">{measure}</span>
    </div>}
    {picking && <div role="status" className="rule-b flex min-h-9 shrink-0 items-center gap-2 px-3 py-1 text-xs">
      <SquareMousePointer size={16} strokeWidth={1.75} className="shrink-0 text-info" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-muted">Click what you want to talk about</span>
      <Button variant="secondary" onClick={() => setPicking(false)}>Cancel</Button>
    </div>}
    <Viewport size={size} turned={turned && turns} onRoom={setRoom}><Shop picking={picking} onPick={onPick} /></Viewport>
  </section>;
}

function Chat({ picked, onRemove }: { picked: Picked[]; onRemove(at: number): void }) {
  return <section aria-label="Conversation" className="flex h-full min-w-0 flex-col">
    <header className="rule-b flex h-toolbar shrink-0 items-center px-4 text-ui font-semibold">Checkout layout</header>
    <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-4">
      <p className="conversation-message justify-self-end">Start the shop so I can look at checkout.</p>
      <p className="text-chat">It is running at <a href="#shop" onClick={(event) => event.preventDefault()}>localhost:5173/checkout</a>.</p>
    </div>
    <div className="shrink-0 p-3"><div className="grid gap-2 rounded-surface bg-sidebar p-3">
      {picked.length > 0 && <ul aria-label="Attachments" className="m-0 flex list-none flex-wrap gap-2 p-0">
        {picked.map((item, index) => <li key={index} className="flex h-7 max-w-full min-w-0 items-center gap-2 rounded-control bg-raised ps-2 text-xs">
          <SquareMousePointer size={16} strokeWidth={1.75} className="shrink-0 text-subtle" aria-hidden="true" />
          <span className="min-w-0 truncate">{item.name}</span><span className="picked-selector min-w-0 truncate font-mono text-subtle">{item.selector}</span>
          <IconButton label={`Remove ${item.name}`} onClick={() => onRemove(index)}><XIcon size={16} /></IconButton>
        </li>)}
      </ul>}
      <div className="flex items-end gap-2"><textarea aria-label="Message" rows={1} placeholder="Send a follow-up" className="min-w-0 flex-1 resize-none border-0 bg-transparent p-0 text-ui text-ink outline-none placeholder:text-subtle" />
        <IconButton label="Send message"><ArrowUpIcon size={16} /></IconButton></div>
    </div></div>
  </section>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [size, setSize] = useState<Size>('phone');
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Picked[]>([]);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const page = <WebPage key={design} design={design} size={size} setSize={setSize} picking={picking} setPicking={setPicking}
    onPick={(item) => { setPicked((all) => [...all, item]); setPicking(false); }} />;
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Browser sizes and picking</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="stage">
      <Chat picked={picked} onRemove={(at) => setPicked((all) => all.filter((_, index) => index !== at))} />
      <div className="pane"><PaneTabs label="Open tabs" value="page" onChange={() => {}} onClose={() => {}} onAdd={() => {}}
        tabs={[{ value: 'page', label: 'Checkout', icon: <GlobeIcon size={16} />, content: page }]}
        additions={[{ value: 'changes', label: 'Changes', icon: <DiffIcon size={16} /> }, { value: 'terminal', label: 'Terminal', icon: <TerminalIcon size={16} /> }]}
        actions={<><IconButton label="Full view" side="bottom"><ExpandIcon size={16} /></IconButton><IconButton label="Collapse right sidebar" side="bottom"><PanelRightCloseIcon size={16} /></IconButton></>} /></div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
