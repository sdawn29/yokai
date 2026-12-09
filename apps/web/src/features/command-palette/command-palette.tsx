import { useEffect, useRef } from 'react';
import { Button, CommandMenu, XIcon } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { shortcuts } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { useWorkbench } from '../workbench';
import { useRunCommand } from './data/command-mutations';

export function CommandPalette() {
  const { data } = useWorkbench();
  const open = useLayout((state) => state.commandOpen);
  const setOpen = useLayout((state) => state.setCommandOpen);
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
  const items = workbenchClient.mode === 'desktop' ? data?.commands.map((item) => ({
    ...item,
    source: data.extensions.find(({ id }) => item.id.startsWith(id + '.'))?.name,
  })) ?? [] : [];
  return <>
    <CommandMenu open={open} onOpenChange={setOpen} items={items} onSelect={run} />
    {(notice || command.isPending) && <div role={command.error ? 'alert' : 'status'}
      className="ui-surface ui-edge fixed right-5 bottom-5 z-30 flex max-w-[calc(100%-2.5rem)] items-center gap-3 px-3 py-2 text-sm shadow-lg">
      <span className="break-words">{command.isPending ? 'Running command…' : notice}</span>
      {command.isPending
        ? <Button onClick={() => operation.current?.abort()}>Cancel</Button>
        : <Button aria-label="Dismiss message" onClick={() => command.reset()}><XIcon size={15} aria-hidden="true" /></Button>}
    </div>}
  </>;
}
