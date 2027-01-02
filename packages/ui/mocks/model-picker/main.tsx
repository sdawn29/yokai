import { Fragment, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Command, CommandGroup, CommandGroupLabel, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Slider, SliderControl, SliderThumb, SliderTrack } from '@ui-sdk/react/slider';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { ArrowUpIcon, BlocksIcon, Tooltip, Button, CheckIcon, ChevronLeftIcon, ChevronRightIcon, FolderIcon, PlusIcon, SearchIcon, SlidersIcon, XIcon } from '../../src';
import { PickerChoices, PickerSlider } from '../tabbed-picker';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursor from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import ollama from '../../../../apps/web/src/features/sessions/assets/ollama.svg';
import './style.css';

const levels = ['Low', 'Medium', 'High', 'Max'];
const contexts = ['200K', '1M'];
const agents = [
  { name: 'Claude Code', source: 'Anthropic', icon: claude, models: [
    { name: 'Opus 5.5', efforts: levels, contexts },
    { name: 'Sonnet 5.5', efforts: levels.slice(0, 3), contexts },
    { name: 'Haiku 5.5', efforts: [], contexts: [] },
    { name: 'Fable 5.2', efforts: levels.slice(0, 3), contexts: [] },
  ] },
  { name: 'Codex', source: 'OpenAI', icon: codex, models: [
    { name: 'GPT-6.3-Astra', efforts: levels, contexts: [] },
    { name: 'GPT-6.2-Sol', efforts: levels.slice(0, 2), contexts: [] },
  ] },
  { name: 'Cursor', source: 'Cursor CLI', icon: cursor, models: [
    { name: 'Cursor default', efforts: [], contexts: [] },
    { name: 'Sonnet 5.5', efforts: ['Low', 'High'], contexts: [] },
    { name: 'GPT-6.3-Astra', efforts: levels.slice(0, 3), contexts: [] },
  ] },
  { name: 'Ollama', source: 'Local', icon: ollama, models: [
    { name: 'llama3.2', efforts: [], contexts: [] },
  ] },
];
const catalog = agents.flatMap(agent => agent.models.map(model => ({ ...model, agent, id: agent.name + '/' + model.name })));
type Model = typeof catalog[number];

function Mark({ agent }: { agent: Model['agent'] }) {
  return <span aria-hidden="true" data-provider={agent.name} className="provider-mark size-4 shrink-0"
    style={{ maskImage: 'url("' + agent.icon + '")' }} />;
}

function choices(model: Model) {
  return { model, effort: model.efforts[2] ?? model.efforts[0] ?? '', context: model.contexts[0] ?? '' };
}

const designs = ['Sidebar', 'Compact', 'Split view', 'Step by step', 'By provider', 'Provider grid', 'By model', 'Split rail', 'Inline settings', 'Side pane'];
const designIndex = () => Math.max(0, 'ABCDEFGHIJ'.indexOf(location.hash.slice(1)));

const filters = ['All providers', ...agents.map(item => item.name)];

const styles = ['Ticks', 'Dots', 'Segments', 'Wave', 'Pill', 'Steps'] as const;
type SliderStyle = typeof styles[number];

