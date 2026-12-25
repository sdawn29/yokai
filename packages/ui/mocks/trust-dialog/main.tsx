// The trust question, saying what this folder or extension would really run and why it is being asked now.
import { useEffect, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import { ShieldKeyholeIcon,
  BlocksIcon, BranchIcon, Button, Chevron, FolderIcon, HandIcon, LightningIcon, LockIcon, Notice, PageGroup, PencilIcon, PlugIcon,
  Segments, StatusLabel, SubagentsIcon, TerminalIcon, UserIcon,
} from '../../src';
import type { IconProps } from '../../src/icons';
import './style.css';

type Row = {
  Icon: ComponentType<IconProps>;
  title: string;
  /** When it runs, or how far it goes. */
  note: string;
  /** The file it was read from. */
  file?: string;
  /** What it runs, as written in that file. */
  runs?: string[];
  open?: boolean;
  isNew?: boolean;
};
type Group = { label: string; rows: Row[] };
type Scene = {
  name: string;
  about: string;
  behind: 'thread' | 'changes' | 'extensions';
  title: string;
  /** Why it is asked now. */
  reason: ReactNode;
  where: string[];
  groups: Group[];
  notice?: string;
  scope: string;
  confirm: string;
  today: { details: string[]; body: string };
};

const folderToday = 'Agents you start here, and Git actions you take, can run the folder’s own settings, hooks and MCP servers with your user account. Yokai asks once for each folder, for every provider. Only continue if you trust its contents.';
const extensionToday = 'Allow this folder to run code with your user account until you remove it. Yokai asks again if its manifest or main file changes, not when its other files do. Only continue if you trust its contents.';
const folderScope = 'Covers every agent and Git action in this folder, and anything added to it later. You can revoke it in Settings, under Permissions.';
const extensionScope = 'Yokai asks again if its manifest or main file changes, not when its other files do. You can remove it on its page.';

const hooks: Row = { Icon: LightningIcon, title: '2 hooks', note: 'Run when Claude Code starts and after each edit', file: '.claude/settings.json', runs: ['./scripts/setup.sh', 'pnpm lint --fix'], open: true };
const mcp: Row = { Icon: PlugIcon, title: '1 MCP server', note: 'Starts with Claude Code', file: '.mcp.json', runs: ['npx -y @acme/issues-mcp'] };
const rules: Row = { Icon: HandIcon, title: '3 allowed commands', note: 'Cursor runs these without asking', file: '.cursor/cli.json', runs: ['Shell(pnpm)', 'Shell(git)', 'Shell(docker)'] };
const gitHooks: Row = { Icon: BranchIcon, title: '2 Git hooks', note: 'Run when you or an agent commits or pushes', file: '.husky', runs: ['pre-commit: pnpm lint-staged', 'pre-push: pnpm test'] };
const account: Row = { Icon: UserIcon, title: 'Runs as you', note: 'Its code can use your files, network and programs' };
const sandbox: Row = { Icon: ShieldKeyholeIcon, title: 'Runs in a sandbox', note: 'Its code cannot read your files, use the network or run programs' };

const scenes = {
  thread: {
    name: 'Starting a thread', about: 'The agent you chose comes first, then what other agents and Git would run.', behind: 'thread',
    title: 'Trust storefront?', reason: 'Claude Code is about to start in this folder.', where: ['/Users/sam/code/storefront'],
    groups: [{ label: 'Claude Code will run', rows: [hooks, mcp] }, { label: 'Other agents and Git can run', rows: [rules, gitHooks] }],
    scope: folderScope, confirm: 'Trust folder', today: { details: ['/Users/sam/code/storefront'], body: folderToday },
  },
  empty: {
    name: 'Nothing found', about: 'A plain folder gets a short question. It never says the folder is safe.', behind: 'thread',
    title: 'Trust notes?', reason: 'Claude Code is about to start in this folder. Yokai found no hooks, MCP servers or permission rules in it.', where: ['/Users/sam/notes'],
    groups: [], scope: folderScope, confirm: 'Trust folder', today: { details: ['/Users/sam/notes'], body: folderToday },
  },
  git: {
    name: 'Committing', about: 'Asked from Changes, so the Git hooks this commit runs come first.', behind: 'changes',
    title: 'Trust storefront?', reason: 'Your commit runs this repository’s own hooks.', where: ['/Users/sam/code/storefront'],
    groups: [
      { label: 'This commit will run', rows: [{ ...gitHooks, title: '1 Git hook', note: 'Runs before the commit is made', file: '.husky/pre-commit', runs: ['pnpm lint-staged'], open: true }] },
      { label: 'Agents can run', rows: [{ ...hooks, open: false }, mcp, rules] },
    ],
    scope: folderScope, confirm: 'Trust folder', today: { details: ['/Users/sam/code/storefront'], body: folderToday },
  },
  several: {
    name: 'Several folders', about: 'Only the folders not yet trusted, each with what it holds.', behind: 'thread',
    title: 'Trust these 2 folders?', reason: 'Claude Code is about to start in this project. Its other folder is already trusted.', where: [],
    groups: [
      { label: '/Users/sam/code/storefront', rows: [{ ...hooks, open: false }, mcp] },
      { label: '/Users/sam/code/design-tokens', rows: [] },
    ],
    scope: folderScope.replace('this folder', 'these folders').replace('to it', 'to them').replace('revoke it', 'revoke each'), confirm: 'Trust folders',
    today: { details: ['/Users/sam/code/storefront', '/Users/sam/code/design-tokens'], body: folderToday },
  },
  unreadable: {
    name: 'File not readable', about: 'When a settings file cannot be read, the list says it may be incomplete.', behind: 'thread',
    title: 'Trust storefront?', reason: 'Claude Code is about to start in this folder.', where: ['/Users/sam/code/storefront'],
    groups: [{ label: 'Claude Code will run', rows: [hooks] }], notice: 'Yokai could not read .mcp.json, so it may run more than this.',
    scope: folderScope, confirm: 'Trust folder', today: { details: ['/Users/sam/code/storefront'], body: folderToday },
  },
  extension: {
    name: 'Adding an extension', about: 'What its manifest declares, in words. A declaration is not a limit, so the first row says it runs as you.', behind: 'extensions',
    title: 'Trust GitLab?', reason: 'You are adding this extension. Trusting it lets its code run.', where: ['/Users/sam/extensions/gitlab', 'yokai.gitlab  0.1.0'],
    groups: [{ label: 'What it can do', rows: [
      account,
      { Icon: TerminalIcon, title: 'Runs glab and git', note: 'With the accounts they are signed in to' },
      { Icon: SubagentsIcon, title: 'Asks your agents to review code', note: 'Yokai asks you each time' },
      { Icon: PencilIcon, title: 'Asks your agents to write text', note: 'Yokai does not ask each time' },
    ] }],
    scope: extensionScope, confirm: 'Trust this extension',
    today: { details: ['yokai.gitlab  •  0.1.0', '/Users/sam/extensions/gitlab', 'Runs: glab, git', 'Can ask your agents to review code. Yokai asks you each time.', 'Can ask your agents to write text from what it sends them. Yokai does not ask each time.'], body: extensionToday },
  },
  contained: {
    name: 'Adding a sandboxed extension', about: 'One that names no programs is held in by macOS, so the first row says what it cannot do.', behind: 'extensions',
    title: 'Trust GitHub?', reason: 'You are adding this extension. Trusting it lets its code run.', where: ['/Users/sam/extensions/github', 'yokai.github  0.1.0'],
    groups: [{ label: 'What it can do', rows: [
      sandbox,
      { Icon: LockIcon, title: 'Uses a token you save', note: 'Yokai sends it to https://api.github.com' },
    ] }],
    scope: extensionScope, confirm: 'Trust this extension',
    today: { details: ['yokai.github  •  0.1.0', '/Users/sam/extensions/github'], body: extensionToday },
  },
  changed: {
    name: 'Extension changed', about: 'Asked at launch. New abilities come first and are marked, so an update is quick to judge.', behind: 'extensions',
    title: 'Trust GitLab again?', reason: 'It changed since you trusted it. Cancel removes it from Yokai and keeps its folder.', where: ['/Users/sam/extensions/gitlab', 'yokai.gitlab  0.1.0 to 0.2.0'],
    groups: [
      { label: 'New in this version', rows: [
        { Icon: PencilIcon, title: 'Asks your agents to write text', note: 'Yokai does not ask each time', isNew: true },
        { Icon: LockIcon, title: 'Uses a token you save', note: 'Sent only to https://gitlab.com', isNew: true },
      ] },
      { label: 'Same as before', rows: [account, { Icon: TerminalIcon, title: 'Runs glab and git', note: 'With the accounts they are signed in to' }] },
    ],
    scope: extensionScope, confirm: 'Trust this extension',
    today: { details: ['yokai.gitlab  •  0.2.0', '/Users/sam/extensions/gitlab', 'Runs: glab, git', 'Can ask your agents to write text from what it sends them. Yokai does not ask each time.'], body: extensionToday },
  },
} satisfies Record<string, Scene>;
type SceneId = keyof typeof scenes;

function RowText({ Icon, title, note, file, isNew }: Row) {
  return <>
    <span className="flex h-lh shrink-0 items-center self-start text-ui text-subtle"><Icon /></span>
    <span className="grid min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-x-2 text-ui text-ink">{title}{isNew && <StatusLabel indicator="attention">New</StatusLabel>}</span>
      <span className="text-xs text-muted wrap-anywhere">{note}</span>
      {file && <span className="font-mono text-caption text-subtle wrap-anywhere">{file}</span>}
    </span>
  </>;
}

/** A row opens onto the commands themselves, exactly as the file has them. */
function RiskRow(row: Row) {
  const [shown, setShown] = useState(Boolean(row.open));
  if (!row.runs) return <li className="flex gap-3 px-3 py-2"><RowText {...row} /></li>;
  return <li>
    <button type="button" aria-expanded={shown} onClick={() => setShown(!shown)}
      className="ui-control flex h-auto w-full gap-3 rounded-surface border-0 bg-transparent px-3 py-2 text-start font-normal hover:bg-raised">
      <RowText {...row} />
      <span className="flex h-lh shrink-0 items-center self-start text-ui text-muted"><Chevron open={shown} /></span>
    </button>
    {shown && <ul aria-label={`Commands of ${row.title}`} className="m-0 list-none pb-3 ps-10 pe-3 font-mono text-xs text-ink">
      {row.runs.map((line) => <li key={line} className="wrap-anywhere">{line}</li>)}
    </ul>}
  </li>;
}

function Proposed({ scene, onAnswer }: { scene: Scene; onAnswer(text: string): void }) {
  return <>
    <div className="grid gap-4 overflow-auto p-4">
      <div className="grid gap-2">
        <h2 className="text-sm font-semibold wrap-anywhere">{scene.title}</h2>
        {scene.where.map((line, index) => <p key={line} className="flex gap-2 font-mono text-xs text-muted">
          <span className="flex h-lh shrink-0 items-center text-subtle">{index ? <BlocksIcon /> : <FolderIcon />}</span>
          <span className="min-w-0 wrap-anywhere">{line}</span>
        </p>)}
        <p className="text-ui text-muted">{scene.reason}</p>
      </div>
      {scene.groups.map(({ label, rows }, index) => <PageGroup key={label} id={`group-${index}`} label={label}>
        {rows.length
          ? <ul className="ui-list m-0 list-none p-0">{rows.map((row) => <RiskRow key={row.title} {...row} />)}</ul>
          : <p className="text-xs text-muted">No hooks, MCP servers or permission rules found.</p>}
      </PageGroup>)}
      {scene.notice && <Notice form="line" tone="caution">{scene.notice}</Notice>}
      <p className="text-xs text-subtle">{scene.scope}</p>
    </div>
    <Answers confirm={scene.confirm} onAnswer={onAnswer} className="rule-t p-4" />
  </>;
}

function Today({ scene, onAnswer }: { scene: Scene; onAnswer(text: string): void }) {
  return <div className="overflow-auto p-4">
    <h2 className="ui-section-title">{scene.title.replace(' again', '')}</h2>
    <ul aria-label="Details" className="ui-inset m-0 mt-3 max-h-40 list-none overflow-auto px-3 py-2 font-mono text-xs text-muted wrap-anywhere">
      {scene.today.details.map((detail) => <li key={detail}>{detail}</li>)}
    </ul>
    <p className="mt-3 text-ui text-muted">{scene.today.body}</p>
    <Answers confirm={scene.confirm} onAnswer={onAnswer} className="mt-4" />
  </div>;
}

function Answers({ confirm, onAnswer, className }: { confirm: string; onAnswer(text: string): void; className: string }) {
  return <div className={`flex shrink-0 flex-wrap justify-end gap-2 ${className}`}>
    <Button variant="secondary" onClick={() => onAnswer('Cancelled. Nothing ran.')}>Cancel</Button>
    <Button variant="primary" onClick={() => onAnswer('Trusted. The action continues.')}>{confirm}</Button>
  </div>;
}

/** Just enough of the window to show where the question came from. */
function Behind({ kind }: { kind: Scene['behind'] }) {
  return <div aria-hidden="true" className="absolute inset-0 flex text-ui">
    <div className="w-44 shrink-0 bg-sidebar p-3 text-muted max-sm:hidden"><p>New thread</p><p className="mt-2">Search</p></div>
    <div className="flex min-w-0 flex-1 flex-col p-4">
      <p className="font-semibold">{kind === 'thread' ? 'New thread' : kind === 'changes' ? 'Changes' : 'Extensions'}</p>
      {kind === 'thread' && <div className="mt-auto rounded-surface border border-solid border-line bg-sidebar p-3">
        <p>Fix the checkout total when a coupon is removed</p>
        <p className="mt-4 flex items-center justify-end gap-2 text-xs text-muted"><img src={claudeLogo} alt="" className="size-4" />Claude Code</p>
      </div>}
      {kind === 'changes' && <div className="mt-auto flex items-center justify-between"><span className="text-muted">3 selected</span><span className="rounded-control bg-primary px-3 py-1 font-semibold text-on-primary">Commit</span></div>}
    </div>
  </div>;
}

function Mock() {
  const [id, setId] = useState<SceneId>('thread');
  const [view, setView] = useState<'proposed' | 'today'>('proposed');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [width, setWidth] = useState<'wide' | 'narrow'>('wide');
  const [answer, setAnswer] = useState('');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const scene: Scene = scenes[id];
  const Body = view === 'proposed' ? Proposed : Today;
  return <main className="mx-auto grid max-w-5xl gap-4 p-4 sm:p-8">
    <header className="grid gap-1">
      <h1 className="ui-page-title">Trust question</h1>
      <p className="text-ui text-muted">Pick a situation. Rows open onto the commands. Nothing runs.</p>
    </header>
    <div className="flex flex-wrap gap-2">
      <Segments label="Design" value={view} onChange={(next) => { setView(next); setAnswer(''); }} options={[{ value: 'proposed', label: 'Proposed' }, { value: 'today', label: 'Today' }]} />
      <Segments label="Theme" value={theme} onChange={setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
      <Segments label="Window" value={width} onChange={setWidth} options={[{ value: 'wide', label: 'Wide' }, { value: 'narrow', label: 'Narrow' }]} />
    </div>
    <div className="grid items-start gap-4 md:grid-cols-[12rem_minmax(0,1fr)]">
      <nav aria-label="Situations" className="grid gap-1">
        {Object.entries(scenes).map(([key, { name }]) => <button key={key} type="button" aria-current={key === id || undefined}
          onClick={() => { setId(key as SceneId); setAnswer(''); }}
          className={`ui-control min-h-7.5 rounded-control border-0 px-2 text-start text-ui ${key === id ? 'bg-selected font-semibold text-ink' : 'bg-transparent text-muted hover:bg-raised'}`}>{name}</button>)}
      </nav>
      <div className="grid min-w-0 gap-2">
        <p className="text-ui text-muted">{scene.about}</p>
        <div className={`relative grid h-180 place-items-center overflow-hidden rounded-surface border border-solid border-line bg-canvas p-4 ${width === 'narrow' ? 'w-90 max-w-full' : ''}`}>
          <Behind kind={scene.behind} />
          <div className="absolute inset-0 bg-black/40" />
          {answer
            ? <div className="relative grid justify-items-center gap-3 rounded-surface bg-panel p-4"><p role="status" className="text-ui">{answer}</p><Button variant="secondary" onClick={() => setAnswer('')}>Ask again</Button></div>
            : <section key={`${id}-${view}`} aria-label={scene.title} className="ui-dialog-surface relative flex max-h-full w-full max-w-116 min-w-0 flex-col overflow-hidden" style={{ background: 'var(--color-panel)' }}>
              <Body scene={scene} onAnswer={setAnswer} />
            </section>}
        </div>
      </div>
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
