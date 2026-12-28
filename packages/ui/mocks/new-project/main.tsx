// New project dialog, in the language of the settings pages: names, quiet descriptions, controls at the end and hairlines.
// It opens on one step, choosing folders. The name, the folders and the optional environment follow once there is one.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ActionMenu, Button, EllipsisIcon, FolderAddIcon, FolderIcon, FolderOpenIcon, IconButton, Input, Notice, PlainButton, PlusIcon, Segments, Spinner, Textarea,
  TextField, trackInputTabFocus, XIcon,
} from '../../src';
import './style.css';

const states = [
  { value: 'empty', label: 'Start' }, { value: 'one', label: 'One folder' }, { value: 'several', label: 'Several' }, { value: 'environment', label: 'Environment' },
  { value: 'full', label: '16 folders' }, { value: 'long', label: 'Long text' }, { value: 'creating', label: 'Creating' }, { value: 'failed', label: 'Failed' },
] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type State = (typeof states)[number]['value'];
interface Folder { id: string; name: string; parent: string }
interface Action { id: number; name: string; command: string }
/** A part is undefined until it is added. */
interface Environment { setup?: string; files?: string; actions: Action[] }

const limit = 16;
const folder = (name: string, parent: string): Folder => ({ id: `${parent}/${name}`, name, parent });
const pool = [
  folder('storefront', 'Repositories'), folder('storefront-api', 'Repositories'), folder('web', 'admin'), folder('design-notes', 'Documents'),
  ...['payments', 'search', 'emails', 'back-office', 'mobile', 'analytics', 'shared-types', 'e2e-tests', 'infra', 'docs-site', 'tokens', 'components'].map((name) => folder(name, 'Repositories')),
];
const long = [folder('customer-facing-storefront-with-checkout-and-subscriptions-monorepo', 'client-engagements-2026-northern-region'), folder('api', 'services')];
const samples: Record<State, Folder[]> = {
  empty: [], one: pool.slice(0, 1), several: pool.slice(0, 3), environment: pool.slice(0, 2), full: pool, long, creating: pool.slice(0, 2), failed: pool.slice(0, 2),
};
const environments: Partial<Record<State, Environment>> = {
  environment: { setup: 'pnpm install\npnpm db:migrate', files: '.env.local', actions: [{ id: 1, name: 'Dev server', command: 'pnpm dev' }, { id: 2, name: 'Tests', command: 'pnpm test --watch' }] },
  long: { setup: 'corepack enable && pnpm install --frozen-lockfile --filter customer-facing-storefront', files: '.env.local, apps/storefront/.env.development.local, certificates/localhost.pem',
    actions: [{ id: 1, name: 'Storefront and checkout', command: 'pnpm --filter customer-facing-storefront dev --port 4310 --open' }] },
};

/** A named part of the dialog, under a rule, with its action beside the name. */
function Section({ label, action, children }: { label: string; action?: ReactNode; children: ReactNode }) {
  const id = `part-${label}`;
  return <section aria-labelledby={id} className="rule-t grid min-w-0 gap-1 pt-3 pb-3">
    <div className="flex min-h-control items-center justify-between gap-3">
      <h3 id={id} className="m-0 text-ui font-semibold">{label}</h3>
      {action}
    </div>
    {children}
  </section>;
}

function Folders({ folders, disabled, onChange, onAdd }: { folders: Folder[]; disabled: boolean; onChange(folders: Folder[]): void; onAdd(): void }) {
  const add = useRef<HTMLButtonElement>(null);
  const full = folders.length >= limit;
  return <Section label="Folders" action={<span className="flex items-center gap-3">
    {full && <span className="text-xs text-muted">{limit} is the most</span>}
    <Button ref={add} type="button" variant="secondary" disabled={disabled || full} onClick={onAdd}><FolderAddIcon size={16} />Add folders</Button>
  </span>}>
    <ul role="list" aria-label="Folders" className="ui-dividers m-0 list-none p-0">
      {folders.map((item, index) => <li key={item.id} className="flex min-w-0 items-center gap-3 py-1.5">
        <span className="grid h-control shrink-0 place-items-center self-start text-subtle">{index === 0 ? <FolderOpenIcon size={16} /> : <FolderIcon size={16} />}</span>
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 py-1">
          <span className="min-w-0 text-ui font-medium wrap-anywhere">{item.name}</span>
          <span className="min-w-0 text-xs text-muted wrap-anywhere">in {item.parent}</span>
        </span>
        {index === 0 && folders.length > 1 && <span className="shrink-0 text-xs text-muted">Primary</span>}
        <ActionMenu label={`Actions for ${item.name} in ${item.parent}`} hint="Folder actions" trigger={<EllipsisIcon size={16} />}
          items={[
            { value: 'primary', label: 'Make primary', icon: <FolderOpenIcon size={16} />, detail: 'Agents and the terminal start here', disabled: disabled || index === 0 },
            { value: 'remove', label: 'Remove', icon: <XIcon size={16} />, separated: true, disabled },
          ]}
          onAction={(value) => {
            const rest = folders.filter(({ id }) => id !== item.id);
            onChange(value === 'primary' ? [item, ...rest] : rest);
            requestAnimationFrame(() => add.current?.focus());
          }} />
      </li>)}
    </ul>
  </Section>;
}

