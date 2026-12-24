import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  BellIcon, BlocksIcon, Button, CommandIcon, FileTextIcon, FolderIcon, InfoIcon, LaptopIcon, LayersIcon, LockIcon, PaletteIcon, PlugIcon, SearchField, Segments,
  ShieldKeyholeIcon, SlidersIcon, Switch, TerminalIcon, TextareaField, TextField, WrenchIcon,
} from '../../src';
import { agents, Logo } from './agents';
import type { Agent } from './agents';
import { Group, levels, more, Row, Sheet } from './kit';

type Item = string | [label: string, value: string | boolean, detail?: string];
type Page = { title: string; icon: typeof BellIcon; groups: [label: string, items: Item[], note?: string][] };
const pages: Record<string, Page> = {
  general: { title: 'General', icon: SlidersIcon, groups: [['Starting up', [['Open on launch', 'Last thread'], ['Project for new threads', 'web-app']]], ['While an agent works', [['Keep the Mac awake', true], ['Message during a reply', 'Steer it']]], ['Ask first', [['Before quitting', true], ['Before deleting a thread', true]]], ['Threads', [['Let the agent name threads', true]]]] },
  appearance: { title: 'Appearance', icon: PaletteIcon, groups: [['Conversation', [['Text size', 'Default'], ['Fade in replies', true]]], ['Diffs', [['Layout', 'Unified']]], ['Motion', [['Reduce motion', false]]]] },
  notifications: { title: 'Notifications', icon: BellIcon, groups: [['Tell me when', [['A thread needs me', true], ['A reply finishes', true], ['A reply fails', true]]], ['Quiet', [['Play a sound', false]]]] },
  shortcuts: { title: 'Shortcuts', icon: CommandIcon, groups: [['With a keyboard attached', [['Search', 'Cmd K'], ['New thread', 'Cmd N'], ['Open the terminal', 'Cmd J'], ['Send message', 'Enter']]]] },
  providers: { title: 'Providers', icon: PlugIcon, groups: [] },
  defaults: { title: 'Defaults', icon: LayersIcon, groups: [['New threads start with', [['Agent', 'Claude Code'], ['Model', 'Default'], ['Effort', 'High'], ['Plan mode', false]]]] },
  permissions: { title: 'Permissions', icon: ShieldKeyholeIcon, groups: [['Approvals', [['Unanswered approvals expire', 'Never']]], ['Trusted folders', [['web-app', 'Trusted'], ['api', 'Trusted']]]] },
  instructions: { title: 'Instructions', icon: FileTextIcon, groups: [] },
  projects: { title: 'Projects', icon: FolderIcon, groups: [['Folders Yokai knows about', [['web-app', '', 'Uses its own model'], ['api', '', 'Uses the defaults']]]] },
  editor: { title: 'Editor and terminal', icon: TerminalIcon, groups: [['On the Mac', [['Open files in', 'VS Code'], ['Shell', 'zsh']]], ['Reading files', [['Wrap long lines', false]]]] },
  devices: { title: 'Devices', icon: LaptopIcon, groups: [['Connected to', [['Mac mini', 'Online', 'On your local network']]], ['Paired', [['This iPhone', 'Now'], ['iPad', 'Yesterday']], 'New devices are paired from the Mac, where the code is shown.']] },
  privacy: { title: 'Privacy and data', icon: LockIcon, groups: [['Your data stays on the Mac', ['Export threads', 'Saved tokens']]] },
  about: { title: 'About', icon: InfoIcon, groups: [['Yokai', [['Version', '0.1.0'], ['Mac', 'Connected']]], ['Troubleshooting', ['Copy diagnostics', 'View logs']]] },
};
const sections: [string, string[]][] = [['App', ['general', 'appearance', 'notifications', 'shortcuts']], ['Agents', ['providers', 'defaults', 'permissions', 'instructions']], ['Workspace', ['projects', 'editor']], ['System', ['devices', 'privacy', 'about']]];

function Toggle({ label, on }: { label: string; on: boolean }) {
  const [value, set] = useState(on);
  return <Switch aria-label={label} checked={value} onCheckedChange={set} />;
}
const Items = ({ items }: { items: Item[] }) => items.map((item) => {
  const [label, value, detail] = typeof item === 'string' ? [item, ''] : item;
  return <Row key={label} label={label} detail={detail} onClick={typeof value === 'string' ? () => {} : undefined} end={typeof value === 'string' ? <>{value}{more}</> : <Toggle label={label} on={value} />} />;
});

const themes: [string, string, string][] = [['Ink', '#0f0f0f', '#f2f2f2'], ['Ruri', '#0e131c', '#7fa6e8'], ['Matcha', '#10150f', '#9cc48a'], ['Kaki', '#15100d', '#f0875a'], ['Sumire', '#13101a', '#b79cf0'], ['Yoru', '#0b0d12', '#8fa3c8']];
function Theme() {
  const [mode, setMode] = useState<'dark' | 'light' | 'system'>('dark');
  const [theme, pick] = useState('Ink');
  return <><Segments<'dark' | 'light' | 'system'> label="Mode" value={mode} onChange={setMode} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]} />
    <div role="group" aria-label="Color theme" className="grid grid-cols-3 gap-3">{themes.map(([name, base, accent]) => <button key={name} type="button" aria-pressed={theme === name} onClick={() => pick(name)} className="grid gap-2 rounded-surface border-0 bg-transparent p-2 text-xs text-muted aria-pressed:bg-ink/10 aria-pressed:text-ink">
      <span className="flex h-16 items-end gap-1 rounded-field p-3" style={{ background: base }}><span className="h-2 flex-1 rounded-sm" style={{ background: accent }} /><span className="h-2 w-4 rounded-sm" style={{ background: accent, opacity: 0.35 }} /></span>{name}</button>)}</div></>;
}

