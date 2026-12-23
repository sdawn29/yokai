// The GitLab pane rebuilt from view blocks, over a cache that shows what is known and updates behind it.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GitlabIcon, Modal, Segments, StatusLabel, SwitchRow } from '../../src';
import { ago, Blocks } from './blocks';
import { createScreen, defaultModel, listScreen, requestScreen, reviewDialog, reviewer } from './screens';
import type { Input, Known, Place, Tab } from './screens';
import './style.css';

const start: Input = { whose: 'review', note: '', sent: [], approval: 'none', review: 'none', asking: false, tree: false, branch: 'request', moved: false, title: 'Report token counts for local models', target: 'main', draft: '', agent: 'claude', model: defaultModel('claude'), ran: reviewer('claude', defaultModel('claude')), comments: {} };
/** Sped up for the mock. In the app this is 30 seconds. */
const staleAfter = 10_000;
/** How many programs each load starts, counted in the extension's code. `today` repeats the four sign-in and project checks and the request every time, counted here with the tab. */
const cost = { list: { today: 8, first: 8, again: 2 }, head: { today: 0, first: 2, again: 2 }, overview: { today: 8, first: 2, again: 2 }, changes: { today: 8, first: 1, again: 1 }, comments: { today: 1, first: 1, again: 1 } };
type Part = keyof typeof cost;
const part = (key: string) => (key === 'list' ? 'list' : key.split(' ')[1]) as Part;
/** A diff belongs to one commit, so it never goes stale. */
const stale = (key: string, entry: Known, now: number) => part(key) !== 'changes' && now - (entry.at ?? 0) > staleAfter;

type Scene = { label: string; place: Place; input?: Partial<Input>; list?: Known; head?: Known; body?: Known; comments?: Known };
const scenes: Record<string, Scene> = {
  list: { label: 'Requests', place: { at: 'list' } },
  none: { label: 'Requests, branch without one', place: { at: 'list' }, input: { branch: 'none' } },
  overview: { label: 'Overview', place: { at: 'request', iid: 17, tab: 'overview' } },
  changes: { label: 'Changes, a file open', place: { at: 'request', iid: 17, tab: 'changes', file: 'cache.ts' } },
  comments: { label: 'Overview, at the comments', place: { at: 'request', iid: 17, tab: 'overview' } },
  waiting: { label: 'Overview, comments on their way', place: { at: 'request', iid: 17, tab: 'overview' }, comments: { at: undefined, busy: true } },
  tree: { label: 'Changes, with the file tree', place: { at: 'request', iid: 17, tab: 'changes', file: 'cache.ts' }, input: { tree: true } },
  ask: { label: 'Changes, asking for a review', place: { at: 'request', iid: 17, tab: 'changes' }, input: { asking: true } },
  running: { label: 'Changes, review running', place: { at: 'request', iid: 17, tab: 'changes' }, input: { review: 'running' } },
  findings: { label: 'Changes, with findings', place: { at: 'request', iid: 17, tab: 'changes' }, input: { review: 'done' } },
  create: { label: 'New merge request', place: { at: 'create' }, input: { branch: 'none' } },
  updating: { label: 'Updating behind what is shown', place: { at: 'list' }, list: { busy: true } },
  failed: { label: 'Update failed, old data kept', place: { at: 'list' }, list: { failed: true } },
  moved: { label: 'New commits while reading', place: { at: 'request', iid: 17, tab: 'changes', file: 'cache.ts' }, input: { moved: true } },
};

