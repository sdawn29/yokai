import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { conversationSearchLimits } from '@yokai/workbench-contract';
import { Button, CommandMenu, SearchIcon, XIcon, CommandIcon } from '@yokai/ui';
import type { CommandMenuItem } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { SidebarAction } from '../../app/sidebar';
import { paths, shortcuts } from '../../config/constants';
import { nativeTrafficLights, workbenchClient } from '../../platform/client';
import { useWorkbench } from '../workbench';
import { useRunCommand } from './data/command-mutations';

export function SearchLauncher() {
  const setOpen = useLayout((state) => state.setCommandOpen);
  return <SidebarAction icon={<SearchIcon size={16} />}
    aria-haspopup="dialog" aria-label="Search" aria-keyshortcuts={'Meta+' + shortcuts.command.toUpperCase() + ' Control+' + shortcuts.command.toUpperCase()}
    onClick={() => setOpen(true)}>
    <span className="flex items-center justify-between gap-2">Search
      <kbd className="inline-flex items-center gap-0.5 font-sans text-caption text-subtle" aria-hidden="true">
        {nativeTrafficLights ? <CommandIcon size={11} /> : 'Ctrl '}K
      </kbd>
    </span>
  </SidebarAction>;
}

export function CommandPalette() {
  const { data } = useWorkbench();
  const navigate = useNavigate();
  const open = useLayout((state) => state.commandOpen);
  const setOpen = useLayout((state) => state.setCommandOpen);
  const [query, setQuery] = useState('');
  const needle = query.trim().slice(0, conversationSearchLimits.query);
  const desktop = workbenchClient.mode === 'desktop';
  const conversations = useQuery({
    queryKey: ['conversation-search', needle], enabled: desktop && open && !!needle,
    queryFn: () => workbenchClient.agents.searchConversations(needle),
  });
  const command = useRunCommand();
  const operation = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && (key === shortcuts.command || (event.shiftKey && key === shortcuts.alternateCommand))) {
        event.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  function run(id: string) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    command.mutate({ id, signal: controller.signal }, { onSettled: () => { operation.current = undefined; } });
  }

  const notice = command.error?.message ?? command.data?.message;
  const items: CommandMenuItem[] = desktop ? data?.commands.map((item) => ({
    ...item,
    source: data.extensions.find(({ id }) => item.id.startsWith(id + '.'))?.name,
  })) ?? [] : [];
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
      else run(id);
    }} conversationSearch={desktop ? {
      onQueryChange: setQuery, pending: conversations.isFetching, error: conversations.isError, hasQuery: !!needle,
      maxLength: conversationSearchLimits.query,
    } : undefined} />
    {(notice || command.isPending) && <div role={command.error ? 'alert' : 'status'}
      className="ui-overlay-surface fixed right-5 bottom-5 z-30 flex max-w-[calc(100%-2.5rem)] items-center gap-3 rounded-surface px-3 py-2 text-ui shadow-overlay">
      <span className="break-words">{command.isPending ? 'Running command…' : notice}</span>
      {command.isPending
        ? <Button onClick={() => operation.current?.abort()}>Cancel</Button>
        : <Button aria-label="Dismiss message" onClick={() => command.reset()}><XIcon size={15} aria-hidden="true" /></Button>}
    </div>}
  </>;
}
