import { agentProviderNames, defaultPreferences, externalAgentProvider, offeredNativeAgents } from '@yokai/workbench-contract';
import type { Preferences } from '@yokai/workbench-contract';
import { Button, CopyButton } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { usePreferences, useSetPreferences } from '../../../app/preferences';
import { remote, workbenchClient } from '../../../platform/client';
import { useProjects } from '../../projects';
import { useAgentSnapshot } from '../../sessions';
import { useShortcuts } from '../../shortcuts/store';
import { Choice, Segments, Toggle } from '../components/rows';
import type { Option, SettingGroup, SettingRow } from '../components/rows';
import { useThemeRows } from '../components/theme-rows';
import type { PageId } from '../model/pages';
import { useAppAction, useAppInfo } from './app-queries';

type Key = keyof Preferences;
type Of<T> = { [K in Key]: Preferences[K] extends T ? K : never }[Key];

const notifyOptions = [
  { value: 'unfocused' as const, label: 'Only when unfocused' }, { value: 'always' as const, label: 'Always' },
  { value: 'never' as const, label: 'Never' },
];
export const accessOptions = [
  { value: 'ask' as const, label: 'Ask' }, { value: 'edit' as const, label: 'Accept edits' }, { value: 'auto' as const, label: 'Auto' },
];
export const agentOptions = [...externalAgentProvider.options, ...offeredNativeAgents]
  .map((value) => ({ value, label: agentProviderNames[value] }));

