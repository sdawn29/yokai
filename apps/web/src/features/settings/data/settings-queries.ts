import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Actions } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';

export const settingsKeys = {
  all: () => ['settings'] as const,
  providers: () => [...settingsKeys.all(), 'providers'] as const,
};

export type SettingsChange =
  | { kind: 'choose'; args: Actions['pickAgentExecutable']['args'] }
  | { kind: 'reset'; args: Actions['resetAgentExecutable']['args'] }
  | { kind: 'save'; args: Actions['saveLocalProvider']['args'] };

export function useProviderSettings() {
  return useQuery({
    queryKey: settingsKeys.providers(),
    queryFn: workbenchClient.settings.get,
    enabled: workbenchClient.mode === 'desktop',
    staleTime: Infinity,
  });
}

export function useChangeProviderSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: SettingsChange) => {
      switch (change.kind) {
        case 'choose': return workbenchClient.settings.pickExecutable(change.args);
        case 'reset': return workbenchClient.settings.resetExecutable(change.args);
        case 'save': return workbenchClient.settings.saveLocal(change.args);
      }
    },
    onSuccess: (snapshot) => queryClient.setQueryData(settingsKeys.providers(), snapshot),
  });
}

export function useRestartForSettings() {
  return useMutation({ mutationFn: workbenchClient.settings.restart });
}
