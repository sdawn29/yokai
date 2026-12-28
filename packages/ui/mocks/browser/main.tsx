// The browser in the side pane, used by the person and by agents. A: each web page is a side tab. B: one Browser tab holds the pages.
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codexLogo from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursorLogo from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import grokLogo from '../../../../apps/web/src/features/sessions/assets/grok.svg';
import {
  ActionMenu, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, Button, Card, ChevronDownIcon, CircleXIcon, CodeIcon, CommandIcon, CopyIcon,
  CornerDownLeftIcon, DiffIcon, EllipsisIcon, EmptyState, ExpandIcon, FolderIcon, GlobeIcon, IconButton, ImageIcon, Input, Keycaps,
  LaptopIcon, LockIcon, PanelRightCloseIcon, PaneTabs, PlusIcon, RetryIcon, Segments, Select, Spinner, TerminalIcon, TrashIcon,
  TriangleAlertIcon, XIcon,
} from '../../src';
import type { PaneTab } from '../../src';
import './style.css';

const designs = [{ value: 'a', label: 'A · Page tabs' }, { value: 'b', label: 'B · One tab' }] as const;
const states = [
  { value: 'browsing', label: 'Browsing' }, { value: 'agent', label: 'Agent working' }, { value: 'ask', label: 'Asks for a site' },
  { value: 'yours', label: 'You took over' }, { value: 'loading', label: 'Loading' }, { value: 'failed', label: 'Failed' },
  { value: 'empty', label: 'New page' }, { value: 'long', label: 'Long text' },
] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];
type PageId = 'shop' | 'docs' | 'extra';
type Tab = `page:${PageId}` | 'browser' | 'changes' | 'files' | 'terminal';

const pages: Record<PageId, { title: string; address: string }> = {
  shop: { title: 'Checkout', address: 'localhost:5173/checkout' },
  docs: { title: 'Discounts', address: 'https://docs.example.com/payments/discounts' },
  extra: { title: 'New page', address: '' },
};
const longPage = {
  title: 'Applying several discount codes to one order with regional tax rules',
  address: 'https://docs.example.com/payments/discounts/applying-several-codes?region=eu-west&currency=eur&version=2026-12-01',
};

const views = {
  changes: { label: 'Changes', icon: <DiffIcon size={16} /> },
  files: { label: 'Files', icon: <FolderIcon size={16} /> },
  terminal: { label: 'Terminal', icon: <TerminalIcon size={16} /> },
};

const steps = ['Opened localhost:5173/checkout', 'Read the page', 'Typed SAVE10 in Discount code', 'Clicking Apply'];

const agents = {
  claude: { name: 'Claude Code', logo: claudeLogo, tone: '' },
  codex: { name: 'Codex', logo: codexLogo, tone: 'logo-dark' },
  cursor: { name: 'Cursor', logo: cursorLogo, tone: 'logo-light' },
  grok: { name: 'Grok Build', logo: grokLogo, tone: 'logo-light' },
};
type AgentId = keyof typeof agents;
const Agent = createContext<AgentId>('claude');
const useAgent = () => agents[useContext(Agent)];

/** Where the agent is about to click or type. It is drawn over the page and never takes a click itself. */
function AgentPointer() {
  const id = useContext(Agent);
  return <span aria-hidden="true" className="agent-pointer">
    <span className="shape">
      <svg width="24" height="24" viewBox="0 0 24 24">
        {['edge', 'fill'].map((layer) => <path key={layer} className={layer} d="M4 4 20 10 13 13 10 20Z" />)}
      </svg>
      <img src={agents[id].logo} alt="" data-agent={id} />
    </span>
  </span>;
}

/** A website keeps its own colors, whatever the theme. */
function Shop({ target, applied }: { target?: boolean; applied?: boolean }) {
  return <div className="site">
    <header><strong>Storefront</strong><span>Cart</span></header>
    <h2>Checkout</h2>
    <dl>
      <div><dt>Canvas bag</dt><dd>$48.00</dd></div>
      <div><dt>Enamel mug</dt><dd>$16.00</dd></div>
      {applied && <div><dt>SAVE10</dt><dd>-$6.40</dd></div>}
      <div className="total"><dt>Total</dt><dd>{applied ? '$57.60' : '$64.00'}</dd></div>
    </dl>
    <label>Discount code<span className="code"><input defaultValue="SAVE10" /><span className="target"><button type="button">Apply</button>{target && <AgentPointer />}</span></span></label>
    <button type="button" className="pay">Continue to payment</button>
  </div>;
}

