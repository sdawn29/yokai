import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BranchIcon, Button, CornerDownLeftIcon, DiffIcon, EllipsisIcon, FileTypeIcon, HandIcon, IconButton, Notice, PanelLeftCloseIcon, PanelRightCloseIcon, PanelRightOpenIcon, PlusIcon, SearchIcon, SettingsIcon, Spinner, StatusLabel, StopIcon, SummaryIcon, TriangleAlertIcon } from '../../src';
import { Cap, Card, Claude, Counts, Enter, Live, Mark, Progress, Work } from '../chat-redesign/parts';
import { PaneDiff } from './data';
import type { State, Turn } from './data';

export type Go = (state: State) => void;

/* ---------- Shared by every direction ---------- */

const Chip = ({ children }: { children: ReactNode }) => <button type="button" className="ui-chip ui-press hover:bg-raised">{children}</button>;

export function Dock({ state, go }: { state: State; go: Go }) {
  const [draft, setDraft] = useState('');
  const running = state === 'working';
  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
    {state === 'approval' ? <Card dock label="Approval required" icon={<TriangleAlertIcon className="shrink-0 text-caution" />} title={<span className="text-ui">Run this command?</span>} meta="yokai/apps/desktop"
      actions={<IconButton label="Stop response" danger onClick={() => go('stopped')}><StopIcon /></IconButton>}
      footer={<><Button onClick={() => go('stopped')}>Deny<Cap>Esc</Cap></Button><Button variant="primary" onClick={() => go('finished')}>Allow once<Enter /></Button></>}>
      <pre className="rule-t m-0 px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere"><span className="text-subtle">$ </span>pnpm --filter @yokai/desktop test</pre></Card>
      : <form className="min-w-0 overflow-hidden rounded-surface border border-solid border-line bg-sidebar" onSubmit={(event) => { event.preventDefault(); setDraft(''); go('working'); }}>
        {running && <Progress agents={false} />}
        <div className="flex items-end gap-2 p-2">
          <button type="button" aria-label="Add" className="ui-press grid size-main shrink-0 place-items-center rounded-control text-muted hover:bg-raised hover:text-ink"><PlusIcon /></button>
          <textarea aria-label="Message" rows={1} value={draft} placeholder={running ? 'Guide the current response' : 'Message Claude Code'} onChange={(event) => setDraft(event.target.value)}
            className="field-sizing-content max-h-40 min-h-8 min-w-0 flex-1 resize-none border-0 bg-transparent py-1.5 text-ui outline-none placeholder:text-subtle focus-visible:bg-transparent!" />
          {running ? <Button variant="danger" aria-label="Stop response" className="size-main! shrink-0 p-0!" onClick={() => go('stopped')}><StopIcon /></Button>
            : <Button type="submit" aria-label="Send message" variant={draft ? 'primary' : 'action'} disabled={!draft} className="size-main! shrink-0 p-0!"><CornerDownLeftIcon /></Button>}
        </div></form>}
    <div className="flex min-w-0 flex-wrap items-center gap-2"><Chip><BranchIcon />main</Chip><span className="flex-1" /><Chip><HandIcon />Ask</Chip><Chip><Claude />Opus 5.6</Chip></div>
  </div>;
}

export const Answer = ({ turn }: { turn: Turn }) => <>
  {turn.answer && <div className="prose">{turn.answer}</div>}
  {turn.extra}</>;
export const Ending = ({ turn, go }: { turn: Turn; go: Go }) => <>
  {turn.state === 'stopped' && <p className="flex items-center gap-2 text-xs text-muted"><StopIcon size={12} />You stopped this response</p>}
  {turn.state === 'failed' && <Notice title="The turn failed" actions={<Button variant="secondary" onClick={() => go('working')}>Retry</Button>}>Claude Code closed before it finished. The edits it made are kept.</Notice>}</>;
/** A turn that only thought already says for how long. */
export const timeOf = ({ summary, time }: Turn) => summary.startsWith('Thought') ? undefined : time;
export const WorkLine = ({ turn }: { turn: Turn }) => <Work summary={turn.summary} time={timeOf(turn)} add={turn.add} del={turn.del} failed={turn.failed} steps={turn.steps}
  {...(turn.live && { live: <Live label={turn.live.label} target={turn.live.target} />, from: turn.live.from })} />;
