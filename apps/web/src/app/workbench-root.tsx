import { Outlet } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { CommandPalette } from '../features/command-palette';
import { createRedraw, viewKeys } from '../features/extension-views';
import { useAgentUpdates } from '../features/sessions';
import { workbenchOptions } from '../features/workbench';
import { RemoteHost } from '../features/remote/remote-host';
import { remote, workbenchClient } from '../platform/client';
import { AppShortcuts } from './app-shortcuts';
import { useAppearance } from './preferences';

export function WorkbenchRoot() {
  const cache = useQueryClient();
  useAgentUpdates();
  useAppearance();
  useEffect(() => {
    const redraw = createRedraw(cache);
    return workbenchClient.views.subscribe((viewId) => redraw(viewKeys.detail(viewId)));
  }, [cache]);
  useEffect(() => workbenchClient.workbench.subscribe((snapshot) => {
    const key = workbenchOptions().queryKey;
    const previous = cache.getQueryData(key);
    if (previous && previous.revision >= snapshot.revision) return;
    for (const view of previous?.views ?? []) {
      if (!snapshot.views.some(({ id }) => id === view.id)) cache.removeQueries({ queryKey: viewKeys.detail(view.id) });
    }
    cache.setQueryData(key, snapshot);
  }), [cache]);
  return <><Outlet /><CommandPalette /><AppShortcuts />{remote && <RemoteHost />}</>;
}
