import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Json, ViewContent } from '@yokai/sdk';
import type { DesktopApi, Workbench } from '../shared/desktop';
import type { Result } from '../shared/errors';

declare global {
  interface Window { yokai: DesktopApi }
}

const api = window.yokai;
const initial: Workbench = { revision: -1, extensions: [], commands: [], views: [], tools: [] };
const sections = [
  { id: 'sessions', title: 'Sessions', icon: 'sessions' },
  { id: 'extensions', title: 'Extensions', icon: 'extensions' },
  { id: 'tools', title: 'Tools', icon: 'tools' },
] as const;
type Section = typeof sections[number]['id'];

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const shapes: Record<string, ReactNode> = {
    yokai: <><path d="M4 6l4 2 4-2 4 2 4-2v7l-3 4-5 2-5-2-3-4z"/><path d="M8 12l2 1m6-1-2 1m-3 3h2"/></>,
    sessions: <><rect x="4" y="5" width="16" height="12" rx="3"/><path d="M8 17l-3 3v-5m3-5h8m-8 3h5"/></>,
    extensions: <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/><path d="m17 3 4 4-4 4-4-4z"/></>,
    tools: <><path d="m14 7 3 3 4-4a6 6 0 0 1-8 8l-5 5a2 2 0 0 1-3-3l5-5a6 6 0 0 1 8-8z"/></>,
    search: <><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></>,
    view: <><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M10 5v14"/></>,
    folder: <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>,
    play: <path d="m8 5 11 7-11 7z"/>,
    x: <path d="m6 6 12 12M18 6 6 18"/>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{shapes[name]}</svg>;
}

function CommandPalette({ commands, close, run }: {
  commands: Workbench['commands'];
  close: () => void;
  run: (id: string) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const matching = commands.filter(({ id, title }) => (title + ' ' + id).toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(() => { modal.current?.showModal(); }, []);
  function select(id: string) {
    close();
    run(id);
  }

  return <dialog ref={modal} aria-label="Command palette" onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="palette">
      <div className="palette-input"><Icon name="search" />
        <input type="search" autoFocus aria-label="Search commands" placeholder="Search commands…" value={query}
          onChange={(event) => { setQuery(event.target.value); setHighlight(0); }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setHighlight((current) => Math.min(Math.max(0, current + step), matching.length - 1));
            }
            const command = matching[highlight];
            if (event.key === 'Enter' && command) select(command.id);
          }} />
        <button className="icon-button" aria-label="Close command palette" onClick={close}><Icon name="x" size={16} /></button>
      </div>
      <div className="palette-list">
        {matching.map(({ id, title }, index) => <button key={id} onMouseEnter={() => setHighlight(index)}
          className={index === highlight ? 'highlight' : ''} onClick={() => select(id)}>
          <span>{title}</span><code>{id}</code>
        </button>)}
        {matching.length === 0 && <p className="muted">{commands.length ? 'No matching commands.' : 'Enable an extension to add commands.'}</p>}
      </div>
    </div>
  </dialog>;
}

