import { agentProviderNames, defaultPreferences, externalAgentProvider, offeredNativeAgents } from '@yokai/workbench-contract';
import type { Preferences } from '@yokai/workbench-contract';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button, CopyButton, Notice, Switch, BellIcon, FolderIcon, ExportIcon, UndoIcon, TrashIcon, MoonIcon, SunIcon, MonitorIcon, UnifiedViewIcon, SplitViewIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { usePreferences, useSetPreferences } from '../../../app/preferences';
import { remote, workbenchClient } from '../../../platform/client';
import { useProjects } from '../../projects';
import { useWorkbench } from '../../workbench';
import { useAgentSnapshot } from '../../sessions';
import { useShortcutGroups } from './use-shortcut-groups';
import { useShortcuts } from '../../shortcuts/store';
import { AccessChoice } from '../components/access-choice';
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

const protectedPaths = '.git, .claude, .codex, .cursor, .grok, .agents, .mcp.json';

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
  const info = useAppInfo(shows('data'));
  const action = useAppAction();
  /** The row whose button was pressed last. It says how that went. */
  const [acted, setActed] = useState<string>();
  const shortcuts = useShortcutGroups();
  const themeRows = useThemeRows(page === 'search');
  const desktop = workbenchClient.mode === 'desktop';
  const gitlab = useWorkbench().data?.extensions.find((extension) => extension.id === 'yokai.gitlab');
  const gitlabOn = Boolean(gitlab && gitlab.status !== 'disabled');
  const setGitlab = useMutation({ mutationFn: () => gitlab
    ? workbenchClient.extensions.setEnabled({ id: gitlab.id, enabled: !gitlabOn }) : workbenchClient.extensions.enableGitLab() });

  const set = <K extends Key>(key: K, value: Preferences[K]) => save.mutate({ [key]: value });
  const row = (key: Key, label: string, description: string | undefined, control: SettingRow['control']): SettingRow => ({
    id: key, label, description, control,
    reset: preferences[key] === defaultPreferences[key] ? undefined : () => set(key, defaultPreferences[key]),
  });
  const toggle = (key: Of<boolean>, label: string, description?: string) =>
    row(key, label, description, <Toggle label={label} checked={preferences[key]} onChange={(value) => set(key, value)} />);
  const choice = <K extends Of<string>>(key: K, label: string, description: string | undefined, options: Option<Preferences[K] & string>[]) =>
    row(key, label, description, <Choice label={label} value={preferences[key] as Preferences[K] & string} options={options}
      onChange={(value) => set(key, value)} />);
  const segments = <K extends Of<string>>(key: K, label: string, description: string | undefined, options: Option<Preferences[K] & string>[]) =>
    row(key, label, description, <Segments label={label} value={preferences[key] as Preferences[K] & string} options={options}
      onChange={(value) => set(key, value)} />);
  const number = (key: 'approvalMinutes' | 'terminalFontSize' | 'terminalScrollback', label: string, description: string | undefined,
    options: Option<number>[]) => row(key, label, description, <Choice label={label} value={String(preferences[key])}
    options={options.map((option) => ({ ...option, value: String(option.value) }))} onChange={(value) => set(key, Number(value) as never)} />);
  const local = (id: string, label: string, description: string | undefined, checked: boolean, initial: boolean, change: (value: boolean) => void): SettingRow => ({
    id, label, description, control: <Toggle label={label} checked={checked} onChange={change} />,
    reset: checked === initial ? undefined : () => change(initial),
  });
  const button = (id: string, label: string, description: string, icon: ReactNode, text: string, run: () => Promise<string | undefined>, danger = false): SettingRow => ({
    id, label, words: description,
    description: <span role="status">{(acted === id && action.data) || description}</span>,
    below: acted === id && action.error && <Notice form="line">{action.error.message}</Notice>,
    control: <Button variant={danger ? 'danger' : 'secondary'} aria-label={`${text}: ${label}`} disabled={!desktop || action.isPending}
      onClick={() => { setActed(id); action.mutate(run); }}>{icon}{text}</Button>,
  });

  async function resetAll() {
    const saved = await workbenchClient.app.resetPreferences();
    if (!saved) return undefined;
    layout.setLeftOpen(true);
    layout.setHomeRightOpen(false);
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
  const dataText = `${info.data ? megabytes(info.data.dataBytes) + ' of readable text' : 'Readable text'}: prompts, replies, commands and diffs.`;

  const groups: Partial<Record<PageId, SettingGroup[]>> = {
    general: [
      { label: 'Startup', rows: [
        segments('openOnLaunch', 'Open on launch', undefined, [{ value: 'last', label: 'Last thread' }, { value: 'draft', label: 'New draft' }]),
      ] },
      { label: 'While an agent works', rows: [
        segments('followUp', 'A message sent during a turn', 'Steer joins the running turn. Queue waits for it to end.',
          [{ value: 'steer', label: 'Steer' }, { value: 'queue', label: 'Queue' }]),
        toggle('keepAwake', 'Keep computer awake'),
        toggle('confirmQuit', 'Confirm before quitting', 'Only when turns are still running.'),
      ] },
      { label: 'Notifications', rows: [
        choice('notifyDone', 'A turn finishes or fails', undefined, notifyOptions),
        choice('notifyAsk', 'An agent needs an answer', 'Approvals, questions and plans. They expire if unanswered.', notifyOptions),
        toggle('notifySound', 'Play a sound'),
        toggle('dockBadge', 'Dock badge', 'Counts the threads that wait for your answer.'),
        ...(remote ? [] : [button('test', 'Test notification', 'Checks that the system lets Yokai notify you.', <BellIcon size={16} />, 'Send test', async () => {
          await workbenchClient.app.testNotification();
          return 'Sent. If nothing appeared, allow notifications for Yokai in your system settings.';
        })]),
      ] },
      { label: 'Threads', rows: [
        choice('threadTitles', 'Thread titles', 'Generating a title sends one extra request to the agent.',
          [{ value: 'generated', label: 'Generated by the agent' }, { value: 'prompt', label: 'First words of prompt' }]),
        toggle('confirmDelete', 'Confirm before deleting a thread', 'Deleted threads cannot be restored. One with a worktree always asks.'),
      ] },
    ],
    appearance: [
      { label: 'Theme', rows: [
        segments('theme', 'Mode', undefined,
          [{ value: 'dark', label: 'Dark', icon: <MoonIcon size={16} /> }, { value: 'light', label: 'Light', icon: <SunIcon size={16} /> },
            { value: 'system', label: 'System', icon: <MonitorIcon size={16} /> }]),
        ...themeRows,
      ] },
      { label: 'Reading', rows: [
        segments('textSize', 'Conversation text size', undefined,
          [{ value: 'small', label: 'Small' }, { value: 'default', label: 'Default' }, { value: 'large', label: 'Large' }]),
        { id: 'diffView', label: 'Diff layout',
          control: <Segments label="Diff layout" value={layout.diffView} options={[
            { value: 'unified', label: 'Unified', icon: <UnifiedViewIcon size={16} /> }, { value: 'split', label: 'Split', icon: <SplitViewIcon size={16} /> }]}
            onChange={layout.setDiffView} />,
          reset: layout.diffView === 'unified' ? undefined : () => layout.setDiffView('unified') },
        toggle('fadeReplies', 'Fade replies in word by word'),
        segments('motion', 'Motion', undefined, [{ value: 'system', label: 'Follow system' }, { value: 'reduced', label: 'Reduced' }]),
      ] },
      { label: 'Layout', rows: [
        local('leftOpen', 'Show left sidebar', undefined, layout.leftOpen, true, layout.setLeftOpen),
        local('homeRightOpen', 'Show Files on Home', undefined, layout.homeRightOpen, false, layout.setHomeRightOpen),
        local('summaryOpen', 'Show Summary beside threads', 'The card with plan, changes and usage.', layout.summaryOpen, false, layout.setSummaryOpen),
        { id: 'sidebarWidths', label: 'Sidebar widths', description: 'Restores the default width of both sidebars.',
          control: <Button variant="secondary" disabled={Object.keys(layout.sidebarWidths).length === 0} aria-label="Reset sidebar widths" onClick={layout.resetSidebarWidths}><UndoIcon size={16} />Reset</Button> },
      ] },
    ],
    shortcuts,
    tools: [{ label: 'Agents', rows: [
        toggle('shareTools', 'Offer MCP tools to agents', 'Every call still asks first. Applies to new agent sessions.'),
        ...(offeredNativeAgents.length ? [toggle('localTools', 'Offer MCP tools to local models', 'Ollama and LM Studio.')] : []),
        ...(remote ? [] : [{ id: 'gitlab', label: 'GitLab pane', description: 'Show merge requests and pipelines beside a thread.',
          control: <Switch aria-label="GitLab pane" checked={gitlabOn} readOnly={setGitlab.isPending} onCheckedChange={() => setGitlab.mutate()} />,
          below: setGitlab.error ? <Notice form="line">{setGitlab.error.message}</Notice> : undefined }]),
    ] }],
    providers: [
      { label: 'Updates', rows: [toggle('notifyUpdates', 'Notify me about updates', 'Checks when Yokai starts and once a day.')] },
    ],
    threads: [
      { label: 'Start with', rows: [
        row('agent', 'Agent', undefined, <Choice label="Agent" value={startAgent}
          options={[{ value: 'last', label: 'Last used' }, ...agentOptions]} onChange={(value) => set('agent', value)} />),
        row('newThreadProject', 'Project', undefined, <Choice label="Project" value={startProject}
          options={[{ value: 'last', label: 'Last used' }, { value: 'none', label: 'No project' }, ...projects.map(({ id, name }) => ({ value: id, label: name }))]}
          onChange={(value) => set('newThreadProject', value)} />),
        toggle('planMode', 'Plan mode', 'For agents that offer it.'),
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
      { label: 'Access level', note: 'For new threads. Full access is chosen on a thread and never saved.', rows: [], words: 'ask accept edits auto approvals',
        body: <AccessChoice value={preferences.access} onChange={(value) => set('access', value)} /> },
      { label: 'Approvals', rows: [
        number('approvalMinutes', 'Unanswered approvals expire after', 'Questions expire after the same time.',
          [{ value: 10, label: '10 minutes' }, { value: 30, label: '30 minutes' }, { value: 60, label: '1 hour' }]),
        { id: 'protected', label: 'Paths that always ask under Accept edits',
          description: <span className="font-mono">{protectedPaths}</span>, words: protectedPaths },
      ] },
    ],
    instructions: [
      { label: 'Replies', rows: [
        choice('replyStyle', 'Reply style', undefined,
          [{ value: 'default', label: 'Agent default' }, { value: 'concise', label: 'Concise' }, { value: 'detailed', label: 'Detailed' }]),
      ] },
    ],
    editor: [
      { label: 'Files', rows: [
        choice('editor', 'Open files in', undefined, [{ value: 'system', label: 'Default text editor' },
          { value: 'vscode', label: 'VS Code' }, { value: 'cursor', label: 'Cursor' }, { value: 'zed', label: 'Zed' },
          { value: 'windsurf', label: 'Windsurf' }, { value: 'sublime', label: 'Sublime Text' }, { value: 'xcode', label: 'Xcode' }]),
        toggle('wrapLines', 'Wrap long lines', 'In file previews.'),
      ] },
      { label: 'Terminal', rows: [
        number('terminalFontSize', 'Font size', undefined, [12, 13, 14, 16].map((value) => ({ value, label: `${value} px` }))),
        number('terminalScrollback', 'Scrollback', 'Lines kept per shell.', [5000, 10_000, 50_000].map((value) => ({ value, label: value.toLocaleString('en-US') }))),
        toggle('terminalBlink', 'Blinking cursor'),
      ] },
    ],
    data: [
      { label: 'Your data', rows: [
        remote ? { id: 'data', label: 'Threads and settings', description: dataText }
          : button('data', 'Threads and settings', dataText, <FolderIcon size={16} />, 'Show folder', async () => {
            await workbenchClient.app.showFolder('data');
            return undefined;
          }),
        button('export', 'Export threads', 'One Markdown file per thread, in a new folder.', <ExportIcon size={16} />, 'Export', async () => {
          const result = await workbenchClient.app.exportThreads();
          return result ? `Exported ${result.count} threads.` : undefined;
        }),
      ] },
      { label: 'Support', rows: [
        { id: 'version', label: 'Version', description: version ? `Yokai ${version}` : 'Web preview',
          control: version && <CopyButton label="Copy version" onCopy={() => workbenchClient.agents.copyReplyCode(version)} /> },
        { id: 'diagnostics', label: 'Diagnostics', description: 'Versions and provider status. No paths, prompts or tokens.',
          control: <CopyButton label="Copy diagnostics" onCopy={() => workbenchClient.app.copyDiagnostics()} /> },
        ...(remote ? [] : [button('logs', 'Logs', 'Starts and failures, for bug reports.', <FolderIcon size={16} />, 'Show folder', async () => {
          await workbenchClient.app.showFolder('logs');
          return undefined;
        })]),
      ] },
      { label: 'Reset and delete', rows: [
        button('reset', 'Reset all settings', 'Keeps threads, projects, provider setup and tokens.', <UndoIcon size={16} />, 'Reset', resetAll, true),
        button('wipe', 'Delete all threads', 'Cannot be undone.', <TrashIcon size={16} />, 'Delete', async () => {
          const result = await workbenchClient.app.deleteAllThreads();
          return result ? `Deleted ${result.count} threads.` : undefined;
        }, true),
      ] },
    ],
  };

  // A removed token takes its row away, so the page says it instead.
  return { groups, message: acted?.startsWith('token-') ? action.data : undefined, error: save.error };
}
