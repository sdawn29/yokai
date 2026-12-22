// How the GitLab pane waits: the next screen shows at once, and only what is still coming is a skeleton.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRightIcon, BranchIcon, Button, ChevronLeftIcon, CopyButton, FileTypeIcon, FlatTabs, FolderIcon, GitlabIcon, GlobeIcon,
  IconButton, ListChecksIcon, MessageIcon, RetryIcon, Segments, Spinner, StatusLabel, UserIcon } from '../../src';
import './style.css';

type Tab = 'overview' | 'changes' | 'comments';
type Screen = { at: 'list' } | { at: 'request'; tab: Tab; file?: boolean };
/** What is still on its way. */
type Wait = 'request' | 'tab' | 'file' | 'refresh' | 'today' | undefined;

const scenes = {
  play: { label: 'Try it: press anything in the pane', screen: { at: 'list' } },
  today: { label: 'Today: the old page stays, a skeleton below it', screen: { at: 'list' }, wait: 'today' },
  open: { label: 'Opening a request', screen: { at: 'request', tab: 'overview' }, wait: 'request' },
  changes: { label: 'Switching to Changes', screen: { at: 'request', tab: 'changes' }, wait: 'tab' },
  comments: { label: 'Switching to Comments', screen: { at: 'request', tab: 'comments' }, wait: 'tab' },
  file: { label: 'Opening a file', screen: { at: 'request', tab: 'changes', file: true }, wait: 'file' },
  refresh: { label: 'Refreshing, and coming Back to the list', screen: { at: 'list' }, wait: 'refresh' },
} as const satisfies Record<string, { label: string; screen: Screen; wait?: Wait }>;
type Scene = keyof typeof scenes;

const Bone = ({ w = 'w-full', h = '' }: { w?: string; h?: string }) => <span aria-hidden="true" className={`ui-skeleton ${w} ${h}`} />;
const Waiting = ({ label, children }: { label: string; children: ReactNode }) =>
  <div role="status" aria-label={label} className="grid content-start gap-3">{children}</div>;
const Lead = ({ children }: { children: ReactNode }) => <span className="flex h-lh shrink-0 items-center self-start text-ui text-subtle">{children}</span>;

/** Each skeleton has the shape of what replaces it, so nothing jumps when it arrives. */
const bones: Record<Tab, ReactNode> = {
  overview: <><div className="grid gap-2"><Bone /><Bone w="w-4/5" /><Bone w="w-3/5" /></div><Bone w="w-1/5" />
    <div className="ui-inset">{[0, 1].map((n) => <div key={n} className="grid gap-2 p-3 not-first:rule-t"><Bone w="w-2/5" /><Bone w="w-1/5" /></div>)}</div></>,
  changes: <><Bone w="w-1/5" /><div className="ui-inset">{[0, 1, 2].map((n) => <div key={n} className="flex gap-2 p-3 not-first:rule-t"><Bone w="w-3/5" /></div>)}</div></>,
  comments: <>{[0, 1].map((n) => <div key={n} className="grid gap-2"><Bone w="w-2/5" /><Bone /><Bone w="w-3/5" /></div>)}</>,
};

const body: Record<Tab, ReactNode> = {
  overview: <><p className="m-0 text-ui">Reads the model list once and keeps it, so the picker opens without waiting.</p>
    <h3 className="ui-group-label m-0">Checks</h3><ul role="list" className="ui-inset">
      <li className="ui-row flex-wrap"><Lead><ListChecksIcon size={16} /></Lead><span className="flex-1 text-ui">Pipeline</span><StatusLabel indicator="failed" tint>Pipeline failed</StatusLabel></li>
      <li className="ui-row flex-wrap rule-t"><Lead><UserIcon size={16} /></Lead><span className="flex-1 text-ui">Approval</span><StatusLabel indicator="off" tint>Needs 1 approval</StatusLabel></li></ul></>,
  changes: null,
  comments: <article className="grid gap-1"><span className="flex items-center gap-1 text-xs text-subtle"><MessageIcon size={12} /><b className="text-ink">mira</b>, 3 hours ago</span>
    <p className="m-0 text-ui text-muted">Should this cache be cleared when a model is deleted?</p></article>,
};