function ExtensionPage({ state, perform }: { state: Workbench; perform: (operation: () => Promise<Result<null>>) => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  async function add(action: () => Promise<Result<null>>) {
    setAdding(true);
    try {
      await perform(action);
    } finally {
      setAdding(false);
    }
  }

  return <section className="page">
    <h1>Extensions</h1>
    <p className="muted">Manage local extensions trusted for this session.</p>
    <div className="actions">
      <button className="primary" disabled={adding} onClick={() => void add(() => api.addFolder(undefined))}><Icon name="folder" size={16} /> Add folder</button>
      <button disabled={adding} onClick={() => void add(() => api.addExample(undefined))}>Add Hello Yokai</button>
    </div>
    {state.extensions.length === 0 && <div className="card empty-list">No extensions added.</div>}
    {state.extensions.map((extension) => {
      const enabled = !['disabled', 'failed', 'stopping'].includes(extension.status);
      return <article className="card extension" key={extension.id}>
        <div className="card-header">
          <div><h2>{extension.name}</h2><code>{extension.id} · {extension.version}</code></div>
          <span className="status">{extension.status}</span>
          <button disabled={extension.status === 'stopping'}
            onClick={() => void perform(() => api.setEnabled({ id: extension.id, enabled: !enabled }))}>
            {enabled ? 'Disable' : 'Enable'}
          </button>
        </div>
        {extension.error && <p className="error">{extension.error.code} · {extension.error.message}</p>}
        {extension.logs.length > 0 && <details><summary>Extension logs</summary>
          <pre>{extension.logs.join('\n')}</pre>
        </details>}
      </article>;
    })}
  </section>;
}

function ToolForm({ tool }: { tool: Workbench['tools'][number] }) {
  const [input, setInput] = useState('{}');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const active = useRef<string>(undefined);
  useEffect(() => () => {
    if (active.current) void api.cancel({ requestId: active.current }).catch(() => {});
    active.current = undefined;
  }, []);

  async function run(event: FormEvent) {
    event.preventDefault();
    setOutput('');
    setError('');
    let value: Json;
    try {
      value = JSON.parse(input) as Json;
    } catch {
      setError('Enter valid JSON.');
      return;
    }
    const requestId = crypto.randomUUID();
    active.current = requestId;
    setRunning(true);
    try {
      const result = await api.tool({ id: tool.id, requestId, input: value });
      if (active.current !== requestId) return;
      if (result.ok) setOutput(JSON.stringify(result.value, null, 2));
      else setError(`${result.error.code} · ${result.error.message}`);
    } catch {
      if (active.current === requestId) setError('Could not reach the workbench.');
    } finally {
      if (active.current === requestId) {
        active.current = undefined;
        setRunning(false);
      }
    }
  }

  return <form className="card tool-form" onSubmit={(event) => void run(event)}>
    <h2>{tool.title}</h2>
    <p className="muted">{tool.description}</p>
    <details><summary>Input schema</summary><pre>{JSON.stringify(tool.inputSchema, null, 2)}</pre></details>
    <label htmlFor="tool-input">JSON input</label>
    <textarea id="tool-input" value={input} onChange={(event) => setInput(event.target.value)}
      spellCheck={false} maxLength={32_768} />
    <div className="actions">
      <button className="primary" disabled={running || tool.sideEffects !== 'none'}><Icon name="play" size={15} /> Run tool</button>
      {running && <button type="button" onClick={() => {
        if (active.current) void api.cancel({ requestId: active.current }).catch(() => {});
      }}>Cancel</button>}
    </div>
    {tool.sideEffects !== 'none' && <p className="muted">Only tools declared side-effect-free can run here.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {output && <><h3>Result</h3><pre aria-label="Tool result">{output}</pre></>}
  </form>;
}

export function WorkbenchApp() {
  const [state, setState] = useState(initial);
  const [section, setSection] = useState<Section>('sessions');
  const [tabs, setTabs] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>();
  const [toolId, setToolId] = useState('');
  const [content, setContent] = useState<{ id: string; content: ViewContent }>();
  const [viewError, setViewError] = useState('');
  const [revision, refreshView] = useState(0);
  const [palette, setPalette] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [commandRunning, setCommandRunning] = useState(false);
  const command = useRef<string>(undefined);
  const activeView = section === 'sessions' ? state.views.find(({ id }) => id === selected) : undefined;
  const activeViewId = activeView?.id;
  const activeTool = state.tools.find(({ id }) => id === toolId) ?? state.tools[0];

  useEffect(() => {
    let latestRevision = -1;
    function update(next: Workbench) {
      if (next.revision <= latestRevision) return;
      latestRevision = next.revision;
      setState(next);
      setTabs((current) => current.filter((id) => next.views.some((view) => view.id === id)));
    }
    const unsubscribe = api.onChanged(update);
    void api.snapshot(undefined).then((result) => {
      if (result.ok) update(result.value);
      else setNotice({ text: result.error.message, error: true });
    }).catch(() => setNotice({ text: 'Could not reach the workbench.', error: true }));
    function keydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && (event.key.toLowerCase() === 'k' || (event.shiftKey && event.key.toLowerCase() === 'p'))) {
        event.preventDefault();
        setPalette(true);
      }
    }
    window.addEventListener('keydown', keydown);
    return () => { unsubscribe(); window.removeEventListener('keydown', keydown); };
  }, []);

  useEffect(() => {
    if (!activeViewId) return;
    const requestId = crypto.randomUUID();
    let current = true;
    setViewError('');
    setContent(undefined);
    void api.view({ id: activeViewId, requestId }).then((result) => {
      if (!current) return;
      if (result.ok) setContent({ id: activeViewId, content: result.value });
      else setViewError(result.error.message);
    }).catch(() => { if (current) setViewError('Could not load the extension view.'); });
    return () => {
      current = false;
      void api.cancel({ requestId }).catch(() => {});
    };
  }, [activeViewId, revision]);

  async function perform(operation: () => Promise<Result<null>>) {
    setNotice(undefined);
    try {
      const result = await operation();
      if (!result.ok) setNotice({ text: result.error.message, error: true });
    } catch {
      setNotice({ text: 'Could not reach the workbench.', error: true });
    }
  }

  async function runCommand(id: string) {
    if (command.current) return;
    const requestId = crypto.randomUUID();
    command.current = requestId;
    setCommandRunning(true);
    setNotice(undefined);
    try {
      const result = await api.command({ id, requestId });
      if (result.ok) {
        setNotice({ text: result.value.message });
        refreshView((previous) => previous + 1);
      } else {
        setNotice({ text: result.error.message, error: true });
      }
    } catch {
      setNotice({ text: 'Could not reach the workbench.', error: true });
    } finally {
      command.current = undefined;
      setCommandRunning(false);
    }
  }

  function openView(id: string) {
    setSection('sessions');
    setTabs((previous) => previous.includes(id) ? previous : [...previous, id]);
    setSelected(id);
  }

  return <div className="app">
    <header className="topbar">
      <div className="brand"><Icon name="yokai" size={24} /><strong>Yokai</strong></div>
      <button className="command-search" onClick={() => setPalette(true)} aria-haspopup="dialog">
        <Icon name="search" size={17} /><span>Command palette</span><kbd>{navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
    </header>
    <div className="layout">
      <nav className="rail" aria-label="Workbench">
        {sections.map(({ id, title, icon }) => <button key={id} title={title} aria-label={title}
          aria-current={section === id ? 'page' : undefined} onClick={() => { setSection(id); if (id === 'sessions') setSelected(undefined); }}>
          <Icon name={icon} />
        </button>)}
      </nav>
      <aside className="sidebar">
        <h2>Workbench</h2>
        {(['sidebar', 'main'] as const).map((location) => {
          const views = state.views.filter((view) => view.location === location);
          if (!views.length && location === 'main') return null;
          return <div className="view-group" key={location}>
            <h3>{location === 'sidebar' ? 'Extension views' : 'Main views'}</h3>
            {views.map(({ id, title }) => <button key={id} aria-pressed={activeView?.id === id} onClick={() => openView(id)}>
              <Icon name="view" size={16} />{title}
            </button>)}
            {!views.length && <p className="muted">No views available.</p>}
          </div>;
        })}
      </aside>
      <main>
        <nav className="tabs" aria-label="Open views">
          {section === 'sessions' ? <>
            <button aria-current={!activeView ? 'page' : undefined} onClick={() => setSelected(undefined)}>Sessions</button>
            {tabs.map((id) => {
              const view = state.views.find((view) => view.id === id);
              return view && <div className="tab" key={id}>
                <button aria-current={activeView?.id === id ? 'page' : undefined} onClick={() => setSelected(id)}>{view.title}</button>
                <button className="tab-close" aria-label={`Close ${view.title}`} onClick={() => {
                  setTabs((previous) => previous.filter((tab) => tab !== id));
                  if (selected === id) setSelected(undefined);
                }}><Icon name="x" size={13} /></button>
              </div>;
            })}
          </> : <span className="current-tab">{sections.find(({ id }) => id === section)?.title}</span>}
        </nav>
        <div className="work-area">
          {section === 'extensions' && <ExtensionPage state={state} perform={perform} />}
          {section === 'tools' && <section className="page">
            <h1>Tools</h1>
            <p className="muted">Run extension tools directly with JSON input.</p>
            {activeTool ? <>
              <label htmlFor="tool">Tool</label>
              <select id="tool" value={activeTool.id} onChange={(event) => setToolId(event.target.value)}>
                {state.tools.map(({ id, title }) => <option key={id} value={id}>{title} · {id}</option>)}
              </select>
              <ToolForm key={activeTool.id} tool={activeTool} />
            </> : <div className="card empty-list">No tools available.</div>}
          </section>}
          {section === 'sessions' && (activeView ? <section className="page">
            <h1>{activeView.title}</h1>
            <div className="card">
              {viewError ? <p className="error" role="alert">{viewError}</p> : content?.id === activeView.id
                ? content.content.blocks.map((block, index) => block.type === 'text'
                  ? <p className="view-text" key={index}>{block.text}</p>
                  : <button key={index} className="primary" disabled={commandRunning}
                    onClick={() => void runCommand(block.commandId)}>{block.label}</button>)
                : <p className="muted" role="status">Loading view…</p>}
            </div>
          </section> : <section className="home">
            <div className="home-icon"><Icon name="sessions" size={32} /></div>
            <h1>Sessions</h1>
            <p className="muted">Agent sessions arrive in Milestone 2.</p>
            <button className="primary" onClick={() => setSection('extensions')}>Manage extensions</button>
          </section>)}
        </div>
      </main>
    </div>
    {(notice || commandRunning) && <div className={notice?.error ? 'toast error' : 'toast'} role={notice?.error ? 'alert' : 'status'}>
      <span>{notice?.text ?? 'Running command…'}</span>
      {commandRunning ? <button onClick={() => {
        if (command.current) void api.cancel({ requestId: command.current }).catch(() => {});
      }}>Cancel</button> : <button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice(undefined)}><Icon name="x" size={16} /></button>}
    </div>}
    {palette && <CommandPalette commands={state.commands} close={() => setPalette(false)} run={(id) => void runCommand(id)} />}
  </div>;
}
