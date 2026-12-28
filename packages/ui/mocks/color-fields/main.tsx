// The color and contrast rows of Settings, Appearance, without the browser's own controls. A opens a color area, B three sliders.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme } from '../../../workbench-contract/src/theme';
import { PageGroup, Segments } from '../../src';
import { ColorField, RangeSlider } from './controls';
import './style.css';

const designs = [{ value: 'a', label: 'A · Color area' }, { value: 'b', label: 'B · Three sliders' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
const seeds = { dark: { base: '#141b26', accent: '#5b9dff', contrast: 50 }, light: { base: '#f7f8fb', accent: '#1f6feb', contrast: 50 } };

function Row({ label, text, children }: { label: string; text: string; children: ReactNode }) {
  return <li className="ui-row flex-wrap justify-between gap-3 px-3 py-3 not-first:rule-t">
    <span className="grid min-w-48 flex-1"><span className="text-ui font-medium">{label}</span><span className="text-xs text-subtle">{text}</span></span>{children}
  </li>;
}

function App() {
  const [design, setDesign] = useState<'a' | 'b'>('a');
  const [mode, setMode] = useState<'dark' | 'light'>('dark');
  const [all, setAll] = useState(seeds);
  const seed = all[mode];
  const change = (part: Partial<typeof seed>) => setAll({ ...all, [mode]: { ...seed, ...part } });
  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    for (const [name, color] of Object.entries(createTheme(seed, mode).colors)) document.documentElement.style.setProperty(`--color-${name}`, color);
  }, [mode, seed]);
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">Color picker</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Segments label="Theme" value={mode} options={themes} onChange={setMode} />
    </header>
    <div className="min-h-0 overflow-auto p-8"><div className="mx-auto max-w-2xl">
      <PageGroup label="Theme" id="mock-theme"><ul className="ui-list m-0 list-none p-0">
        <Row label="Base color" text="Surfaces, lines and grays of the color theme."><ColorField design={design} label="Base color" value={seed.base} onChange={(base) => change({ base })} /></Row>
        <Row label="Accent color" text="Main buttons, links and selected tabs."><ColorField design={design} label="Accent color" value={seed.accent} onChange={(accent) => change({ accent })} /></Row>
        <Row label="Contrast" text="How far text and surfaces stand apart."><RangeSlider label="Contrast" value={seed.contrast} onChange={(contrast) => change({ contrast })} /></Row>
      </ul></PageGroup>
    </div></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
