/** Changing, installing and updating providers. */
import { homedir } from 'node:os';
import { dialog } from 'electron';
import { agentProviderNames, externalAgentProvider, offeredNativeAgents, YokaiError } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, ProviderId, SettingsSnapshot, SetupJobKind } from '@yokai/workbench-contract';
import { ProviderSetup } from '../setup/provider-setup';
import { confirmOver } from './confirmation-view';
import { setupConfig } from '../config/constants';
import { dialogs, preferences, quitting, settings, window } from './runtime';
import { activeProviders, configureExternalProvider, nativeProvider } from './providers';
import { agents } from './agents';

export async function pickAgentExecutable(provider: ExternalAgentProvider) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  const current = settings.snapshot();
  if (current.loadError || current.external[provider].overridden) throw new YokaiError('FORBIDDEN', 'This executable cannot be changed here.');
  if (dialogs.open) throw new YokaiError('BUSY', 'A file dialog is already open.');
  dialogs.open = true;
  try {
    const choice = await dialog.showOpenDialog(owner, {
      title: `Choose the ${agentProviderNames[provider]} executable`,
      buttonLabel: 'Use executable',
      defaultPath: current.external[provider].path,
      properties: ['openFile'],
    });
    if (choice.canceled || !choice.filePaths[0] || owner.isDestroyed() || quitting) return settings.snapshot();
    return await applyExternalSettings(provider, settings.setExecutable(provider, choice.filePaths[0]));
  } finally {
    dialogs.open = false;
  }
}

export async function applyExternalSettings(provider: ExternalAgentProvider, write: Promise<SettingsSnapshot>) {
  const snapshot = await write;
  if (!quitting) agents.setExternalProvider(provider, configureExternalProvider(provider, snapshot.external[provider]));
  return snapshot;
}

export const setup = new ProviderSetup({
  home: homedir(),
  env: process.env,
  agents: () => settings.snapshot().external,
  ports: () => {
    if (!offeredNativeAgents.length) return undefined;
    const { local } = settings.snapshot();
    return { ollama: local.ollama.port, lmstudio: local.lmstudio.port };
  },
  onChanged: setupChanged,
});

/** Starts using what was just installed without a restart. */
async function setupChanged(provider: ProviderId, kind: SetupJobKind) {
  if (quitting) return;
  if (kind === 'model') {
    const { local, loadError } = settings.snapshot();
    if (local.ollama.model || local.ollama.modelOverride || loadError) return;
    const snapshot = await settings.setLocal({ provider: 'ollama', model: setupConfig.ollamaModel });
    agents.setNativeProvider('ollama', nativeProvider('ollama', snapshot.local.ollama));
  } else if (kind === 'install') {
    const agent = externalAgentProvider.parse(provider);
    const { external, loadError } = settings.snapshot();
    const stale = external[agent].custom && !external[agent].available && !loadError;
    await applyExternalSettings(agent, stale ? settings.setExecutable(agent) : Promise.resolve(settings.snapshot()));
  }
}

/** Every install and update is confirmed here, where the workbench page cannot answer for the person. */
async function confirmSetup(confirmation: Parameters<typeof confirmOver>[1], start: () => ReturnType<ProviderSetup['snapshot']>) {
  const owner = window;
  if (!owner || quitting) throw new YokaiError('FORBIDDEN', 'Workbench is unavailable.');
  if (dialogs.open) throw new YokaiError('BUSY', 'Another dialog is open.');
  dialogs.open = true;
  try {
    const agreed = await confirmOver(owner, confirmation);
    if (!agreed || owner.isDestroyed() || quitting) return await setup.snapshot();
    return await start();
  } finally {
    dialogs.open = false;
  }
}

export async function installProvider(provider: ExternalAgentProvider) {
  const { external } = settings.snapshot();
  if (external[provider].overridden || external[provider].available) {
    throw new YokaiError('FORBIDDEN', 'Yokai cannot install this provider here.');
  }
  return confirmSetup({
    title: `Install ${agentProviderNames[provider]}?`,
    details: [setup.installCommand(provider)],
    body: 'Yokai downloads this script from the vendor and runs it with your account’s access. It can change at any time.',
    confirm: 'Install',
  }, () => setup.install(provider));
}

export async function installModel() {
  if (!offeredNativeAgents.includes('ollama')) throw new YokaiError('FORBIDDEN', 'Local models are turned off.');
  return confirmSetup({
    title: `Download ${setupConfig.ollamaModel} with Ollama?`,
    details: [`ollama pull ${setupConfig.ollamaModel}`],
    body: 'The download is a few gigabytes.',
    confirm: 'Download',
  }, () => setup.installModel());
}

export function updateProviders(providers: ExternalAgentProvider[]) {
  const waiting = setup.updates().updates.filter(({ provider }) => providers.includes(provider));
  if (waiting.length === 0) throw new YokaiError('NOT_FOUND', 'There is no update to install.');
  const [first] = waiting;
  return confirmSetup({
    title: waiting.length === 1 ? `Update ${agentProviderNames[first!.provider]}?` : `Update ${waiting.length} providers?`,
    details: waiting.map(({ command }) => command),
    body: waiting.length === 1 ? 'The command runs with your account’s access.' : 'Each command runs with your account’s access.',
    confirm: waiting.length === 1 ? 'Update' : 'Update all',
  }, () => setup.update(waiting.map(({ provider }) => provider)));
}

/** Looks for updates when Yokai starts and once a day, while the person wants to be told. */
export function watchForUpdates() {
  if (process.env[setupConfig.checkEnv] === 'off') return;
  const check = () => { if (!quitting && preferences.get().notifyUpdates) void setup.check(); };
  check();
  setInterval(check, setupConfig.checkEveryMs).unref();
}

/** Picks up tools installed from a terminal while Yokai is open. */
export function refreshExternalProviders() {
  if (quitting) return;
  const { external } = settings.snapshot();
  for (const provider of externalAgentProvider.options) {
    const { enabled, available, path: executable } = external[provider];
    if ((enabled && available ? executable : undefined) === activeProviders[provider]?.executable) continue;
    agents.setExternalProvider(provider, configureExternalProvider(provider, external[provider]));
  }
}
