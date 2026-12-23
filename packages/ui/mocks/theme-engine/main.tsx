import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BellIcon, BlocksIcon, BranchIcon, Button, Card, ChevronLeftIcon, ChevronRightIcon, ComposeIcon, CopyButton, CopyIcon, CornerDownLeftIcon, DiffIcon,
  EllipsisIcon, FileTypeIcon, FlatTabs, FolderAddIcon, FolderIcon, FolderOpenIcon, HandIcon, IconButton, Input, LayersIcon, LockIcon, PageGroup, PageHeading,
  PaletteIcon, PanelLeftCloseIcon, PanelRightCloseIcon, PanelRightOpenIcon, PlugIcon, PlusIcon, RetryIcon, SearchField, SearchIcon, Segments, SettingsIcon, ShieldKeyholeIcon, SlidersIcon, StatusLabel, Switch,
  TerminalIcon, TriangleAlertIcon, WrapIcon, WrenchIcon, CommandIcon, InfoIcon, FileTextIcon } from '../../src';
import { createTheme, isDark, readTheme, themes, themeText } from './theme';
import type { ThemeSeed } from './theme';
import './style.css';

type Screen = 'thread' | 'new' | 'appearance';
type Mode = 'dark' | 'light';
const body = 'M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2Z';
function Spirit({ size = 20, color = 'var(--color-primary)' }: { size?: number; color?: string }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={color} className="shrink-0"><path fillRule="evenodd"
    d={`${body}M9 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6ZM15 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6Z`} /></svg>;
}

/* ---------- Sidebar ---------- */

const rowClass = 'ui-press flex h-7.5 w-full min-w-0 items-center gap-2 rounded-control border-0 px-2 text-start text-ui';
const rest = 'bg-transparent text-muted hover:bg-raised hover:text-ink', chosen = 'bg-selected font-medium text-ink';
function ThreadRow({ title, age, state, on, onClick }: { title: string; age: string; state?: ReactNode; on?: boolean; onClick?(): void }) {
  return <div className="thread-row relative">
    <button type="button" onClick={onClick} aria-current={on ? 'page' : undefined} className={`${rowClass} pe-3 ${on ? chosen : rest}`}>
      <span className="grid size-4 shrink-0 place-items-center">{state}</span>
      <span className="min-w-0 flex-1 truncate">{title}</span>
      <span className="row-age shrink-0 text-caption text-subtle">{age}</span>
    </button>
    <IconButton label={`${title} actions`} className="row-menu absolute! end-0.5 top-px"><EllipsisIcon size={16} /></IconButton>
  </div>;
}
const GroupLabel = ({ children, actions }: { children: ReactNode; actions?: ReactNode }) =>
  <div className="flex min-h-7 items-center justify-between ps-2 pe-0.5"><h2 className="ui-group-label">{children}</h2>{actions}</div>;
const Project = ({ name, children }: { name: string; children: ReactNode }) => <div className="grid grid-cols-1 gap-0.5">
  <button type="button" className={`${rowClass} ${rest}`}><FolderOpenIcon size={16} className="text-subtle" />{name}</button>{children}</div>;

