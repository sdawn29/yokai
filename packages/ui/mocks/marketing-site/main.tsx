// The marketing site: a static page to download Yokai. A lets the Yokai face explain the app, B is a page shaped like the app, C is a single screen.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Segments } from '../../src';
import { Stage } from './parts';
import type { Theme, Visitor } from './parts';
import { Sheet } from './sheet';
import { Spirit } from './spirit';
import { WindowPage } from './window';
import './style.css';

const designs = [{ value: 'a', label: 'A · Spirit' }, { value: 'b', label: 'B · Window' }, { value: 'c', label: 'C · Sheet' }] as const;
const visitors = [{ value: 'mac', label: 'On a Mac' }, { value: 'other', label: 'Other device' }, { value: 'unknown', label: 'No version' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
const pages = { a: Spirit, b: WindowPage, c: Sheet };

function App() {
  const [design, setDesign] = useState<Design>(() => designs.find(({ value }) => `#${value}` === location.hash.toLowerCase())?.value ?? 'a');
  const [visitor, setVisitor] = useState<Visitor>('mac');
  const [theme, setTheme] = useState<Theme>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  // The screenshot script sets the theme on the page itself.
  useEffect(() => {
    const watch = new MutationObserver(() => setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));
    watch.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => watch.disconnect();
  }, []);
  const Page = pages[design];
  return <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <div role="toolbar" aria-label="Mock" className="rule-b flex flex-wrap items-center gap-2 bg-sidebar px-4 py-2">
      <Segments<Design> label="Design" value={design} options={designs} onChange={setDesign} />
      <span className="ms-auto" />
      <Segments<Visitor> label="Visitor" value={visitor} options={visitors} onChange={setVisitor} />
      <Segments<Theme> label="Theme" value={theme} options={themes} onChange={setTheme} />
    </div>
    <Stage value={{ theme, visitor }}>
      {/* Drag the lower right corner to check that one layout reflows at every width. */}
      <div key={design} id="page" className="@container h-full max-w-full min-w-80 resize-x overflow-auto"><Page /></div>
    </Stage>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
