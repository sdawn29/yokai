import { externalAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider, SettingsSnapshot, SetupStep } from '@yokai/workbench-contract';

export function providerStatus(settings: SettingsSnapshot, provider: ExternalAgentProvider | NativeAgentProvider) {
  const external = externalAgentProvider.safeParse(provider);
  if (external.success) {
    const { enabled, available } = settings.external[external.data];
    if (!enabled) return { indicator: 'off', label: 'Off' } as const;
    return available ? { indicator: 'on', label: 'Installed' } as const : { indicator: 'attention', label: 'Not installed' } as const;
  }
  const { enabled, configured } = settings.local[provider as NativeAgentProvider];
  if (!enabled) return { indicator: 'off', label: 'Off' } as const;
  return configured ? { indicator: 'on', label: 'Model configured' } as const : { indicator: 'attention', label: 'No model' } as const;
}

/** Installs Yokai can run for this provider right now. */
export function canInstall(settings: SettingsSnapshot, step: SetupStep) {
  const external = externalAgentProvider.safeParse(step.provider);
  const overridden = (step.id === 'codexCli' || step.id === 'claudeAcp') && external.success && settings.external[external.data].overridden;
  return step.install && !overridden;
}
