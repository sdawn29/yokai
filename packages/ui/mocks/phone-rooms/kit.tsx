import { createContext, use, useEffect, useId, useRef } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, HandIcon, IconButton, LightningIcon, PencilIcon, ShieldWarningIcon, XIcon } from '../../src';

export type Room = 'threads' | 'chat' | 'workspace';
export type Phase = 'approval' | 'question' | 'plan' | 'working' | 'done' | 'offline' | 'new';
export type View = 'changes' | 'files' | 'terminal' | 'subagents' | 'extension';
export type Access = 'ask' | 'edits' | 'auto' | 'full';
export type SheetName = 'model' | 'access' | 'add' | 'thread' | 'summary' | 'commit' | 'branch' | 'project' | 'folder' | 'trust' | 'search'
  | 'settings' | 'extensions' | 'subagent' | 'delete' | 'more' | 'options' | 'mac' | 'fileMenu';

export interface Ui {
  room: Room; go(room: Room): void;
  sheet?: SheetName; open(sheet?: SheetName): void;
  phase: Phase; setPhase(phase: Phase): void;
  view: View; show(view: View): void;
  access: Access; setAccess(access: Access): void;
  model: string; setModel(model: string): void;
  plan: boolean; setPlan(plan: boolean): void;
  project: string; setProject(project: string): void;
  sent: string[]; send(text: string): void;
}
export const UiContext = createContext<Ui | null>(null);
export const useUi = () => use(UiContext)!;

/** A bare button for shapes the shared ones do not cover. */
export const Tap = (props: ComponentProps<'button'>) => <button type="button" {...props} />;

export const levels = {
  ask: { icon: HandIcon, label: 'Ask', detail: 'Asks before edits and commands', tone: 'text-ink', fill: 'bg-ink/8' },
  edits: { icon: PencilIcon, label: 'Accept edits', detail: 'Edits inside the project without asking', tone: 'text-violet', fill: 'bg-violet-soft' },
  auto: { icon: LightningIcon, label: 'Auto', detail: 'The agent decides what needs asking', tone: 'text-caution', fill: 'bg-caution-soft' },
  full: { icon: ShieldWarningIcon, label: 'Full access', detail: 'Never asks. Ends when Yokai quits', tone: 'text-danger', fill: 'bg-danger-soft' },
} as const;

export type Mood = 'resting' | 'working' | 'needs' | 'done' | 'failed' | 'asleep';
const line = { fill: 'none', stroke: 'black', strokeWidth: 1.7, strokeLinecap: 'round' } as const;
const eyes: Record<Mood, ReactNode> = {
  resting: <g className="eyes blink"><ellipse cx="9" cy="11.5" rx="1.4" ry="2.8" /><ellipse cx="15" cy="11.5" rx="1.4" ry="2.8" /></g>,
  working: <g className="look"><ellipse cx="9" cy="11.5" rx="1.4" ry="2.8" /><ellipse cx="15" cy="11.5" rx="1.4" ry="2.8" /></g>,
  needs: <g className="eyes blink"><ellipse cx="8.6" cy="11.3" rx="2.1" ry="3.6" /><ellipse cx="15.4" cy="11.3" rx="2.1" ry="3.6" /></g>,
  done: <path {...line} d="M7 12.6q2-3 4 0M13 12.6q2-3 4 0" />,
  failed: <path {...line} d="M7.6 10l3 3M10.600 10l-3 3M13.400 10l3 3M16.400 10l-3 3" />,
  asleep: <path {...line} d="M7.300 12.200h3.200M13.500 12.200h3.200" />,
};

/** The Yokai spirit. Its eyes say what is going on; words always say it too. */
export function Face({ mood = 'resting', size = 24, follow }: { mood?: Mood; size?: number; follow?: boolean }) {
  const mask = useId();
  const mark = useRef<SVGSVGElement>(null);
  const gaze = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!follow || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const look = ({ clientX, clientY }: PointerEvent) => {
      const box = mark.current?.getBoundingClientRect();
      if (!box) return;
      const x = clientX - box.left - box.width / 2, y = clientY - box.top - box.height / 2;
      const length = Math.hypot(x, y) || 1, pull = Math.min(1, length / 160) / length;
      gaze.current!.style.transform = `translate(${x * pull * 2.4}px, ${y * pull * 2}px)`;
    };
    addEventListener('pointermove', look);
    return () => removeEventListener('pointermove', look);
  }, [follow]);
  return <svg ref={mark} aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="shrink-0 text-ink">
    <mask id={mask}><rect width="24" height="24" fill="white" /><g ref={gaze} fill="black" style={{ transition: 'transform 120ms ease-out' }}>{eyes[mood]}</g></mask>
    <path mask={`url(#${mask})`} fill="currentColor" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2Z" />
  </svg>;
}

