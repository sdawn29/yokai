import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import type { AppUpdateActions } from '@yokai/workbench-contract';
import { appUpdateClient } from '../../../platform/client';

const queryKey = ['app-update'];

/** Nothing on a paired device, which cannot update the Mac. */
export function useAppUpdate() {
  return useQuery({ queryKey, queryFn: () => appUpdateClient!.call('getAppUpdate'), enabled: Boolean(appUpdateClient), staleTime: Infinity, gcTime: Infinity }).data;
}

/** Main says each step as it happens. */
export function useAppUpdateEvents() {
  const cache = useQueryClient();
  useEffect(() => appUpdateClient?.subscribe((update) => {
    // An older answer still on its way must not replace it.
    void cache.cancelQueries({ queryKey });
    cache.setQueryData(queryKey, update);
  }), [cache]);
}

export function useAppUpdateAction() {
  return useMutation({ mutationFn: async (action: keyof AppUpdateActions) => { await appUpdateClient!.call(action); } });
}

/** Opened from the sidebar and from Settings. */
export const useAppUpdateDialog = create<{ open: boolean; setOpen(open: boolean): void }>((set) => ({
  open: false, setOpen: (open) => set({ open }),
}));