function EffortSlider({ values, value, onChange, variant }: {
  variant: SliderStyle;
  values: string[];
  value: string;
  onChange(value: string): void;
}) {
  const index = values.indexOf(value);
  const last = values.length - 1;
  const ticks = variant === 'Wave' ? 36 : 24;
  const position = index / last;
  const blocks = variant === 'Segments' || variant === 'Steps';
  const inset = blocks ? 50 / values.length + '%' : undefined;
  return <div className="effort-scale" data-style={variant} data-effort={value}>
    Effort
    <Slider min={0} max={last} step={1} value={index} thumbAlignment="center"
      format={position => values[position] ?? ''}
      onValueChange={next => { const level = values[Number(next)]; if (level) onChange(level); }}>
      <SliderControl className="effort-control" style={{ paddingInline: inset }}>
        <SliderTrack className="effort-track">
          {variant === 'Ticks' || variant === 'Wave' ? <span aria-hidden="true" className="effort-ticks">
            {Array.from({ length: ticks + 1 }, (_, i) => <span key={i}
              data-lit={i * last <= index * ticks}
              style={{ height: variant === 'Wave'
                ? 4 + 17 * Math.exp(-85 * (i / ticks - position) ** 2)
                : 4 + 8 * i / ticks + (i * last % ticks === 0 ? 3 : 0) }} />)}
          </span> : blocks ? <span aria-hidden="true" className="effort-blocks" style={{ insetInline: -50 / last + '%' }}>
            {values.map((level, i) => <span key={level} data-lit={i <= index}
              style={{ height: variant === 'Steps' ? 5 + 13 * i / last : 6 }} />)}
          </span> : <span aria-hidden="true" className="effort-line">
            <span style={{ width: position * 100 + '%' }} />
            {variant === 'Dots' && values.map((level, i) => <i key={level} data-lit={i <= index} style={{ left: i / last * 100 + '%' }} />)}
          </span>}
          <SliderThumb aria-label="Effort" className="effort-thumb" />
        </SliderTrack>
      </SliderControl>
    </Slider>
    <div className="effort-stops" style={{ marginInline: inset }}>
      {values.map((level, i) => <button key={level} type="button" tabIndex={-1}
        style={{ left: 100 * i / last + '%' }} aria-pressed={level === value}
        onClick={() => onChange(level)}>{level}</button>)}
    </div>
  </div>;
}

