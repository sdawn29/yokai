import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { conversationSearchLimits } from '@yokai/workbench-contract';
import { Button, CommandMenu, createToaster, SearchIcon, Toast, ToastClose, ToastRegion, ToastTitle, XIcon, IconButton } from '@yokai/ui';
import { BlocksIcon, CircleXIcon, ComposeIcon, MessageIcon, DiffIcon, FileTypeIcon, FolderIcon, SettingsIcon, TerminalIcon, TriangleAlertIcon, CodeIcon } from '@yokai/ui';
import { projectFolderLabel, useProjects } from '../projects';
import { nameIn, splitName, threadActivity, threadAge, threadStatus, useAgentSnapshot, useSessionPreview, useUpdateAgentSession } from '../sessions';
import { usePaletteHistory } from './data/history';
import { usePaletteSearch } from './data/search';
import { filters, groupResults } from './model/results';
import type { Entry } from './model/results';
import { useLayout } from '../../app/layout-state';
import { SidebarAction } from '../../app/sidebar';
import { paths } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { actionList, Keys, mac, runAction, useHandlers, useHint } from '../shortcuts';
import type { ActionId } from '../shortcuts';
import { chordOf, useShortcuts } from '../shortcuts/store';
import { formatChord } from '../shortcuts/chords';
import { useWorkbench } from '../workbench';
import { useRunCommand } from './data/command-mutations';

/** Takes what was typed in the sidebar on to Search, which also looks inside messages. */
export function SearchLauncher({ query }: { query: string }) {
  const setOpen = useLayout((state) => state.setCommandOpen);
  const setQuery = useLayout((state) => state.setCommandQuery);
  const hint = useHint('app.search');
  return <SidebarAction data-row="" icon={<SearchIcon size={16} />}
    aria-haspopup="dialog" aria-label="Search messages" aria-keyshortcuts={hint.aria}
    onClick={() => { setQuery(query); setOpen(true); }}>
    <span className="flex items-center justify-between gap-2">Search messages<Keys id="app.search" /></span>
  </SidebarAction>;
}

const actionIcons: Partial<Record<ActionId, Entry['icon']>> = {
  'thread.new': <ComposeIcon size={16}/>, 'side.changes': <DiffIcon size={16}/>,
  'side.terminal': <TerminalIcon size={16}/>, 'app.settings': <SettingsIcon size={16}/>,
};

