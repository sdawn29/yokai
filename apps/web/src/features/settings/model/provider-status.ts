import { externalAgentProvider } from '@yokai/workbench-contract';
import type { ProviderId, ProviderSetupState, SettingsSnapshot, SetupJobKind, SetupSnapshot } from '@yokai/workbench-contract';

export function providerEnabled(settings: SettingsSnapshot, provider: ProviderId) {
  const external = externalAgentProvider.safeParse(provider);
  return external.success ? settings.external[external.data].enabled : settings.local[provider as 'ollama' | 'lmstudio'].enabled;
}

export function jobLabel(job: { kind: SetupJobKind; percent?: number }) {
  const percent = job.percent === undefined ? '' : ` ${job.percent}%`;
  return {
    install: 'Installing…', signIn: 'Signing in', update: 'Updating…', model: 'Downloading…' + percent,
  }[job.kind];
}

const failed = { install: 'Install failed', signIn: 'Sign in failed', update: 'Update failed', model: 'Download failed' } as const;

/** Whether this provider can answer in a thread as far as Yokai can tell. */
export function isReady(settings: SettingsSnapshot, state: ProviderSetupState) {
  if (!state.installed || !providerEnabled(settings, state.provider)) return false;
  const external = externalAgentProvider.safeParse(state.provider);
  return external.success ? state.signIn !== 'out' : settings.local[state.provider as 'ollama' | 'lmstudio'].configured;
}

export function providerStatus(settings: SettingsSnapshot, setup: SetupSnapshot | undefined, provider: ProviderId) {
  const job = setup?.job;
  if (job?.provider === provider) return { indicator: 'running', label: jobLabel(job) } as const;
  if (job?.queued.some((next) => next === provider)) return { indicator: 'running', label: 'Waiting to update' } as const;
  const failure = setup?.failures.find((entry) => entry.provider === provider);
  if (failure) return { indicator: 'failed', label: failed[failure.kind] } as const;
  if (!providerEnabled(settings, provider)) return { indicator: 'off', label: 'Off' } as const;
  const state = setup?.providers.find((entry) => entry.provider === provider);
  if (!state) return { indicator: 'off', label: 'Checking…' } as const;
  const external = externalAgentProvider.safeParse(provider).success;
  if (!state.installed) return { indicator: 'off', label: external ? 'Not installed' : 'Not running' } as const;
  if (state.signIn === 'out') return { indicator: 'attention', label: 'Sign in needed' } as const;
  if (!isReady(settings, state)) return { indicator: 'attention', label: 'No model' } as const;
  if (state.updatable) return { indicator: 'running', label: 'Update available' } as const;
  // An agent that cannot say whether it is signed in is not called ready.
  return { indicator: 'on', label: state.signIn === 'unknown' ? 'Installed' : 'Ready' } as const;
}
