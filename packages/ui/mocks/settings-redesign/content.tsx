import { useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { YokaiMark } from '../../../../apps/web/src/app/yokai-mark';
import { actionList } from '../../../../apps/web/src/features/shortcuts/actions';
import type { ActionId } from '../../../../apps/web/src/features/shortcuts/actions';
import { chordFrom, formatChord, isReserved } from '../../../../apps/web/src/features/shortcuts/chords';
import { defaultCommitPrompt } from '../../../workbench-contract/src/preferences';
import { createTheme, formatTheme, parseTheme, sameTheme, themePresets } from '../../../workbench-contract/src/theme';
import type { ThemeMode, ThemeSeed } from '../../../workbench-contract/src/theme';
import {
  BranchIcon, Button, CheckIcon, ChevronRightIcon, ColorField, CommandIcon, CopyButton, Disclosure, FileTextIcon, FolderIcon, GlobeIcon, HandIcon, IconButton, Input,
  Keycaps, LaptopIcon, LayersIcon, LightningIcon, LockIcon, MessageIcon, Notice, PaletteIcon, PencilIcon, PlugIcon, Radio, RadioGroup, RangeSlider, Segments,
  ShieldIcon, SlidersIcon, StatusLabel, Switch, TerminalIcon, Textarea, TrashIcon,
} from '../../src';
import { withMore } from './more';
import { Choice, Rows } from './parts';
import type { Design, Group, Row } from './parts';
import { Logo, Providers, agents } from './providers';
import type { AgentId, State } from './providers';

export const defaults = {
  openOnLaunch: 'last', keepAwake: true, confirmQuit: true, followUp: 'steer', threadTitles: 'generated', confirmDelete: true,
  notifyDone: 'unfocused', notifyAsk: 'unfocused', notifySound: false, dockBadge: true,
  theme: 'dark', leftOpen: true, homeRightOpen: true, summaryOpen: false, textSize: 'default', diffView: 'unified', fadeReplies: true, motion: 'system',
  notifyUpdates: true, agent: 'last', project: 'last', planMode: false, claude: 'default', codex: 'default', cursor: 'default', grok: 'default',
  access: 'ask', approvalMinutes: '10', shareTools: true, instructions: '', replyStyle: 'default', commitPrompt: defaultCommitPrompt,
  editor: 'system', wrapLines: false, terminalFontSize: '13', terminalScrollback: '10000', terminalBlink: true, remote: false,
  uiFont: 'system', codeFont: 'system', codeSize: '13', width: 'standard', times: 'hover', timeFormat: 'age', work: 'closed', spelling: true, diffWrap: true,
  sidebarSort: 'projects', sidebarWidth: 'regular', peek: 'edge', sidebarAlerts: true, quiet: false, runIn: 'local', branchPrefix: 'yokai/',
  tabWidth: '4', lineNumbers: true, cursorShape: 'block', copyOnSelect: false, optionMeta: false,
  diverged: 'ask', switching: 'ask', fetchEvery: 'never', newFiles: false, pushAfter: false, changesOpen: 'uncommitted', worktreeMerge: 'keep', removeWorktree: true,
  requestDraft: false, requestText: true, requestPrompt: 'Write the title and description of a pull request for the change below. Keep the description short and in Markdown.', requestMethod: 'first', deleteBranch: true,
};
export type Values = typeof defaults;
export const changedValues: Values = { ...defaults, followUp: 'queue', notifySound: true, claude: 'opus', access: 'edit', editor: 'zed', remote: true,
  instructions: 'Keep replies short. Ask before adding a dependency, and run the tests that cover a change before saying it is done.' };

export type PageId = 'general' | 'appearance' | 'conversation' | 'shortcuts' | 'providers' | 'threads' | 'permissions' | 'instructions' | 'projects' | 'git' | 'editor' | 'devices' | 'data';
export const pages: Record<PageId, { title: string; icon: typeof CommandIcon; about?: string }> = {
  general: { title: 'General', icon: SlidersIcon },
  appearance: { title: 'Appearance', icon: PaletteIcon, about: 'Saved on this device.' },
  conversation: { title: 'Conversation', icon: MessageIcon, about: 'How messages, replies and agent work look.' },
  shortcuts: { title: 'Shortcuts', icon: CommandIcon, about: 'Select a key to change it. Escape cancels and Delete removes it.' },
  providers: { title: 'Providers', icon: PlugIcon, about: 'Agents that can answer in a thread.' },
  threads: { title: 'New threads', icon: LayersIcon, about: 'What a thread starts with. Each thread can still change it.' },
  permissions: { title: 'Permissions', icon: ShieldIcon, about: 'What agents may do before asking. Agents also apply their own rules.' },
  instructions: { title: 'Instructions', icon: FileTextIcon, about: 'Added for every agent. Project files such as AGENTS.md still apply.' },
  projects: { title: 'Projects', icon: FolderIcon, about: 'Open a project to override the defaults for it.' },
  git: { title: 'Git', icon: BranchIcon, about: 'What the buttons in Changes and Pull requests do. Your own Git configuration still applies.' },
  editor: { title: 'Editor and terminal', icon: TerminalIcon },
  devices: { title: 'Devices', icon: LaptopIcon, about: 'Use this Mac from a phone or browser, or pair it with other Macs.' },
  data: { title: 'Data and support', icon: LockIcon, about: 'Threads and settings are stored on this computer.' },
};
export const sections: { label: string; ids: PageId[] }[] = [
  { label: 'App', ids: ['general', 'appearance', 'conversation', 'shortcuts'] },
  { label: 'Agents', ids: ['providers', 'threads', 'permissions', 'instructions'] },
  { label: 'Workspace', ids: ['projects', 'git', 'editor'] },
  { label: 'System', ids: ['devices', 'data'] },
];

export type Ask = { title: string; text: string; confirm: string; done(): void };
interface Context {
  design: Design;
  values: Values; set(patch: Partial<Values>): void; state: State; say(text: string): void; ask(question: Ask): void;
  mode: ThemeMode; seed: ThemeSeed; setSeed(seed: ThemeSeed): void;
}
type KeyOf<T> = { [K in keyof Values]: Values[K] extends T ? K : never }[keyof Values];

const notify = [['unfocused', 'Only when unfocused'], ['always', 'Always'], ['never', 'Never']] as const;
const models: Record<AgentId, readonly (readonly [string, string])[]> = {
  claude: [['default', 'Agent default'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']], codex: [['default', 'Agent default'], ['codex', 'Codex']],
  cursor: [['default', 'Agent default']], grok: [['default', 'Agent default']],
};
const levels = [
  { value: 'ask', name: 'Ask', text: 'Asks before editing or running', Icon: HandIcon },
  { value: 'edit', name: 'Accept edits', text: 'Edits project files without asking', Icon: PencilIcon },
  { value: 'auto', name: 'Auto', text: 'The agent decides what to ask', Icon: LightningIcon },
];
const projectList = [['Yokai', '~/Repositories/yokai', '24 threads'], ['Storefront', '~/Repositories/storefront, ~/Repositories/storefront-api', '9 threads'],
  ['Quarterly infrastructure migration and observability cleanup', '~/Work/platform/infrastructure-migration', '1 thread']] as const;

/** Every page as plain groups, so a page, the whole list and search show the same control. */
export function useContent(context: Context): Record<PageId, Group[]> {
  const { design, values, set, state, say, ask, mode, seed, setSeed } = context;
  const [chords, setChords] = useState<Partial<Record<ActionId, string>>>({});
  const [recording, setRecording] = useState<ActionId>();
  const [warning, setWarning] = useState<{ id: ActionId; text: string }>();
  const [done, setDone] = useState<Record<string, string>>({});
  const [trusted, setTrusted] = useState(['~/Repositories/yokai', '~/Repositories/storefront']);
  const [devices, setDevices] = useState(['iPhone', 'Safari on iPad']);
  const first = state === 'first';

  const back = (key: keyof Values) => values[key] === defaults[key] ? undefined : () => set({ [key]: defaults[key] });
  const row = (key: keyof Values, label: string, text: string | undefined, control: ReactNode): Row => ({ id: key, label, text, control, reset: back(key) });
  const toggle = (key: KeyOf<boolean>, label: string, text?: string) =>
    row(key, label, text, <Switch aria-label={label} checked={values[key]} onCheckedChange={(on) => set({ [key]: on })} />);
  const choice = (key: KeyOf<string>, label: string, text: string | undefined, options: readonly (readonly [string, string])[]) =>
    row(key, label, text, <Choice label={label} value={values[key]} options={options} onChange={(value) => set({ [key]: value })} />);
  const segments = (key: KeyOf<string>, label: string, text: string | undefined, options: readonly (readonly [string, string])[], icons?: { value: string; label: string; icon: ReactNode }[]) =>
    row(key, label, text, <Segments label={label} value={values[key]} options={icons ?? options.map(([value, name]) => ({ value, label: name }))} onChange={(value) => set({ [key]: value })} />);
  const button = (id: string, label: string, text: string, action: string, result: string, danger?: Omit<Ask, 'done'>): Row => ({
    id, label, text: done[id] ? <span role="status">{done[id]}</span> : text,
    control: <Button variant={danger ? 'danger' : 'secondary'} aria-label={`${action}: ${label}`}
      onClick={() => { const finish = () => setDone({ ...done, [id]: result }); if (danger) ask({ ...danger, done: finish }); else finish(); }}>{action}</Button>,
  });
  const empty = (text: string) => <p className="m-0 py-3 text-ui text-muted">{text}</p>;

  function record(id: ActionId, event: KeyboardEvent) {
    if (event.key === 'Tab') return setRecording(undefined);
    event.preventDefault();
    event.stopPropagation();
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    const bare = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
    if (bare && event.key === 'Escape') return setRecording(undefined);
    const clear = bare && (event.key === 'Backspace' || event.key === 'Delete');
    const chord = clear ? '' : chordFrom(event.nativeEvent, true, id);
    if (chord === undefined) return setWarning({ id, text: 'Hold ⌘, ⌃ or ⌥ with another key.' });
    setRecording(undefined);
    const holder = chord && actionList.find((action) => action.id !== id && (chords[action.id] ?? action.chord) === chord);
    if (chord && isReserved(chord)) return setWarning({ id, text: `${formatChord(chord, true)} is kept for the system.` });
    if (holder) return setWarning({ id, text: `${formatChord(chord, true)} is used by ${holder.label}.` });
    setWarning(undefined);
    setChords({ ...chords, [id]: chord });
  }

  const content: Record<PageId, Group[]> = {
    conversation: [],
    git: [],
    general: [
      { label: 'Startup', rows: [segments('openOnLaunch', 'Open on launch', undefined, [['last', 'Last thread'], ['draft', 'New draft']])] },
      { label: 'While an agent works', rows: [
        segments('followUp', 'A message sent during a turn', 'Steer joins the running turn. Queue waits for it to end.', [['steer', 'Steer'], ['queue', 'Queue']]),
        toggle('keepAwake', 'Keep computer awake'),
        toggle('confirmQuit', 'Confirm before quitting', 'Only when turns are still running.'),
      ] },
      { label: 'Notifications', rows: [
        choice('notifyDone', 'A turn finishes or fails', undefined, notify),
        choice('notifyAsk', 'An agent needs an answer', 'Approvals, questions and plans. They expire if unanswered.', notify),
        toggle('notifySound', 'Play a sound'),
        toggle('dockBadge', 'Dock badge', 'Counts the threads that wait for your answer.'),
        button('test', 'Test notification', 'Checks that the system lets Yokai notify you.', 'Send test', 'Sent. If nothing appeared, allow Yokai in your system settings.'),
      ] },
      { label: 'Threads', rows: [
        choice('threadTitles', 'Thread titles', 'Generating a title sends one extra request to the agent.', [['generated', 'Generated by the agent'], ['prompt', 'First words of prompt']]),
        toggle('confirmDelete', 'Confirm before deleting a thread', 'Deleted threads cannot be restored. One with a worktree always asks.'),
      ] },
    ],
    appearance: [
      { label: 'Theme', rows: [
        segments('theme', 'Mode', undefined, [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']]),
        { id: 'themes', label: 'Color theme', text: `For ${mode} mode. ${mode === 'dark' ? 'Light' : 'Dark'} mode has its own.`, words: 'base accent contrast share customize ink ruri matcha kaki sumire yoru',
          reset: sameTheme(seed, themePresets[0]![mode]) ? undefined : () => setSeed(themePresets[0]![mode]),
          below: <div className="grid gap-3">
            <Tiles mode={mode} seed={seed} onChange={setSeed} />
            <Disclosure className="-mx-2" summary={<span className="text-ui font-medium">Customize</span>}>
              <div className="px-2"><Rows rows={[
                { id: 'base', label: 'Base color', text: 'Surfaces, lines and grays.', control: <ColorField label="Base color" value={seed.base} onChange={(base) => setSeed({ ...seed, base })} /> },
                { id: 'accent', label: 'Accent color', text: 'Main buttons, links and selected tabs.', control: <ColorField label="Accent color" value={seed.accent} onChange={(accent) => setSeed({ ...seed, accent })} /> },
                { id: 'contrast', label: 'Contrast', control: <RangeSlider label="Contrast" value={seed.contrast} onChange={(contrast) => setSeed({ ...seed, contrast })} /> },
                { id: 'share', label: 'Share theme', text: 'Copy it as text, or paste one.', control: <>
                  <Input aria-label="Paste a theme" placeholder={formatTheme(seed)} className="ui-input h-8 w-52 px-3 font-mono text-xs"
                    onValueChange={(text) => { const theme = parseTheme(text); if (theme?.mode === mode) setSeed(theme.seed); }} />
                  <CopyButton label="Copy theme" onCopy={() => navigator.clipboard.writeText(formatTheme(seed))} /></> },
              ]} /></div>
            </Disclosure>
          </div> },
      ] },
      { label: 'Reading', rows: [
        segments('textSize', 'Conversation text size', undefined, [['small', 'Small'], ['default', 'Default'], ['large', 'Large']]),
        segments('diffView', 'Diff layout', undefined, [['unified', 'Unified'], ['split', 'Split']]),
        toggle('fadeReplies', 'Fade replies in word by word'),
        segments('motion', 'Motion', undefined, [['system', 'Follow system'], ['reduced', 'Reduced']]),
      ] },
      { label: 'Layout', rows: [
        toggle('leftOpen', 'Show left sidebar'),
        toggle('homeRightOpen', 'Show Files on Home'),
        toggle('summaryOpen', 'Show Summary beside threads', 'The card with plan, changes and usage.'),
        button('widths', 'Sidebar widths', 'Restores the default width of both sidebars.', 'Reset', 'Both sidebars have their default width.'),
      ] },
    ],
    shortcuts: [...new Set(actionList.map(({ group }) => group))].map((group): Group => ({
      label: group, tight: true, rows: actionList.filter((action) => action.group === group).map(({ id, label, chord: initial }): Row => {
        const chord = chords[id] ?? initial;
        const shown = chord ? formatChord(chord, true) : '';
        return { id, label, words: `${shown} ${chord ?? ''}`,
          reset: chords[id] === undefined ? undefined : () => setChords(Object.fromEntries(Object.entries(chords).filter(([key]) => key !== id))),
          below: warning?.id === id && <Notice form="line" tone="caution">{warning.text}</Notice>,
          control: <Button variant="ghost" className="-me-1 min-w-16 justify-end px-1!" aria-label={`Change shortcut for ${label}, ${shown || 'not set'}`}
            onClick={() => { setWarning(undefined); setRecording(id); }} onBlur={() => setRecording(undefined)} onKeyDown={recording === id ? (event) => record(id, event) : undefined}>
            {recording === id ? <span className="text-xs text-muted">Press keys</span> : shown ? <Keycaps size="md" keys={shown} /> : <span className="text-xs text-subtle">Not set</span>}
          </Button> };
      }),
    })),
    providers: [
      { label: 'Agents', full: true, words: agents.map(({ name }) => name).join(' ') + ' executable install sign in version', body: <Providers key={state} design={design === 'e' || design === 'f' ? 'c' : design} state={state} say={say} /> },
      { label: 'Updates', rows: [
        toggle('notifyUpdates', 'Notify me about updates', 'Checks when Yokai starts and once a day.'),
        button('check', 'Provider versions', first ? 'Not checked for updates yet.' : 'Checked 2 hours ago.', 'Check now', 'Checked just now.'),
      ] },
    ],
    threads: [
      { label: 'Start with', rows: [
        choice('agent', 'Agent', undefined, [['last', 'Last used'], ...agents.map(({ id, name }) => [id, name] as const)]),
        choice('project', 'Project', undefined, [['last', 'Last used'], ['none', 'No project'], ...(first ? [] : projectList.map(([name]) => [name, name] as const))]),
        toggle('planMode', 'Plan mode', 'For agents that offer it.'),
      ] },
      { label: 'Model by agent', ...(first ? { body: empty('Set up an agent under Providers to choose its model.') }
        : { rows: agents.filter(({ id }) => id === 'claude' || id === 'codex').map(({ id, name }) => ({ ...choice(id, name, undefined, models[id]), icon: <Logo id={id} /> })) }) },
    ],
    permissions: [
      { label: 'Access level', note: 'For new threads. Full access is chosen on a thread and never saved.', words: 'ask accept edits auto approvals', body: <RadioGroup aria-label="Access level" value={values.access}
        onValueChange={(access) => { if (typeof access === 'string') set({ access }); }} className="-mx-2 grid gap-0.5 py-1">
        {levels.map(({ value, name, text, Icon }) => <Radio key={value} value={value} aria-label={`${name}. ${text}`}
          className="ui-press flex h-auto min-h-12 w-full items-center justify-start gap-3 rounded-control border-0 bg-transparent px-2 py-1 text-start hover:bg-raised aria-checked:bg-transparent aria-checked:hover:bg-raised">
          <Icon size={16} className="shrink-0 text-muted" />
          <span className="grid min-w-0 flex-1"><span className="text-ui font-medium text-ink">{name}</span><span className="text-xs text-muted">{text}</span></span>
          {values.access === value && <CheckIcon size={16} className="shrink-0 text-ink" />}
        </Radio>)}
      </RadioGroup> },
      { label: 'Approvals', rows: [
        choice('approvalMinutes', 'Unanswered approvals expire after', 'Questions expire after the same time.', [['10', '10 minutes'], ['30', '30 minutes'], ['60', '1 hour']]),
        { id: 'protected', label: 'Paths that always ask under Accept edits', text: <span className="font-mono">.git, .claude, .codex, .cursor, .grok, .agents, .mcp.json</span> },
        toggle('shareTools', 'Offer extension tools to agents', 'Every call still asks first. Applies to new agent sessions.'),
      ] },
      { label: 'Trusted folders', note: 'A trusted folder’s hooks, MCP servers and permission rules can run. You are asked before one is added.', words: 'revoke trust',
        ...(first || !trusted.length ? { body: empty('No folder is trusted yet') } : { rows: trusted.map((folder): Row => ({ id: folder, label: folder, icon: <FolderIcon size={16} />,
          control: <Button variant="danger" aria-label={`Revoke ${folder}`} onClick={() => ask({ title: 'Revoke trust?', confirm: 'Revoke',
            text: `Agents will ask again before running in ${folder}. Turns running there now are stopped.`, done: () => setTrusted(trusted.filter((item) => item !== folder)) })}>Revoke</Button> })) }) },
    ],
    instructions: [
      { label: 'Your instructions', note: 'Sent with the first message of each agent session.', words: 'prompt', field: true, body: <div className={design === 'a' ? 'py-3' : ''}><Textarea className={design === 'a' ? undefined : 'block w-full rounded-none! px-4!'} aria-label="Your instructions" rows={7} value={values.instructions}
        placeholder="For example: keep replies short, and ask before adding a dependency." onValueChange={(instructions) => set({ instructions })} /></div> },
      { label: 'Replies', rows: [choice('replyStyle', 'Reply style', undefined, [['default', 'Agent default'], ['concise', 'Concise'], ['detailed', 'Detailed']])] },
      { label: 'Commit messages', note: 'Used when the agent writes one. Sent with the changes you checked.', words: 'prompt git',
        action: values.commitPrompt === defaults.commitPrompt ? undefined : <Button variant="secondary" onClick={() => set({ commitPrompt: defaults.commitPrompt })}>Use the default</Button>,
        field: true, body: <div className={design === 'a' ? 'py-3' : ''}><Textarea className={design === 'a' ? undefined : 'block w-full rounded-none! px-4!'} aria-label="Commit message prompt" rows={4} value={values.commitPrompt} onValueChange={(commitPrompt) => set({ commitPrompt })} /></div> },
    ],
    projects: [{ label: 'All projects', full: true, words: projectList.flat().join(' '),
      ...(first ? { body: empty('No projects yet. Add one to give its threads shared folders.') } : { rows: projectList.map(([name, folders, count]): Row => ({ id: name, label: name, text: folders, icon: <FolderIcon size={16} />,
        onOpen: () => say(`Opens ${name}`), control: <><span className="text-xs text-subtle">{count}</span><ChevronRightIcon size={12} className="text-subtle" /></> })) }) }],
    editor: [
      { label: 'Files', rows: [
        choice('editor', 'Open files in', undefined, [['system', 'Default text editor'], ['vscode', 'VS Code'], ['cursor', 'Cursor'], ['zed', 'Zed'], ['xcode', 'Xcode']]),
        toggle('wrapLines', 'Wrap long lines', 'In file previews.'),
      ] },
      { label: 'Terminal', rows: [
        choice('terminalFontSize', 'Font size', undefined, ['12', '13', '14', '16'].map((size) => [size, `${size} px`] as const)),
        choice('terminalScrollback', 'Scrollback', 'Lines kept per shell.', [['5000', '5,000'], ['10000', '10,000'], ['50000', '50,000']]),
        toggle('terminalBlink', 'Blinking cursor'),
      ] },
    ],
    devices: [
      { label: 'Remote access', rows: [
        toggle('remote', 'Allow paired devices to connect', values.remote ? 'Closing the window keeps Yokai running. Quitting stops remote access.' : 'For devices on the same network as this Mac. A laptop also accepts connections on other private networks it joins.'),
        ...(values.remote ? [{ id: 'address', label: 'Address', text: <span className="font-mono">https://192.168.1.24:7443</span>,
          control: <CopyButton label="Copy address" onCopy={() => navigator.clipboard.writeText('https://192.168.1.24:7443')} /> }] : []),
      ] },
      ...(values.remote ? [{ label: 'Paired devices', words: 'phone', action: <Button variant="secondary" onClick={() => say('Opens the pairing code')}>Add device</Button>,
        ...(first || !devices.length ? { body: empty('No devices yet. Add one to show a code for its camera.') } : { rows: devices.map((name, at): Row => ({ id: name, label: name, text: at ? 'Paired last week · Used yesterday' : 'Paired 3 days ago · Used 2 minutes ago', icon: <GlobeIcon size={16} />,
          control: <IconButton label={`Remove ${name}`} onClick={() => ask({ title: 'Remove this device?', confirm: 'Remove', text: `${name} can no longer connect to this Mac until it is paired again.`,
            done: () => setDevices(devices.filter((item) => item !== name)) })}><TrashIcon size={16} /></IconButton> })) }) }] : []),
      { label: 'Other Macs', words: 'machine ssh pair', action: <Button variant="secondary" onClick={() => say('Opens Add machine')}>Add Mac</Button>,
        ...(first ? { body: empty('No other Macs yet. Pair one that runs Yokai.') } : { rows: [{ id: 'mini', label: 'Mac mini', text: <span className="font-mono">mac-mini.local:7443</span>, icon: <LaptopIcon size={16} />,
          control: <><StatusLabel indicator={state === 'failed' ? 'failed' : 'on'}>{state === 'failed' ? 'Offline' : 'Connected'}</StatusLabel>
            <IconButton label="Remove Mac mini" onClick={() => say('Asks before removing')}><TrashIcon size={16} /></IconButton></> }] }) },
    ],
    data: [
      { label: 'Your data', rows: [
        button('folder', 'Threads and settings', `${first ? '62 KB' : '48.2 MB'} of readable text: prompts, replies, commands and diffs.`, 'Show folder', 'Opened in Finder.'),
        button('export', 'Export threads', 'One Markdown file per thread, in a new folder.', 'Export', first ? 'There are no threads to export.' : 'Exported 34 threads.'),
      ] },
      { label: 'Support', rows: [
        { id: 'version', label: 'Version', text: 'Yokai 0.1.0', control: <CopyButton label="Copy version" onCopy={() => navigator.clipboard.writeText('0.1.0')} /> },
        { id: 'diagnostics', label: 'Diagnostics', text: 'Versions and provider status. No paths, prompts or tokens.', control: <CopyButton label="Copy diagnostics" onCopy={() => navigator.clipboard.writeText('Yokai 0.1.0')} /> },
        button('logs', 'Logs', 'Starts and failures, for bug reports.', 'Show folder', 'Opened in Finder.'),
      ] },
      { label: 'Saved tokens', note: 'Kept in macOS Keychain and never shown.', ...(first ? { body: empty('No extension has saved a token') } : { rows: [
        button('gitlab', 'GitLab', 'https://gitlab.com/api/v4', 'Remove token', 'Token removed.', { title: 'Remove the GitLab token?', text: 'GitLab stops working until you set a new one.', confirm: 'Remove token' })] }) },
      { label: 'Reset and delete', rows: [
        button('reset', 'Reset all settings', 'Keeps threads, projects, provider setup and tokens.', 'Reset', 'Settings are back to their defaults.', { title: 'Reset all settings?', text: 'Threads, projects, provider setup and tokens are kept.', confirm: 'Reset' }),
        button('wipe', 'Delete all threads', 'Cannot be undone.', 'Delete', 'Deleted 34 threads.', { title: 'Delete all threads?', text: 'Every thread is deleted from this computer. This cannot be undone.', confirm: 'Delete' }),
      ] },
    ],
  };
  return design === 'e' || design === 'f' ? withMore(content, { design, values, set, row, toggle, choice, segments, state, say }) : content;
}

const previews = new Map(themePresets.flatMap((preset) => (['dark', 'light'] as const).map((mode) => [preset.id + mode,
  Object.fromEntries(Object.entries(createTheme(preset[mode], mode).colors).map(([name, color]) => [`--color-${name}`, color])) as CSSProperties])));

function Tiles({ mode, seed, onChange }: { mode: ThemeMode; seed: ThemeSeed; onChange(seed: ThemeSeed): void }) {
  return <RadioGroup aria-label="Color theme" value={themePresets.find((preset) => sameTheme(preset[mode], seed))?.id ?? ''} className="-mx-2 grid grid-cols-3 gap-1"
    onValueChange={(id) => { const preset = themePresets.find((item) => item.id === id); if (preset) onChange(preset[mode]); }}>
    {themePresets.map(({ id, name }) => <Radio key={id} value={id} aria-label={name}
      className="ui-press grid h-auto w-full min-w-0 grid-cols-1 place-items-stretch gap-2 rounded-field border-0 bg-transparent p-2 text-start text-xs text-muted hover:bg-raised aria-checked:bg-selected aria-checked:font-semibold aria-checked:text-ink">
      <span aria-hidden="true" style={previews.get(id + mode)} className="flex h-14 min-w-0 overflow-hidden rounded-control bg-canvas">
        <span className="grid w-1/4 content-start gap-1 bg-sidebar p-2"><span className="h-1 rounded-sm bg-subtle" /><span className="h-1 rounded-sm bg-edge" /></span>
        <span className="grid flex-1 place-items-center text-primary"><YokaiMark size={24} /></span>
      </span>
      <span>{name}</span>
    </Radio>)}
  </RadioGroup>;
}
