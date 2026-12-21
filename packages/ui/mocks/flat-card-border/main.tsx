import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRightIcon, Button, CommandIcon, CornerDownLeftIcon, FileTypeIcon, QuestionIcon, TriangleAlertIcon } from '../../src';
import './style.css';

// Today a flat card is a fill step alone. Proposed: the same fill plus a soft `line` hairline.
const edge = (soft: boolean) => soft ? ' border border-solid border-line' : '';

function Keys() {
  return <span aria-hidden="true" className="flex items-center opacity-40"><CommandIcon size={11} /><CornerDownLeftIcon size={11} /></span>;
}

function Approval({ soft }: { soft: boolean }) {
  return <section aria-label="Approval required" className={`flex min-w-0 flex-col gap-2.5 rounded-surface bg-sidebar p-3${edge(soft)}`}>
    <div className="flex items-start gap-2">
      <TriangleAlertIcon aria-hidden="true" size={13} className="mt-0.75 shrink-0 text-caution" />
      <h3 className="text-ui font-semibold">Run this command?</h3>
      <p className="ms-auto text-xs leading-5 text-subtle">~/Repositories/yokai</p>
    </div>
    <p className="text-xs leading-5 text-muted">Run the desktop tests</p>
    <pre className="m-0 rounded-field bg-inset px-3 py-2 font-mono text-xs leading-5">$ pnpm --filter @yokai/desktop test --run</pre>
    <div className="flex items-center justify-end gap-2">
      <Button variant="ghost">Deny</Button>
      <Button variant="primary">Allow once <Keys /></Button>
    </div>
  </section>;
}

function Question({ soft }: { soft: boolean }) {
  const options = ['Replace the two native dialogs', 'Keep them and add a setting', 'Skip this for now'];
  return <section aria-label="Question" className={`flex min-w-0 flex-col overflow-hidden rounded-surface bg-sidebar${edge(soft)}`}>
    <div className="flex items-start gap-2.5 px-3 py-2.5">
      <QuestionIcon aria-hidden="true" size={14} className="mt-1 text-caution" />
      <h3 className="text-ui font-semibold">How should the window close?</h3>
    </div>
    <ul className="rule-t m-0 list-none p-0">{options.map((option, index) => <li key={option} className="rule-b flex min-h-8 items-center gap-2.5 px-3 text-ui last:border-b-0">
      <span className="flex-1">{option}</span><span className="text-xs tabular-nums text-subtle">{index + 1}</span>
    </li>)}</ul>
    <div className="rule-t flex items-center justify-end gap-2 px-3 py-2">
      <Button variant="ghost">Skip</Button><Button variant="primary">Send answer <Keys /></Button>
    </div>
  </section>;
}

function Work({ soft }: { soft: boolean }) {
  return <ul className="m-0 list-none p-0"><li className={`grid min-w-0 gap-2 rounded-field bg-sidebar px-3 py-2 text-xs leading-5${edge(soft)}`}>
    <div className="flex items-center gap-2"><span className="font-semibold">Explore</span><span className="ms-auto text-positive">Completed</span></div>
    <p className="text-subtle"><span className="font-semibold text-muted">Task </span>Find where the window close is handled</p>
    <div className="flex items-center gap-2">
      <Button variant="secondary" className="min-h-control! gap-1 px-2 text-xs"><ArrowRightIcon size={12} aria-hidden="true" />Transcript</Button>
    </div>
  </li></ul>;
}

function Files({ soft }: { soft: boolean }) {
  return <section aria-label="Changed files" className={`min-w-0 overflow-hidden rounded-surface bg-sidebar text-xs${edge(soft)}`}>
    <div className="flex min-h-9 items-center gap-2 px-3 py-1"><span className="font-semibold">2 files changed</span>
      <span className="tabular-nums"><span className="text-positive">+8</span> <span className="text-danger">−1</span></span>
      <Button variant="secondary" className="ms-auto h-6 min-h-6 px-2 text-xs">View changes</Button></div>
    <ul className="m-0 list-none p-1">{['sample.test.ts', 'temp-dir.ts'].map((name) => <li key={name} className="flex h-7.5 items-center gap-2 px-2">
      <FileTypeIcon path={name} /><code className="font-mono">{name}</code></li>)}</ul>
  </section>;
}

const cards = [['Approval', Approval], ['Question', Question], ['Subagent work', Work], ['Changed files', Files]] as const;

function Mock() {
  const [theme, setTheme] = useState('dark');
  document.documentElement.dataset.theme = theme;
  return <main className="mx-auto grid max-w-5xl gap-8 px-4 py-6 text-ui">
    <header className="flex items-center gap-3">
      <h1 className="text-title font-semibold">Soft border on flat cards</h1>
      <Button variant="secondary" className="ms-auto" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</Button>
    </header>
    <p className="m-0 max-w-2xl text-muted">Left is today: a fill step alone. Right adds a 1 px <code>line</code> hairline to the same card. Same fill, radius and padding, so nothing moves.</p>
    {cards.map(([name, Card]) => <section key={name} className="grid gap-2">
      <h2 className="text-xs font-semibold text-subtle">{name}</h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] gap-6 rounded-surface bg-canvas p-4">
        <div className="grid min-w-0 content-start gap-2"><span className="text-caption text-subtle">Today</span><Card soft={false} /></div>
        <div className="grid min-w-0 content-start gap-2"><span className="text-caption text-subtle">Soft border</span><Card soft /></div>
      </div>
    </section>)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