function Pane({ screen, wait, go }: { screen: Screen; wait: Wait; go(next: Screen, wait?: Wait): void }) {
  const today = wait === 'today';
  if (screen.at === 'list') return <div className="grid content-start gap-3 p-3">
    <div className="flex items-center gap-2"><Lead><FolderIcon size={16} /></Lead><span className="min-w-0 flex-1 text-ui wrap-anywhere">platform/model-service</span>
      <IconButton label="Refresh" disabled={Boolean(wait)} onClick={() => go(screen, 'refresh')}>{wait === 'refresh' ? <Spinner /> : <RetryIcon size={16} />}</IconButton></div>
    <ul role="list" className="ui-inset overflow-hidden">{['Cache the model list between launches', 'Report token counts for local models'].map((title, n) =>
      <li key={title} className="not-first:rule-t"><button type="button" onClick={() => go({ at: 'request', tab: 'overview' }, 'request')}
        className="ui-press ui-row flex w-full items-start gap-2 border-0 bg-transparent text-start text-ink hover:bg-raised">
        <Lead><BranchIcon size={16} /></Lead><span className="grid flex-1"><span className="text-ui">{title}</span><span className="text-xs text-subtle">{n ? '!19, you, Yesterday' : '!17, alex, 3 days ago'}</span></span></button></li>)}</ul>
    {today && <div role="status" className="grid gap-3 text-ui text-muted"><span>Loading</span><Bone /><Bone w="w-4/5" /><Bone w="w-3/5" /><div><Button variant="secondary">Cancel</Button></div></div>}
  </div>;
  const { tab } = screen;
  return <div className="grid content-start gap-3 p-3">
    {/* Back is never disabled: while a screen is on its way, it is the way to stop it. */}
    <div className="flex items-center gap-1"><IconButton label="Back" onClick={() => go({ at: 'list' }, 'refresh')}><ChevronLeftIcon size={16} /></IconButton>
      <h2 className="m-0 flex-1 text-ui font-semibold">!17</h2><IconButton label="Open in browser"><GlobeIcon size={16} /></IconButton></div>
    <h3 className="m-0 text-base font-semibold">Cache the model list between launches</h3>
    {wait === 'request' ? <Waiting label="Loading request"><Bone w="w-1/5" h="h-5" /><Bone w="w-2/5" /><Bone w="w-3/5" /><Bone w="w-4/5" h="h-7" />{bones.overview}</Waiting> : <>
      <div><StatusLabel indicator="off" tint>Open</StatusLabel></div>
      <div className="flex items-center gap-2"><Lead><UserIcon size={16} /></Lead><span className="text-ui">alex, 3 days ago</span></div>
      <div className="flex items-center gap-1 text-xs text-subtle"><code>model-cache</code><ArrowRightIcon size={12} /><code>main</code><CopyButton label="Copy branch name" onCopy={async () => {}} /></div>
      <div className="[&_[role=tablist]]:flex-wrap"><FlatTabs label="Merge request" value={tab} onChange={(next) => go({ at: 'request', tab: next }, 'tab')}
        tabs={[{ value: 'overview', label: 'Overview' }, { value: 'changes', label: 'Changes', suffix: '1' }, { value: 'comments', label: 'Comments', suffix: '1' }]} /></div>
      {wait === 'tab' ? <Waiting label={`Loading ${tab}`}>{bones[tab]}</Waiting> : tab !== 'changes' ? body[tab] : <>
        <h3 className="ui-group-label m-0">Files</h3><div className="ui-inset overflow-hidden">
          <button type="button" aria-expanded={Boolean(screen.file)} onClick={() => go({ at: 'request', tab, file: !screen.file }, screen.file ? undefined : 'file')}
            className="ui-press ui-row flex w-full items-center gap-2 border-0 bg-transparent text-start text-ink">
            <FileTypeIcon path="cache.ts" size={16} /><span className="flex-1 text-ui wrap-anywhere">src/models/cache.ts</span>
            {wait === 'file' ? <Spinner /> : <span className="font-mono text-xs"><span className="text-positive">+2</span> <span className="text-danger">-1</span></span>}</button>
          {screen.file && (wait === 'file' ? <div role="status" aria-label="Loading changes" className="rule-t grid gap-2 p-3"><Bone w="w-4/5" /><Bone /><Bone w="w-3/5" /></div>
            : <pre className="rule-t m-0 overflow-x-auto px-3 py-2 text-xs leading-5">{'- const models = await read();\n+ const saved = await store.read();\n+ if (saved) return saved;'}</pre>)}
        </div></>}
    </>}
  </div>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('play');
  const [screen, setScreen] = useState<Screen>(scenes.play.screen);
  const [wait, setWait] = useState<Wait>();
  const [speed, setSpeed] = useState<'700' | '3000'>('3000');
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (next: Scene) => {
    clearTimeout(timer.current);
    setScene(next); setScreen(scenes[next].screen); setWait('wait' in scenes[next] ? (scenes[next] as { wait: Wait }).wait : undefined);
  };
  const go = (next: Screen, pending?: Wait) => {
    clearTimeout(timer.current);
    setScreen(next); setWait(pending);
    if (pending) timer.current = window.setTimeout(() => setWait(undefined), Number(speed));
  };
  return <div className="flex min-h-screen flex-wrap items-start justify-center gap-8 bg-canvas p-8 text-ink">
    <div className="grid w-72 gap-4">
      <h1 className="m-0 text-base font-semibold">GitLab pane: loading</h1>
      <nav aria-label="States" className="grid">{(Object.keys(scenes) as Scene[]).map((key) =>
        <button key={key} type="button" aria-current={scene === key} onClick={() => show(key)}
          className="ui-press ui-row border-0 rounded-control bg-transparent text-start text-ui text-muted hover:bg-raised aria-[current=true]:bg-selected aria-[current=true]:text-ink">{scenes[key].label}</button>)}</nav>
      <div className="flex items-center gap-2 text-xs text-subtle">GitLab answers
        <Segments label="How fast GitLab answers" value={speed} onChange={(next) => setSpeed(next === '700' ? '700' : '3000')} options={[{ value: '700', label: 'Fast' }, { value: '3000', label: 'Slow' }]} /></div>
      <ul className="m-0 grid gap-2 ps-4 text-xs text-subtle">
        <li>The next screen shows on the press, with what is already known: number and title.</li>
        <li>Only what is still coming is a skeleton, in its own shape.</li>
        <li>Back stops a wait, so there is no Cancel button.</li>
        <li>Refresh and Back keep the last list and turn the refresh button.</li></ul>
    </div>
    <section aria-label="Side pane" className="w-96 max-w-full overflow-hidden rounded-overlay border border-solid border-line">
      <div className="rule-b flex items-center gap-2 p-2"><span className="ui-control flex h-7 items-center gap-2 rounded-control bg-selected px-2 text-ui"><GitlabIcon size={16} />GitLab</span></div>
      <div className="min-h-[36rem]"><Pane screen={screen} wait={wait} go={go} /></div>
    </section>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