export const busy = ({ state }: Turn) => state === 'working' || state === 'approval';
export const By = () => <p className="flex items-center gap-2 text-xs text-subtle"><Claude /><span className="font-semibold text-ink">Claude Code</span>Opus 5.6</p>;

/** Opens at the end, as a thread does. */
export function Scroll({ children, start = false }: { children: ReactNode; start?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = start ? 0 : box.current.scrollHeight; }, [start]);
  return <div ref={box} tabIndex={0} role="log" aria-label="Agent conversation" className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">{children}</div>;
}
export const column = 'mx-auto w-full max-w-208 px-4 @3xl/work:px-8';
export const Bottom = ({ children, className = column }: { children: ReactNode; className?: string }) => <div className={`shrink-0 pb-3 ${className}`}>{children}</div>;

/* ---------- The window ---------- */

export type Width = 'wide' | 'pane' | 'narrow';
export function Window({ state, width, children, onPane }: { state: State; width: Width; children: ReactNode; onPane(): void }) {
  return <div className={`@container/win mx-auto w-full ${width === 'narrow' ? 'max-w-md' : ''}`}><div className="flex h-[820px] overflow-hidden rounded-overlay border border-solid border-edge bg-canvas">
    <aside aria-label="Sidebar" className="hidden w-58 shrink-0 flex-col border-e border-solid border-line bg-sidebar text-ui @4xl/win:flex">
      <div className="flex h-toolbar items-center justify-end px-2"><IconButton label="Hide sidebar"><PanelLeftCloseIcon /></IconButton></div>
      <div className="grid gap-0.5 px-2"><span className="flex h-7.5 items-center gap-2 px-2"><SearchIcon />Search</span><span className="px-2 pt-3 pb-1 text-caption font-semibold text-subtle">yokai</span>
        <span className="flex h-7.5 items-center gap-2 rounded-control bg-selected px-2"><span className="grid w-4 place-items-center">{state === 'approval' ? <TriangleAlertIcon className="text-caution" /> : state === 'working' ? <Spinner /> : null}</span><span className="truncate">Fix the flaky test</span></span>
        <span className="flex h-7.5 items-center px-2 ps-8 text-muted">Tidy the release notes</span></div>
      <div className="rule-t mt-auto flex h-toolbar items-center gap-2 px-3 font-semibold"><Mark />yokai<SettingsIcon className="ms-auto text-muted" /></div>
    </aside>
    <div className="@container/work flex min-w-0 flex-1 flex-col">
      <header className="rule-b flex h-toolbar shrink-0 items-center gap-2 ps-4 pe-2 text-ui"><span className="text-subtle">yokai</span><span className="text-subtle">/</span><h2 className="min-w-0 truncate font-semibold">Fix the flaky test</h2>
        <span className="ms-auto flex shrink-0 items-center gap-1">{state === 'working' && <StatusLabel indicator="running" tint>Working</StatusLabel>}{state === 'approval' && <StatusLabel indicator="attention" tint>Needs you</StatusLabel>}
          <IconButton label="Thread actions" side="bottom"><EllipsisIcon /></IconButton><IconButton label="Summary" side="bottom"><SummaryIcon /></IconButton>
          {width !== 'pane' && <IconButton label="Show right sidebar" side="bottom" onClick={onPane}><PanelRightOpenIcon /></IconButton>}</span></header>
      {children}
    </div>
    {width === 'pane' && <aside aria-label="Changes" className="hidden w-88 shrink-0 flex-col border-s border-solid border-line text-xs @4xl/win:flex">
      <div className="rule-b flex h-toolbar shrink-0 items-center gap-2 ps-3 pe-2 text-ui"><DiffIcon />Changes<span className="ms-auto"><IconButton label="Hide right sidebar" side="bottom" onClick={onPane}><PanelRightCloseIcon /></IconButton></span></div>
      <div className="flex h-9 items-center gap-2 px-3"><FileTypeIcon path="sample.test.ts" />sample.test.ts<span className="ms-auto"><Counts add={14} del={6} /></span></div><PaneDiff /></aside>}
  </div></div>;
}

