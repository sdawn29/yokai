import type { Chord } from './chords';

interface Action {
  id: string;
  label: string;
  group: 'General' | 'Navigation' | 'View' | 'Right sidebar' | 'Threads' | 'Composer';
  /** Absent for an action that starts without a key. */
  chord?: Chord;
}

/** Every action a key can run, in the order Settings and Search list them. */
export const actions = [
  { id: 'app.search', group: 'General', label: 'Search', chord: 'mod+k' },
  { id: 'app.settings', group: 'General', label: 'Open Settings', chord: 'mod+,' },
  { id: 'app.shortcuts', group: 'General', label: 'Keyboard shortcuts', chord: 'mod+/' },
  { id: 'nav.back', group: 'Navigation', label: 'Back', chord: 'mod+[' },
  { id: 'nav.forward', group: 'Navigation', label: 'Forward', chord: 'mod+]' },
  { id: 'nav.home', group: 'Navigation', label: 'Home', chord: 'mod+1' },
  { id: 'nav.extensions', group: 'Navigation', label: 'Tools', chord: 'mod+2' },
  { id: 'view.leftSidebar', group: 'View', label: 'Toggle left sidebar', chord: 'mod+b' },
  { id: 'view.peek', group: 'View', label: 'Peek at the left sidebar', chord: 'mod+shift+b' },
  { id: 'sidebar.sortRecent', group: 'View', label: 'Sort threads by recent', chord: 'mod+alt+s' },
  { id: 'sidebar.peekMode', group: 'View', label: 'Change how the sidebar peeks', chord: 'mod+alt+p' },
  { id: 'sidebar.width', group: 'View', label: 'Change the sidebar width', chord: 'mod+alt+r' },
  { id: 'sidebar.collapseAll', group: 'View', label: 'Collapse or expand all projects', chord: 'mod+alt+c' },
  { id: 'sidebar.alerts', group: 'View', label: 'Alerts while the sidebar is hidden', chord: 'mod+alt+a' },
  { id: 'sidebar.quiet', group: 'View', label: 'Do not disturb', chord: 'mod+alt+m' },
  { id: 'view.rightSidebar', group: 'View', label: 'Toggle right sidebar', chord: 'mod+alt+b' },
  { id: 'view.summary', group: 'View', label: 'Toggle Summary', chord: 'mod+shift+s' },
  { id: 'view.fullView', group: 'View', label: 'Toggle full view', chord: 'mod+shift+f' },
  { id: 'side.changes', group: 'Right sidebar', label: 'Review changes', chord: 'mod+shift+d' },
  { id: 'side.files', group: 'Right sidebar', label: 'Browse files', chord: 'mod+shift+e' },
  { id: 'side.newFiles', group: 'Right sidebar', label: 'New Files tab', chord: 'mod+alt+t' },
  { id: 'side.terminal', group: 'Right sidebar', label: 'Open Terminal', chord: 'mod+j' },
  { id: 'side.browser', group: 'Right sidebar', label: 'Open Browser', chord: 'mod+alt+o' },
  { id: 'side.previousTab', group: 'Right sidebar', label: 'Previous tab', chord: 'mod+alt+[' },
  { id: 'side.nextTab', group: 'Right sidebar', label: 'Next tab', chord: 'mod+alt+]' },
  { id: 'side.closeTab', group: 'Right sidebar', label: 'Close tab', chord: 'mod+alt+w' },
  { id: 'thread.find', group: 'Threads', label: 'Find in thread', chord: 'mod+f' },
  { id: 'thread.new', group: 'Threads', label: 'New thread', chord: 'mod+n' },
  { id: 'project.new', group: 'Threads', label: 'New project', chord: 'mod+shift+n' },
  { id: 'thread.previous', group: 'Threads', label: 'Previous thread', chord: 'mod+shift+[' },
  { id: 'thread.next', group: 'Threads', label: 'Next thread', chord: 'mod+shift+]' },
  { id: 'thread.copyReply', group: 'Threads', label: 'Copy last reply', chord: 'mod+shift+c' },
  { id: 'thread.copyTitle', group: 'Threads', label: 'Copy title' },
  { id: 'thread.delete', group: 'Threads', label: 'Delete thread', chord: 'mod+backspace' },
  { id: 'thread.reply', group: 'Threads', label: 'Send follow-up', chord: 'mod+shift+enter' },
  { id: 'thread.rename', group: 'Threads', label: 'Rename thread', chord: 'mod+alt+n' },
  { id: 'thread.pin', group: 'Threads', label: 'Pin or unpin thread', chord: 'mod+shift+p' },
  { id: 'thread.unread', group: 'Threads', label: 'Mark thread unread', chord: 'mod+shift+u' },
  { id: 'thread.archive', group: 'Threads', label: 'Archive thread', chord: 'mod+shift+a' },
  { id: 'thread.recent', group: 'Threads', label: 'Recent threads', chord: 'mod+e' },
  { id: 'composer.focus', group: 'Composer', label: 'Focus message box', chord: 'mod+l' },
  { id: 'composer.send', group: 'Composer', label: 'Send message', chord: 'enter' },
  { id: 'composer.startAnother', group: 'Composer', label: 'Start and write another', chord: 'mod+enter' },
  { id: 'composer.model', group: 'Composer', label: 'Choose model', chord: 'mod+shift+m' },
  { id: 'composer.project', group: 'Composer', label: 'Choose project', chord: 'mod+shift+o' },
  { id: 'composer.stop', group: 'Composer', label: 'Stop response', chord: 'mod+.' },
] as const satisfies readonly Action[];

export type ActionId = typeof actions[number]['id'];

export const actionList: readonly (Action & { id: ActionId })[] = actions;
