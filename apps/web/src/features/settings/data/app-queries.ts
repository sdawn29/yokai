import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';
import { installedFonts } from '../model/fonts';

const desktop = () => workbenchClient.mode === 'desktop';

export function useAppInfo(enabled: boolean) {
  return useQuery({ queryKey: ['settings', 'app-info'], queryFn: workbenchClient.app.info, enabled: enabled && desktop(), staleTime: 0 });
}

export function useTrustedFolders(enabled: boolean) {
  return useQuery({ queryKey: ['settings', 'trusted-folders'], queryFn: workbenchClient.app.trustedFolders, enabled: enabled && desktop(), staleTime: 0 });
}

export const useGitSetup = () => useQuery({ queryKey: ['settings', 'git-setup'],
  queryFn: ({ signal }) => workbenchClient.agents.readGitSetup({ signal }), enabled: desktop(), staleTime: 0 });

export const useGitAccounts = () => useQuery({ queryKey: ['settings', 'git-accounts'],
  queryFn: ({ signal }) => workbenchClient.agents.readGitAccounts({ signal }), enabled: desktop(), staleTime: 60_000 });

/** The families installed on this device, for the two font choices. */
export function useInstalledFonts(enabled: boolean) {
  return useQuery({ queryKey: ['settings', 'fonts'], queryFn: installedFonts, enabled, staleTime: Infinity, retry: false }).data;
}

export function useRevokeFolder() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: workbenchClient.app.revokeTrustedFolder,
    onSuccess: (folders) => cache.setQueryData(['settings', 'trusted-folders'], folders),
  });
}

/** A one-off action with something to say when it is done, such as an export or a copy. */
export function useAppAction() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (action: () => Promise<string | undefined>) => action(),
    onSettled: () => cache.invalidateQueries({ queryKey: ['settings', 'app-info'] }),
  });
}