function megabytes(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Every row the pages draw from plain data, so a page and search show the same control. Data only one page needs is
 * read when that page or search is open.
 */
export function useSettingGroups(page: PageId | 'search') {
  const preferences = usePreferences();
  const save = useSetPreferences();
  const layout = useLayout();
  const projects = useProjects().data ?? [];
  const nativeModels = useAgentSnapshot().data?.nativeModels;
  const shows = (id: PageId) => page === id || page === 'search';
  const info = useAppInfo(shows('privacy') || shows('about'));
  const action = useAppAction();
  const themeRows = useThemeRows();
  const desktop = workbenchClient.mode === 'desktop';

  const set = <K extends Key>(key: K, value: Preferences[K]) => save.mutate({ [key]: value });
  const row = (key: Key, label: string, description: string, control: SettingRow['control']): SettingRow => ({
    id: key, label, description, control,
    reset: preferences[key] === defaultPreferences[key] ? undefined : () => set(key, defaultPreferences[key]),
  });
  const toggle = (key: Of<boolean>, label: string, description: string) =>
    row(key, label, description, <Toggle label={label} checked={preferences[key]} onChange={(value) => set(key, value)} />);
  const choice = <K extends Of<string>>(key: K, label: string, description: string, options: Option<Preferences[K] & string>[]) =>
    row(key, label, description, <Choice label={label} value={preferences[key] as Preferences[K] & string} options={options}
      onChange={(value) => set(key, value)} />);
  const segments = <K extends Of<string>>(key: K, label: string, description: string, options: Option<Preferences[K] & string>[]) =>
    row(key, label, description, <Segments label={label} value={preferences[key] as Preferences[K] & string} options={options}
      onChange={(value) => set(key, value)} />);
  const number = (key: 'approvalMinutes' | 'terminalFontSize' | 'terminalScrollback', label: string, description: string,
    options: Option<number>[]) => row(key, label, description, <Choice label={label} value={String(preferences[key])}
    options={options.map((option) => ({ ...option, value: String(option.value) }))} onChange={(value) => set(key, Number(value) as never)} />);
  const local = (id: string, label: string, description: string, checked: boolean, initial: boolean, change: (value: boolean) => void): SettingRow => ({
    id, label, description, control: <Toggle label={label} checked={checked} onChange={change} />,
    reset: checked === initial ? undefined : () => change(initial),
  });
  const button = (id: string, label: string, description: string, text: string, run: () => Promise<string | undefined>,
    disabled = false, danger = false): SettingRow => ({
    id, label, description,
    control: <Button variant={danger ? 'danger' : 'secondary'} aria-label={`${text}: ${label}`} disabled={!desktop || disabled || action.isPending}
      onClick={() => action.mutate(run)}>{text}</Button>,
  });

  async function resetAll() {
    const saved = await workbenchClient.app.resetPreferences();
    if (!saved) return undefined;
    layout.setLeftOpen(true);
    layout.setHomeRightOpen(true);
    layout.setSummaryOpen(false);
    layout.setDiffView('unified');
    layout.resetSidebarWidths();
    useShortcuts.getState().resetAll();
    // Sets the reset values on screen.
    save.mutate(saved);
    return 'Settings are back to their defaults.';
  }

  const startProject = projects.some(({ id }) => id === preferences.newThreadProject) || preferences.newThreadProject === 'none'
    ? preferences.newThreadProject : 'last';
  // A saved agent that is no longer offered is not used, so it is not shown as the choice.
  const startAgent = agentOptions.some(({ value }) => value === preferences.agent) ? preferences.agent : 'last';
  const helperMissing = preferences.helperModel !== 'thread' && !nativeModels?.[preferences.helperModel];
  const version = info.data?.version;

  const groups: Partial<Record<PageId, SettingGroup[]>> = {
    general: [
      { label: 'Startup', rows: [
        choice('openOnLaunch', 'Open on launch', 'What you see when Yokai starts.', [{ value: 'last', label: 'Last thread' }, { value: 'draft', label: 'New draft' }]),
        row('newThreadProject', 'Project for new threads', 'Preselected in the composer.', <Choice label="Project for new threads" value={startProject}
          options={[{ value: 'last', label: 'Last used' }, { value: 'none', label: 'No project' }, ...projects.map(({ id, name }) => ({ value: id, label: name }))]}
          onChange={(value) => set('newThreadProject', value)} />),
      ] },
      { label: 'While an agent works', rows: [
        toggle('keepAwake', 'Keep computer awake', 'Stops the computer sleeping while a turn runs.'),
        toggle('confirmQuit', 'Confirm before quitting', 'Asks when turns are still running.'),
        segments('followUp', 'A message sent during a turn', 'Steer joins the running turn. Queue waits for it to end.',
          [{ value: 'steer', label: 'Steer' }, { value: 'queue', label: 'Queue' }]),
      ] },
      { label: 'Threads', rows: [
        choice('threadTitles', 'Thread titles', 'Generating a title sends one extra request to the agent.',
          [{ value: 'generated', label: 'Generated by the agent' }, { value: 'prompt', label: 'First words of prompt' }]),
        toggle('confirmDelete', 'Confirm before deleting a thread', 'Deleted threads cannot be restored. One with a worktree always asks.'),
      ] },
    ],
    appearance: [
      { label: 'Theme', rows: [
        segments('theme', 'Mode', 'System follows your computer.',
          [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]),
        ...themeRows,
      ] },
      { label: 'Layout', rows: [
        local('leftOpen', 'Show left sidebar', 'The current section’s navigation beside the activity rail.', layout.leftOpen, true, layout.setLeftOpen),
        local('homeRightOpen', 'Show Files on Home', 'The file browser beside new threads.', layout.homeRightOpen, true, layout.setHomeRightOpen),
        local('summaryOpen', 'Show Summary beside threads', 'The card with plan, changes and usage.', layout.summaryOpen, false, layout.setSummaryOpen),
        { id: 'sidebarWidths', label: 'Sidebar widths', description: 'Restore the default widths for both sidebars.',
          control: <Button variant="secondary" disabled={Object.keys(layout.sidebarWidths).length === 0} onClick={layout.resetSidebarWidths}>Reset sidebar widths</Button> },
      ] },
      { label: 'Reading', rows: [
        segments('textSize', 'Conversation text size', 'Messages and replies only.',
          [{ value: 'small', label: 'Small' }, { value: 'default', label: 'Default' }, { value: 'large', label: 'Large' }]),
        { id: 'diffView', label: 'Diff layout', description: 'How edits open in the transcript and Changes.',
          control: <Segments label="Diff layout" value={layout.diffView} options={[{ value: 'unified', label: 'Unified' }, { value: 'split', label: 'Split' }]}
            onChange={layout.setDiffView} />,
          reset: layout.diffView === 'unified' ? undefined : () => layout.setDiffView('unified') },
        toggle('fadeReplies', 'Fade replies in word by word', 'Off shows text as it arrives.'),
        segments('motion', 'Motion', 'Animations across the app.', [{ value: 'system', label: 'Follow system' }, { value: 'reduced', label: 'Reduced' }]),
      ] },
    ],
    notifications: [
      { label: 'Notify me when', rows: [
        choice('notifyDone', 'A turn finishes or fails', 'A system notification with the thread’s title.', notifyOptions),
        choice('notifyAsk', 'An agent needs an answer', 'Approvals, questions and plans. They expire if unanswered.', notifyOptions),
      ] },
      { label: 'How', rows: [
        toggle('notifySound', 'Play a sound', 'With each notification.'),
        toggle('dockBadge', 'Dock badge', 'Count of threads that wait for your answer.'),
        ...(remote ? [] : [button('test', 'Test notification', 'Checks that the system lets Yokai notify you.', 'Send test', async () => {
          await workbenchClient.app.testNotification();
          return 'Sent. If nothing appeared, allow notifications for Yokai in your system settings.';
        })]),
      ] },
    ],
    defaults: [
      { label: 'New thread', rows: [
        row('agent', 'Agent', 'Preselected in the model chip.', <Choice label="Agent" value={startAgent}
          options={[{ value: 'last', label: 'Last used' }, ...agentOptions]} onChange={(value) => set('agent', value)} />),
        toggle('planMode', 'Start in Plan mode', 'For agents that offer it.'),
      ] },
      ...(offeredNativeAgents.length ? [{ label: 'Background requests', rows: [
        choice('helperModel', 'Model for titles and summaries', 'A local model costs nothing to ask.', [
          { value: 'thread', label: 'Same as the thread' },
          ...offeredNativeAgents.flatMap((provider) => {
            const model = nativeModels?.[provider];
            if (model) return [{ value: provider, label: `${agentProviderNames[provider]} · ${model.name}` }];
            return helperMissing && preferences.helperModel === provider
              ? [{ value: provider, label: `${agentProviderNames[provider]} · not configured` }] : [];
          }),
        ]),
      ] }] : []),
    ],
    permissions: [
      { label: 'Approvals', rows: [
        choice('access', 'Access level for new threads', 'Full access is left out on purpose: it is chosen on a thread and never saved.', accessOptions),
        number('approvalMinutes', 'Unanswered approvals expire after', 'Questions expire after the same time.',
          [{ value: 10, label: '10 minutes' }, { value: 30, label: '30 minutes' }, { value: 60, label: '1 hour' }]),
        { id: 'protected', label: 'Paths that always ask under Accept edits',
          description: '.git, .claude, .codex, .cursor, .grok, .agents, .mcp.json', control: <span className="text-xs text-subtle">Fixed</span> },
      ] },
      { label: 'Yokai tools', rows: [
        toggle('shareTools', 'Offer extension tools to agents', 'Every call still asks first. Applies to new agent sessions.'),
        ...(offeredNativeAgents.length ? [toggle('localTools', 'Offer side-effect-free tools to local models', 'Ollama and LM Studio.')] : []),
      ] },
    ],
    instructions: [
      { label: 'Style', rows: [
        choice('replyStyle', 'Reply style', 'Added to your instructions.',
          [{ value: 'default', label: 'Agent default' }, { value: 'concise', label: 'Concise' }, { value: 'detailed', label: 'Detailed' }]),
      ] },
    ],
    editor: [
      { label: 'Files', rows: [
        choice('editor', 'Open files in', 'Used by “Open in editor” on a file preview.', [{ value: 'system', label: 'Default text editor' },
          { value: 'vscode', label: 'VS Code' }, { value: 'cursor', label: 'Cursor' }, { value: 'zed', label: 'Zed' },
          { value: 'windsurf', label: 'Windsurf' }, { value: 'sublime', label: 'Sublime Text' }, { value: 'xcode', label: 'Xcode' }]),
        toggle('wrapLines', 'Wrap long lines', 'In file previews.'),
      ] },
      { label: 'Terminal', rows: [
        number('terminalFontSize', 'Font size', 'Text in the Terminal tab.', [12, 13, 14, 16].map((value) => ({ value, label: `${value} px` }))),
        number('terminalScrollback', 'Scrollback', 'Lines kept per shell.', [5000, 10_000, 50_000].map((value) => ({ value, label: value.toLocaleString('en-US') }))),
        toggle('terminalBlink', 'Blinking cursor', 'In the Terminal tab.'),
      ] },
    ],
    privacy: [
      { label: 'History', rows: [
        { id: 'data', label: 'Threads and settings', description: 'Prompts, replies, commands and diffs are saved as readable text.',
          control: <span className="flex items-center gap-2 text-xs text-subtle">{info.data && megabytes(info.data.dataBytes)}
            {!remote && <Button variant="secondary" aria-label="Show data folder" disabled={!desktop} onClick={() => action.mutate(async () => {
              await workbenchClient.app.showFolder('data');
              return undefined;
            })}>Show folder</Button>}</span> },
        button('export', 'Export threads', 'One Markdown file per thread, in a new folder.', 'Export', async () => {
          const result = await workbenchClient.app.exportThreads();
          return result ? `Exported ${result.count} threads.` : undefined;
        }),
        button('wipe', 'Delete all threads', 'Cannot be undone.', 'Delete', async () => {
          const result = await workbenchClient.app.deleteAllThreads();
          return result ? `Deleted ${result.count} threads.` : undefined;
        }, false, true),
      ] },
      { label: 'Saved tokens', note: 'Kept in macOS Keychain and never shown. Lists the extensions loaded since Yokai opened.',
        rows: info.data?.savedTokens.map(({ id, name, endpoint }) => button('token-' + id, name, endpoint, 'Remove token', async () => {
          const result = await workbenchClient.extensions.updateCredential({ id, action: 'remove' });
          return result === 'removed' ? `Removed the token for ${name}.` : undefined;
        }, false, true)) ?? [] },
    ],
    about: [
      { label: 'Yokai', rows: [
        { id: 'version', label: 'Version', control: <span className="flex items-center gap-2 text-xs text-subtle">{version ?? 'Web preview'}
          {version && <CopyButton label="Copy version" onCopy={() => workbenchClient.agents.copyReplyCode(version)} />}</span> },
        { id: 'diagnostics', label: 'Copy diagnostics', description: 'Versions and provider status. No paths, prompts or tokens.',
          control: <CopyButton label="Copy diagnostics" onCopy={() => workbenchClient.app.copyDiagnostics()} /> },
        ...(remote ? [] : [button('logs', 'Logs', 'Starts and failures, for bug reports.', 'Show folder', async () => {
          await workbenchClient.app.showFolder('logs');
          return undefined;
        })]),
        button('reset', 'Reset all settings', 'Keeps threads, projects, provider setup and tokens.', 'Reset', resetAll, false, true),
      ] },
    ],
  };

  return { groups, message: action.data, error: action.error ?? save.error };
}
