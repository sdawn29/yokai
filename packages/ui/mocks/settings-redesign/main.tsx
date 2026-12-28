// Settings with 11 pages instead of 13 and flat groups. A keeps pages, with each group's name beside its rows. B is one page the sidebar outlines.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { YokaiMark } from '../../../../apps/web/src/app/yokai-mark';
import { createTheme, themePresets } from '../../../workbench-contract/src/theme';
import type { ThemeMode } from '../../../workbench-contract/src/theme';
import {
  ArrowLeftIcon, ArrowUpIcon, BlocksIcon, Button, ChevronRightIcon, ConfirmDialog, EmptyState, IconButton, Notice, PageHeading, PanelLeftCloseIcon, PanelLeftOpenIcon,
  PlainButton, SearchField, SearchIcon, Segments, SettingsIcon,
} from '../../src';
import { changedValues, defaults, pages, sections, useContent } from './content';
import type { Ask, PageId, Values } from './content';
import { Groups } from './parts';
import type { Group } from './parts';
import type { State } from './providers';
import './style.css';

const designs = [{ value: 'a', label: 'A · Pages' }, { value: 'b', label: 'B · One page' }] as const;
const states = [{ value: 'normal', label: 'Normal' }, { value: 'first', label: 'First run' }, { value: 'failed', label: 'Failed' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
const order = sections.flatMap(({ ids }) => ids);

function find(content: Record<PageId, Group[]>, query: string) {
  const needle = query.toLowerCase();
  const has = (...texts: unknown[]) => texts.some((text) => typeof text === 'string' && text.toLowerCase().includes(needle));
  return order.map((page) => ({ page, groups: content[page].flatMap((group): Group[] => {
    if (has(pages[page].title, group.label) || (group.body && has(group.words, group.note))) return [group];
    const rows = group.rows?.filter((row) => has(row.label, row.text, row.words)) ?? [];
    return rows.length ? [{ ...group, rows }] : [];
  }) })).filter(({ groups }) => groups.length > 0);
}

function Settings({ design, state, values, onValues, say }: { design: Design; state: State; values: Values; onValues(values: Values): void; say(text: string): void }) {
  const [page, setPage] = useState<PageId>('general');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<boolean>();
  const [question, setQuestion] = useState<Ask>();
  const [seeds, setSeeds] = useState({ dark: themePresets[0]!.dark, light: themePresets[0]!.light });
  const scroller = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const jumped = useRef(false);
  const system: ThemeMode = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  const mode = values.theme === 'system' ? system : values.theme as ThemeMode;
  const seed = seeds[mode];
  const content = useContent({ values, set: (patch) => onValues({ ...values, ...patch }), state, say, ask: setQuestion, mode, seed, setSeed: (next) => setSeeds({ ...seeds, [mode]: next }) });
  const needle = query.trim();
  const found = needle ? find(content, needle) : undefined;
  const shown = found ?? (design === 'a' ? [page] : order).map((id) => ({ page: id, groups: content[id] }));

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    for (const [name, color] of Object.entries(createTheme(seed, mode).colors)) document.documentElement.style.setProperty(`--color-${name}`, color);
  }, [mode, seed]);
  useEffect(() => {
    const focus = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || (event.target as Element).closest('input, textarea, [role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  // Runs after the search has given the page back its sections.
  useEffect(() => {
    if (needle) return;
    jumped.current = true;
    if (design === 'a') scroller.current?.scrollTo(0, 0);
    else jump(page);
    const settled = setTimeout(() => { jumped.current = false; }, 100);
    return () => clearTimeout(settled);
    // Scrolling marks a page too, and must not scroll again.
  }, [design, needle, open]);

  /** Moves only the page's own scroller; scrollIntoView would move the window around it too. */
  function jump(next: PageId) {
    const box = scroller.current;
    const target = box?.querySelector(`[data-page="${next}"]`);
    if (box && target) box.scrollTop += target.getBoundingClientRect().top - box.getBoundingClientRect().top - 24;
  }
  function go(next: PageId) {
    setPage(next);
    setQuery('');
    setOpen(undefined);
    if (design === 'a') { scroller.current?.scrollTo(0, 0); return; }
    jumped.current = true;
    jump(next);
    setTimeout(() => { jumped.current = false; }, 100);
  }
  function follow() {
    const box = scroller.current;
    if (design === 'a' || needle || jumped.current || !box) return;
    const top = box.getBoundingClientRect().top + 96;
    const passed = [...box.querySelectorAll<HTMLElement>('[data-page]')].filter((section) => section.getBoundingClientRect().top <= top);
    const next = passed.at(-1)?.dataset.page as PageId | undefined;
    if (next && next !== page) setPage(next);
  }

  return <div className="settings-window" data-open={open}>
    <aside className="settings-sidebar">
      <div className="grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto px-2 pt-2 pb-3">
        <PlainButton className="section-link w-full justify-start text-start" onClick={() => say('Goes back to the thread')}><ArrowLeftIcon size={16} />Back to app</PlainButton>
        <SearchField ref={search} className="mt-2 mb-1" label="Search settings" shortcut="/" value={query} onValueChange={setQuery} />
        <nav aria-label="Settings pages" className="grid gap-0.5">
          {sections.map(({ label, ids }) => <div key={label} className="grid gap-0.5">
            <div className="section-heading"><h2 className="ui-group-label m-0">{label}</h2></div>
            {ids.map((id) => {
              const Icon = pages[id].icon;
              const updates = id === 'providers' && state !== 'first';
              return <PlainButton key={id} aria-current={!needle && id === page ? 'page' : undefined} onClick={() => go(id)} className="section-link section-item w-full justify-start text-start">
                <Icon size={16} className="shrink-0" /><span className="min-w-0 flex-1">{pages[id].title}</span>
                {updates && <span className="flex items-center gap-0.5 text-xs font-semibold text-info" aria-label="1 provider update"><ArrowUpIcon size={12} />1</span>}
              </PlainButton>;
            })}
          </div>)}
        </nav>
      </div>
      <div className="sidebar-footer"><span className="flex items-center gap-2 px-1 font-semibold"><YokaiMark size={16} />yokai</span>
        <span className="flex gap-1"><IconButton label="Extensions"><BlocksIcon size={16} /></IconButton><IconButton label="Settings" aria-pressed><SettingsIcon size={16} /></IconButton></span></div>
    </aside>
    <div className="settings-main">
      <header className="rule-b flex min-h-toolbar items-center gap-2 px-4 text-ui">
        <span className="settings-toggle"><IconButton label={open ? 'Hide sidebar' : 'Show sidebar'} side="bottom" onClick={() => setOpen(open ? undefined : true)}>
          {open ? <PanelLeftCloseIcon size={16} /> : <PanelLeftOpenIcon size={16} />}</IconButton></span>
        <span className="text-muted">Settings</span><ChevronRightIcon size={12} className="text-subtle" /><span className="font-semibold">{needle ? 'Search' : pages[page].title}</span>
      </header>
      {state === 'failed' && <Notice form="strip" title="Settings could not be saved." actions={<Button variant="secondary" onClick={() => say('Saves again')}>Try again</Button>}>Yokai could not write to its data folder.</Notice>}
      <div ref={scroller} onScroll={follow} className="min-h-0 flex-1 overflow-y-auto">
        <div className={`page-content @container ${design === 'b' ? 'gap-12!' : ''}`}>
          {needle && <PageHeading title={`Results for “${needle}”`} />}
          {found?.length === 0 && <EmptyState icon={<SearchIcon size={16} />} title="No setting matches" description="Try a shorter word." />}
          {shown.map(({ page: id, groups }) => <div key={id} data-page={id} className="grid min-w-0 scroll-mt-6 gap-4">
            {needle ? <div className="flex items-center justify-between gap-2"><h2 className="m-0 text-heading font-semibold">{pages[id].title}</h2>
              <IconButton label={`Open ${pages[id].title}`} onClick={() => go(id)}><ChevronRightIcon size={16} /></IconButton></div>
              : <PageHeading title={pages[id].title} description={pages[id].about}
                actions={id === 'projects' && <Button variant="secondary" onClick={() => say('Opens New project')}>New project</Button>} />}
            <div className="settings-groups"><Groups groups={groups} beside={design === 'a'} prefix={id} /></div>
          </div>)}
        </div>
      </div>
    </div>
    <ConfirmDialog title={question?.title ?? ''} open={Boolean(question)} confirm={question?.confirm ?? ''} description={question?.text}
      onCancel={() => setQuestion(undefined)} onConfirm={() => { question?.done(); setQuestion(undefined); }} />
  </div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('normal');
  const [values, setValues] = useState(changedValues);
  const [said, setSaid] = useState('');
  const theme = values.theme === 'light' ? 'light' : 'dark';
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 text-ui font-semibold">Settings</h1>
      <p role="status" className="m-0 me-auto text-xs text-muted">{said}</p>
      <Segments label="Design" value={design} options={designs} onChange={(next) => setDesign(next)} />
      <Segments label="State" value={state} options={states} onChange={(next) => { setState(next); setSaid(''); setValues({ ...(next === 'first' ? defaults : changedValues), theme }); }} />
      <Segments label="Theme" value={theme} options={themes} onChange={(next) => setValues({ ...values, theme: next })} />
    </header>
    {/* Drag the lower right corner to check that one layout reflows at every width. */}
    <div className="min-h-0 overflow-hidden"><div className="settings-stage h-full max-w-full min-w-80 resize-x overflow-hidden">
      <Settings key={state} design={design} state={state} values={values} onValues={setValues} say={setSaid} /></div></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
