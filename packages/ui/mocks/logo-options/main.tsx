import { createRoot } from 'react-dom/client';
import { ComposeIcon, HouseIcon } from '../../src';
import './style.css';

const oval = (x: number, y: number, rx: number, ry: number) =>
  `M${x} ${y - ry}a${rx} ${ry} 0 1 0 0 ${ry * 2}a${rx} ${ry} 0 1 0 0-${ry * 2}Z`;
const flame = 'M13.6 1.5C13 4.2 14.8 5.5 16.8 7C19.3 8.8 20.5 11.2 20.5 14C20.5 18.7 16.7 22.5 12 22.5S3.5 18.7 3.5 14C3.5 10.4 5.6 8 8.3 6.2C10.6 4.700 12.4 3.4 13.6 1.5Z';

/** Each mark is one filled path on a 24 grid; the face is cut out of it. */
const options = [
  { key: 'A', name: 'Wisp', note: 'Today’s spirit flame, reduced to a shape and two eyes.',
    path: flame + oval(9, 14.5, 1.5, 2) + oval(15, 14.5, 1.5, 2) },
  { key: 'B', name: 'Squircle spirit', note: 'The app’s own corner shape with two eyes. The simplest.',
    path: 'M12 2C20 2 22 4 22 12S20 22 12 22S2 20 2 12S4 2 12 2Z' + oval(9, 11.5, 1.4, 2.8) + oval(15, 11.5, 1.4, 2.8) },
  { key: 'C', name: 'Little oni', note: 'Two curved horns make it read as a creature from folklore.',
    path: 'M12 7.5C20 7.5 22 9 22 14.8S20 22.3 12 22.3S2 20.6 2 14.8S4 7.5 12 7.5Z'
      // The horns float above the head, so the even-odd cut never overlaps them.
      + 'M6.2 6.6C4.9 5 4.9 3 6.1 1.3C6.700 3.500 8 4.900 10 5.800C8.800 6 7.500 6.300 6.200 6.600Z'
      + 'M17.8 6.6C19.1 5 19.1 3 17.9 1.3C17.3 3.5 16 4.9 14 5.8C15.2 6 16.5 6.3 17.8 6.6Z'
      + oval(8.8, 14.6, 1.6, 2) + oval(15.2, 14.6, 1.6, 2) },
  { key: 'D', name: 'One eye', note: 'The flame with a single eye. The most distinctive.',
    path: flame + oval(12, 14, 4.2, 4.2) + oval(12, 14, 1.9, 1.9) },
];

function Mark({ path, size }: { path: string; size: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
    <path fillRule="evenodd" d={path} />
  </svg>;
}

function Option({ option }: { option: (typeof options)[number] }) {
  return <section aria-label={option.name} className="grid gap-2">
    <h2 className="m-0 text-ui font-semibold">{option.key}. {option.name} <span className="font-normal text-subtle">· {option.note}</span></h2>
    <div className="grid grid-cols-[9rem_minmax(0,1fr)_auto] items-center gap-6 rounded-surface border border-solid border-line bg-sidebar p-4">
      <div className="grid place-items-center"><Mark path={option.path} size={88} /></div>
      <div className="grid gap-3">
        <span className="flex items-center gap-2 text-2xl font-bold" style={{ fontFamily: 'Outfit, sans-serif' }}>
          <Mark path={option.path} size={30} />yokai
        </span>
        {/* The sidebar header, at the size the app uses. */}
        <span className="flex w-52 items-center gap-3 rounded-control border border-solid border-line bg-canvas px-3 py-2 text-ui">
          <span className="flex items-center gap-1.5 font-bold"><Mark path={option.path} size={20} />yokai</span>
          <span className="ms-auto flex gap-3 text-muted"><HouseIcon /><ComposeIcon /></span>
        </span>
      </div>
      <div className="flex items-center gap-4">
        <span className="grid size-20 place-items-center rounded-[1.25rem] bg-ink text-canvas"><Mark path={option.path} size={54} /></span>
        <span className="grid size-20 place-items-center rounded-[1.25rem] border border-solid border-line bg-canvas"><Mark path={option.path} size={54} /></span>
        <Mark path={option.path} size={16} />
      </div>
    </div>
  </section>;
}

function Mock() {
  return <main className="mx-auto grid max-w-3xl gap-6 px-4 py-6">
    <header className="flex items-end justify-between gap-4">
      <div className="grid gap-1">
        <h1 className="m-0 text-xl font-semibold">A simpler Yokai logo</h1>
        <p className="m-0 text-ui text-muted">Each option large, beside the name, in the sidebar, as an app icon and at 16px.</p>
      </div>
    </header>
    {options.map((option) => <Option key={option.key} option={option} />)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
