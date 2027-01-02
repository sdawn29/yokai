// composer-notices: a soft edge for what the composer says above the box. A, a card of its own, was chosen over one shared edge (B) and a card tucked behind (C), and is the app's own component now.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpIcon, IconButton, PlusIcon, Segments, Select } from '../../src';
import { ComposerStatus, handoffFact, machineFacts, planFact, type Fact } from '../../../../apps/web/src/features/sessions/components/composer-status';
import { UserMessage } from '../../../../apps/web/src/features/sessions/components/conversation-bubbles';
import './style.css';

const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;

const nothing = () => {};
const failed: Fact = { id: 'connection', tone: 'danger', text: 'Couldn’t reconnect. Codex stopped before it was ready.',
  actions: [{ label: 'Retry connection', run: nothing }, { label: 'Start a new thread', run: nothing }] };
const signIn: Fact = { id: 'linear', tone: 'caution', text: 'linear needs sign in to use its tools', actions: [{ label: 'Sign in', run: nothing }], remove: { label: 'Dismiss linear', run: nothing } };
const queued: Fact = { id: 'queued', tone: 'queued', name: 'Queued', text: 'Then add a test for the empty cart and run the whole suite again', actions: [{ label: 'Edit', run: nothing }], remove: { label: 'Remove queued message', run: nothing } };
const plan = planFact([
  { content: 'Read the checkout flow', status: 'completed' }, { content: 'Add the discount field', status: 'in_progress' }, { content: 'Run the tests', status: 'pending' },
]);
const longPlan = planFact([
  { content: 'Read the checkout flow', status: 'completed' }, { content: 'List where a price is rounded', status: 'completed' }, { content: 'Add a discounts table', status: 'completed' },
  { content: 'Check codes on the server', status: 'completed' }, { content: 'Add the discount field', status: 'completed' },
  { content: 'Show what was taken off in the order summary, the receipt and the email, and keep the tax line right for orders that mix taxed and untaxed items', status: 'in_progress' },
  { content: 'Say why a code was refused', status: 'pending' }, { content: 'Cover expired and used codes', status: 'pending' }, { content: 'Run the tests', status: 'pending' }, { content: 'Update the help page', status: 'pending' },
]);
const states: Record<string, { label: string; facts: Fact[]; open?: boolean }> = {
  failed: { label: 'Failed', facts: [failed] },
  caution: { label: 'Sign in needed', facts: [signIn] },
  busy: { label: 'Connecting', facts: machineFacts({ name: 'Studio Mac', state: 'reconnecting' }) },
  queued: { label: 'Queued message', facts: [queued] },
  plan: { label: 'Plan', facts: [plan] },
  steps: { label: 'Plan, open', facts: [plan], open: true },
  long_plan: { label: 'Long plan, open', facts: [longPlan], open: true },
  info: { label: 'New agent', facts: [handoffFact({ recent: 12, older: 30, shortened: true, state: 'ready' } as unknown as Parameters<typeof handoffFact>[0], 'Codex', { including: true, onInclude: nothing })] },
  several: { label: 'Several', facts: [failed, signIn, queued, plan] },
  all: { label: 'Several, open', facts: [failed, signIn, queued, plan], open: true },
  long: { label: 'Long error', facts: [{ ...failed, text: 'The worktree was not restored. git worktree add failed: /Users/sam/Code/storefront/.worktrees/add-discount-codes-to-the-checkout already exists and holds changes that are not committed. Move or commit them, then try again.', actions: [{ label: 'Restore', run: nothing }] }] },
  none: { label: 'Nothing to say', facts: [] },
};

function Composer({ facts, initial = false }: { facts: readonly Fact[]; initial?: boolean }) {
  const [gone, setGone] = useState<string[]>([]);
  const [open, setOpen] = useState(initial);
  const left = facts.filter(({ id }) => !gone.includes(id)).map((fact) => fact.remove ? { ...fact, remove: { ...fact.remove, run: () => setGone((all) => [...all, fact.id]) } } : fact);
  return <div>
    {left.length > 0 && <ComposerStatus facts={left} open={open} onOpen={setOpen} />}
    <div className="composer-box ui-squircle relative flex items-center gap-1 rounded-surface bg-raised p-2">
      <IconButton label="Add"><PlusIcon size={16} /></IconButton>
      <input aria-label="Message" placeholder="Ask a follow-up" className="min-w-0 flex-1 border-0 bg-transparent p-0 text-chat text-ink outline-none" />
      <IconButton label="Send message"><ArrowUpIcon size={16} /></IconButton>
    </div>
  </div>;
}

function App() {
  const query = new URLSearchParams(location.search);
  const [state, setState] = useState(query.get('state') ?? 'every');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const shown = state === 'every' ? Object.keys(states) : [state];
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Above the composer</h1>
      <Select label="State" value={state} items={[{ value: 'every', label: 'Every state' }, ...Object.entries(states).map(([value, { label }]) => ({ value, label }))]} onValueChange={setState} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="min-h-0 overflow-auto p-4">
      <div className="@container mx-auto grid max-w-3xl min-w-72 grid-cols-[minmax(0,1fr)] resize-x content-start gap-8 overflow-auto p-1">
        {state !== 'every' && <UserMessage>Add discount codes to the checkout</UserMessage>}
        {shown.map((key) => <section key={key} aria-label={states[key]!.label} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          {state === 'every' && <h2 className="m-0 text-xs font-medium text-subtle">{states[key]!.label}</h2>}
          <Composer facts={states[key]!.facts} initial={states[key]!.open} />
        </section>)}
      </div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