function AppSidebar({ screen, go }: { screen: Screen; go(screen: Screen): void }) {
  return <>
    <div className="flex items-center gap-2 px-2 pb-2">
      <Button className="flex-1 justify-start! bg-panel!" onClick={() => go('new')}><ComposeIcon size={16} />New thread</Button>
      <IconButton label="Search" shortcut="⌘ K"><SearchIcon size={16} /></IconButton>
    </div>
    <nav aria-label="Threads" className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto px-2 pt-2">
      <section className="grid grid-cols-1 gap-0.5"><GroupLabel>Needs you</GroupLabel>
        <ThreadRow title="Add idempotency keys to refunds" age="2m" state={<TriangleAlertIcon size={12} className="text-caution" />} /></section>
      <section className="grid grid-cols-1 gap-0.5"><GroupLabel actions={<IconButton label="Add project"><FolderAddIcon size={16} /></IconButton>}>Projects</GroupLabel>
        <Project name="payments-api">
          <ThreadRow title="Fix the double token refresh" age="5m" on={screen === 'thread'} onClick={() => go('thread')} />
          <ThreadRow title="Review the retry budget" age="3h" state={<span className="ui-spinner" />} />
        </Project>
        <Project name="design-tokens">
          <ThreadRow title="Generate tokens for the dark theme" age="1d" />
          <ThreadRow title="Audit contrast on status labels" age="2d" />
        </Project></section>
      <section className="grid grid-cols-1 gap-0.5"><GroupLabel>Threads</GroupLabel>
        <ThreadRow title="Draft the release notes for 0.2" age="4d" /><ThreadRow title="Compare queue libraries" age="1w" /></section>
    </nav>
    <div className="flex items-center gap-1 p-2">
      <button type="button" aria-label="Home" onClick={() => go('new')} className="ui-press me-auto flex h-control items-center gap-2 rounded-control border-0 bg-transparent px-2 text-ui font-semibold tracking-tight text-ink hover:bg-raised">
        <Spirit />yokai</button>
      <IconButton label="Extensions"><BlocksIcon size={16} /></IconButton>
      <IconButton label="Tools"><WrenchIcon size={16} /></IconButton>
      <IconButton label="Settings" shortcut="⌘ ," onClick={() => go('appearance')}><SettingsIcon size={16} /></IconButton>
    </div>
  </>;
}
const settingsPages = [['App', [['General', SlidersIcon], ['Appearance', PaletteIcon], ['Notifications', BellIcon], ['Shortcuts', CommandIcon]]],
  ['Agents', [['Providers', PlugIcon], ['Defaults', LayersIcon], ['Permissions', ShieldKeyholeIcon], ['Instructions', FileTextIcon]]],
  ['Workspace', [['Projects', FolderIcon], ['Editor and terminal', TerminalIcon]]], ['System', [['Privacy and data', LockIcon], ['About', InfoIcon]]]] as const;
function SettingsSidebar({ go }: { go(screen: Screen): void }) {
  return <nav aria-label="Settings pages" className="grid min-h-0 grid-cols-1 content-start gap-4 overflow-y-auto px-2">
    <div className="grid gap-2"><button type="button" className={`${rowClass} ${rest}`} onClick={() => go('thread')}><ChevronLeftIcon size={16} />Back to app</button>
      <SearchField label="Search settings" placeholder="Search settings" value="" onChange={() => {}} /></div>
    {settingsPages.map(([group, pages]) => <section key={group} className="grid grid-cols-1 gap-0.5"><GroupLabel>{group}</GroupLabel>
      {pages.map(([name, Icon]) => <button key={name} type="button" className={`${rowClass} ${name === 'Appearance' ? chosen : rest}`}><Icon size={16} />{name}</button>)}</section>)}
  </nav>;
}

/* ---------- Message box ---------- */

const tool = 'ui-press flex h-control min-w-0 items-center gap-2 rounded-control border-0 bg-transparent px-2 text-xs text-muted hover:bg-raised hover:text-ink';
function Composer({ placeholder, project }: { placeholder: string; project?: boolean }) {
  const [text, setText] = useState('');
  return <div className="rounded-surface border border-line bg-sidebar">
    <textarea aria-label="Message" rows={project ? 2 : 1} value={text} onChange={(event) => setText(event.target.value)} placeholder={placeholder}
      className="block w-full resize-none border-0 bg-transparent px-4 pt-3 pb-1 text-chat text-ink outline-none placeholder:text-subtle" />
    <div className="flex min-w-0 items-center gap-1 p-2">
      <IconButton label="Add"><PlusIcon size={16} /></IconButton>
      <button type="button" className={tool}><HandIcon size={16} />Ask</button>
      <button type="button" className={tool}>{project ? <FolderIcon size={16} /> : <BranchIcon size={16} />}<span className="truncate">{project ? 'payments-api' : 'main'}</span></button>
      <button type="button" className={`${tool} ms-auto`}><span className="truncate">Opus 5.6 High</span></button>
      <button type="button" aria-label="Send message" className={`ui-press grid size-8 shrink-0 place-items-center rounded-control border-0 ${text ? 'bg-primary text-on-primary hover:bg-primary-hover' : 'bg-raised text-subtle'}`}><CornerDownLeftIcon size={16} /></button>
    </div>
  </div>;
}

/* ---------- Thread ---------- */

const code = [['const', ' pending = '], ['new', ' Map<string, Promise<Session>>();'], ['', '\n\n'], ['export function', ' refreshSession(id: string) {\n  '],
  ['const', ' current = pending.get(id) ?? request(id).finally(() => pending.delete(id));\n  pending.set(id, current);\n  '], ['return', ' current;\n}']];
