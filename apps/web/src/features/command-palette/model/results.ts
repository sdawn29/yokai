import type { CommandMenuItem } from '@yokai/ui';

export const filters = ['All', 'Threads', 'Projects', 'Files', 'Actions', 'Extensions'] as const;
export interface Entry extends CommandMenuItem {
  kind: Exclude<typeof filters[number], 'All'>;
  group?: string;
  archived?: boolean;
  keywords?: string;
  /** A file or transcript match from the desktop search. */
  matched?: boolean;
  activity?: number;
  select(): void;
  pin?(): void;
}

const quick = ['action:thread.new', 'action:side.changes', 'action:side.terminal',
  'action:side.files', 'action:app.settings', 'action:app.shortcuts'];

export function groupResults(entries: Entry[], filter: string, query: string, recent: string[]) {
  const groups = new Map<string, Entry[]>();
  const words = query.toLowerCase().split(/\s+/);
  function add(label: string, item: Entry) {
    const group = groups.get(label);
    if (group) group.push(item);
    else groups.set(label, [item]);
  }
  if (filter !== 'All' || query) {
    for (const item of entries) {
      if (filter !== 'All' && filter !== item.kind) continue;
      if (query && !item.matched) {
        const text = [item.title, item.detail, item.keywords, item.group].join(' ').toLowerCase();
        if (!words.every(word => text.includes(word))) continue;
      }
      add(filter !== 'All' && item.group ? item.group : item.kind, item);
    }
    return groups;
  }

  const available = new Map(entries.filter(item => !item.archived).map(item => [item.id, item]));
  function take(label: string, ids: Iterable<string>, limit = Infinity) {
    for (const id of ids) {
      const entry = available.get(id);
      if (!entry) continue;
      add(label, entry);
      available.delete(id);
      if (--limit === 0) break;
    }
  }
  const threads = entries.filter(item => item.kind === 'Threads').sort((a, b) => (b.activity ?? 0) - (a.activity ?? 0));
  take('Needs you', threads.filter(t => t.status).map(t => t.id));
  take('Pinned', entries.filter(item => item.pinned).map(item => item.id));
  take('Recent', [...recent, ...threads.map(item => item.id)], 3);
  take('Quick actions', quick, 3);
  return groups;
}
