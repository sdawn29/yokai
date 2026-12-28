// MCP servers in Settings, Tools. A keeps every server on one page with its actions in a menu; B opens a page per server.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ActionMenu, Button, ChevronRightIcon, ConfirmDialog, CopyButton, Disclosure, EllipsisIcon, GlobeIcon, IconButton, ArrowLeftIcon,
  Loading, LockIcon, Modal, Notice, PageHeading, PencilIcon, PlainButton, PlusIcon, RetryIcon, Segments, Select, StatusLabel, Switch,
  TerminalIcon, TextareaField, TextField, TrashIcon, UserIcon, XIcon } from '../../src';
import { SettingEmpty, SettingRows, SettingSection, SettingSections } from '../../../../apps/web/src/features/settings/components/rows';
import './style.css';

const designs = [{ value: 'a', label: 'A · One page' }, { value: 'b', label: 'B · List and detail' }] as const;
const states = [{ value: 'normal', label: 'Normal' }, { value: 'empty', label: 'Empty' }, { value: 'loading', label: 'Loading' },
  { value: 'failed', label: 'Failed' }, { value: 'long', label: 'Long text' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];

interface Server {
  id: string; name: string; http: boolean; target: string; scope: 'This Mac' | 'Project'; on: boolean;
  tools: string[]; secret?: string; signIn?: boolean; signedIn?: boolean; error?: string; overridden?: boolean;
}
const seed: Server[] = [
  { id: '1', name: 'linear', http: true, target: 'https://mcp.linear.app/mcp', scope: 'This Mac', on: true, signIn: true, signedIn: true,
    tools: ['list_issues', 'get_issue', 'create_issue', 'update_issue', 'list_projects', 'search_documentation'] },
  { id: '2', name: 'github', http: false, target: 'docker run -i --rm ghcr.io/github/github-mcp-server', scope: 'This Mac', on: true,
    secret: 'GITHUB_TOKEN', tools: ['get_pull_request', 'list_commits', 'search_code'] },
  { id: '3', name: 'storefront-db', http: false, target: 'npx -y @example/postgres-mcp', scope: 'Project', on: false, overridden: true, tools: [] },
];
const longName: Server = { id: '4', name: 'engineering-team-internal-documentation-search', http: true,
  target: 'https://documentation-search.internal.platform.example.com/api/v2/model-context-protocol/streamable', scope: 'Project',
  on: true, signIn: true, tools: [] };
const kind = (server: Server) => `${server.http ? 'HTTP' : 'Local'} · ${server.scope}`;
const icon = (server: Server) => server.http ? <GlobeIcon size={16} /> : <TerminalIcon size={16} />;
const json = (server: Server) => JSON.stringify(server.http ? { url: server.target }
  : { command: server.target.split(' ')[0], args: server.target.split(' ').slice(1) }, null, 2);
const failure = 'Could not connect. Check setup or sign in.';

function actions(server: Server) {
  return [
    { value: 'test', label: 'Test connection', icon: <RetryIcon size={16} /> },
    { value: 'edit', label: 'Edit', icon: <PencilIcon size={16} /> },
    ...(server.secret ? [{ value: 'secret', label: `Set ${server.secret}`, icon: <LockIcon size={16} /> }] : []),
    ...(server.signIn ? [{ value: 'login', label: server.signedIn ? 'Reconnect' : 'Sign in', icon: <UserIcon size={16} /> }] : []),
    ...(server.secret || server.signedIn ? [{ value: 'logout', label: server.signedIn ? 'Sign out' : 'Clear credentials', icon: <XIcon size={16} /> }] : []),
    { value: 'remove', label: 'Remove', icon: <TrashIcon size={16} />, danger: true, separated: true },
  ];
}

/** What stands under a server's row when its test failed, with the fix that can be offered. */
function Problem({ server, run }: { server: Server; run(action: string): void }) {
  if (!server.error) return null;
  return <div className="flex flex-wrap items-center gap-2">
    <Notice form="line">{server.error}</Notice>
    {server.signIn && <Button variant="secondary" onClick={() => run('login')}>Sign in</Button>}
  </div>;
}

function Tools({ server }: { server: Server }) {
  return <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted">
    {server.tools.map(tool => <li className="wrap-anywhere" key={tool}>{tool}</li>)}
  </ul>;
}

type Source = 'url' | 'command' | 'json' | 'agents';
interface Draft { id?: string; source: Source; name: string; named: boolean; url: string; command: string; text: string; fields: { key: string; value: string }[] }
const emptyDraft: Draft = { source: 'url', name: '', named: false, url: '', command: '', text: '', fields: [] };
const sources = [{ value: 'url', label: 'URL' }, { value: 'command', label: 'Command' }, { value: 'json', label: 'JSON' },
  { value: 'agents', label: 'Your agents' }] as const;
const found = [{ name: 'sentry', url: 'https://mcp.sentry.dev/mcp' }, { name: 'playwright', command: 'npx @playwright/mcp' }];
const secretName = /(?:TOKEN|KEY|PASS|PASSWORD|SECRET|AUTH|AUTHORIZATION|CREDENTIALS?|COOKIE|PAT)$/i;
/** A secret is only ever a reference. One already written, as in a pasted `Bearer ${TOKEN}`, is kept. */
const reference = ({ key, value }: Draft['fields'][number]) => value.includes('${') ? value
  : (key.toLowerCase() === 'authorization' ? 'Bearer ' : '') + '${' + key.toUpperCase().replace(/[^A-Z0-9_]/g, '_') + '}';
const words = (line: string) => (line.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(word => word.replace(/^(["'])(.*)\1$/, '$2'));

/** A short name from what was typed: the host of an address, or the package a command runs. */
function suggest(source: Source, value: string) {
  const text = source === 'url' ? URL.parse(value)?.hostname.split('.').filter(part => !['mcp', 'api', 'www'].includes(part))[0]
    : words(value).findLast(word => !word.startsWith('-'))?.split('/').at(-1)?.replace(/^(server-|mcp-)|(-mcp(-server)?|-server)$|@.*$/g, '');
  return (text ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 48);
}

/** Reads pasted configuration, with or without the mcpServers wrapper that other apps write. */
function parse(text: string): { name?: string; url?: string; command?: string; fields: Draft['fields'] } | undefined {
  try {
    const input = JSON.parse(text);
    const entries = Object.entries(input.mcpServers ?? {});
    if (entries.length > 1) return undefined;
    const [name, server] = (entries[0] ?? [undefined, input]) as [string | undefined, { url?: string; command?: string; args?: string[]; env?: Record<string, string>; headers?: Record<string, string> }];
    if (!server.url && !server.command) return undefined;
    return { name, url: server.url, command: server.command && [server.command, ...(server.args ?? [])].join(' '),
      fields: Object.entries(server.env ?? server.headers ?? {}).map(([key, value]) => ({ key, value: String(value) })) };
  } catch { return undefined; }
}

function ServerForm({ start, taken, onCancel, onSave }: {
  start: Draft; taken: string[]; onCancel(): void; onSave(draft: Draft): void;
}) {
  const [draft, set] = useState(start);
  const [tried, attempt] = useState(false);
  const patch = (next: Partial<Draft>) => set(current => ({ ...current, ...next }));
  /** Fills the form from a pasted or found server and shows it, so it can be checked before saving. */
  const fill = (server: { name?: string; url?: string; command?: string; fields?: Draft['fields'] }) => {
    const source = server.url ? 'url' : 'command';
    patch({ source, url: server.url ?? '', command: server.command ?? '', fields: server.fields ?? [],
      name: server.name ?? suggest(source, server.url ?? server.command ?? ''), named: Boolean(server.name) });
  };
  const target = draft.source === 'url' ? draft.url : draft.command;
  const type = (value: string) => patch({ ...(draft.source === 'url' ? { url: value } : { command: value }),
    ...(!draft.named && { name: suggest(draft.source, value) }) });
  const url = URL.parse(draft.url);
  const targetError = !target.trim() ? (draft.source === 'url' ? 'Enter the server address' : 'Enter the command that starts the server')
    : draft.source === 'url' && url?.protocol !== 'https:' && !(url?.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
      ? 'Use an https address, or http on this Mac' : undefined;
  const nameError = !draft.name ? 'Enter a name' : !/^[a-z][a-z0-9_-]{0,47}$/.test(draft.name) ? 'Start with a letter. Use lowercase letters, numbers, - and _'
    : taken.includes(draft.name) ? 'A server already has this name' : undefined;
  const noun = draft.source === 'url' ? 'header' : 'variable';
  const field = (index: number, next: Partial<Draft['fields'][number]>) =>
    patch({ fields: draft.fields.map((item, i) => i === index ? { ...item, ...next } : item) });
  const pasted = draft.text.trim() ? parse(draft.text) : undefined;
  const form = draft.source === 'url' || draft.source === 'command';

  return <form noValidate className="mt-3 grid min-w-0 gap-4" onSubmit={event => {
    event.preventDefault();
    if (!form) return;
    attempt(true);
    if (!targetError && !nameError) onSave(draft);
  }}>
    {!draft.id && <Segments label="Add from" value={draft.source} options={sources}
      onChange={source => patch({ source, ...(!draft.named && (source === 'url' || source === 'command') && { name: suggest(source, source === 'url' ? draft.url : draft.command) }) })} />}
    {form && <>
      <div className="grid gap-1">
        <TextField label={draft.source === 'url' ? 'Server URL' : 'Command'} value={target} onValueChange={type} spellCheck={false}
          className="font-mono" placeholder={draft.source === 'url' ? 'https://mcp.example.com/mcp' : 'npx -y @example/server'}
          error={tried ? targetError : undefined} />
        <p className="text-xs text-muted">{draft.source === 'url' ? 'If the server needs an account, sign in after adding it.'
          : 'Runs on this Mac when an agent uses it.'}</p>
      </div>
      <TextField label="Name" value={draft.name} onValueChange={name => patch({ name, named: Boolean(name) })} spellCheck={false}
        error={tried || draft.named ? nameError : undefined} />
      <div className="grid min-w-0 gap-2">
        {draft.fields.map((item, i) => {
          const secret = secretName.test(item.key);
          return <div className="flex min-w-0 items-end gap-2" key={i}>
            <div className="min-w-0 flex-1"><TextField label={noun === 'header' ? 'Header' : 'Variable'} value={item.key} spellCheck={false}
              className="font-mono" onValueChange={key => field(i, { key })} /></div>
            <div className="min-w-0 flex-1"><TextField label={secret ? 'Kept in Keychain' : 'Value'} spellCheck={false} className="font-mono"
              readOnly={secret} value={secret ? reference(item) : item.value}
              onValueChange={value => field(i, { value })} /></div>
            <span className="flex h-8 items-center"><IconButton label={`Remove ${noun}`}
              onClick={() => patch({ fields: draft.fields.filter((_, j) => j !== i) })}><TrashIcon size={16} /></IconButton></span>
          </div>;
        })}
        {draft.fields.some(item => secretName.test(item.key)) && <p className="text-xs text-muted">You’ll enter secret values after adding the server.</p>}
        <div><Button type="button" variant="secondary" onClick={() => patch({ fields: [...draft.fields, { key: '', value: '' }] })}>
          <PlusIcon size={16} />{noun === 'header' ? 'Add header' : 'Add environment variable'}</Button></div>
      </div>
      {draft.id && <p className="text-xs text-muted">Saving clears saved credentials and overrides.</p>}
    </>}
    {draft.source === 'json' && <TextareaField label="Paste a server’s configuration" rows={8} className="font-mono text-xs" spellCheck={false}
      placeholder={'{\n  "mcpServers": {\n    "name": { "url": "https://" }\n  }\n}'} value={draft.text} onValueChange={text => patch({ text })}
      error={draft.text.trim() && !pasted ? 'Paste one server with a url or a command' : undefined} />}
    {draft.source === 'agents' && <SettingRows rows={found.map(server => ({
      id: server.name, label: server.name, icon: server.url ? <GlobeIcon size={16} /> : <TerminalIcon size={16} />,
      description: <span className="font-mono">{server.url ?? server.command}</span>,
      control: <Button type="button" variant="secondary" aria-label={'Use ' + server.name} onClick={() => fill(server)}>Use</Button>,
    }))} />}
    <div className="flex justify-end gap-2">
      <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      {form && <Button type="submit" variant="primary">{draft.id ? 'Save' : 'Add server'}</Button>}
      {draft.source === 'json' && <Button type="button" variant="primary" disabled={!pasted} onClick={() => { if (pasted) fill(pasted); }}>Continue</Button>}
    </div>
  </form>;
}

function Subject({ design, state }: { design: Design; state: State }) {
  const build = () => state === 'empty' ? [] : state === 'long' ? [...seed, longName]
    : state === 'failed' ? seed.map(s => s.id === '2' ? { ...s, error: failure, tools: [] } : s.id === '1' ? { ...s, signedIn: false, error: failure, tools: [] } : s) : seed;
  const [servers, set] = useState<Server[]>(build);
  const [open, setOpen] = useState<string>();
  const [editing, edit] = useState<Draft>();
  const [removing, ask] = useState<Server>();
  const [project, setProject] = useState('');
  const [thread, setThread] = useState('');
  const [offer, setOffer] = useState(true);
  const [gitlab, setGitlab] = useState(false);
  useEffect(() => { set(build()); setOpen(undefined); }, [state]);
  const patch = (id: string, next: Partial<Server>) => set(all => all.map(s => s.id === id ? { ...s, ...next } : s));
  const run = (server: Server) => (action: string) => {
    if (action === 'remove') ask(server);
    else if (action === 'edit') edit({ ...emptyDraft, id: server.id, name: server.name, named: true, source: server.http ? 'url' : 'command',
      url: server.http ? server.target : '', command: server.http ? '' : server.target,
      fields: server.secret ? [{ key: server.secret, value: '' }] : [] });
    else if (action === 'login') patch(server.id, { signedIn: true, error: undefined });
    else if (action === 'logout') patch(server.id, { signedIn: false });
    else if (action === 'test') patch(server.id, { error: undefined });
  };
  const inherited = Boolean(thread);
  const add = () => edit(emptyDraft);
  const addButton = !inherited && <Button variant="secondary" onClick={add}><PlusIcon size={16} />Add server</Button>;
  const toggle = (server: Server) => <Switch aria-label={'Enable ' + server.name} checked={server.on}
    onCheckedChange={on => patch(server.id, { on, overridden: Boolean(project || thread) })} />;
  const current = servers.find(s => s.id === open);

  const scope = <div className="flex flex-wrap items-center gap-2">
    <Select label="Project" variant="filled" align="end" value={project} onValueChange={v => { setProject(v); setThread(''); }}
      items={[{ value: '', label: 'This Mac' }, { value: 'store', label: 'Storefront' }]} />
    <Select label="Thread" variant="filled" align="end" value={thread} onValueChange={setThread}
      items={[{ value: '', label: 'All threads' }, { value: 't', label: 'Add discount codes' }]} />
  </div>;

  const general = <SettingSection label="Agents" id="tools-agents"><SettingRows rows={[
    { id: 'offer', label: 'Offer MCP tools to agents', description: 'Every call still asks first. Applies to new agent sessions.',
      control: <Switch aria-label="Offer MCP tools to agents" checked={offer} onCheckedChange={setOffer} /> },
    { id: 'gitlab', label: 'GitLab pane', description: 'Show merge requests and pipelines beside a thread.',
      control: <Switch aria-label="GitLab pane" checked={gitlab} onCheckedChange={setGitlab} /> },
  ]} /></SettingSection>;

  const list = <SettingSection label="MCP servers" id="tools-servers" note="New agent sessions pick up additions." action={addButton}>
    {state === 'loading' ? <Loading>Loading servers</Loading>
      : !servers.length ? <SettingEmpty>No MCP servers</SettingEmpty>
      : design === 'a' ? <SettingRows rows={servers.map(server => ({
        id: server.id, label: server.name, icon: icon(server),
        description: <><span className="block font-mono">{server.target}</span><span className="block text-subtle">{kind(server)}</span></>,
        ...(server.overridden && { reset: () => patch(server.id, { overridden: false, on: true }), resetLabel: 'Reset ' + server.name }),
        control: <>
          {toggle(server)}
          {!inherited && <CopyButton label={'Copy configuration for ' + server.name} onCopy={async () => { await navigator.clipboard?.writeText(json(server)); }} />}
          {!inherited && <ActionMenu label={'Actions for ' + server.name} trigger={<EllipsisIcon size={16} />} items={actions(server)} onAction={run(server)} />}
        </>,
        below: server.error ? <div className="ps-7"><Problem server={server} run={run(server)} /></div>
          : server.tools.length ? <div className="ps-5"><Disclosure className="min-w-0" triggerClassName="w-auto! [&>svg]:ms-0" summary={<span className="text-xs text-muted">{server.tools.length} tools</span>}>
            <div className="px-2 pt-1"><Tools server={server} /></div></Disclosure></div> : undefined,
      }))} />
      : <ul className="setting-rows ui-dividers">{servers.map(server => <li key={server.id} className="setting-row flex min-w-0 items-center gap-2 py-2">
        <PlainButton onClick={() => setOpen(server.id)} className="ui-press flex h-auto min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-control border-0 bg-transparent py-1 pe-2 text-start text-ink hover:bg-raised">
          <span aria-hidden="true" className="grid h-5 w-4 shrink-0 place-items-center text-subtle">{icon(server)}</span>
          <span className="grid min-w-0 flex-1">
            <span className="text-ui font-medium wrap-anywhere">{server.name}</span>
            <span className="text-xs text-muted">{kind(server)}{server.tools.length ? ` · ${server.tools.length} tools` : ''}</span>
          </span>
          {server.error && <StatusLabel indicator="failed" tint>Failed</StatusLabel>}
        </PlainButton>
        {toggle(server)}
        <IconButton label={'Open ' + server.name} onClick={() => setOpen(server.id)}><ChevronRightIcon size={16} /></IconButton>
      </li>)}</ul>}
  </SettingSection>;

  const detail = current && <>
    <div className="flex items-center gap-2">
      <IconButton label="All servers" onClick={() => setOpen(undefined)}><ArrowLeftIcon size={16} /></IconButton>
      <span className="text-ui text-muted">Settings / Tools / <b className="text-ink wrap-anywhere">{current.name}</b></span>
    </div>
    <PageHeading title={current.name} description={kind(current)} actions={<>
      {toggle(current)}
      <Button variant="secondary" onClick={() => run(current)('test')}><RetryIcon size={16} />Test</Button>
    </>} />
    <Problem server={current} run={run(current)} />
    <SettingSections>
      <SettingSection label="Connection" id="server-connection"><SettingRows rows={[{
        id: 'target', label: current.http ? 'URL' : 'Command', description: <span className="font-mono">{current.target}</span>,
        control: <><CopyButton label="Copy configuration" onCopy={async () => { await navigator.clipboard?.writeText(json(current)); }} />
          <IconButton label="Edit" onClick={() => run(current)('edit')}><PencilIcon size={16} /></IconButton></>,
      }]} /></SettingSection>
      {(current.secret || current.signIn) && <SettingSection label="Credentials" id="server-credentials"><SettingRows rows={[
        current.secret ? { id: 's', label: current.secret, description: 'Kept in Keychain',
          control: <><Button variant="secondary" onClick={() => run(current)('secret')}>Set</Button>
            <Button onClick={() => run(current)('logout')}>Clear</Button></> }
          : { id: 'o', label: current.signedIn ? 'Signed in' : 'Not signed in',
            control: <><Button variant="secondary" onClick={() => run(current)('login')}>{current.signedIn ? 'Reconnect' : 'Sign in'}</Button>
              {current.signedIn && <Button onClick={() => run(current)('logout')}>Sign out</Button>}</> },
      ]} /></SettingSection>}
      <SettingSection label="Tools" id="server-tools">
        {current.tools.length ? <div className="py-2"><Tools server={current} /></div> : <SettingEmpty>Test the server to list its tools</SettingEmpty>}
      </SettingSection>
      <SettingSection label="Remove" id="server-remove"><SettingRows rows={[{ id: 'r', label: 'Remove this server',
        control: <Button variant="danger" onClick={() => ask(current)}>Remove</Button> }]} /></SettingSection>
    </SettingSections>
  </>;

  return <div className="page-content">
    {design === 'b' && detail ? detail : <>
      <PageHeading title="Tools" description="MCP servers that agents can call." actions={scope} />
      <SettingSections>{list}{general}</SettingSections>
    </>}
    <Modal title={editing?.id ? 'Edit server' : 'Add server'} open={Boolean(editing)} onOpenChange={next => { if (!next) edit(undefined); }}>
      {editing && <ServerForm start={editing} taken={servers.filter(s => s.id !== editing.id).map(s => s.name)}
        onCancel={() => edit(undefined)} onSave={draft => {
          const next = { name: draft.name, http: draft.source === 'url', target: draft.source === 'url' ? draft.url : draft.command,
            secret: draft.fields.find(item => secretName.test(item.key))?.key };
          if (draft.id) patch(draft.id, next);
          else set(all => [...all, { id: crypto.randomUUID(), ...next, scope: project ? 'Project' : 'This Mac', on: true, tools: [] }]);
          edit(undefined);
        }} />}
    </Modal>
    <ConfirmDialog title="Remove this server?" open={Boolean(removing)} confirm="Remove" onCancel={() => ask(undefined)}
      onConfirm={() => { set(all => all.filter(s => s.id !== removing?.id)); ask(undefined); setOpen(undefined); }}
      description={<>{removing?.name} and its saved credentials are removed from Yokai.</>} />
  </div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('normal');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">MCP servers</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Segments label="State" value={state} options={states} onChange={setState} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="min-h-0 overflow-auto">
      <div className="@container h-full max-w-full min-w-80 resize-x overflow-auto"><Subject design={design} state={state} /></div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