function Thread() {
  return <div className="flex min-h-0 flex-1 flex-col">
    <div className="min-h-0 flex-1 overflow-y-auto px-8"><div className="mx-auto grid max-w-180 gap-6 pt-6 pb-8">
      <p className="ms-auto max-w-[80%] rounded-surface bg-raised px-4 py-2 text-chat">Two tabs waking at once log the user out. Find out why and fix it.</p>
      <article className="grid gap-4 text-chat">
        <button type="button" className="flex items-center gap-2 border-0 bg-transparent p-0 text-start text-xs text-muted"><Spirit size={16} />Read 4 files, edited 2 files, ran 1 command
          <span className="text-positive">+38</span><span className="text-danger">−12</span><ChevronRightIcon size={12} className="text-subtle" /><span className="ms-auto text-subtle">48s</span></button>
        <p className="max-w-160">The session token is refreshed twice when two tabs wake together. The second refresh uses a token the first already spent.</p>
        <h2 className="ui-section-title mt-2">What changed</h2>
        <ul className="grid max-w-160 list-disc gap-1 ps-5 marker:text-subtle"><li><code className="rounded-md bg-ink/8 px-1">refreshSession</code> now shares one request per account.</li>
          <li>The retry path keeps the original error instead of replacing it.</li></ul>
        <Card icon={<FileTypeIcon path="session.ts" />} title="session.ts" meta="src" actions={<><IconButton label="Wrap lines"><WrapIcon size={16} /></IconButton><IconButton label="Copy code"><CopyIcon size={16} /></IconButton></>}>
          <pre className="rule-t overflow-x-auto p-3 font-mono text-xs leading-5">{code.map(([word, rest], at) => <span key={at}><span className="text-violet">{word}</span>{rest}</span>)}</pre></Card>
        <Card icon={<DiffIcon size={16} className="text-muted" />} title="2 files changed" meta={<><span className="text-positive">+38</span> <span className="text-danger">−12</span></>} actions={<Button className="text-xs">Review</Button>}>
          {[['session.ts', '+31', '−9'], ['retry.ts', '+7', '−3']].map(([name, add, del]) => <div key={name} className="rule-t flex h-9 items-center gap-2 px-3"><FileTypeIcon path={name!} />{name}<span className="text-subtle">src</span>
            <span className="ms-auto text-positive">{add}</span><span className="text-danger">{del}</span></div>)}</Card>
        <p className="max-w-160">Existing sessions keep working until they expire. See <a href="#guide" onClick={(event) => event.preventDefault()} className="text-link no-underline hover:underline">the token guide</a>.</p>
        <div className="-ms-1.5 flex gap-1"><IconButton label="Copy reply"><CopyIcon size={16} /></IconButton><IconButton label="Try again"><RetryIcon size={16} /></IconButton></div>
      </article>
    </div></div>
    <div className="px-8 pb-4"><div className="mx-auto max-w-180"><Composer placeholder="Reply" /></div></div>
  </div>;
}
function NewThread({ go }: { go(screen: Screen): void }) {
  const recent = [['Add idempotency keys to refunds', 'payments-api', 'attention', 'Needs you'], ['Review the retry budget', 'payments-api', 'running', 'Working'], ['Fix the double token refresh', 'payments-api', 'on', 'Done']] as const;
  return <div className="min-h-0 flex-1 overflow-y-auto px-8"><div className="mx-auto grid max-w-180 gap-6 pt-[16vh] pb-8">
    <div className="flex items-center gap-3 px-1"><Spirit size={36} /><h1 className="ui-page-title">What are we working on?</h1></div>
    <Composer project placeholder="Describe a task" />
    <section className="mt-2 grid gap-1"><h2 className="ui-group-label px-3 pb-1">Pick up where you left off</h2>
      {recent.map(([title, project, state, words]) => <button key={title} type="button" onClick={() => go('thread')} className="ui-press flex h-9 items-center gap-3 rounded-control border-0 bg-transparent px-3 text-start text-ui hover:bg-raised">
        <span className="min-w-0 truncate">{title}</span><span className="text-xs text-subtle">{project}</span><span className="ms-auto shrink-0"><StatusLabel indicator={state}>{words}</StatusLabel></span></button>)}</section>
  </div></div>;
}
type Tab = 'changes' | 'files' | 'terminal' | 'subagents';
const diffs = [['session.ts', '+31', '−9', [' const pending = new Map();', '-export async function', '-  refreshSession(id) {', '+export function', '+  refreshSession(id) {', '   const current =']],
  ['retry.ts', '+7', '−3', [' try {', '   return await attempt();', '-} catch (error) {', '-  throw new Error("failed");', '+} catch (error) {', '+  throw error;', ' }']]] as const;
