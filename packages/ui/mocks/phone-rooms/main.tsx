// The phone client as three rooms side by side: threads, the chat you start in, and the workspace. Swipe between them.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Segments } from '../../src';
import { Chat } from './chat';
import { Tap, UiContext } from './kit';
import type { Access, Phase, Room, SheetName, Ui, View } from './kit';
import { Sheets, tallSheets } from './sheets';
import { Threads } from './threads';
import { Workspace } from './workspace';
import './style.css';

const rooms: Room[] = ['threads', 'chat', 'workspace'];
type Stop = { room: Room; phase?: Phase; view?: View; sheet?: SheetName };
const stops: Record<string, Record<string, Stop>> = {
  Chat: { 'Needs approval': { room: 'chat', phase: 'approval' }, Question: { room: 'chat', phase: 'question' }, Plan: { room: 'chat', phase: 'plan' }, Working: { room: 'chat', phase: 'working' }, Finished: { room: 'chat', phase: 'done' }, 'New thread': { room: 'chat', phase: 'new' }, 'Mac asleep': { room: 'chat', phase: 'offline' } },
  Threads: { 'All threads': { room: 'threads' }, Search: { room: 'threads', sheet: 'search' }, 'Add project': { room: 'threads', sheet: 'folder' }, 'Trust question': { room: 'threads', sheet: 'trust' } },
  Workspace: { Changes: { room: 'workspace', view: 'changes' }, Files: { room: 'workspace', view: 'files' }, Terminal: { room: 'workspace', view: 'terminal' }, Subagents: { room: 'workspace', view: 'subagents' }, 'Extension view': { room: 'workspace', view: 'extension' }, Commit: { room: 'workspace', view: 'changes', sheet: 'commit' }, Branch: { room: 'workspace', view: 'changes', sheet: 'branch' } },
  Sheets: { Model: { room: 'chat', phase: 'done', sheet: 'model' }, Access: { room: 'chat', phase: 'done', sheet: 'access' }, Add: { room: 'chat', phase: 'done', sheet: 'add' }, 'Thread menu': { room: 'chat', phase: 'done', sheet: 'thread' }, Summary: { room: 'chat', phase: 'done', sheet: 'summary' }, Settings: { room: 'threads', sheet: 'settings' }, Extensions: { room: 'threads', sheet: 'extensions' } },
};

function Phone({ ui, strip }: { ui: Ui; strip: React.RefObject<HTMLDivElement | null> }) {
  const tall = ui.sheet && tallSheets.includes(ui.sheet);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { room, go } = ui;
  useLayoutEffect(() => { const box = strip.current!; box.style.scrollBehavior = 'auto'; box.scrollLeft = box.clientWidth; box.style.scrollBehavior = ''; }, [strip]);
  const onScroll = () => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => { const box = strip.current!; const next = rooms[Math.round(box.scrollLeft / box.clientWidth)]!; if (next !== room) go(next); }, 120);
  };
  return <div className="phone relative h-dvh w-full overflow-hidden bg-black text-ui sm:h-[52.75rem] sm:w-[24.375rem] sm:rounded-[3.25rem] sm:outline-8 sm:outline-raised">
    <div className={`stage-back h-full overflow-hidden bg-canvas ${tall ? 'scale-[0.94] rounded-[2.5rem] opacity-60' : ''}`} inert={Boolean(ui.sheet)}>
      <div ref={strip} onScroll={onScroll} className="rooms flex h-full overflow-x-auto overflow-y-hidden">
        {([['threads', Threads], ['chat', Chat], ['workspace', Workspace]] as const).map(([id, Shown]) => <section key={id} aria-label={{ threads: 'Threads', chat: 'Chat', workspace: 'Workspace' }[id]} inert={room !== id} className="room relative h-full w-full shrink-0 overflow-hidden"><Shown /></section>)}
      </div>
    </div>
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-50 hidden h-13 items-center justify-between px-9 pt-2 text-xs font-semibold sm:flex"><span>9:41</span><span className="h-3 w-6 rounded-sm border border-solid border-ink p-px"><span className="block h-full w-4/5 rounded-[2px] bg-ink" /></span></div>
    <Sheets />
    <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-1/2 z-50 hidden h-1 w-32 -translate-x-1/2 rounded-md bg-ink sm:block" />
  </div>;
}

function Mock() {
  const [room, setRoom] = useState<Room>('chat');
  const [sheet, setSheet] = useState<SheetName>();
  const [phase, setPhase] = useState<Phase>('approval');
  const [view, show] = useState<View>('changes');
  const [access, setAccess] = useState<Access>('ask');
  const [model, setModel] = useState('Opus');
  const [plan, setPlan] = useState(false);
  const [project, setProject] = useState('web-app');
  const [sent, setSent] = useState<string[]>([]);
  const [held, hold] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  // A reply finishes by itself, unless the list of screens asked to look at one being written.
  useEffect(() => { if (phase !== 'working' || held) return; const timer = setTimeout(() => setPhase('done'), 6000); return () => clearTimeout(timer); }, [phase, held]);
  const go = useCallback((next: Room) => { setRoom(next); const box = strip.current!; box.scrollTo({ left: rooms.indexOf(next) * box.clientWidth }); }, []);
  const open = useCallback((next?: SheetName) => {
    const box = document.getElementById('sheet');
    if (next || !box || matchMedia('(prefers-reduced-motion: reduce)').matches) return setSheet(next);
    void box.animate([{}, { translate: '0 100%' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.then(() => setSheet((now) => document.getElementById('sheet') === box ? undefined : now));
  }, []);
  const ui = useMemo<Ui>(() => ({ room, go, sheet, open, phase, view, show, access, setAccess, model, setModel, plan, setPlan, project, setProject, sent,
    setPhase: (next) => { hold(false); setPhase(next); }, send: (text) => { hold(false); setSent((all) => phase === 'new' ? [text] : [...all, text]); setPhase('working'); } }), [room, go, sheet, open, phase, view, access, model, plan, project, sent]);
  const visit = (stop: Stop) => { setSent([]); if (stop.phase) { hold(true); setPhase(stop.phase); } if (stop.view) show(stop.view); setSheet(stop.sheet); go(stop.room); };
  const here = (stop: Stop) => stop.room === room && stop.sheet === sheet && (!stop.phase || stop.phase === phase) && (!stop.view || stop.view === view);
  return <UiContext value={ui}>
    <main className="min-h-dvh items-start justify-center gap-16 sm:flex sm:p-8">
      <nav aria-label="Screens" className="hidden w-64 shrink-0 gap-6 pt-4 sm:grid">
        <div className="grid justify-items-start gap-3"><h1 className="text-title font-semibold">Yokai on your phone</h1><p className="text-ui text-muted">Three rooms side by side. Swipe or use the corner buttons.</p>
          <Segments<'dark' | 'light'> label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={setTheme} /></div>
        {Object.entries(stops).map(([label, group]) => <section key={label} className="grid gap-1"><h2 className="ui-group-label px-2">{label}</h2><div className="flex flex-wrap gap-1">{Object.entries(group).map(([name, stop]) =>
          <Tap key={name} aria-pressed={here(stop)} onClick={() => visit(stop)} className="h-7 rounded-control border-0 bg-transparent px-2 text-xs text-muted hover:text-ink aria-pressed:bg-selected aria-pressed:text-ink">{name}</Tap>)}</div></section>)}
      </nav>
      <Phone ui={ui} strip={strip} />
    </main>
  </UiContext>;
}
createRoot(document.getElementById('root')!).render(<Mock />);