function Docs() {
  return <div className="site">
    <header><strong>Example Docs</strong><span>Payments</span></header>
    <h2>Discounts</h2>
    <p>A discount code lowers the total of an order before tax. Each code has a start date, an end date and a limit on how often it can be used.</p>
    <h3>Check a code</h3>
    <p>Send the code with the order. The reply says whether it applies and by how much.</p>
  </div>;
}

function PageBody({ page, state }: { page: PageId; state: State }) {
  if (page === 'extra' || state === 'empty') return <EmptyState icon={<GlobeIcon size={16} />} title="No page open" description="Enter an address above, or ask the agent to open one." />;
  if (state === 'failed') return <EmptyState icon={<CircleXIcon size={16} />} title="Page did not open"
    description="Nothing is running at localhost:5173." action={<Button variant="secondary"><RetryIcon size={16} />Try again</Button>} />;
  return page === 'docs' || state === 'long' ? <Docs /> : <Shop target={state === 'agent'} applied={state === 'browsing'} />;
}

function Address({ address }: { address: string }) {
  const [value, setValue] = useState(address);
  const Icon = !address ? GlobeIcon : address.startsWith('localhost') ? LaptopIcon : LockIcon;
  return <form className="relative min-w-0 flex-1" onSubmit={(event) => event.preventDefault()}>
    <Icon size={16} aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-subtle" />
    <Input aria-label="Address" placeholder="Enter an address" value={value} onValueChange={(next) => setValue(String(next))}
      onFocus={(event) => event.currentTarget.select()} className="ui-input h-7 min-h-7 w-full min-w-0 truncate rounded-control ps-8 pe-2 text-xs" />
  </form>;
}

const pageActions = [
  { value: 'picture', label: 'Add picture to message', icon: <ImageIcon size={16} /> },
  { value: 'copy', label: 'Copy address', icon: <CopyIcon size={16} /> },
  { value: 'external', label: 'Open in default browser', icon: <GlobeIcon size={16} /> },
  { value: 'tools', label: 'Developer tools', icon: <CodeIcon size={16} /> },
  { value: 'clear', label: 'Clear browsing data', icon: <TrashIcon size={16} />, separated: true, danger: true },
];

function Navigation({ state, address, blank }: { state: State; address: string; blank: boolean }) {
  return <>
    <span className="flex shrink-0">
      <IconButton label="Back" side="bottom" disabled={blank}><ArrowLeftIcon size={16} /></IconButton>
      <IconButton label="Forward" side="bottom" disabled><ArrowRightIcon size={16} /></IconButton>
      {state === 'loading' ? <IconButton label="Stop loading" side="bottom"><XIcon size={16} /></IconButton>
        : <IconButton label="Reload" side="bottom" disabled={blank}><RetryIcon size={16} /></IconButton>}
    </span>
    <Address key={address} address={address} />
  </>;
}

function PageMenu() {
  return <ActionMenu label="Page options" trigger={<EllipsisIcon size={16} />} items={pageActions} onAction={() => {}} />;
}

/** Who has the page. Taking over stops the agent's clicks and typing there until it is handed back. */
function Control({ state, setState, children }: { state: State; setState(state: State): void; children?: ReactNode }) {
  if (state !== 'agent' && state !== 'yours') return null;
  const working = state === 'agent';
  const agent = useAgent();
  return <div role="status" className="flex min-h-9 shrink-0 items-center gap-2 px-3 py-1 text-xs">
    <img src={agent.logo} alt="" className={`size-4 shrink-0 object-contain ${agent.tone}`} />
    <span className="min-w-0 flex-1 text-muted wrap-anywhere">{working ? <span className="activity-shimmer">{steps.at(-1)}</span> : `${agent.name} is paused`}</span>
    {children}
    <Button variant={working ? 'secondary' : 'primary'} onClick={() => setState(working ? 'yours' : 'agent')}>{working ? 'Take over' : 'Hand back'}</Button>
  </div>;
}

