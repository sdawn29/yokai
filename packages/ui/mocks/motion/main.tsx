// Motion: six moments that jump today, each beside its proposed motion. Pick by number.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { SegmentedControlIndicator } from '@ui-sdk/react/segmented-control';
import {
  Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger, ArrowDownIcon, ArrowUpIcon, Button, FolderIcon, FolderOpenIcon, IconButton,
  MessageIcon, PanelRightCloseIcon, PanelRightOpenIcon, QuestionIcon, SegmentedControl, SegmentedControlItem, Segments, Spinner, StopIcon, SummaryIcon,
} from '../../src';
import './style.css';

const speeds = [{ value: '1', label: 'Full speed' }, { value: '0.2', label: 'Slow' }] as const;
const motions = [{ value: 'full', label: 'Motion on' }, { value: 'reduced', label: 'Reduced' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
const still = () => document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
type Side = { proposed: boolean };

const Lines = () => <div className="grid gap-2 text-xs text-muted">
  <p>The discount is now checked before the order total is saved.</p>
  <p>I added a test for expired codes and one for a code used twice.</p>
</div>;

function Pane({ proposed, open, onToggle }: Side & { open: boolean; onToggle(): void }) {
  const body = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (!proposed || still()) return;
    const width = body.current!.parentElement!.clientWidth * 0.45;
    const effect = body.current!.animate([{ marginInlineEnd: `${open ? -width : width}px` }, { marginInlineEnd: '0px' }],
      { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    return () => effect.cancel();
  }, [open, proposed]);
  return <div className="relative flex h-40 overflow-hidden">
    <div className="min-w-0" style={{ width: open ? '55%' : '100%' }}><div ref={body} className="p-3">
      <div className="mb-2 flex justify-end"><IconButton label={open ? 'Collapse right sidebar' : 'Expand right sidebar'} onClick={onToggle}>
        {open ? <PanelRightCloseIcon size={16} /> : <PanelRightOpenIcon size={16} />}</IconButton></div>
      <Lines />
    </div></div>
    <aside className="demo-pane p-3 text-xs" hidden={!open}><p className="mb-2 font-semibold">Changes</p><p className="text-muted">checkout.ts</p><p className="text-muted">codes.test.ts</p></aside>
  </div>;
}

const projects = [{ name: 'Storefront', threads: ['Add discount codes', 'Fix the cart badge', 'Speed up search'] }, { name: 'Billing', threads: ['Retry failed invoices', 'Export to CSV'] }];
function Projects({ open, onOpen }: Side & { open: string[]; onOpen(value: string[]): void }) {
  return <div className="h-52 overflow-hidden p-2"><Accordion multiple value={open} onValueChange={onOpen} className="border-t-0">
    {projects.map(({ name, threads }) => <AccordionItem key={name} value={name} className="border-b-0 pb-2">
      <AccordionHeader><AccordionTrigger className="section-link w-full text-left after:hidden!">
        {open.includes(name) ? <FolderOpenIcon size={16} /> : <FolderIcon size={16} />}<span className="min-w-0 flex-1 truncate">{name}</span></AccordionTrigger></AccordionHeader>
      <AccordionPanel className="pb-0"><ul className="grid gap-0.5">{threads.map((thread) => <li key={thread} className="section-link section-item ps-8">{thread}</li>)}</ul></AccordionPanel>
    </AccordionItem>)}
  </Accordion></div>;
}

const views = [{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }] as const;
type View = (typeof views)[number]['value'];
function Choice({ proposed, value, onChange }: Side & { value: View; onChange(value: View): void }) {
  if (!proposed) return <div className="grid h-24 place-items-center"><Segments label="Theme today" value={value} options={views} onChange={onChange} /></div>;
  return <div className="grid h-24 place-items-center">
    <SegmentedControl aria-label="Theme proposed" value={value} className="relative isolate flex w-fit gap-0.5 rounded-control bg-inset p-0.5" onValueChange={(next) => onChange(next as View)}>
      <SegmentedControlIndicator className="slide-choice -z-10 border-0! shadow-none!" />
      {views.map((view) => <SegmentedControlItem key={view.value} value={view.value}
        className="ui-control min-h-6 rounded-md border-0 bg-transparent px-3 text-xs text-muted hover:text-ink aria-checked:font-semibold aria-checked:text-ink">{view.label}</SegmentedControlItem>)}
    </SegmentedControl>
  </div>;
}

function Floating({ proposed, open }: Side & { open: boolean }) {
  const card = <><p className="mb-1 font-semibold">Summary</p><p className="text-muted">2 files changed</p><p className="text-muted">Step 3 of 4</p></>;
  const jump = <Button variant="secondary" className="gap-2 text-xs shadow-overlay"><ArrowDownIcon size={16} />Jump to latest</Button>;
  return <div className="relative h-40 overflow-hidden p-3"><div className="max-w-[45%]"><Lines /></div>
    {(open || proposed) && <div className="demo-card" hidden={!open}>{card}</div>}
    {(open || proposed) && <div className="demo-jump" hidden={!open}>{jump}</div>}
  </div>;
}

const states = [
  { word: 'Working', color: 'text-info', mark: <Spinner /> }, { word: 'Needs you', color: 'text-caution', mark: <QuestionIcon size={16} /> },
  { word: 'New reply', color: 'text-positive', mark: <MessageIcon size={16} /> },
];
function Status({ proposed, at }: Side & { at: number }) {
  const { word, color, mark } = states[at % states.length]!;
  return <div className="grid h-24 content-center gap-0.5 p-2">
    <div className="section-link"><span key={at} role="img" aria-label={word} className={`grid size-4 place-items-center ${color} ${proposed && at > 0 ? 'ui-feedback' : ''}`}>{mark}</span>Add discount codes</div>
    <div className="section-link section-item"><span className="size-4" />Fix the cart badge</div>
  </div>;
}

function Send({ proposed, running, onToggle }: Side & { running: boolean; onToggle(): void }) {
  const touched = useRef(false);
  const icon = running ? <StopIcon size={16} /> : <ArrowUpIcon size={16} />;
  const mark = <span key={String(running)} className={`grid place-items-center ${proposed && touched.current ? 'ui-feedback' : ''}`}>{icon}</span>;
  const press = () => { touched.current = true; onToggle(); };
  useEffect(() => { touched.current = true; }, []);
  return <div className="grid h-24 content-center p-3"><div className="flex items-center gap-2 rounded-surface bg-raised p-2 ps-4 text-chat">
    <span className="min-w-0 flex-1 truncate text-muted">{running ? 'Add to this while it works' : 'Check expired codes too'}</span>
    {running ? <IconButton danger label="Stop response" onClick={press}>{mark}</IconButton>
      : <Button variant="primary" aria-label="Send message" className="size-control shrink-0 p-0!" onClick={press}>{mark}</Button>}
  </div></div>;
}

function Moment({ number, title, change, recipe, action, children }: {
  number: number; title: string; change: string; recipe: string; action: ReactNode; children(side: Side): ReactNode;
}) {
  return <section aria-label={title} className="rule-t grid gap-3 py-4">
    <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-72"><h2 className="text-ui font-semibold"><span className="text-subtle tabular-nums">{number}</span> {title}</h2>
        <p className="text-ui text-muted">{change}</p><p className="text-xs text-subtle">{recipe}</p></div>
      {action}
    </div>
    <div className="grid gap-4 @2xl:grid-cols-2">{[false, true].map((proposed) => <div key={String(proposed)} className="min-w-0">
      <p className="pb-1 text-xs text-muted">{proposed ? 'Proposed' : 'Today'}</p>
      <div {...(proposed ? { 'data-new': '' } : { 'data-old': '' })} className="overflow-hidden rounded-field bg-sidebar">{children({ proposed })}</div>
    </div>)}</div>
  </section>;
}

const rejected = [
  ['Search and other shortcuts', 'Opened from the keyboard all day, so they stay instant.'],
  ['Switching threads, tabs and pages', 'Too frequent. Motion would only add waiting.'],
  ['Opening files in Changes', 'The list scrolls to the file as it opens, so a moving height would miss it.'],
  ['Line counts, usage and diffs', 'Numbers and code being read should hold still.'],
];

function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [speed, setSpeed] = useState<'1' | '0.2'>('1');
  const [motion, setMotion] = useState<'full' | 'reduced'>('full');
  const [pane, setPane] = useState(true);
  const [open, setOpen] = useState(['Storefront', 'Billing']);
  const [view, setView] = useState<View>('system');
  const [floating, setFloating] = useState(true);
  const [at, setAt] = useState(0);
  const [running, setRunning] = useState(false);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { document.documentElement.dataset.motion = motion; }, [motion]);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      for (const effect of document.getAnimations()) if (effect.effect?.getTiming().iterations !== Infinity) effect.playbackRate = Number(speed);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [speed]);
  const play = (label: string, run: () => void) => <Button variant="secondary" onClick={run}>{label}</Button>;
  const folded = open.includes('Storefront');
  return <main className="h-dvh overflow-y-auto bg-canvas text-ink">
    <header className="rule-b sticky top-0 z-20 flex flex-wrap items-center gap-2 bg-canvas px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Motion</h1>
      <Segments label="Speed" value={speed} options={speeds} onChange={setSpeed} />
      <Segments label="Motion" value={motion} options={motions} onChange={setMotion} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="@container mx-auto max-w-4xl px-4 pb-8 *:first:border-t-0">
      <Moment number={1} title="Right sidebar" change="It closes the way it opened, and the chat glides to its new width. From the keyboard it is instant, like the left sidebar."
        recipe="Slide 24 px and fade, 220 ms" action={play(pane ? 'Close' : 'Open', () => setPane(!pane))}>
        {(side) => <Pane {...side} open={pane} onToggle={() => setPane(!pane)} />}</Moment>
      <Moment number={2} title="Projects in the sidebar" change="A project folds, so the projects below it slide instead of jumping."
        recipe="Height 180 ms, fade 160 ms" action={play(folded ? 'Close Storefront' : 'Open Storefront', () => setOpen(folded ? open.filter((name) => name !== 'Storefront') : [...open, 'Storefront']))}>
        {(side) => <Projects {...side} open={open} onOpen={setOpen} />}</Moment>
      <Moment number={3} title="Segmented choices" change="The highlight slides to the choice, as it already does in the side pane’s tabs."
        recipe="Slide 160 ms, instant from the keyboard" action={play('Next choice', () => setView(views[(views.findIndex(({ value }) => value === view) + 1) % 3]!.value))}>
        {(side) => <Choice {...side} value={view} onChange={setView} />}</Moment>
      <Moment number={4} title="Summary and Jump to latest" change="They fade out instead of vanishing. Leaving is quicker than arriving."
        recipe="In 160 ms, out 120 ms" action={<IconButton label={floating ? 'Hide Summary' : 'Show Summary'} onClick={() => setFloating(!floating)}><SummaryIcon size={16} /></IconButton>}>
        {(side) => <Floating {...side} open={floating} />}</Moment>
      <Moment number={5} title="Thread status" change="A thread that starts to need you, or has a new reply, shows its mark with a small pop. Only on a change, never on launch."
        recipe="Scale from 85% and fade, 150 ms" action={play('Next status', () => setAt(at + 1))}>
        {(side) => <Status {...side} at={at} />}</Moment>
      <Moment number={6} title="Send and Stop" change="The icon changes in place, so the press is seen to land."
        recipe="Scale from 85% and fade, 150 ms" action={play(running ? 'Stop' : 'Send', () => setRunning(!running))}>
        {(side) => <Send {...side} running={running} onToggle={() => setRunning(!running)} />}</Moment>
      <section aria-label="Stays still" className="rule-t py-4"><h2 className="pb-2 text-ui font-semibold">Stays still</h2>
        <dl className="grid gap-x-6 gap-y-2 text-ui @2xl:grid-cols-[16rem_minmax(0,1fr)]">{rejected.map(([what, why]) => <div key={what} className="contents"><dt>{what}</dt><dd className="m-0 text-muted">{why}</dd></div>)}</dl>
      </section>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
