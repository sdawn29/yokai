import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Actions, SettingsSnapshot } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { resetProviderModels } from '../../sessions';

export const settingsKeys = {
  all: () => ['settings'] as const,
  providers: () => [...settingsKeys.all(), 'providers'] as const,
};

export type SettingsChange =
  | { kind: 'choose'; args: Actions['pickAgentExecutable']['args'] }
  | { kind: 'reset'; args: Actions['resetAgentExecutable']['args'] }
  | { kind: 'enable'; args: Actions['setExternalProviderEnabled']['args'] }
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
        case 'enable': return workbenchClient.settings.setExternalEnabled(change.args);
        case 'save': return workbenchClient.settings.saveLocal(change.args);
      }
    },
    onSuccess: async (snapshot, change) => {
      const previous = queryClient.getQueryData<SettingsSnapshot>(settingsKeys.providers());
      queryClient.setQueryData(settingsKeys.providers(), snapshot);
      if (change.kind === 'save') return;
      const { provider } = change.args;
      const before = previous?.external[provider];
      const after = snapshot.external[provider];
      if (before?.path !== after.path || before.enabled !== after.enabled || before.available !== after.available) {
        await resetProviderModels(queryClient, provider);
      }
    },
  });
}
