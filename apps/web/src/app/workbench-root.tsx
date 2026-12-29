import { Outlet } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { CommandPalette } from '../features/command-palette';
import { createRedraw, requestKeys } from '../features/pull-requests';
import { useAgentUpdates } from '../features/sessions';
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
    return workbenchClient.pullRequests.subscribe(() => redraw(requestKeys.all()));
  }, [cache]);
  return <><Outlet /><CommandPalette /><AppShortcuts />{remote && <RemoteHost />}</>;
}