const Changes = () => <>{diffs.map(([name, add, del, lines]) => <section key={name} className="pb-2 font-mono text-xs leading-5">
  <h3 className="flex h-9 items-center gap-2 bg-sidebar px-4 font-sans font-normal"><FileTypeIcon path={name} />{name}<span className="text-subtle">src</span><span className="ms-auto text-positive">{add}</span><span className="text-danger">{del}</span></h3>
  {lines.map((line, at) => <p key={at} className={`flex whitespace-pre ${line[0] === '+' ? 'bg-positive-soft' : line[0] === '-' ? 'bg-danger-soft' : ''}`}><span className="w-10 shrink-0 pe-3 text-end text-subtle">{at + 12}</span>{line}</p>)}</section>)}</>;
const tree = [['src', 0, ''], ['queue', 1, ''], ['retry.ts', 1, 'M'], ['session.ts', 1, 'M'], ['tokens.ts', 1, ''], ['test', 0, ''], ['session.test.ts', 1, 'A'], ['package.json', 0, ''], ['README.md', 0, '']] as const;
const Files = () => <div className="grid gap-2 p-2"><SearchField label="Search files" /><div className="grid grid-cols-1">{tree.map(([name, depth, mark]) => <button key={name} type="button"
  className={`${rowClass} ${rest}`} style={{ paddingInlineStart: 8 + depth * 16 }}>{name.includes('.') ? <FileTypeIcon path={name} /> : <FolderOpenIcon size={16} className="text-subtle" />}{name}<span aria-hidden="true" className="ms-auto text-caption text-positive">{mark}</span></button>)}</div></div>;
const Terminal = () => <pre className="px-4 py-2 font-mono text-xs leading-5"><span className="text-subtle">payments-api $</span> pnpm test{'\n'}running 24 tests{'\n'}<span className="text-positive">24 passed</span>{'\n\n'}<span className="text-subtle">payments-api $</span> </pre>;
const Subagents = () => <div className="grid gap-1 p-2">{([['Trace the refresh calls', 'running', 'Working'], ['Read the retry tests', 'on', 'Done']] as const).map(([name, state, words]) => <button key={name} type="button" className={`${rowClass} ${rest}`}>
  <span className="truncate">{name}</span><span className="ms-auto shrink-0"><StatusLabel indicator={state}>{words}</StatusLabel></span></button>)}</div>;
const panes = { changes: Changes, files: Files, terminal: Terminal, subagents: Subagents };

function RightSidebar({ tab, setTab, close }: { tab: Tab; setTab(tab: Tab): void; close(): void }) {
  const [more, setMore] = useState(false);
  const Pane = panes[tab];
  return <aside aria-label="Right sidebar" className="sheet flex w-96 shrink-0 flex-col max-[1100px]:absolute max-[1100px]:inset-y-2 max-[1100px]:end-2 max-[1100px]:shadow-overlay">
    <header className="flex h-toolbar shrink-0 items-center gap-1 px-2">
      <div className="min-w-0 overflow-x-auto [scrollbar-width:none]"><FlatTabs label="Right sidebar" compact value={tab} onChange={setTab} tabs={[{ value: 'changes', label: 'Changes', suffix: 2 }, { value: 'files', label: 'Files' }, { value: 'terminal', label: 'Terminal' },
        ...more ? [{ value: 'subagents' as const, label: 'Subagents', suffix: 2 }] : []]} /></div>
      {!more && <IconButton label="Open Subagents" onClick={() => { setMore(true); setTab('subagents'); }}><PlusIcon size={16} /></IconButton>}
      <IconButton label="Hide right sidebar" className="ms-auto" onClick={close}><PanelRightCloseIcon size={16} /></IconButton></header>
    <div className="min-h-0 flex-1 overflow-auto"><Pane /></div>
  </aside>;
}

/* ---------- Appearance ---------- */