/** The words of a setting with its control at the end, and what it holds on a line below. */
function Part({ label, description, control, children }: { label: string; description: string; control: ReactNode; children?: ReactNode }) {
  return <li className="grid min-w-0 gap-2 py-2">
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid min-w-0 flex-1">
        <span className="text-ui font-medium">{label}</span>
        <span className="text-xs text-muted">{description}</span>
      </span>
      {control}
    </div>
    {children}
  </li>;
}

function EnvironmentSection({ value, disabled, onChange }: { value: Environment; disabled: boolean; onChange(value: Environment): void }) {
  const list = useRef<HTMLUListElement>(null);
  const focus = (selector: string) => requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(selector)?.focus());
  const change = (patch: Partial<Environment>) => onChange({ ...value, ...patch });
  const edit = (id: number, patch: Partial<Action>) => change({ actions: value.actions.map((action) => action.id === id ? { ...action, ...patch } : action) });
  /** Adds the part, or takes it away, from the same place. */
  const toggle = (key: 'setup' | 'files', name: string) => value[key] === undefined
    ? <Button type="button" variant="secondary" data-add={key} disabled={disabled} aria-label={`Add ${name}`} onClick={() => { change({ [key]: '' }); focus(`[data-field=${key}]`); }}><PlusIcon size={16} />Add</Button>
    : <IconButton label={`Remove ${name}`} disabled={disabled} onClick={() => { change({ [key]: undefined }); focus(`[data-add=${key}]`); }}><XIcon size={16} /></IconButton>;

  return <Section label="Environment">
    <ul ref={list} role="list" aria-label="Environment" className="ui-dividers m-0 list-none p-0">
      <Part label="Setup script" description="Runs in each new worktree" control={toggle('setup', 'setup script')}>
        {value.setup !== undefined && <Textarea data-field="setup" aria-label="Setup script" rows={2} value={value.setup} disabled={disabled} spellCheck={false} placeholder="pnpm install"
          className="min-h-0! max-h-40 overflow-y-auto field-sizing-content font-mono! text-xs!" onValueChange={(setup) => change({ setup })} />}
      </Part>
      <Part label="Files to copy" description="Ignored by Git, such as .env" control={toggle('files', 'files to copy')}>
        {value.files !== undefined && <Input data-field="files" aria-label="Files to copy" value={value.files} disabled={disabled} spellCheck={false} autoComplete="off" placeholder=".env.local"
          className="ui-input min-h-8 w-full px-3 py-1 font-mono! text-xs!" onValueChange={(files) => change({ files })} />}
      </Part>
      <Part label="Actions" description="Commands to run from a thread"
        control={<Button type="button" variant="secondary" data-add="action" disabled={disabled} aria-label="Add action" onClick={() => {
          const id = Math.max(0, ...value.actions.map((action) => action.id)) + 1;
          change({ actions: [...value.actions, { id, name: '', command: '' }] });
          focus(`[data-field=action-${id}]`);
        }}><PlusIcon size={16} />Add</Button>}>
        {value.actions.length > 0 && <div className="grid gap-2">
          {value.actions.map(({ id, name, command }) => <div key={id} role="group" aria-label={name || 'New action'}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_--spacing(7)] items-center gap-2 @md:grid-cols-[--spacing(36)_minmax(0,1fr)_--spacing(7)]">
            <Input data-field={`action-${id}`} aria-label="Action name" placeholder="Dev server" value={name} disabled={disabled} autoComplete="off"
              className="ui-input min-h-8 w-full px-3 py-1" onValueChange={(next) => edit(id, { name: next })} />
            <Input aria-label="Command" placeholder="pnpm dev" value={command} disabled={disabled} spellCheck={false} autoComplete="off"
              className="ui-input min-h-8 w-full px-3 py-1 font-mono! text-xs! @max-md:row-start-2" onValueChange={(next) => edit(id, { command: next })} />
            <IconButton label={`Remove ${name || 'action'}`} disabled={disabled}
              onClick={() => { change({ actions: value.actions.filter((action) => action.id !== id) }); focus('[data-add=action]'); }}><XIcon size={16} /></IconButton>
          </div>)}
        </div>}
      </Part>
    </ul>
  </Section>;
}

