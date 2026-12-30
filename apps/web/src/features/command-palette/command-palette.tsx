import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { conversationSearchLimits } from '@yokai/workbench-contract';
import {
  ArchiveIcon, ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, BellIcon, BellOffIcon, BlocksIcon,
  ChevronLeftIcon, ChevronRightIcon, CircleIcon, CircleXIcon, ClockIcon, CommandIcon, CommandMenu, ComposeIcon,
  CopyIcon, CornerDownLeftIcon, DiffIcon, ExpandIcon, FileTypeIcon, FilesPanelIcon, FolderAddIcon, FolderIcon,
  GlobeIcon, HouseIcon, MessageIcon, MoveIcon, PanelLeftOpenIcon, PanelRightOpenIcon, PencilIcon, PinIcon, SearchIcon,
  SettingsIcon, SlidersIcon, StopIcon, SummaryIcon, TerminalIcon, TitleIcon, TrashIcon, TriangleAlertIcon, XIcon,
} from '@yokai/ui';
import { projectFolderLabel, useProjects } from '../projects';
import { nameIn, splitName, threadActivity, threadAge, threadStatus, useAgentSnapshot, useSessionPreview, useUpdateAgentSession } from '../sessions';
import { usePaletteHistory } from './data/history';
import { usePaletteSearch } from './data/search';
import { filters, groupResults } from './model/results';
import type { Entry } from './model/results';
import { useLayout } from '../../app/layout-state';
import { SidebarAction } from '../../app/sidebar';
import { paths } from '../../config/constants';
import { actionList, Keys, mac, runAction, useHandlers, useHint } from '../shortcuts';
import type { ActionId } from '../shortcuts';
import { chordOf, useShortcuts } from '../shortcuts/store';
import { formatChord } from '../shortcuts/chords';

export function SearchLauncher() {
  const setOpen = useLayout((state) => state.setCommandOpen);
  const hint = useHint('app.search');
  return <SidebarAction data-row="" icon={<SearchIcon size={16} />}
    aria-haspopup="dialog" aria-label="Search" aria-keyshortcuts={hint.aria}
    onClick={() => setOpen(true)}>
    <span className="flex items-center justify-between gap-2">Search<Keys id="app.search" /></span>
  </SidebarAction>;
}

/** The glyph each command's own button or menu row uses. */
const actionIcons: Record<ActionId, typeof SearchIcon> = {
  'app.search': SearchIcon, 'app.settings': SettingsIcon, 'app.shortcuts': CommandIcon, 'nav.back': ChevronLeftIcon,
  'nav.forward': ChevronRightIcon, 'nav.home': HouseIcon, 'nav.extensions': BlocksIcon,
  'view.leftSidebar': PanelLeftOpenIcon, 'view.peek': PanelLeftOpenIcon, 'sidebar.sortRecent': ClockIcon,
  'sidebar.peekMode': MoveIcon, 'sidebar.width': ExpandIcon, 'sidebar.collapseAll': FolderIcon,
  'sidebar.alerts': BellIcon, 'sidebar.quiet': BellOffIcon, 'view.rightSidebar': PanelRightOpenIcon,
  'view.summary': SummaryIcon, 'view.fullView': ExpandIcon, 'side.changes': DiffIcon, 'side.files': FilesPanelIcon,
  'side.newFiles': FilesPanelIcon, 'side.terminal': TerminalIcon, 'side.browser': GlobeIcon,
  'side.previousTab': ArrowLeftIcon, 'side.nextTab': ArrowRightIcon, 'side.closeTab': XIcon, 'thread.find': SearchIcon,
  'thread.new': ComposeIcon, 'project.new': FolderAddIcon, 'thread.previous': ArrowUpIcon, 'thread.next': ArrowDownIcon,
  'thread.copyReply': CopyIcon, 'thread.copyTitle': TitleIcon, 'thread.delete': TrashIcon,
  'thread.reply': CornerDownLeftIcon, 'thread.rename': PencilIcon, 'thread.pin': PinIcon, 'thread.unread': CircleIcon,
  'thread.archive': ArchiveIcon, 'thread.recent': ClockIcon, 'composer.focus': MessageIcon,
  'composer.send': CornerDownLeftIcon, 'composer.startAnother': ComposeIcon, 'composer.model': SlidersIcon, 'composer.project': FolderIcon,
  'composer.stop': StopIcon,
};

export function CommandPalette() {
  const navigate = useNavigate();
  const open = useLayout((state) => state.commandOpen);
  const setOpen = useLayout((state) => state.setCommandOpen);
  const [query, setQuery] = useState('');
  const handlers = useHandlers();
  const overrides = useShortcuts((state) => state.overrides);
  const needle = query.trim().slice(0, conversationSearchLimits.query);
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
    const Icon = actionIcons[id];
    const chord = chordOf(id, overrides);
    entries.push({
      id: 'action:' + id, title: label, kind: 'Actions', group, icon: <Icon size={16}/>, verb: 'Run',
      shortcut: chord && formatChord(chord, mac),
      // Wait for the dialog to restore focus before an action moves it.
      select: () => setTimeout(() => runAction(id)),
    });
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
  </>;
}
