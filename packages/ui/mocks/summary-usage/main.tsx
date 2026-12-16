import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
// Imported file by file: the package index would bring the whole file icon set with it.
import { Progress, ProgressIndicator, ProgressTrack } from '@ui-sdk/react/progress';
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { Button } from '../../src/button/button';
import {
  BranchIcon, ChevronRightIcon, CornerDownLeftIcon, FileTextIcon, FolderIcon, LaptopIcon, PaperclipIcon, SummaryIcon, XIcon,
} from './icons';
import { Switch } from '../../src/switch/switch';
import { Tooltip } from '../../src/tooltip/tooltip';
import './style.css';

const placements = { foot: 'Card footer', row: 'Environment row', section: 'Own section', today: 'Today' } as const;
type Placement = keyof typeof placements;

const readings = {
  normal: { label: '34%', used: '68K', percent: 34, cost: '$0.42' },
  high: { label: '87%', used: '174K', percent: 87, cost: '$2.18' },
  full: { label: '97%', used: '194K', percent: 97, cost: '$3.05' },
  nocost: { label: 'No cost', used: '68K', percent: 34, cost: undefined },
  none: { label: 'Not reported', used: '', percent: 0, cost: undefined },
} as const;
type ReadingName = keyof typeof readings;
type Reading = (typeof readings)[ReadingName];

const tone = (percent: number) => percent >= 95 ? 'text-danger' : percent >= 80 ? 'text-caution' : 'text-subtle';
const fill = (percent: number) => percent >= 95 ? 'bg-danger' : percent >= 80 ? 'bg-caution' : 'bg-muted';
const detail = ({ used, cost }: Reading) => `${used} of 200K tokens in context${cost ? ` · ${cost} this agent session, by Claude Code’s count` : ''}`;

function Ring({ percent }: { percent: number }) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3 -rotate-90" fill="none" stroke="currentColor" strokeWidth="2.5">
    <circle cx="8" cy="8" r="6" className="opacity-25" />
    <circle cx="8" cy="8" r="6" pathLength="100" strokeDasharray={`${percent} 100`} />
  </svg>;
}

function Bar({ percent, className = '' }: { percent: number; className?: string }) {
  return <Progress aria-label="Context window used" value={percent} className={`block min-w-0 ${className}`}>
    <ProgressTrack className="block h-[3px] overflow-hidden rounded-sm bg-edge">
      <ProgressIndicator className={`block h-full rounded-sm ${fill(percent)}`} style={{ width: `${percent}%` }} />
    </ProgressTrack>
  </Progress>;
}