function Mock() {
  const [now, setNow] = useState(() => Date.now());
  const [mode, setMode] = useState<'cache' | 'today'>('cache');
  const [speed, setSpeed] = useState<'700' | '2500'>('2500');
  const [width, setWidth] = useState<'288' | '384' | '640'>('384');
  const [names, setNames] = useState(false);
  const [scene, setScene] = useState('list');
  const [place, setPlace] = useState<Place>({ at: 'list' });
  const [input, setInput] = useState(start);
  const [entries, setEntries] = useState<Record<string, Known>>(() => ({ list: { at: Date.now() } }));
  const [row, setRow] = useState<string>();
  const [log, setLog] = useState<string[]>([]);
  const [spent, setSpent] = useState({ runs: 0, waited: 0 });
  const timers = useRef(new Set<number>());
  useEffect(() => { const tick = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(tick); }, []);
  const change = (next: Partial<Input>) => setInput((old) => ({ ...old, ...next }));
  const say = (line: string) => setLog((old) => [line, ...old].slice(0, 8));
  const later = (run: () => void) => { const id = window.setTimeout(() => { timers.current.delete(id); run(); }, Number(speed)); timers.current.add(id); };
  const stop = () => { timers.current.forEach(clearTimeout); timers.current.clear(); setRow(undefined);
    setEntries((old) => Object.fromEntries(Object.entries(old).map(([key, entry]) => [key, { at: entry.at }]))); };

  function load(key: string, why: string, blocking: boolean) {
    const again = entries[key]?.at !== undefined;
    const runs = cost[part(key)][mode === 'today' ? 'today' : again ? 'again' : 'first'];
    if (runs) say(`${key}: ${why}, ${runs} ${runs === 1 ? 'program' : 'programs'}`);
    setSpent((old) => ({ runs: old.runs + runs, waited: old.waited + (blocking ? Number(speed) : 0) }));
    // Today a press forgets the screen; the list is the one that stays.
    setEntries((old) => ({ ...old, [key]: { at: mode === 'today' && key !== 'list' ? undefined : old[key]?.at, busy: true } }));
    later(() => setEntries((old) => ({ ...old, [key]: { at: Date.now() } })));
  }
  /** Shows what is known, updates what is old, and gets the likely next screens ready. */
  function visit(keys: string[], ahead: string[] = []) {
    const time = Date.now();
    let waits = true;
    for (const key of keys) {
      const entry = entries[key] ?? {};
      if (mode === 'today') load(key, 'loaded again', waits);
      else if (entry.busy) say(`${key}: already on its way, joined`);
      else if (!entry.at) load(key, 'first load', waits);
      else if (stale(key, entry, time)) load(key, 'shown, then updated behind', false);
      else say(`${key}: shown from the cache, 0 programs`);
      if (!entry.at || mode === 'today') waits = false;
    }
    if (mode === 'cache') for (const key of ahead) if (!entries[key]?.at && !entries[key]?.busy) load(key, 'got ready ahead', false);
  }
  const keysOf = (to: Place) => to.at !== 'request' ? to.at === 'list' ? ['list'] : [] : [`!${to.iid} head`, `!${to.iid} ${to.tab}`, ...(to.tab === 'overview' ? [`!${to.iid} comments`] : [])];
  const go = (to: Place) => {
    if (mode === 'today') stop();
    setPlace(to);
    if (to.at === 'request' && place.at === 'request' && mode === 'today') return visit(keysOf(to).slice(1));
    visit(keysOf(to), to.at === 'request' ? [`!${to.iid} changes`] : []);
  };

  function show(name: string) {
    stop();
    const { place: to, input: with_, list, head, body, comments } = scenes[name]!;
    const at = Date.now() - (list ? 240_000 : 0);
    setScene(name); setPlace(to); setInput({ ...start, ...with_ });
    const at17 = Object.fromEntries(['head', 'overview', 'changes', 'comments'].map((item) => [`!17 ${item}`, { at, ...(item === 'head' ? head : item === 'comments' ? comments : body) }]));
    if (name === 'comments' || name === 'waiting') setTimeout(toComments);
    setEntries({ list: { at, ...list }, ...(to.at === 'request' && at17) });
  }

  const toComments = () => document.getElementById('comments')?.scrollIntoView({ block: 'start' });

  function act(id: string, target?: string) {
    if (id === 'open') { change({ sent: [], approval: 'none', review: 'none', note: '', moved: false }); return go({ at: 'request', iid: Number(target), tab: 'overview' }); }
    if (id === 'back') return go({ at: 'list' });
    if (id === 'create') return go({ at: 'create' });
    if (id === 'submit') { change({ branch: 'request' }); return go({ at: 'request', iid: 19, tab: 'overview' }); }
    if (id === 'refresh') return keysOf(place).forEach((key) => { if (!entries[key]?.busy) load(key, 'refreshed', false); });
    if (id === 'show') { change({ moved: false }); return say('!17 changes: the new commit has its own entry, 0 programs'); }
    if (id === 'file' && place.at === 'request') {
      const next = { ...place, file: place.file === target ? undefined : target };
      if (mode === 'cache' || !next.file) { say(`${target}: shown from the cache, 0 programs`); return setPlace(next); }
      say(`${target}: loaded again, 8 programs`);
      setSpent((old) => ({ runs: old.runs + 8, waited: old.waited + Number(speed) }));
      setRow(target);
      return later(() => { setRow(undefined); setPlace(next); });
    }
    if (id === 'approve' || id === 'unapprove') {
      if (input.approval === 'sending') return;
      change({ approval: 'sending' });
      say('Approval sent, then only the request is read again');
      return later(() => change({ approval: id === 'approve' ? 'given' : 'none' }));
    }
    if (id === 'post' && input.note.trim()) {
      const note = { author: 'you', time: 'just now', text: input.note, sending: true };
      change({ note: '', sent: [...input.sent, note] });
      say('Comment shown at once, sent, then only comments are read again');
      return later(() => setInput((old) => ({ ...old, sent: old.sent.map((item) => ({ ...item, sending: false })) })));
    }
    if (id === 'review') { change({ review: 'running', asking: false, ran: reviewer(input.agent, input.model), before: input.review === 'done' ? input.ran : undefined, editing: undefined }); return later(() => setInput((old) => old.review === 'running' ? { ...old, review: 'done', comments: {} } : old)); }
    if (id === 'threads') return toComments();
    if (id === 'pipeline') return say('The pipeline opens in the browser');
    if (id === 'send') return say('The chosen findings are in the message box, not sent');
    if (id === 'edit') return change({ editing: target });
    if (id === 'done') return change({ editing: undefined });
    if (id === 'ask') return change({ asking: true });
    if (id === 'keep') return change({ asking: false });
    if (id === 'stop') change(input.before ? { review: 'done', ran: input.before } : { review: 'none' });
  }
  const set = (id: string, value: string) => id === 'tab' && place.at === 'request' ? go({ ...place, tab: value as Tab, file: undefined })
    : id.startsWith('comment ') ? change({ comments: { ...input.comments, [id.slice(8)]: value } }) : change({ [id]: value, ...(id === 'agent' && { model: defaultModel(value) }) });

  const press = { act, set, loadingRow: row, now };
  const known = (key: string) => entries[key] ?? {};
  const blocks = place.at === 'list' ? listScreen(input, known('list')) : place.at === 'create' ? createScreen(input)
    : requestScreen(place, input, { head: known(`!${place.iid} head`), body: known(`!${place.iid} ${place.tab}`), comments: place.tab === 'overview' ? known(`!${place.iid} comments`) : {} });
  const footer = blocks.filter((block) => block.type === 'footer');

  return <div className={`flex min-h-screen flex-wrap items-start justify-center gap-8 bg-canvas p-8 text-ink ${names ? 'show-blocks' : ''}`}>
    <div className="grid w-64 gap-4">
      <div className="grid gap-1"><h1 className="m-0 text-base font-semibold">GitLab pane</h1><p className="m-0 text-xs text-subtle">Everything in the pane can be pressed. Start from any screen.</p></div>
      <nav aria-label="Screens" className="grid">{Object.entries(scenes).map(([name, { label }]) =>
        <button key={name} type="button" aria-current={scene === name} onClick={() => show(name)}
          className="ui-press ui-row rounded-control border-0 bg-transparent text-start text-ui text-muted hover:bg-raised aria-[current=true]:bg-selected aria-[current=true]:text-ink">{label}</button>)}</nav>
      <SwitchRow label="Show block names" checked={names} onChange={setNames} />
      <div className="grid gap-2 px-3 text-xs text-subtle">Pane width
        <Segments label="Pane width" value={width} onChange={setWidth} options={[{ value: '288', label: 'Narrow' }, { value: '384', label: 'Medium' }, { value: '640', label: 'Wide' }]} /></div>
    </div>

    <section aria-label="Side pane" style={{ width: Number(width) }} className="max-w-full overflow-hidden rounded-overlay border border-solid border-line">
      <div className="rule-b flex items-center p-2"><span className="flex h-7 items-center gap-2 rounded-control bg-selected px-2 text-ui"><GitlabIcon size={16} />GitLab</span></div>
      <div className="flex h-[42rem] flex-col">
        <div className="rule-b"><Blocks blocks={blocks.slice(0, 1)} press={press} /></div>
        <div key={place.at === 'request' ? `${scene} ${place.iid} ${place.tab}` : place.at} className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]"><Blocks blocks={blocks.slice(1).filter((block) => block.type !== 'footer')} press={press} /></div>
        <Blocks blocks={footer} press={press} />
      </div>
    </section>

    <Modal open={input.asking} onOpenChange={(open) => change({ asking: open })} title={input.review === 'done' ? 'Review again' : 'Review these changes'}>
      <div className="mt-3 grid gap-3"><Blocks blocks={reviewDialog(input)} press={press} /></div></Modal>

    <aside aria-label="Behind the pane" className="grid w-72 gap-4">
      <div className="grid gap-2"><h2 className="ui-group-label m-0">Loading</h2>
        <Segments label="Loading" value={mode} onChange={(next) => { setMode(next); setLog([]); setSpent({ runs: 0, waited: 0 }); show('list'); }} options={[{ value: 'cache', label: 'With the cache' }, { value: 'today', label: 'Today' }]} />
        <Segments label="How fast GitLab answers" value={speed} onChange={setSpeed} options={[{ value: '700', label: 'Fast GitLab' }, { value: '2500', label: 'Slow GitLab' }]} /></div>
      <dl className="ui-inset m-0 grid text-ui">
        <div className="ui-row flex justify-between"><dt>Programs started</dt><dd className="m-0 font-mono">{spent.runs}</dd></div>
        <div className="ui-row rule-t flex justify-between"><dt>Time you waited</dt><dd className="m-0 font-mono">{(spent.waited / 1000).toFixed(1)} s</dd></div></dl>
      {mode === 'cache' && <div className="grid gap-2"><h2 className="ui-group-label m-0">Kept in memory</h2>
        <ul role="list" className="ui-inset">{Object.entries(entries).map(([key, entry]) => <li key={key} className="ui-row flex items-center justify-between gap-2 not-first:rule-t">
          <code className="text-xs">{key}</code>{entry.busy ? <StatusLabel indicator="running">Updating</StatusLabel> : entry.failed ? <StatusLabel indicator="attention">Old</StatusLabel>
            : <StatusLabel indicator={stale(key, entry, now) ? 'off' : 'on'}>{part(key) === 'changes' ? 'Kept for this commit' : ago(entry.at ?? now, now)}</StatusLabel>}</li>)}</ul></div>}
      <div className="grid gap-2"><h2 className="ui-group-label m-0">What just happened</h2>
        <ol role="list" className="m-0 grid list-none gap-1 p-0 text-xs text-muted">{log.length ? log.map((line, n) => <li key={`${log.length - n} ${line}`}>{line}</li>) : <li>Press something in the pane</li>}</ol></div>
      <p className="m-0 text-xs text-subtle">Sped up: data counts as old after 10 seconds here, 30 seconds in the app.</p>
    </aside>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