export function Group({ label, note, action, children }: { label?: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
    {label && <div className="flex items-end justify-between px-4"><h3 className="ui-group-label">{label}</h3>{action}</div>}
    <ul className="group-fill ui-dividers overflow-hidden rounded-surface">{children}</ul>
    {note && <p className="px-4 text-caption text-subtle">{note}</p>}
  </section>;
}

/** The whole row is the target. Its icon and its end line up with the first line of text. */
export function Row({ icon, label, detail, end, chosen, tone = '', onClick }: {
  icon?: ReactNode; label: string; detail?: ReactNode; end?: ReactNode; chosen?: boolean; tone?: string; onClick?: () => void;
}) {
  const body = <>
    {icon && <span className={`grid h-6 w-5 shrink-0 place-items-center ${tone || 'text-muted'}`}>{icon}</span>}
    <span className="grid min-w-0 flex-1"><span className={`truncate ${tone}`}>{label}</span>{detail && <span className="text-xs text-subtle">{detail}</span>}</span>
    {chosen ? <span className="grid h-6 place-items-center"><CheckIcon size={20} /></span> : end !== undefined ? <span className="flex h-6 shrink-0 items-center gap-1 text-ui text-subtle">{end}</span> : null}
  </>;
  const box = 'flex min-h-12 w-full min-w-0 items-start gap-3 px-4 py-3 text-start text-ui text-ink';
  return <li>{onClick ? <Tap onClick={onClick} aria-pressed={chosen} className={`${box} rounded-none border-0 bg-transparent active:bg-ink/8`}>{body}</Tap> : <div className={box}>{body}</div>}</li>;
}
export const more = <ChevronRightIcon size={16} />;

/** A round-cornered button that floats over a page. */
export const Float = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`glass flex items-center rounded-surface ${className}`}>{children}</div>;

/** Comes up over the page; pull it down, tap outside or press Escape to put it away. */
export function Sheet({ title, tall, back, action, foot, children }: { title: string; tall?: boolean; back?: () => void; action?: ReactNode; foot?: ReactNode; children: ReactNode }) {
  const { open } = useUi();
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<number>(undefined);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') open(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [open]);
  const pull = (y: number) => Math.max(0, y - (from.current ?? y));
  return <div className="absolute inset-0 z-40">
    <button aria-label="Close" tabIndex={-1} onClick={() => open()} className="dim absolute inset-0 border-0 bg-black/50" />
    <div ref={box} id="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
      className={`rise absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-[1.75rem] bg-panel outline-none ${tall ? 'top-14' : 'max-h-[88%]'}`}>
      <header className="shrink-0 touch-none px-2 pt-2"
        onPointerDown={(event) => { if (!(event.target as Element).closest('button')) { from.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId); } }}
        onPointerMove={(event) => { if (from.current !== undefined) box.current!.style.translate = `0 ${pull(event.clientY)}px`; }}
        onPointerUp={(event) => {
          if (from.current === undefined) return;
          const far = pull(event.clientY) > 90;
          from.current = undefined;
          if (far) open(); else box.current!.style.translate = '';
        }}
        onPointerCancel={() => { from.current = undefined; box.current!.style.translate = ''; }}>
        <span aria-hidden="true" className="mx-auto block h-1 w-9 rounded-md bg-edge" />
        <div className="grid min-h-12 grid-cols-[minmax(2.75rem,1fr)_auto_minmax(2.75rem,1fr)] items-center">
          <span>{back && <IconButton label="Back" onClick={back}><ChevronLeftIcon size={20} /></IconButton>}</span>
          <h2 className="truncate text-heading font-semibold">{title}</h2>
          <span className="flex justify-end">{action ?? <IconButton label="Close" onClick={() => open()}><XIcon size={20} /></IconButton>}</span>
        </div>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-6 overflow-y-auto overscroll-contain px-4 pb-8 pt-2">{children}</div>
      {foot && <footer className="grid shrink-0 gap-2 px-4 pb-8 pt-2">{foot}</footer>}
    </div>
  </div>;
}