function NewProject({ state }: { state: State }) {
  const [folders, setFolders] = useState(samples[state]);
  const [typed, setTyped] = useState<string>();
  const [environment, setEnvironment] = useState<Environment>(environments[state] ?? { actions: [] });
  const [creating, setCreating] = useState(state === 'creating');
  const [failed, setFailed] = useState(state === 'failed');
  const nameField = useRef<HTMLInputElement>(null);
  // The name follows the first folder until it is typed.
  const name = typed ?? folders[0]?.name ?? '';
  const started = folders.length > 0;
  const missing = !name.trim() ? 'Enter a name' : environment.actions.some((action) => !action.name.trim() || !action.command.trim()) ? 'Finish or remove the empty action' : undefined;

  /** Stands in for the macOS folder window. */
  function add() {
    setFailed(false);
    setFolders([...folders, ...pool.filter(({ id }) => !folders.some((other) => other.id === id)).slice(0, 1)].slice(0, limit));
    if (!started) requestAnimationFrame(() => { nameField.current?.focus(); nameField.current?.select(); });
  }

  return <form aria-label="New project" onSubmit={(event) => { event.preventDefault(); if (started && !missing) { setFailed(false); setCreating(true); } }}
    className="ui-dialog-surface @container grid max-h-full w-full max-w-xl grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
    <h2 className="ui-section-title m-0 px-4 pt-4 pb-4 @md:px-6 @md:pt-5">New project</h2>
    <div className="min-h-0 overflow-y-auto overscroll-contain px-4 @md:px-6">
      {!started ? <PlainButton onClick={add}
        className="ui-squircle mb-4 grid w-full cursor-pointer justify-items-center gap-3 rounded-surface border-0 bg-inset px-4 py-8 text-center text-ink hover:bg-raised motion-safe:transition-colors @md:mb-6">
        <span className="ui-emblem" aria-hidden="true"><FolderAddIcon size={16} /></span>
        <span className="grid gap-1">
          <span className="text-sm font-semibold">Choose folders</span>
          <span className="text-ui text-muted">Agents work in the folders you add</span>
        </span>
      </PlainButton> : <>
        <div className="pb-4"><TextField ref={nameField} label="Name" value={name} maxLength={120} autoComplete="off" disabled={creating} onValueChange={setTyped} /></div>
        <Folders folders={folders} disabled={creating} onChange={setFolders} onAdd={add} />
        <EnvironmentSection value={environment} disabled={creating} onChange={setEnvironment} />
      </>}
    </div>
    <div className="rule-t grid gap-3 px-4 py-3 @md:px-6 @md:py-4">
      {failed && <Notice title="The project was not created">storefront-api is no longer on this Mac. Remove it or add it again.</Notice>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {started && missing && <p role="status" className="m-0 me-auto text-xs text-muted">{missing}</p>}
        <Button type="button" variant="secondary" disabled={creating}>Cancel</Button>
        {started && <Button type="submit" variant="primary" disabled={creating || Boolean(missing)}>{creating && <Spinner />}{creating ? 'Creating project' : 'Create project'}</Button>}
      </div>
    </div>
  </form>;
}

function App() {
  const [state, setState] = useState<State>('several');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">New project</h1>
      <div className="max-w-full overflow-x-auto"><Segments label="State" value={state} options={states} onChange={setState} /></div>
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="min-h-0 p-4">
      <div className="grid h-full max-w-full min-w-72 resize-x grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden"><NewProject key={state} state={state} /></div>
    </div>
  </main>;
}
trackInputTabFocus(document);
createRoot(document.getElementById('root')!).render(<App />);