function Viewport({ page, state }: { page: PageId; state: State }) {
  return <div className="relative flex min-h-0 flex-1 flex-col overflow-auto">
    {state === 'loading' && <span className="load-line" role="progressbar" aria-label="Loading page" />}
    <PageBody page={page} state={state} />
  </div>;
}

function PageA({ page, state, setState }: { page: PageId; state: State; setState(state: State): void }) {
  const { address } = state === 'long' ? longPage : state === 'empty' ? pages.extra : pages[page];
  return <section aria-label="Web page" className="flex h-full min-w-0 flex-col">
    <div className="rule-b flex h-10 shrink-0 items-center gap-1 px-2"><Navigation state={state} address={address} blank={!address} /><PageMenu /></div>
    {page === 'shop' && (state === 'agent' || state === 'yours') && <div className="rule-b"><Control state={state} setState={setState} /></div>}
    <Viewport page={page} state={state} />
  </section>;
}

function PageB({ state, setState }: { state: State; setState(state: State): void }) {
  const [page, setPage] = useState<PageId>('shop');
  const [open, setOpen] = useState(false);
  const shown = state === 'long' ? longPage : state === 'empty' ? pages.extra : pages[page];
  return <section aria-label="Browser" className="flex h-full min-w-0 flex-col">
    <div className="rule-b flex h-10 shrink-0 items-center gap-1 px-2">
      <Navigation state={state} address={shown.address} blank={!shown.address} />
      <ActionMenu label="Open pages" trigger={<span className="flex items-center gap-1 text-xs">{Object.keys(pages).length - 1}<ChevronDownIcon size={12} /></span>}
        items={[
          { value: 'shop', label: pages.shop.title, detail: pages.shop.address, icon: <LaptopIcon size={16} />, checked: page === 'shop' },
          { value: 'docs', label: pages.docs.title, detail: 'docs.example.com', icon: <GlobeIcon size={16} />, checked: page === 'docs' },
          { value: 'extra', label: 'New page', icon: <PlusIcon size={16} />, separated: true },
        ]} onAction={(value) => setPage(value as PageId)} />
      <PageMenu />
    </div>
    <Viewport page={page} state={state} />
    {(state === 'agent' || state === 'yours') && <div className="rule-t shrink-0">
      {open && <ol aria-label="What the agent did" className="rule-b m-0 grid list-none gap-1 px-3 py-2 text-xs text-muted">
        {steps.slice(0, -1).map((step) => <li key={step} className="ps-6 wrap-anywhere">{step}</li>)}
      </ol>}
      <Control state={state} setState={setState}>
        <IconButton label={open ? 'Hide steps' : 'Show steps'} aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronDownIcon size={16} className={open ? '' : 'rotate-180'} />
        </IconButton>
      </Control>
    </div>}
  </section>;
}

function Pane({ design, state, setState }: { design: Design; state: State; setState(state: State): void }) {
  const first: Tab = design === 'a' ? 'page:shop' : 'browser';
  const [open, setOpen] = useState<Tab[]>(design === 'a' ? ['changes', 'page:shop', 'page:docs'] : ['changes', 'browser']);
  const [current, setCurrent] = useState<Tab | undefined>(first);
  const tab = (value: Tab): PaneTab<Tab> => {
    if (value === 'browser') return { value, label: 'Browser', icon: <GlobeIcon size={16} />, content: <PageB state={state} setState={setState} /> };
    if (value.startsWith('page:')) {
      const id = value.slice(5) as PageId;
      const busy = id === 'shop' && (state === 'agent' || state === 'loading');
      const title = id === 'shop' && state === 'long' ? longPage.title : id === 'shop' && state === 'empty' ? 'New page' : pages[id].title;
      return { value, label: title.length > 24 ? `${title.slice(0, 23)}…` : title, icon: busy ? <Spinner /> : <GlobeIcon size={16} />,
        content: <PageA page={id} state={id === 'shop' ? state : 'browsing'} setState={setState} /> };
    }
    const view = views[value as keyof typeof views];
    return { value, ...view, content: <p className="px-3 py-2 text-xs text-muted">{view.label} stays as it is today.</p> };
  };
  return <PaneTabs label="Open tabs" value={current} tabs={open.map(tab)} onChange={setCurrent}
    onClose={(value) => { const rest = open.filter((item) => item !== value); setOpen(rest); if (value === current) setCurrent(rest.at(-1)); }}
    additions={[{ value: design === 'a' ? 'page:extra' as Tab : 'browser' as Tab, label: 'Browser', icon: <GlobeIcon size={16} />, shortcut: '⌘⌥O' },
      ...(['changes', 'files', 'terminal'] as const).map((value) => ({ value: value as Tab, ...views[value] }))]}
    onAdd={(value) => { if (!open.includes(value)) setOpen([...open, value]); setCurrent(value); }}
    actions={<><IconButton label="Full view" side="bottom"><ExpandIcon size={16} /></IconButton>
      <IconButton label="Collapse right sidebar" side="bottom"><PanelRightCloseIcon size={16} /></IconButton></>} />;
}

