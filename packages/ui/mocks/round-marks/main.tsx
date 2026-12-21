import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Switch } from '../../src';
import './style.css';

// Today every corner is a squircle, so these small round things turn into soft squares. Right: the same element with a round corner.
type Mark = { name: string; where: string; keep?: string; draw(round: string): React.ReactNode };

const ring = (size: string) => (round: string) => <span role="status" aria-label="Running" className={`command-progress ${size} rounded-full border-2 border-info border-t-transparent ${round}`} />;
const dot = (size: string, tone: string) => (round: string) => <span className={`${size} rounded-sm ${tone} ${round}`} />;

const marks: Mark[] = [
  { name: 'Running ring', where: 'Subagent pill, command menu', draw: ring('size-4') },
  { name: 'Update dot', where: 'Workspace rail, Summary tab', draw: dot('size-1.5', 'bg-info') },
  { name: 'Current agent dot', where: 'Model picker tabs', draw: dot('size-1.25', 'bg-muted') },
  { name: 'Uncommitted marker', where: 'Summary row', draw: (round) => <span className={`size-2 rounded-sm border-2 border-caution ${round}`} /> },
  { name: 'Switch', where: 'Settings switches: squircle track today, pill track proposed', draw: (round) => <span className={round ? '' : '[&_.ui-switch]:rounded-md! [&_.ui-switch]:[corner-shape:squircle]!'}><Switch aria-label="Example" defaultChecked /></span> },
  { name: 'Radio', where: 'Question card', keep: 'Already a circle', draw: () => <span className="size-4 rounded-full border-2 border-subtle [corner-shape:round]" /> },
];

function Mock() {
  const [zoom, setZoom] = useState(true);
  return <main className="mx-auto grid max-w-3xl gap-6 px-4 py-6 text-ui">
    <h1 className="text-title font-semibold">Round marks</h1>
    <p className="m-0 max-w-2xl text-muted">Today a spinner or dot with <code>rounded-full</code> still gets <code>corner-shape: squircle</code> from the theme, so it draws as a rounded square. Proposed: marks that mean a circle use <code>corner-shape: round</code>, as the radio already does. Buttons, chips, switch tracks and plan marks stay squircles.</p>
    <label className="flex items-center gap-2 text-xs text-muted">Enlarge 3x so the shape shows <Switch aria-label="Enlarge" checked={zoom} onCheckedChange={setZoom} /></label>
    <ul className="m-0 grid list-none gap-2 p-0">
      <li className="grid grid-cols-[1fr_8rem_8rem] items-center gap-4 px-3 text-caption font-semibold text-subtle"><span>Element</span><span>Today</span><span>Proposed</span></li>
      {marks.map((mark) => <li key={mark.name} className="grid grid-cols-[1fr_8rem_8rem] items-center gap-4 rounded-field bg-sidebar px-3 py-3">
        <div><div className="font-semibold">{mark.name}</div><div className="text-xs text-subtle">{mark.where}</div>{mark.keep && <div className="text-xs text-muted">{mark.keep}</div>}</div>
        {['', '[corner-shape:round]!'].map((round) => <div key={round} className="grid h-16 place-items-center overflow-hidden rounded-control bg-inset"><div className={`flex ${zoom && !mark.keep ? 'scale-[3]' : ''}`}>{mark.draw(round)}</div></div>)}
      </li>)}
    </ul>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