const vars = (seed: ThemeSeed) => Object.fromEntries(Object.entries(createTheme(seed)).map(([name, value]) => [`--color-${name}`, value])) as CSSProperties;
/** A theme as the window it makes: the frame, the sheet on it, and the spirit wearing the accent. */
function ThemeTile({ name, seed, on, onClick }: { name: string; seed: ThemeSeed; on: boolean; onClick(): void }) {
  return <button type="button" role="radio" aria-checked={on} onClick={onClick} className="ui-press grid gap-2 rounded-field border-0 bg-transparent p-2 text-start hover:bg-raised aria-checked:bg-selected">
    <span style={vars(seed)} aria-hidden="true" className="flex h-20 gap-1 overflow-hidden rounded-control border border-line bg-frame p-1 ps-0">
      <span className="grid w-1/4 content-start gap-1 px-2 pt-2">{['bg-subtle', 'bg-edge', 'bg-edge'].map((fill, at) => <span key={at} className={`h-1 rounded-sm ${fill}`} />)}</span>
      <span className="relative grid flex-1 place-items-center rounded-md border border-line bg-canvas"><Spirit size={32} /></span>
    </span>
    <span className="flex items-center justify-between px-1 text-xs"><span className={on ? 'font-semibold text-ink' : 'text-muted'}>{name}</span></span>
  </button>;
}
function ColorField({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  const [draft, setDraft] = useState<string>();
  const bad = draft !== undefined && !/^#[0-9a-f]{6}$/i.test(draft);
  return <div className="flex items-center gap-2"><input type="color" aria-label={label} className="swatch" value={value} onChange={(event) => onChange(event.target.value)} />
    <Input aria-label={`${label} hex`} className="ui-input h-8 w-24 px-3 font-mono text-xs" value={draft ?? value} data-invalid={bad || undefined} onBlur={() => setDraft(undefined)}
      onChange={(event) => { setDraft(event.target.value); if (/^#[0-9a-f]{6}$/i.test(event.target.value)) onChange(event.target.value.toLowerCase()); }} /></div>;
}
const Row = ({ label, text, children }: { label: string; text: string; children: ReactNode }) => <li className="ui-row min-h-11 flex-wrap justify-between gap-x-4 py-2">
  <div className="min-w-0 flex-1 basis-56"><p className="font-medium">{label}</p><p className="text-xs text-muted">{text}</p></div>{children}</li>;

function Appearance({ mode, setMode, seed, setSeed }: { mode: Mode; setMode(mode: Mode): void; seed: ThemeSeed; setSeed(seed: ThemeSeed): void }) {
  const [follow, setFollow] = useState(false), [pasted, setPasted] = useState('');
  const same = (other: ThemeSeed) => themeText(other) === themeText(seed);
  const named = themes.find((theme) => same(theme[mode]));
  const found = readTheme(pasted);
  return <div className="min-h-0 flex-1 overflow-y-auto px-8"><div className="mx-auto grid max-w-190 gap-6 pt-6 pb-8 text-ui">
    <PageHeading title="Appearance" actions={<Segments label="Mode" value={follow ? 'system' : mode} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]}
      onChange={(value) => { setFollow(value === 'system'); setMode(value === 'system' ? matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark' : value); }} />} />
    <PageGroup label={mode === 'dark' ? 'Dark theme' : 'Light theme'} id="themes">
      <div role="radiogroup" aria-labelledby="themes" className="-mx-2 grid grid-cols-3 gap-1">{themes.map((theme) => <ThemeTile key={theme.id} name={theme.name} seed={theme[mode]} on={same(theme[mode])} onClick={() => setSeed(theme[mode])} />)}</div>
    </PageGroup>
    <PageGroup label={named ? `Based on ${named.name}` : 'Your theme'} id="custom"><ul className="ui-list">
      <Row label="Base color" text="Every surface, line and gray comes from it."><ColorField label="Base color" value={seed.base} onChange={(base) => setSeed({ ...seed, base })} /></Row>
      <Row label="Accent color" text="Main buttons, links, selection and the spirit."><ColorField label="Accent color" value={seed.accent} onChange={(accent) => setSeed({ ...seed, accent })} /></Row>
      <Row label="Contrast" text="How far text and surfaces stand apart."><div className="flex items-center gap-3"><input type="range" aria-label="Contrast" className="contrast" min={0} max={100} value={seed.contrast}
        onChange={(event) => setSeed({ ...seed, contrast: Number(event.target.value) })} /><span className="w-8 text-end text-xs tabular-nums text-muted">{seed.contrast}</span></div></Row>
      <Row label="Share" text="Copy this theme as text, or paste one."><div className="flex items-center gap-2"><Input aria-label="Paste a theme" placeholder={themeText(seed)} value={pasted} data-invalid={(pasted && !found) || undefined}
        className="ui-input h-8 w-52 px-3 font-mono text-xs" onChange={(event) => { setPasted(event.target.value); const next = readTheme(event.target.value); if (next) { setMode(isDark(next) ? 'dark' : 'light'); setTimeout(() => setSeed(next)); } }} />
        <CopyButton label="Copy theme" onCopy={() => navigator.clipboard.writeText(themeText(seed))} /></div></Row>
    </ul></PageGroup>
    <PageGroup label="Reading" id="reading"><ul className="ui-list">
      <Row label="Conversation text size" text="Messages and replies only."><Segments label="Conversation text size" value="default" options={[{ value: 'small', label: 'Small' }, { value: 'default', label: 'Default' }, { value: 'large', label: 'Large' }]} onChange={() => {}} /></Row>
      <Row label="Fade replies in word by word" text="Off shows text as it arrives."><Switch aria-label="Fade replies in word by word" checked onCheckedChange={() => {}} /></Row>
    </ul></PageGroup>
  </div></div>;
}

/* ---------- Window ---------- */

function App() {
  const [screen, setScreen] = useState<Screen>('thread'), [mode, setMode] = useState<Mode>('dark'), [pane, setPane] = useState(innerWidth > 1100), [tab, setTab] = useState<Tab>('changes');
  const [seeds, setSeeds] = useState({ dark: themes[0]!.dark, light: themes[0]!.light });
  const seed = seeds[mode];
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = mode;
    // Colors change at once: a fade on every control would show two themes together.
    root.dataset.swapping = '';
    for (const [name, value] of Object.entries(createTheme(seed))) root.style.setProperty(`--color-${name}`, value);
    void getComputedStyle(root).opacity;
    const frame = requestAnimationFrame(() => { delete root.dataset.swapping; });
    return () => cancelAnimationFrame(frame);
  }, [seed, mode]);
  const settings = screen === 'appearance';
  const crumbs = settings ? ['Settings', 'Appearance'] : ['payments-api', screen === 'new' ? 'New thread' : 'Fix the double token refresh'];
  return <div className="flex h-dvh bg-frame text-ui text-ink">
    <aside className="flex w-60 shrink-0 flex-col">
      <div className="flex h-13 shrink-0 items-center gap-2 px-4">{['#ff5f57', '#febc2e', '#28c840'].map((color) => <span key={color} aria-hidden="true" className="size-3 rounded-full ui-round" style={{ background: color }} />)}
        <span className="ms-auto flex"><IconButton label="Hide sidebar"><PanelLeftCloseIcon size={16} /></IconButton><IconButton label="Back"><ChevronLeftIcon size={16} /></IconButton><IconButton label="Forward" disabled><ChevronRightIcon size={16} /></IconButton></span></div>
      {settings ? <SettingsSidebar go={setScreen} /> : <AppSidebar screen={screen} go={(next) => { setScreen(next); if (next !== 'appearance') setTab(next === 'new' ? 'files' : 'changes'); }} />}
    </aside>
    <div className="relative flex min-w-0 flex-1 gap-2 py-2 pe-2">
      <main className="sheet flex min-w-0 flex-1 flex-col">
        <header className="flex h-toolbar shrink-0 items-center gap-2 ps-4 pe-2"><nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2"><span className="text-subtle">{crumbs[0]}</span><ChevronRightIcon size={12} className="shrink-0 text-subtle" /><span className="truncate font-semibold">{crumbs[1]}</span></nav>
          {!settings && <div className="ms-auto flex gap-1"><IconButton label="Thread actions"><EllipsisIcon size={16} /></IconButton>
            {!pane && <IconButton label="Show right sidebar" onClick={() => setPane(true)}><PanelRightOpenIcon size={16} /></IconButton>}</div>}</header>
        {screen === 'thread' ? <Thread /> : screen === 'new' ? <NewThread go={setScreen} /> : <Appearance mode={mode} setMode={setMode} seed={seed} setSeed={(next) => setSeeds((now) => ({ ...now, [isDark(next) ? 'dark' : 'light']: next }))} />}
      </main>
      {pane && !settings && <RightSidebar tab={tab} setTab={setTab} close={() => setPane(false)} />}
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