function Mock() {
  const [design, setDesign] = useState(designIndex);
  const rail = design >= 7;
  const inline = design === 8;
  const side = design === 9;
  const [variant, setVariant] = useState<SliderStyle>('Dots');
  const [filter, setFilter] = useState('All providers');
  const compact = design === 1;
  const split = design === 2;
  const steps = design === 3;
  const byProvider = design === 4;
  const grid = design === 5;
  const byModel = design === 6;
  const grouped = byProvider || grid || byModel;
  const [stage, setStage] = useState<'agents' | 'models' | 'settings'>('agents');
  const [current, setCurrent] = useState(choices(catalog[0]!));
  const [draft, setDraft] = useState(current);
  const [agent, setAgent] = useState(current.model.agent.name);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(true);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const searching = Boolean(terms[0]);
  const results = catalog.filter(model => searching
    ? terms.every(term => (model.id + ' ' + model.agent.source).toLowerCase().includes(term))
    : rail ? filter === 'All providers' || model.agent.name === filter : grouped || split || model.agent.name === agent);
  const { model } = draft;
  const visible = results.includes(model);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  useEffect(() => {
    function changeDesign() {
      setDesign(designIndex());
      setDraft(current);
      setAgent(current.model.agent.name);
      setQuery('');
      setFilter('All providers');
      setStage('agents');
      setOpen(true);
    }
    window.addEventListener('hashchange', changeDesign);
    return () => window.removeEventListener('hashchange', changeDesign);
  }, [current]);

  function toggle() {
    if (open) return close();
    setStage('agents');
    setDraft(current);
    setAgent(current.model.agent.name);
    setQuery('');
    setFilter('All providers');
    setOpen(true);
  }

  function row(entry: Model) {
    return <Fragment key={entry.id}><CommandItem value={entry.id} label={entry.name + ' · ' + entry.agent.name}
        aria-label={entry.name + ' · ' + entry.agent.name}
        aria-description={current.model === entry ? "Current" : undefined}
        className={'mb-0.5 flex min-h-8 cursor-pointer items-center gap-2 rounded-control px-2 text-ui hover:bg-raised data-highlighted:inset-ring data-highlighted:inset-ring-edge ' + (entry === model ? 'bg-selected' : '')}
        onSelect={() => {
          setDraft(entry === current.model ? current : choices(entry));
          setAgent(entry.agent.name);
          if (rail && searching) setFilter(entry.agent.name);
          if (steps) setStage('settings');
        }}>
        {byModel && <Mark agent={entry.agent} />}
        <span className="min-w-0 flex-1 truncate">{byModel ? entry.agent.name : entry.name}</span>
        {(!grouped && (searching || split || (rail && filter === 'All providers'))) && <span className="text-muted flex items-center gap-1.5 text-caption"><Mark agent={entry.agent} />{entry.agent.name}</span>}
        <span className="grid w-4 shrink-0 place-items-center">{entry === current.model ? <CheckIcon size={15} /> : steps ? <ChevronRightIcon size={14} /> : (!rail || inline || side) && entry.efforts.length > 0 && <SlidersIcon size={14} className="text-subtle" />}</span>
      </CommandItem>
      {inline && entry === model && !searching && <div className="mb-1 overflow-hidden rounded-control bg-sidebar">{settings}</div>}
    </Fragment>;
  }

  const groups = byModel
    ? [...new Set(results.map(entry => entry.name))].map(name => ({
        name, agent: undefined, entries: results.filter(entry => entry.name === name),
      })).sort((a, b) => b.entries.length - a.entries.length)
    : agents.map(agent => ({
        name: agent.name, agent, entries: results.filter(entry => entry.agent === agent),
      })).filter(group => group.entries.length);

  const settings = <div className={'settings-panel flex min-w-0 flex-col justify-between ' + (side ? 'w-60 shrink-0 border-0 border-s border-solid border-line bg-sidebar' : '')}>
    <div className={'settings grid content-start gap-2 px-3.5 py-2.5 ' + (inline ? '' : 'min-h-27 ')}>
      {visible ? <>
        {!inline && <div className="model-title flex flex-wrap items-center gap-2 text-xs font-medium"><Mark agent={model.agent} />{model.name}
          <span className="font-normal text-subtle">{model.agent.name}</span></div>}
        {(['effort', 'context'] as const).map(key => {
          const values = key === 'effort' ? model.efforts : model.contexts;
          const label = key === 'effort' ? 'Effort' : 'Context';
          if (rail && key === 'effort' && values.length > 1) return <div key={key} className="grid gap-1.5 text-xs text-muted">
            <EffortSlider variant={variant} values={values} value={draft.effort} onChange={effort => setDraft({ ...draft, effort })} />
          </div>;
          const Control = compact && key === 'effort' ? PickerSlider : PickerChoices;
          return values.length > 0 && <div key={key} data-effort={compact && key === 'effort' ? draft.effort : undefined} className="setting flex flex-wrap items-center justify-between gap-1 text-xs text-muted">
            {label}<Control label={label} value={draft[key]} items={values.map(value => ({ value, label: value }))}
              onValueChange={value => setDraft({ ...draft, [key]: value })} />
          </div>;
        })}
        {!model.efforts.length && <span className="text-xs text-muted">This model uses the agent’s defaults.</span>}
      </> : <span className="text-center text-xs text-muted">Select a model to see its settings.</span>}
    </div>
    <div className="rule-t flex items-center justify-end gap-2 p-2">
      <Button variant="ghost" onClick={close}>Cancel</Button>
      <Button variant="primary" disabled={!visible} onClick={() => { setCurrent(draft); close(); }}>Use model</Button>
    </div>
  </div>;

  const rows = <>
    {!results.length && <p className="my-10 text-center text-xs text-muted">No matches. Try another model or agent.</p>}
    <CommandList aria-label="Models" className={split ? 'max-h-80 overflow-y-auto' : 'max-h-none overflow-visible'}>
      {grouped ? groups.map(group => <CommandGroup key={group.name} className="catalog-group">
        <CommandGroupLabel className="catalog-heading">
          {group.agent && <Mark agent={group.agent} />}
          <span>{group.name}</span>
          <span className="ms-auto text-caption font-normal text-subtle">
            {group.agent?.source ?? (group.entries.length === 1 ? '1 provider' : group.entries.length + ' providers')}
          </span>
        </CommandGroupLabel>
        <div className="catalog-options">{group.entries.map(row)}</div>
      </CommandGroup>) : results.map(row)}
    </CommandList>
  </>;

  return <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-3 px-3 py-6 text-ui"
    onKeyDown={event => { if (open && event.key === 'Escape') close(); }}>
    <nav aria-label="Picker designs" className="mb-2 flex flex-wrap justify-center gap-1">
      {designs.map((name, index) => <a key={name} href={'#' + 'ABCDEFGHIJ'[index]} aria-current={index === design ? 'page' : undefined}
        className="flex items-center gap-1.5 rounded-control px-1.5 py-1.5 text-xs text-muted no-underline hover:bg-raised aria-[current=page]:bg-selected aria-[current=page]:text-ink">
        <span className="text-caption text-subtle">{'ABCDEFGHIJ'[index]}</span>{name}
      </a>)}
    </nav>
    {rail && <div className="flex flex-wrap items-center justify-center gap-1">
      <span className="me-2 text-caption text-subtle">Effort slider</span>
      {styles.map(style => <button key={style} type="button" aria-pressed={style === variant}
        className="h-control cursor-pointer rounded-control border-0 bg-transparent px-2 text-xs text-muted hover:bg-raised aria-pressed:bg-selected aria-pressed:text-ink"
        onClick={() => setVariant(style)}>{style}</button>)}
    </div>}
    <div className="flex min-h-[min(26rem,65dvh)] items-end justify-end">
      {open && <section aria-label="Model picker" className={'picker ui-edge max-w-full overflow-hidden rounded-overlay bg-panel shadow-overlay ' + (side ? 'flex ' : '') +  + ['sidebar', 'compact', 'split', 'steps', 'by-provider', 'provider-grid', 'by-model', 'split rail', 'inline-settings', 'side-pane'][design]}>
        {steps && stage !== 'agents' && <div className="rule-b flex items-center gap-2 p-2">
          <Button onClick={() => {
            if (stage === 'settings') setStage(searching ? 'agents' : 'models');
            else { setQuery(''); setStage('agents'); }
          }}><ChevronLeftIcon size={14} />{stage === 'models' ? 'Agents' : searching ? 'Results' : agent}</Button>
          <span className="text-xs text-muted">{stage === 'models' ? agent : 'Settings'}</span>
        </div>}
        {(!steps || stage !== 'settings') &&
        <Command filter={false} query={query} onQueryChange={setQuery} className="flex min-w-0 flex-1 flex-col border-0 bg-transparent">
          <div className="rule-b flex h-toolbar items-center gap-2 px-3.5">
            <SearchIcon size={16} className="text-muted" />
            <CommandInput ref={search} aria-label="Search agents or models" placeholder="Search agents or models…"
              className="h-control min-w-0 flex-1 rounded-control border-0 bg-transparent px-1 text-ui text-ink placeholder:text-subtle" />
            {query ? <button aria-label="Clear search" className="ui-keycap cursor-pointer" onClick={() => { setQuery(''); search.current?.focus(); }}><XIcon size={14} /></button>
              : <kbd className="ui-keycap text-muted">esc</kbd>}
          </div>
          {rail ? <Tabs orientation="vertical" value={searching ? 'All providers' : filter}
            onValueChange={next => {
              if (!next) return;
              setQuery('');
              setFilter(next);
              if (next === 'All providers' || next === model.agent.name) return;
              const first = catalog.find(entry => entry.agent.name === next);
              if (first) setDraft(current.model.agent.name === next ? current : choices(first));
            }} className="flex min-h-0 flex-1 flex-row gap-0">
            <TabsList aria-label="Providers" className="m-0 flex h-auto w-12 shrink-0 flex-col items-center justify-start gap-1 rounded-none border-0 border-e border-solid border-line bg-sidebar p-1.5">
              {filters.map(name => {
                const provider = agents.find(item => item.name === name);
                return <Tooltip key={name} text={name} side="right">
                  <TabsTab value={name} aria-label={name}
                    className="ui-focus-inside relative grid size-8 place-items-center rounded-control border-0 bg-transparent p-0 hover:bg-raised aria-selected:bg-selected">
                    {provider ? <Mark agent={provider} /> : <BlocksIcon size={16} />}
                    {provider === current.model.agent && <span className="absolute end-1 top-1 size-1 rounded-full bg-ink" />}
                  </TabsTab>
                </Tooltip>;
              })}
            </TabsList>
            {filters.map(name => <TabsPanel key={name} value={name} className="m-0 min-w-0 flex-1 overflow-y-auto p-1.5">
              {name === (searching ? 'All providers' : filter) && <>
                <div className="flex items-center justify-between px-2 py-1 text-caption font-medium text-muted">
                  {searching ? 'Search results' : name}<span className="text-subtle">{results.length}</span>
                </div>
                {rows}
              </>}
            </TabsPanel>)}
          </Tabs> : split || steps || grouped ? <div className="catalog max-h-80 overflow-y-auto p-1.5">
            {steps && stage === 'agents' && !searching ? <>
              <p className="m-0 px-2 py-1 text-caption text-muted">Choose an agent</p>
              {agents.map(item => <button key={item.name} type="button"
                className="ui-focus-inside flex w-full cursor-pointer items-center gap-3 rounded-field border-0 bg-transparent px-2.5 py-2 text-start text-ink hover:bg-raised"
                onClick={() => { setAgent(item.name); setStage('models'); }}>
                <span className="grid size-8 place-items-center rounded-control bg-raised"><Mark agent={item} /></span>
                <span className="flex-1 text-ui">{item.name}
                  <span className="block text-caption text-muted">{item === current.model.agent ? [current.model.name, current.effort].filter(Boolean).join(' · ') :
                    item.models.length === 1 ? item.models[0]?.name : item.models.length + ' models'}</span>
                </span>
                {item === current.model.agent && <CheckIcon size={14} />}
                <ChevronRightIcon size={14} className="text-subtle" />
              </button>)}
            </> : rows}
          </div> :
          <Tabs orientation={compact ? 'horizontal' : 'vertical'} value={agent} onValueChange={value => { if (value) setAgent(value); }}
            className={compact ? 'flex min-w-0 flex-col gap-0' : 'flex h-46 min-w-0 flex-row gap-0'}>
            <TabsList aria-label="Agents" className={compact ? (searching ? 'hidden' : 'compact-agents m-0 flex h-auto w-full justify-between gap-0.5 rounded-none border-0 bg-sidebar p-1.5') : 'agents m-0 h-full w-40 shrink-0 flex-col items-stretch justify-start gap-0.5 rounded-none border-0 border-e border-solid border-line bg-sidebar p-1.5 ' + (searching ? 'hidden' : 'flex')}>
              {!compact && <span aria-hidden="true" className="agent-heading px-2 py-1 text-caption font-medium text-subtle">Agents</span>}
              {agents.map(item => <TabsTab key={item.name} value={item.name} aria-label={item.name} title={item.name}
                className="ui-focus-inside flex h-8 w-full items-center gap-2 rounded-control border-0 bg-transparent px-2 text-xs text-muted hover:bg-raised aria-selected:bg-selected aria-selected:text-ink">
                <Mark agent={item} /><span className="agent-name flex-1 text-start">{item.name}</span>
                <span className="agent-count text-caption text-subtle">{item.models.length}</span>
              </TabsTab>)}
            </TabsList>
            {agents.map(item => <TabsPanel key={item.name} value={item.name} className="m-0 max-h-46 min-w-0 flex-1 overflow-y-auto p-1.5">
              {agent === item.name && <>
                {!compact && <p className="m-0 px-2 py-1 text-caption font-medium text-subtle">{searching ? 'Search results' : item.name + ' models'}</p>}
                {rows}
            </>}
            </TabsPanel>)}
          </Tabs>
          }
        </Command>}
        {side && settings}
        {(!steps || stage === 'settings') && !inline && !side && settings}
      </section>}
    </div>
    <div className="ui-edge flex flex-col gap-4 rounded-surface bg-panel p-3">
      <textarea aria-label="Message" rows={1} placeholder="Ask anything…" className="resize-none border-0 bg-transparent px-1 text-chat placeholder:text-subtle" />
      <div className="flex items-center justify-between text-muted"><PlusIcon size={18} /><span className="grid size-8 place-items-center rounded-full bg-selected"><ArrowUpIcon size={16} /></span></div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="ui-chip text-muted"><FolderIcon size={14} />yokai</span>
      <button ref={trigger} aria-expanded={open} onClick={toggle} className="ui-chip ms-auto max-w-full flex-wrap cursor-pointer text-ink hover:bg-raised aria-expanded:bg-selected">
        <Mark agent={current.model.agent} /><span className="text-muted">{current.model.agent.name} ·</span>{current.model.name}<span className="text-muted">{current.effort}</span>
      </button>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Mock />);
