import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import type { Actions, SettingsSnapshot, SetupSnapshot, SetupStepId } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { resetProviderModels } from '../../sessions';

export const settingsKeys = {
  all: () => ['settings'] as const,
  providers: () => [...settingsKeys.all(), 'providers'] as const,
  setup: () => [...settingsKeys.all(), 'setup'] as const,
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
      void queryClient.invalidateQueries({ queryKey: settingsKeys.setup() });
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

const bridges = { codexCli: 'codex', claudeCli: 'claude', grokCli: 'grok', cursorCli: 'cursor' } as const;

/** Reloads saved settings when something was installed or removed since the last check. */
async function applySetup(cache: QueryClient, next: SetupSnapshot) {
  const previous = cache.getQueryData<SetupSnapshot>(settingsKeys.setup());
  const changed = next.steps.filter(({ id, state }) => previous?.steps.find((step) => step.id === id)?.state !== state);
  if (changed.length === 0) return;
  await cache.invalidateQueries({ queryKey: settingsKeys.providers() });
  if (!previous) return;
  await Promise.all(Object.entries(bridges).filter(([id]) => changed.some((step) => step.id === id))
    .map(([, provider]) => resetProviderModels(cache, provider)));
}

export function useSetup() {
  const cache = useQueryClient();
  return useQuery({
    queryKey: settingsKeys.setup(),
    queryFn: async () => {
      const next = await workbenchClient.settings.getSetup();
      await applySetup(cache, next);
      return next;
    },
    enabled: workbenchClient.mode === 'desktop',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: (query) => query.state.data?.installing ? 500 : false,
  });
}

export type SetupAction =
  | { kind: 'install'; id: SetupStepId }
  | { kind: 'cancel' }
  | { kind: 'copy'; id: SetupStepId }
  | { kind: 'guide'; id: SetupStepId };

export function useSetupAction() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (action: SetupAction) => {
      switch (action.kind) {
        case 'install': return workbenchClient.settings.installSetupStep({ id: action.id });
        case 'cancel': return workbenchClient.settings.cancelSetupInstall();
        case 'copy': await workbenchClient.settings.copySetupCommand({ id: action.id }); return null;
        case 'guide': await workbenchClient.settings.openSetupGuide({ id: action.id }); return null;
      }
    },
    onSuccess: async (snapshot) => {
      if (!snapshot) return;
      await cache.cancelQueries({ queryKey: settingsKeys.setup() });
      await applySetup(cache, snapshot);
      cache.setQueryData(settingsKeys.setup(), snapshot);
    },
  });
}