export function CommandPalette() {
  const { data } = useWorkbench();
  const navigate = useNavigate();
  const open = useLayout((state) => state.commandOpen);
  const setOpen = useLayout((state) => state.setCommandOpen);
  const query = useLayout((state) => state.commandQuery);
  const setQuery = useLayout((state) => state.setCommandQuery);
  const handlers = useHandlers();
  const overrides = useShortcuts((state) => state.overrides);
  const needle = query.trim().slice(0, conversationSearchLimits.query);
  const desktop = workbenchClient.mode === 'desktop';
  const [filter, setFilter] = useState('All');
  const target = useSessionPreview(state => state.fileTarget);
  const search = usePaletteSearch(open, filter, needle, target?.scope);
  const { pins, recent, visit, toggle } = usePaletteHistory();
  const lastHome = useSessionPreview(state => state.lastHome);
  useEffect(() => {
    if (lastHome.session && lastHome.session !== 'new') visit('thread:' + lastHome.session);
    else if (lastHome.project && !lastHome.session) visit('project:' + lastHome.project);
  }, [lastHome, visit]);
  const snapshot = useAgentSnapshot();
  const projectList = useProjects();
  const sessions = open ? snapshot.data?.sessions ?? [] : [];
  const projects = open ? projectList.data ?? [] : [];
  const update = useUpdateAgentSession();
  const command = useRunCommand();
  const [toast] = useState(() => createToaster({ duration: Infinity }));
  const operation = useRef<AbortController | undefined>(undefined);

  function run(id: string) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    const message = toast.loading('Running command', { dismissible: false });
    command.mutate({ id, signal: controller.signal }, {
      onSettled: (result, error) => {
        operation.current = undefined;
        const title = error?.message ?? result?.message;
        if (title) toast.update(message, { title, dismissible: true, type: error ? 'error' : 'success' });
        else toast.dismiss(message);
      },
    });
  }

  const entries: Entry[] = [];
  const now = Date.now();
  const snippets = new Map(search.conversations.map(item => [item.id, item.snippet]));
  const counts = new Map<string, number>();
  const projectsById = new Map(projects.map(project => [project.id, project]));
  for (const thread of sessions) {
    const { id, title, projectId, archived, pinned } = thread;
    if (projectId && !archived) counts.set(projectId, (counts.get(projectId) ?? 0) + 1);
    const activity = threadActivity(thread);
    const state = threadStatus(thread)?.state;
    const failed = state === 'failed';
    const status = failed ? 'Failed' : state === 'needs'
      ? thread.turns.at(-1)?.approval?.status === 'pending' ? 'Approval needed' : 'Question pending'
      : undefined;
    entries.push({
      id: 'thread:' + id, kind: 'Threads', title, activity, archived, pinned, status, failed,
      group: archived ? 'Archived' : 'Threads', pinnable: !archived && !update.isPending,
      detail: archived ? 'Archived' : projectId && projectsById.get(projectId)?.name,
      snippet: snippets.get(id), matched: snippets.has(id),
      time: activity === undefined ? undefined : threadAge(activity, now),
      icon: failed ? <CircleXIcon size={16} className="text-danger"/> : status
        ? <TriangleAlertIcon size={16} className="text-caution"/> : <MessageIcon size={16}/>,
      verb: status ? 'Review' : 'Open',
      select: () => void navigate({ to: paths.home, search: { session: id } }),
      pin: () => update.mutate({ sessionId: id, pinned: !pinned }),
    });
  }
  for (const { id, name, folders } of projects) {
    const count = counts.get(id) ?? 0;
    const folder = folders[0];
    const duplicate = projects.some(project => project.id !== id && project.name === name);
    entries.push({
      id: 'project:' + id, kind: 'Projects', title: name, icon: <FolderIcon size={16}/>,
      detail: duplicate && folder ? projectFolderLabel(folder) : count + (count === 1 ? ' thread' : ' threads'),
      keywords: folders.map(projectFolderLabel).join(' '),
      select: () => void navigate({ to: paths.home, search: { project: id } }),
    });
  }
  if (open && target && (filter === 'Files' || filter === 'All')) {
    const { scope } = target;
    const project = scope.kind === 'project' ? scope.projectId : sessions.find(t => t.id === scope.sessionId)?.projectId;
    const workspace = scope.kind === 'thread' ? project ?? scope.sessionId : scope.projectId;
    const prefix = 'file:' + workspace + ':';
    const saved = needle ? [] : [...pins, ...recent].filter(id => id.startsWith(prefix)).map(id => id.slice(prefix.length));
    for (const path of new Set([...saved, ...search.paths])) {
      const { base, folder } = splitName(nameIn(search.roots, path).replaceAll('\\', '/'));
      entries.push({
        id: prefix + path, kind: 'Files', matched: true, title: base, detail: folder, icon: <FileTypeIcon path={path} size={16}/>,
        group: needle ? 'Files' : pins.includes(prefix + path) ? 'Pinned' : saved.includes(path) ? 'Recent' : 'Changed files',
        select: () => target.open(path),
      });
    }
  }
  for (const { id, label, group } of open ? actionList : []) {
    if (id === 'app.search' || !handlers[id]?.length) continue;
    const chord = chordOf(id, overrides);
    entries.push({
      id: 'action:' + id, title: label, kind: 'Actions', group, icon: actionIcons[id], verb: 'Run',
      shortcut: chord && formatChord(chord, mac),
      // Wait for the dialog to restore focus before an action moves it.
      select: () => setTimeout(() => runAction(id)),
    });
  }
  if (open && data) {
    const owner = (key: string) => data.extensions.find(extension => key.startsWith(extension.id + '.'))?.name;
    if (desktop) for (const { id, title } of data.commands) {
      entries.push({ id: 'command:' + id, title, kind: 'Extensions', group: 'Commands', keywords: id,
        detail: owner(id), icon: <BlocksIcon size={16}/>, verb: 'Run', select: () => run(id) });
    }
    for (const { id, title } of data.tools) {
      entries.push({ id: 'tool:' + id, title, kind: 'Extensions', group: 'Tools', keywords: id,
        detail: owner(id), icon: <CodeIcon size={16}/>,
        select: () => void navigate({ to: paths.extension, params: { extensionId: id.split('.').slice(0, 2).join('.') }, search: { tab: 'tools', tool: id } }) });
    }
    for (const { id, title } of data.views) {
      entries.push({ id: 'view:' + id, title, kind: 'Extensions', group: 'Views', keywords: id,
        detail: owner(id), icon: <BlocksIcon size={16}/>,
        select: () => void navigate({ to: paths.view, params: { viewId: id } }) });
    }
    for (const { id, name } of data.extensions) {
      entries.push({ id: 'extension:' + id, title: name, kind: 'Extensions', group: 'Installed', keywords: id,
        detail: 'Extension', icon: <BlocksIcon size={16}/>,
        select: () => void navigate({ to: paths.extension, params: { extensionId: id } }) });
    }
  }
  const pinnedIds = new Set(pins);
  for (const item of entries) if (!item.pin) item.pinned = pinnedIds.has(item.id);
  const groups = groupResults(entries, filter, needle, recent);
  const empty = filter === 'Files' && (!target || (!search.roots.length && !search.message))
    ? 'Open a project or a thread with a working folder to search files.'
    : filter === 'Files' && !needle ? 'Type a file name or path to search this workspace.'
    : needle ? 'No matches in ' + (filter === 'All' ? 'this workspace' : filter.toLowerCase()) + '.'
    : 'No ' + filter.toLowerCase() + ' available.';
  return <>
    <CommandMenu open={open} label="Search conversations and commands" maxLength={conversationSearchLimits.query}
      groups={groups} filters={{ names: filters, value: filter, onChange: setFilter }}
      query={query} onQueryChange={setQuery} pending={search.pending} empty={empty}
      message={update.isError ? 'Could not change the thread pin.' : search.message}
      mod={mac ? '⌘' : 'Ctrl+'}
      onOpenChange={next => {
        setOpen(next);
        if (!next) { setFilter('All'); update.reset(); }
      }}
      onPin={id => {
        const item = entries.find(entry => entry.id === id);
        if (item?.pin) item.pin();
        else if (item) toggle(id);
      }}
      onSelect={id => {
        const item = entries.find(entry => entry.id === id);
        if (!item) return;
        if (recent[0] !== id) visit(id);
        item.select();
      }}/>
    <ToastRegion toaster={toast} side="bottom" align="end" expanded shortcut={null} className="command-notices">
      {(item) => <Toast className="command-notice ui-overlay-surface ui-edge flex-nowrap gap-3 rounded-field px-3 py-2 text-ui shadow-overlay">
        <ToastTitle className="min-w-0 wrap-anywhere font-normal" />
        {item.type === 'loading'
          ? <Button onClick={() => operation.current?.abort()}>Cancel</Button>
          : <ToastClose render={<IconButton label="Dismiss message"><XIcon size={16} aria-hidden="true" /></IconButton>} />}
      </Toast>}
    </ToastRegion>
  </>;
}
