import { BookOpen, Gauge } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Command, CommandEmpty, CommandGroup, CommandGroupLabel, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '@ui-sdk/react/menu';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { CheckIcon, ChevronRightIcon, PlusIcon, SearchIcon } from '../../src';
import { useFades } from '../../../../apps/web/src/features/sessions/components/use-fades';
import type { Agent, Model } from './data';

const popup = 'ui-overlay-surface ui-popup-motion ui-edge z-50 rounded-field shadow-overlay';
const row = 'model-row flex min-h-control w-full cursor-pointer items-center gap-2 rounded-control border-0 bg-transparent px-2 py-1 text-start text-ui font-normal text-ink data-highlighted:bg-selected';
const column = 'grid size-4 shrink-0 place-items-center';

export const Logo = ({ agent }: { agent: Agent }) => <img src={agent.logo} alt="" width={14} height={14} className={`size-3.5 object-contain ${agent.tone ?? ''}`} />;
const Tick = ({ on }: { on: boolean }) => <span aria-hidden="true" className={column}>{on && <CheckIcon size={16} />}</span>;

export interface Chosen { model: string; effort?: string; context?: string }
interface PickerProps { agents: Agent[]; chosen: Chosen; onChoose(chosen: Chosen): void }

export const find = (agents: Agent[], id: string) => agents.flatMap((agent) => agent.models.map((model) => ({ agent, model }))).find(({ model }) => model.id === id) ?? { agent: agents[0]!, model: agents[0]!.models[0]! };
export const start = (model: Model): Chosen => ({ model: model.id, effort: model.efforts.length ? model.effort : undefined, context: model.contexts?.[0] });

function Face({ agents, chosen }: { agents: Agent[]; chosen: Chosen }) {
  const { agent, model } = find(agents, chosen.model);
  return <><Logo agent={agent} /><span className="min-w-0 truncate">{model.name}</span>
    {chosen.effort && <span className="shrink-0 font-normal text-subtle @max-xs:hidden">{chosen.effort}</span>}</>;
}
const face = 'ui-press ui-chip max-w-full text-ink enabled:hover:bg-raised data-open:bg-selected';

/** The settings of the chosen model, each a row that names its value and opens the rest. */
function settings({ agents, chosen, onChoose }: PickerProps) {
  const { model } = find(agents, chosen.model);
  return [
    ...(model.efforts.length ? [{ label: 'Effort', icon: <Gauge size={16} strokeWidth={1.5} />, value: chosen.effort, options: model.efforts, set: (effort: string) => onChoose({ ...chosen, effort }) }] : []),
    ...(model.contexts ? [{ label: 'Context', icon: <BookOpen size={16} strokeWidth={1.5} />, value: chosen.context, options: model.contexts, set: (context: string) => onChoose({ ...chosen, context }) }] : []),
  ];
}
type Setting = ReturnType<typeof settings>[number];

const settingFace = ({ label, icon, value }: Setting) => <>
  <span aria-hidden="true" className={`${column} text-subtle`}>{icon}</span><span className="min-w-0 flex-1">{label}</span>
  <span className="text-xs text-muted">{value}</span><ChevronRightIcon aria-hidden="true" size={16} className="shrink-0 text-subtle" />
</>;
const levels = ({ label, value, options, set }: Setting) => <MenuRadioGroup aria-label={label} value={value ?? ''} onValueChange={(next) => set(String(next))}>
  {options.map((option) => <MenuRadioItem key={option} value={option} closeOnSelect className={row}><Tick on={option === value} /><span className="min-w-0 flex-1">{option}</span></MenuRadioItem>)}
</MenuRadioGroup>;

/** Opens with the chosen model in view, without moving anything around the list. */
function Scroller({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const fades = useFades(children, box);
  useLayoutEffect(() => {
    const item = box.current?.querySelector('[aria-checked="true"], [data-chosen]');
    if (item) box.current!.scrollTop += item.getBoundingClientRect().top - box.current!.getBoundingClientRect().top - 60;
  }, []);
  return <div ref={box} {...fades.edges} onScroll={fades.measure} className="fades min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">{children}</div>;
}

/** B: the list under a search field. A menu cannot hold one, so it is a popover. */
export function SearchPicker(props: PickerProps) {
  const { agents, chosen, onChoose } = props;
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState('');
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = agents.map((agent) => ({ agent, models: agent.models.filter(({ name }) => terms.every((term) => `${agent.name} ${name}`.toLowerCase().includes(term))) })).filter(({ models }) => models.length);
  const shown = settings(props);
  return <Popover presentation="auto" open={open} onOpenChange={(next) => { setOpen(next); setQuery(''); }}>
    <PopoverTrigger type="button" aria-label="Model" className={face}><Face agents={agents} chosen={chosen} /></PopoverTrigger>
    <PopoverContent side="top" align="end" sideOffset={8} collisionPadding={12} className={`${popup} model-popup p-0`}>
      <PopoverTitle className="sr-only">Model</PopoverTitle>
      <Command filter={false} defaultValue={chosen.model} query={query} onQueryChange={setQuery} className="flex min-h-0 flex-1 flex-col border-0 bg-transparent">
        <div className="rule-b ui-focus-proxy flex h-9 shrink-0 items-center gap-2 px-3">
          <span aria-hidden="true" className={`${column} text-subtle`}><SearchIcon size={16} /></span>
          <CommandInput aria-label="Search agents or models" placeholder="Search agents or models" autoComplete="off" className="ui-focus-delegate h-control min-w-0 flex-1 border-0 bg-transparent p-0 text-ui text-ink placeholder:text-subtle" />
        </div>
        <Scroller>
          <CommandEmpty className="hidden p-2 text-xs text-muted data-empty:block">No matches. Try another search.</CommandEmpty>
          <CommandList aria-label="Models" className="max-h-none overflow-visible p-0">
            {found.map(({ agent, models }) => <CommandGroup key={agent.id} className="model-group">
              <CommandGroupLabel className="model-label"><span aria-hidden="true" className={column}><Logo agent={agent} /></span>{agent.name}</CommandGroupLabel>
              {models.map((model) => <CommandItem key={model.id} value={model.id} label={model.name} data-chosen={model.id === chosen.model || undefined} className={row}
                onSelect={() => { onChoose(start(model)); setOpen(false); }}>
                <Tick on={model.id === chosen.model} /><span className="min-w-0 flex-1 wrap-anywhere">{model.name}</span>
              </CommandItem>)}
            </CommandGroup>)}
          </CommandList>
        </Scroller>
      </Command>
      {shown.length > 0 && <div className="rule-t shrink-0 p-1">{shown.map((setting) => <Menu key={setting.label}>
        <MenuTrigger type="button" aria-label={`${setting.label}, ${setting.value}`} className={`${row} hover:bg-selected data-open:bg-selected`}>{settingFace(setting)}</MenuTrigger>
        <MenuContent side="right" align="end" sideOffset={8} collisionPadding={12} className={`${popup} min-w-40 p-1`}>{levels(setting)}</MenuContent>
      </Menu>)}</div>}
      <div className="rule-t shrink-0 p-1"><button type="button" className={`${row} text-muted hover:bg-selected`}><span aria-hidden="true" className={column}><PlusIcon size={16} /></span>Add providers</button></div>
    </PopoverContent>
  </Popover>;
}