function Section({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return <section aria-label={label} className="summary-section">
    <h3 className="m-0 flex h-6 items-center gap-2 px-3.5 text-caption font-semibold text-subtle">
      <span>{label}</span>
      {aside && <span className="ms-auto font-medium tabular-nums">{aside}</span>}
    </h3>
    {children}
  </section>;
}

const row = 'flex min-h-7 w-full min-w-0 items-center gap-2 px-2 py-1 text-ui';
const icon = 'grid size-3.5 shrink-0 place-items-center text-subtle';

/** A: pinned under the scrolling body, so it shows however long the lists get. */
function Foot({ reading }: { reading: Reading }) {
  const { percent, cost, used } = reading;
  return <div title={detail(reading)} className="grid shrink-0 gap-1.5 border-t border-edge px-3.5 py-2.5 text-xs text-subtle tabular-nums">
      <div className="flex items-baseline gap-2">
        <span>Context</span>
        <span className={`font-semibold ${percent >= 80 ? tone(percent) : 'text-ink'}`}>{percent}%</span>
        <span className="text-caption">{used} of 200K</span>
        {cost && <span className="ms-auto text-muted">{cost}</span>}
      </div>
      <Bar percent={percent} />
    </div>;
}

/** B: one more row in Environment, beside the agent it describes. */
function UsageRow({ reading }: { reading: Reading }) {
  const { percent, cost, used } = reading;
  return <li title={detail(reading)} className={`${row} tabular-nums`}>
      <span className={`${icon} ${tone(percent)}`}><Ring percent={percent} /></span>
      <span className={percent >= 80 ? tone(percent) : ''}>{percent}% context</span>
      <span className="text-xs text-subtle">{used} of 200K</span>
      {cost && <span className="ms-auto shrink-0 text-xs text-muted">{cost}</span>}
    </li>;
}

/** C: a section of its own, with the words the tooltip holds today written out. */
function UsageSection({ reading }: { reading: Reading }) {
  const { percent, cost, used } = reading;
  return <Section label="Usage" aside={<span className={tone(percent)}>{percent}%</span>}>
    <div className="grid gap-1 px-3.5 pt-0.5 tabular-nums">
      <Bar percent={percent} />
      <p className="m-0 flex justify-between text-xs text-muted"><span>Context</span><span>{used} of 200K tokens</span></p>
      {cost && <p className="m-0 flex justify-between text-xs text-muted"><span>Cost, this agent session</span><span>{cost}</span></p>}
    </div>
  </Section>;
}

function Card({ placement, reading, shown, onClose }: { placement: Placement; reading: Reading; shown: boolean; onClose(): void }) {
  return <section aria-label="Summary" className="summary-card">
    <header className="rule-b flex h-10 shrink-0 items-center gap-2 ps-3.5 pe-1.5">
      <h2 className="m-0 text-ui font-semibold">Summary</h2>
      <span className="min-w-0 truncate text-xs text-subtle">yokai</span>
      <Button aria-label="Close summary" className="ms-auto size-7 shrink-0 justify-center rounded-control! p-0 text-muted" onClick={onClose}><XIcon size={14} /></Button>
    </header>
    <div className="min-h-0 overflow-y-auto overscroll-contain pb-1">
      <Section label="Environment">
        <ul className="m-0 list-none px-1.5">
          <li className={row}><span className={icon}>✳</span><span className="font-medium">Claude Code</span><span className="min-w-0 truncate text-xs text-muted">Opus 5.5</span>
            <span className="ms-auto flex shrink-0 items-center gap-1.5 text-xs text-subtle"><LaptopIcon size={12} />Local</span></li>
          {shown && placement === 'row' && <UsageRow reading={reading} />}
          <li className={row}><span className={icon}><FolderIcon size={14} /></span><span className="min-w-0 flex-1 truncate">yokai</span>
            <span className="flex items-center gap-1.5 text-xs text-subtle"><BranchIcon size={12} /><code className="bg-transparent p-0 font-mono text-caption text-muted">main</code></span></li>
        </ul>
      </Section>
      <Section label="Progress" aside="2 of 4">
        <div aria-hidden="true" className="mx-3.5 mt-0.5 mb-1 grid grid-cols-4 gap-[3px]">
          {['bg-muted', 'bg-muted', 'bg-ink', 'bg-edge'].map((color, index) => <i key={index} className={`h-[3px] rounded-sm ${color}`} />)}
        </div>
        <p className={`${row} m-0 px-3.5`}><span className={icon}><span className="size-[7px] rounded-sm bg-ink" /></span>
          <span className="min-w-0 flex-1 truncate font-medium">Give each test its own folder</span><ChevronRightIcon size={12} className="shrink-0 text-subtle" /></p>
      </Section>
      <Section label="Changes · 3 files" aside={<span><span className="text-positive">+7</span> <span className="text-danger">−3</span></span>}>
        <ul className="m-0 list-none px-1.5">
          {['sample.test.ts', 'store.test.ts', 'temp-folder.ts'].map((name) => <li key={name} className={row}><span className={icon}><FileTextIcon size={14} /></span><span className="min-w-0 truncate">{name}</span></li>)}
        </ul>
      </Section>
      <Section label="Sources" aside="2 read">
        <ul className="m-0 list-none px-1.5">
          {['AGENTS.md', 'store.ts'].map((name) => <li key={name} className={row}><span className={icon}><FileTextIcon size={14} /></span><span className="min-w-0 truncate">{name}</span></li>)}
        </ul>
      </Section>
      {shown && placement === 'section' && <UsageSection reading={reading} />}
    </div>
    {shown && placement === 'foot' && <Foot reading={reading} />}
  </section>;
}

const notes: Record<Placement, string> = {
  foot: 'Recommended. Always in view while the card is open, and the lists scroll above it. Token counts move out of the tooltip.',
  row: 'Smallest change and sits beside the model it measures. It adds a row to Environment and has no bar.',
  section: 'Says everything in words, but it is last, so a long card can scroll it out of view.',
  today: 'How it is now: a pill under the composer, beside the mode and model.',
};

function Mock() {
  const [placement, setPlacement] = useState<Placement>('foot');
  const [name, setName] = useState<ReadingName>('normal');
  const [open, setOpen] = useState(true);
  const [warn, setWarn] = useState(true);
  const reading = readings[name];
  const shown = name !== 'none';
  const moved = placement !== 'today';
  const flagged = moved && warn && !open && reading.percent >= 80;
  return <main className="flex h-dvh flex-col bg-canvas text-ink">
    <header className="rule-b flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-xs text-muted">
      <SegmentedControl aria-label="Where context and cost go" value={placement} onValueChange={(next) => setPlacement(next as Placement)}>
        {Object.entries(placements).map(([value, label]) => <SegmentedControlItem key={value} value={value}>{label}</SegmentedControlItem>)}
      </SegmentedControl>
      <SegmentedControl aria-label="Reading" value={name} onValueChange={(next) => setName(next as ReadingName)}>
        {Object.entries(readings).map(([value, { label }]) => <SegmentedControlItem key={value} value={value}>{label}</SegmentedControlItem>)}
      </SegmentedControl>
      <label className="flex items-center gap-2"><Switch checked={warn} onCheckedChange={setWarn} />Dot on Summary button at 80%</label>
      <p className="m-0 basis-full">{notes[placement]}</p>
    </header>

    <div className="workspace-header px-3">
      <h1 className="m-0 min-w-0 truncate text-ui font-semibold">Fix flaky session test</h1>
      <Tooltip text={flagged ? `Summary · context ${reading.percent}% full` : 'Summary'} side="bottom">
        <Button aria-label={flagged ? `Summary, context ${reading.percent}% full` : 'Summary'} aria-expanded={open}
          className="relative size-7 shrink-0 justify-center rounded-control! p-0 text-muted aria-expanded:bg-selected aria-expanded:text-ink" onClick={() => setOpen(!open)}>
          <SummaryIcon size={16} />
          {flagged && <span aria-hidden="true" className={`absolute end-1 top-1 size-1.5 rounded-sm ${fill(reading.percent)}`} />}
        </Button>
      </Tooltip>
    </div>

    <div className="workspace-main relative min-h-0 flex-1">
      <div className={`flex min-h-0 flex-1 flex-col ${open ? '@min-[46rem]:pe-[18.5rem]' : ''}`}>
        <div className="conversation-column grid min-h-0 flex-1 content-start gap-3 overflow-auto py-4 text-chat">
          <p className="m-0 max-w-[80%] justify-self-end rounded-surface bg-raised px-3 py-2">The session test fails one run in five. Find out why and fix it.</p>
          <p className="m-0 text-muted">Two tests share one database file, so whichever runs second can see the first one’s rows. I’ll give each test its own temporary folder.</p>
        </div>
        <div className="conversation-column grid shrink-0 gap-2 pt-1.5 pb-3">
          <div className="ui-input-shell flex items-center gap-2 border border-solid border-line bg-sidebar p-2">
            <PaperclipIcon size={16} className="mx-2 shrink-0 text-muted" />
            <p className="m-0 min-w-0 flex-1 truncate py-1.5 text-ui text-subtle">Message Claude Code…</p>
            <Button variant="action" aria-label="Send message" disabled><CornerDownLeftIcon size={16} /></Button>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 px-1">
            <button type="button" className="ui-chip"><FolderIcon size={14} />yokai</button>
            <span className="flex-1" />
            {!moved && shown && <Tooltip text={detail(reading)}>
              <Button variant="ghost" aria-label={`Context ${reading.percent}% used`} className={`${tone(reading.percent)} cursor-default text-caption whitespace-nowrap tabular-nums`}>
                <Ring percent={reading.percent} /><span>{reading.percent}%{reading.cost ? ` · ${reading.cost}` : ''}</span>
              </Button>
            </Tooltip>}
            <button type="button" className="ui-chip">Manual</button>
            <button type="button" className="ui-chip text-ink">Opus 5.5 · High</button>
          </div>
        </div>
      </div>
      {open && <Card placement={placement} reading={reading} shown={shown} onClose={() => setOpen(false)} />}
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
