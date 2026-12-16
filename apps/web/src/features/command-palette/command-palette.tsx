import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { conversationSearchLimits } from '@yokai/workbench-contract';
import { Button, CommandMenu, createToaster, SearchIcon, Toast, ToastClose, ToastRegion, ToastTitle, XIcon } from '@yokai/ui';
import type { CommandMenuItem } from '@yokai/ui';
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

export function SearchLauncher() {
  const setOpen = useLayout((state) => state.setCommandOpen);
  const hint = useHint('app.search');
  return <SidebarAction icon={<SearchIcon size={16} />}
    aria-haspopup="dialog" aria-label="Search" aria-keyshortcuts={hint.aria}
    onClick={() => setOpen(true)}>
    <span className="flex items-center justify-between gap-2">Search<Keys id="app.search" /></span>
  </SidebarAction>;
}

export function CommandPalette() {
  const { data } = useWorkbench();
  const navigate = useNavigate();
  const open = useLayout((state) => state.commandOpen);
  const setOpen = useLayout((state) => state.setCommandOpen);
  const [query, setQuery] = useState('');
  const handlers = useHandlers();
  const overrides = useShortcuts((state) => state.overrides);
  const needle = query.trim().slice(0, conversationSearchLimits.query);
  const desktop = workbenchClient.mode === 'desktop';
  const conversations = useQuery({
    queryKey: ['conversation-search', needle], enabled: desktop && open && !!needle,
    queryFn: () => workbenchClient.agents.searchConversations(needle),
  });
  const command = useRunCommand();
  const [toast] = useState(() => createToaster({ duration: Infinity }));
  const operation = useRef<AbortController | undefined>(undefined);

  function run(id: string) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    const message = toast.loading('Running command…', { dismissible: false });
    command.mutate({ id, signal: controller.signal }, {
      onSettled: (result, error) => {
        operation.current = undefined;
        const title = error?.message ?? result?.message;
        if (title) toast.update(message, { title, dismissible: true, type: error ? 'error' : 'success' });
        else toast.dismiss(message);
      },
    });
  }

  const items: CommandMenuItem[] = desktop ? data?.commands.map((item) => ({
    ...item,
    source: data.extensions.find(({ id }) => item.id.startsWith(id + '.'))?.name,
  })) ?? [] : [];
  // What a key can do from here, after what extensions add. Listed once there is something to match.
  for (const { id, label, group } of desktop && !needle ? [] : actionList) {
    if (id === 'app.search' || !handlers[id]?.length) continue;
    const chord = chordOf(id, overrides);
    items.push({ id: 'action:' + id, title: label, kind: 'action', source: group, shortcut: chord && formatChord(chord, mac) });
  }
  for (const result of conversations.data ?? []) {
    items.push({ id: 'conversation:' + result.id, title: result.title, kind: 'conversation',
      source: result.snippet ? 'Conversation · ' + result.snippet : 'Conversation', keywords: [needle] });
  }
  return <>
    <CommandMenu open={open} items={items} onOpenChange={(next) => {
      setOpen(next);
      if (!next) setQuery('');
    }} onSelect={(id) => {
      if (id.startsWith('conversation:')) void navigate({ to: paths.home, search: { session: id.slice('conversation:'.length) } });
      // Runs once the dialog has handed focus back, so an action that moves focus keeps it.
      else if (id.startsWith('action:')) setTimeout(() => runAction(id.slice('action:'.length) as ActionId));
      else run(id);
    }} conversationSearch={desktop ? {
      onQueryChange: setQuery, pending: conversations.isFetching, error: conversations.isError, hasQuery: !!needle,
      maxLength: conversationSearchLimits.query,
    } : undefined} />
    <ToastRegion toaster={toast} side="bottom" align="end" expanded shortcut={null} className="command-notices">
      {(item) => <Toast className="command-notice ui-overlay-surface flex-nowrap gap-3 rounded-surface px-3 py-2 text-ui shadow-overlay">
        <ToastTitle className="min-w-0 wrap-anywhere font-normal" />
        {item.type === 'loading'
          ? <Button onClick={() => operation.current?.abort()}>Cancel</Button>
          : <ToastClose aria-label="Dismiss message" className="ui-press grid size-control shrink-0 place-items-center rounded-control border-0 bg-transparent text-muted hover:bg-raised hover:text-ink">
            <XIcon size={15} aria-hidden="true" />
          </ToastClose>}
      </Toast>}
    </ToastRegion>
  </>;
}