function Row({ children, live }: { children: string; live?: boolean }) {
  return <div className="flex min-h-7.5 min-w-0 items-center gap-2 px-2 py-1 text-xs text-muted">
    <GlobeIcon size={16} className="shrink-0 text-subtle" /><span className={`min-w-0 truncate ${live ? 'activity-shimmer' : ''}`}>{children}</span>
  </div>;
}

function SiteQuestion({ onAnswer }: { onAnswer(allowed: boolean): void }) {
  const { name } = useAgent();
  return <Card dock label="Approval required" icon={<TriangleAlertIcon size={16} className="shrink-0 text-caution" />} title="Use docs.example.com?"
    meta={name}
    footer={<>
      <Button variant="ghost" onClick={() => onAnswer(false)}>Deny<Keycaps keys="Esc" /></Button>
      <Button variant="primary" onClick={() => onAnswer(true)}>Allow in this thread
        <span aria-hidden="true" className="flex items-center opacity-40"><CommandIcon size={12} /><CornerDownLeftIcon size={12} /></span></Button>
    </>}>
    <p className="px-3 pb-2 leading-5 text-muted">{name} can read, click and type on this site. Where you are signed in, it acts as you.</p>
    <dl className="rule-t m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 px-3 py-2 leading-5">
      <dt className="text-subtle">Page</dt><dd className="m-0 font-mono wrap-anywhere">{pages.docs.address}</dd>
    </dl>
  </Card>;
}

function Chat({ state, setState }: { state: State; setState(state: State): void }) {
  const active = state === 'agent' || state === 'yours' || state === 'ask' || state === 'loading';
  return <section aria-label="Conversation" className="flex h-full min-w-0 flex-col">
    <header className="rule-b flex h-toolbar shrink-0 items-center px-4 text-ui font-semibold">Add discount codes</header>
    <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-4">
      <p className="conversation-message justify-self-end">Check that SAVE10 works at checkout.</p>
      <div>
        {state === 'failed' ? <Row>Could not open localhost:5173/checkout</Row> : steps.map((step, index) => {
          if (state === 'loading' && index > 0) return null;
          const last = index === steps.length - 1;
          return <Row key={step} live={state === 'agent' && last}>{last && state !== 'agent' ? 'Clicked Apply' : step}</Row>;
        })}
        {state === 'ask' && <Row live>Opening docs.example.com</Row>}
      </div>
      {!active && state !== 'failed' && <p className="text-chat">SAVE10 takes 10% off. The total went from $64.00 to $57.60.</p>}
    </div>
    <div className="shrink-0 p-3">
      {state === 'ask' ? <SiteQuestion onAnswer={() => setState('browsing')} />
        : <div className="flex items-end gap-2 rounded-surface bg-sidebar p-3 text-ui text-subtle"><span className="flex-1">Send a follow-up</span>
          <span className="grid size-7 place-items-center rounded-control bg-raised"><ArrowUpIcon size={16} /></span></div>}
    </div>
  </section>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('agent');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [agent, setAgent] = useState<AgentId>('claude');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <Agent value={agent}><main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Browser</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Select label="State" variant="filled" value={state} items={[...states]} onValueChange={(next) => setState(next as State)} />
      <Select label="Agent" variant="filled" value={agent} items={Object.entries(agents).map(([value, { name }]) => ({ value, label: name }))} onValueChange={(next) => setAgent(next as AgentId)} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="stage">
      <Chat state={state} setState={setState} />
      <div className="pane"><Pane key={design} design={design} state={state} setState={setState} /></div>
    </div>
  </main></Agent>;
}
createRoot(document.getElementById('root')!).render(<App />);
