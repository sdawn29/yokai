import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { externalAgentProvider } from '@yokai/workbench-contract';
import type { Actions, ExternalAgentProvider, NativeAgentProvider, SettingsSnapshot, SetupSnapshot } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { resetProviderModels } from '../../sessions';

export const settingsKeys = {
  all: () => ['settings'] as const,
  providers: () => [...settingsKeys.all(), 'providers'] as const,
  setup: () => [...settingsKeys.all(), 'setup'] as const,
  updates: () => [...settingsKeys.all(), 'updates'] as const,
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

/** Reloads saved settings and models when an agent was installed, updated or signed in since the last look. */
async function applySetup(cache: QueryClient, next: SetupSnapshot) {
  const previous = cache.getQueryData<SetupSnapshot>(settingsKeys.setup());
  const changed = next.providers.filter((state) => {
    const before = previous?.providers.find(({ provider }) => provider === state.provider);
    return before?.installed !== state.installed || before.version !== state.version ||
      before.signIn !== state.signIn || before.recommendedModel !== state.recommendedModel;
  });
  if (changed.length === 0) return;
  await cache.invalidateQueries({ queryKey: settingsKeys.providers() });
  void cache.invalidateQueries({ queryKey: settingsKeys.updates() });
  if (!previous) return;
  await Promise.all(changed.flatMap(({ provider }) => {
    const external = externalAgentProvider.safeParse(provider);
    return external.success ? [resetProviderModels(cache, external.data)] : [];
  }));
}

export function useSetup(enabled = true) {
  const cache = useQueryClient();
  return useQuery({
    queryKey: settingsKeys.setup(),
    queryFn: async () => {
      const next = await workbenchClient.settings.getSetup();
      await applySetup(cache, next);
      return next;
    },
    enabled: enabled && workbenchClient.mode === 'desktop',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: (query) => query.state.data?.job || query.state.data?.checking ? 500 : false,
  });
}

/** What the last check found, for the rail. Asking starts nothing. */
export function useProviderUpdates() {
  return useQuery({
    queryKey: settingsKeys.updates(),
    queryFn: () => workbenchClient.settings.getProviderUpdates(),
    enabled: workbenchClient.mode === 'desktop',
    refetchOnWindowFocus: true,
    refetchInterval: (query) => query.state.data?.checking ? 2000 : 15_000,
  });
}

export type SetupAction =
  | { kind: 'install' | 'signIn' | 'copy'; provider: ExternalAgentProvider }
  | { kind: 'model' | 'cancel' | 'check' }
  | { kind: 'update'; providers: ExternalAgentProvider[] }
  | { kind: 'download'; provider: NativeAgentProvider };

export function useSetupAction() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (action: SetupAction) => {
      const { settings } = workbenchClient;
      switch (action.kind) {
        case 'install': return settings.installProvider({ provider: action.provider });
        case 'signIn': return settings.signInProvider({ provider: action.provider });
        case 'model': return settings.installModel();
        case 'update': return settings.updateProviders({ providers: action.providers });
        case 'cancel': return settings.cancelSetup();
        case 'check': return settings.checkProviderUpdates();
        case 'copy': await settings.copyInstallCommand({ provider: action.provider }); return null;
        case 'download': await settings.openDownloadPage({ provider: action.provider }); return null;
      }
    },
    onSuccess: async (snapshot) => {
      if (!snapshot) return;
      await cache.cancelQueries({ queryKey: settingsKeys.setup() });
      await applySetup(cache, snapshot);
      cache.setQueryData(settingsKeys.setup(), snapshot);
      await cache.invalidateQueries({ queryKey: settingsKeys.updates() });
    },
  });
}
