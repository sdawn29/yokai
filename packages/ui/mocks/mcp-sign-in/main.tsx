// mcp-sign-in: how a thread says an MCP server needs sign in. A puts it in the composer's status line, B in the reply.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpIcon, Button, IconButton, Notice, PlusIcon, Segments, Spinner, XIcon } from '../../src';
import { ComposerStatus, type Fact } from '../../../../apps/web/src/features/sessions/components/composer-status';
import { AgentReply, UserMessage } from '../../../../apps/web/src/features/sessions/components/conversation-bubbles';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import './style.css';

const designs = [{ value: 'a', label: 'A · Status line' }, { value: 'b', label: 'B · In the reply' }] as const;
const states = [
  { value: 'needed', label: 'Needed' }, { value: 'waiting', label: 'Signing in' }, { value: 'done', label: 'Signed in' },
  { value: 'failed', label: 'Failed' }, { value: 'two', label: 'Two servers' }, { value: 'paired', label: 'Paired device' },
  { value: 'long', label: 'Long name' },
] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];

function Thread({ design, initial }: { design: Design; initial: State }) {
  const [state, setState] = useState(initial);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const names = state === 'two' ? ['linear', 'sentry'] : state === 'long' ? ['acme-internal-knowledge-base-production'] : ['linear'];
  const items = names.filter((name) => !dismissed.includes(name)).map((name) => {
    const signIn = { label: 'Sign in', name: 'Sign in to ' + name, run: () => setState('waiting') };
    const fact: Omit<Fact, 'id'> =
      state === 'waiting' ? { tone: 'busy', text: `Finish signing in to ${name} in your browser` }
        : state === 'done' ? { tone: 'info', text: `Signed in to ${name}. Its tools load with your next message.` }
          : state === 'failed' ? { tone: 'danger', text: `Could not sign in to ${name}`, actions: [{ ...signIn, label: 'Try again' }] }
            : state === 'paired' ? { tone: 'caution', text: `${name} needs sign in on the host Mac` }
              : { tone: 'caution', text: `${name} needs sign in to use its tools`, actions: [signIn] };
    return { id: name, ...fact, ...(state !== 'waiting' && { remove: { label: 'Dismiss ' + name, run: () => setDismissed((all) => [...all, name]) } }) };
  });

  return <div className="mx-auto flex h-full max-w-3xl flex-col gap-4">
    <div className="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-auto">
      <UserMessage>Which Linear issues are assigned to me?</UserMessage>
      <AgentReply provider="claude" named={false}>
        {/* The app's own logo file is not embedded by the mock build, so the name line is drawn here. */}
        <p className="flex items-center gap-2 text-xs text-subtle"><img src={claudeLogo} alt="" className="size-3.5" />
          <span className="font-semibold text-ink">Claude Code</span><span className="text-caption">Opus</span></p>
        {design === 'b' && items.map(({ id, tone, text, actions, remove }) => tone === 'busy'
          ? <p key={id} role="status" className="flex items-center gap-2 text-chat"><Spinner />{text}</p>
          : <Notice key={id} form="text" tone={tone === 'agents' || tone === 'info' ? 'info' : tone === 'danger' ? 'danger' : 'caution'} title={text}
            actions={(actions || remove) && <>
              {actions?.map((action) => <Button key={action.label} variant="secondary" aria-label={action.name} onClick={action.run}>{action.label}</Button>)}
              {remove && <IconButton label={remove.label} onClick={remove.run}><XIcon size={16} /></IconButton>}
            </>} />)}
        <p className="text-chat">I can’t read Linear yet, so I don’t have your issues. The branch names here suggest you are working on the sign in flow.</p>
      </AgentReply>
    </div>
    <div>
      {design === 'a' && items.length > 0 && <ComposerStatus facts={items} open={open} onOpen={setOpen} />}
      <div className="composer-box ui-squircle flex items-center gap-2 rounded-surface bg-raised p-2">
        <IconButton label="Add"><PlusIcon size={16} /></IconButton>
        <input aria-label="Message" placeholder="Ask a follow-up" className="min-w-0 flex-1 border-0 bg-transparent text-chat text-ink outline-none" />
        <IconButton label="Send message"><ArrowUpIcon size={16} /></IconButton>
      </div>
      {state !== 'needed' && <p className="mt-2 flex justify-end"><Button variant="ghost" onClick={() => { setState(state === 'waiting' ? 'done' : 'needed'); setDismissed([]); }}>
        {state === 'waiting' ? 'Mock: browser finished' : 'Mock: start over'}</Button></p>}
    </div>
  </div>;
}

function App() {
  const query = new URLSearchParams(location.search);
  const [design, setDesign] = useState<Design>((query.get('design') as Design) ?? 'a');
  const [state, setState] = useState<State>((query.get('state') as State) ?? 'needed');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">MCP sign in</h1>
      <div className="max-w-full overflow-x-auto"><Segments label="Design" value={design} options={designs} onChange={setDesign} /></div>
      <div className="max-w-full overflow-x-auto"><Segments label="State" value={state} options={states} onChange={setState} /></div>
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="min-h-0 overflow-auto p-4">
      <div className="@container h-full max-w-full min-w-72 resize-x overflow-auto"><Thread key={design + state} design={design} initial={state} /></div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