const states: [Agent, string, string][] = [['claude', 'Ready', 'text-positive'], ['codex', 'Update available', 'text-info'], ['grok', 'Sign in needed', 'text-caution'], ['cursor', 'Not installed', 'text-subtle']];
function extra(id: string): ReactNode {
  if (id === 'appearance') return <Theme />;
  if (id === 'permissions') return <Group label="New threads may">{Object.values(levels).map(({ icon: Icon, label, detail, tone }, index) => <Row key={label} icon={<Icon size={20} className={tone} />} label={label} detail={detail} chosen={index === 0} onClick={() => {}} />)}</Group>;
  if (id === 'instructions') return <><TextareaField label="For every agent" defaultValue="Keep changes small. Run the tests before you finish." rows={5} /><TextareaField label="Commit message prompt" defaultValue="One short line in the imperative." rows={3} /></>;
  if (id === 'providers') return <><Group label="Agents" note="Signing in to an agent happens on the Mac.">{states.map(([agent, state, tone]) => <Row key={agent} icon={<Logo agent={agent} size={20} />} label={agents[agent].name} detail={<span className={tone}>{state}</span>} end={more} onClick={() => {}} />)}</Group>
    <Group><Row label="Notify me about updates" end={<Toggle label="Notify me about updates" on />} /></Group><Button variant="secondary" className="h-12 rounded-field">Check for updates</Button></>;
  return null;
}
function after(id: string): ReactNode {
  if (id === 'devices') return <Button variant="danger" className="h-12 rounded-field">Remove this iPhone</Button>;
  if (id === 'privacy') return <Button variant="danger" className="h-12 rounded-field">Delete all threads</Button>;
  return null;
}

export function Settings() {
  const [page, enter] = useState<string>();
  const [query, search] = useState('');
  const shown = page ? pages[page] : undefined;
  const found = Object.entries(pages).filter(([, { title, groups }]) => `${title} ${JSON.stringify(groups)}`.toLowerCase().includes(query.toLowerCase()));
  const link = (id: string) => { const { title, icon: Icon } = pages[id]!; return <Row key={id} icon={<Icon size={20} />} label={title} end={more} onClick={() => enter(id)} />; };
  return <Sheet tall title={shown?.title ?? 'Settings'} back={page ? () => enter(undefined) : undefined}>
    {page && shown ? <div key={page} className="push grid grid-cols-[minmax(0,1fr)] gap-6">{extra(page)}{shown.groups.map(([label, items, note]) => <Group key={label} label={label} note={note}><Items items={items} /></Group>)}{after(page)}</div>
      : <><SearchField page label="Search settings" value={query} onValueChange={search} />
        {query ? <Group>{found.map(([id]) => link(id))}</Group> : sections.map(([label, ids]) => <Group key={label} label={label}>{ids.map(link)}</Group>)}
        {query && !found.length && <p className="px-4 text-xs text-muted">No setting matches.</p>}</>}
  </Sheet>;
}

export function Extensions() {
  const [tab, setTab] = useState<'installed' | 'available'>('installed');
  const [detail, enter] = useState(false);
  const [name, type] = useState('Ada');
  const [result, run] = useState<string>();
  return <Sheet tall title={detail ? 'Hello Yokai' : 'Extensions'} back={detail ? () => enter(false) : undefined}>
    {detail ? <div className="push grid gap-6">
      <Group><Row label="Enabled" detail="Version 1.0.0, trusted code" end={<Toggle label="Enabled" on />} /></Group>
      <Group label="Tools"><li className="grid gap-4 p-4"><div className="flex items-center gap-3 text-ui"><WrenchIcon size={20} className="text-muted" />Say hello</div>
        <TextField label="Name" value={name} onValueChange={type} />
        <Button variant="primary" className="h-12 rounded-field" disabled={!name} onClick={() => run(`Hello, ${name}!`)}>Run tool</Button>
        {result && <p role="status" className="appear rounded-field bg-ink/6 px-4 py-3 text-xs">{result}</p>}</li></Group>
      <Group label="Views and commands"><Row icon={<BlocksIcon size={20} />} label="Hello Yokai" detail="Opens in the workspace" end={more} onClick={() => {}} /></Group>
      <Group label="More"><Row label="Access" end={more} onClick={() => {}} /><Row label="Logs" end={more} onClick={() => {}} /></Group>
      <Button variant="danger" className="h-12 rounded-field">Remove extension</Button>
    </div> : <><Segments<'installed' | 'available'> label="Extensions" value={tab} onChange={setTab} options={[{ value: 'installed', label: 'Installed' }, { value: 'available', label: 'Available' }]} />
      {tab === 'installed' ? <Group><Row icon={<BlocksIcon size={20} />} label="Hello Yokai" detail="A tool, a view and a command" end={more} onClick={() => enter(true)} /></Group>
        : <><Group label="~/Developer/extensions"><Row icon={<BlocksIcon size={20} />} label="Pull request review" detail="Not installed" end={more} onClick={() => {}} /></Group><Button variant="secondary" className="h-12 rounded-field">Add folder</Button></>}</>}
  </Sheet>;
}
