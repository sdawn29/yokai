import type { ReactNode } from 'react';
import { agentProviderNames, externalAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider, ProviderId, ProviderSetupState, SettingsSnapshot, SetupSnapshot } from '@yokai/workbench-contract';
import { Button, CopyButton, Switch, Notice, RetryIcon } from '@yokai/ui';
import { remote, workbenchClient } from '../../../platform/client';
import { useSetupAction } from '../data/settings-queries';
import type { SettingsChange } from '../data/settings-queries';
import { useUpdatesDialog } from '../data/updates-dialog';
import { isReady, jobLabel, providerEnabled } from '../model/provider-status';
import { LocalProviderForm } from './local-provider-form';
import { SettingRows } from './rows';
import type { SettingRow } from './rows';

export const about: Record<ProviderId, string> = {
  claude: 'Anthropic’s coding agent', codex: 'OpenAI’s coding agent', cursor: 'Cursor’s agent in the terminal',
  grok: 'xAI’s coding agent', ollama: 'Open models on this computer', lmstudio: 'Local model server with an app',
};
const vendors: Record<ExternalAgentProvider, string> = { claude: 'Anthropic', codex: 'OpenAI', cursor: 'Cursor', grok: 'xAI' };
const signInCommands: Record<ExternalAgentProvider, string> = {
  claude: 'claude auth login', codex: 'codex login', cursor: 'cursor-agent login', grok: 'grok login --oauth',
};

/** What an opened provider shows, in a card of its own: what stands in the way first, then its switch and the rest. */
export function ProviderDetail({ provider, settings, setup, busy, saved, onChange }: {
  provider: ProviderId;
  settings: SettingsSnapshot;
  setup?: SetupSnapshot;
  busy: boolean;
  saved: boolean;
  onChange(change: SettingsChange): void;
}) {
  const name = agentProviderNames[provider];
  const parsed = externalAgentProvider.safeParse(provider);
  const external = parsed.success ? parsed.data : undefined;
  const native = provider as NativeAgentProvider;
  const enabled = providerEnabled(settings, provider);
  const copy = useSetupAction();
  const state = setup?.providers.find((entry) => entry.provider === provider);
  const config = external && settings.external[external];
  const job = setup?.job?.provider === provider ? setup.job : undefined;
  const failure = setup?.failures.find((entry) => entry.provider === provider);
  const ready = state !== undefined && isReady(settings, state);

  const versions = useVersionRow(external, Boolean(config?.custom), setup, state);
  const next = useNextStep(settings, setup, provider);
  const rows: SettingRow[] = [
    ...(enabled && state && (!ready || job || failure && failure.kind !== 'update') && next ? [next] : []),
    ...(!external || state?.installed || !enabled ? [{
      id: 'enabled', label: 'Offer in new threads',
      control: <Switch aria-label={'Enable ' + name} checked={enabled} readOnly={busy}
        onCheckedChange={(on) => onChange(external
          ? { kind: 'enable', args: { provider: external, enabled: on } }
          : { kind: 'save', args: { provider: native, enabled: on } })} />,
    }] : []),
    ...(external ? state?.installed && enabled ? [versions] : []
      : [{ id: 'updates', label: 'Updates', description: `${name} updates itself. Yokai does not update it.` }]),
    ...(external && state && !state.installed && state.installCommand ? [{
      id: 'command', label: 'Install command', description: <span className="font-mono">{state.installCommand}</span>,
      control: <CopyButton label={`Copy ${name} command`} onCopy={async () => { await copy.mutateAsync({ kind: 'copy', provider: external }); }} />,
    }] : []),
    ...(external && config ? [{
      id: 'executable', label: 'Executable',
      description: config.available || config.custom || config.overridden ? <span className="font-mono">{config.path}</span> : 'No executable found',
      below: config.overridden && <p className="text-xs text-muted">Set by the launch environment.</p>,
      control: <>
        {config.custom && !config.overridden && <Button variant="secondary" disabled={busy || Boolean(job)} aria-label={`Use the default ${name} executable`}
          onClick={() => onChange({ kind: 'reset', args: { provider: external } })}>Use default</Button>}
        <Button variant="secondary" disabled={busy || config.overridden || Boolean(job)} aria-label={`Choose ${name} executable`}
          onClick={() => onChange({ kind: 'choose', args: { provider: external } })}>Choose file</Button>
      </>,
    }] : [{
      id: 'connection', label: 'Connection', description: 'The local server Yokai connects to.',
      below: <LocalProviderForm provider={native} settings={settings.local[native]} busy={busy} saved={saved}
        onSave={(args) => onChange({ kind: 'save', args })} />,
    }]),
  ];

  return <SettingRows rows={rows} />;
}

/** The one thing standing between this provider and answering in a thread. */
function useNextStep(settings: SettingsSnapshot, setup: SetupSnapshot | undefined, provider: ProviderId): SettingRow | undefined {
  const action = useSetupAction();
  const cancel = useSetupAction();
  const state = setup?.providers.find((entry) => entry.provider === provider);
  const name = agentProviderNames[provider];
  const parsed = externalAgentProvider.safeParse(provider);
  const external = parsed.success ? parsed.data : undefined;
  const native = provider as NativeAgentProvider;
  const job = setup?.job?.provider === provider ? setup.job : undefined;
  const failure = setup?.failures.find((entry) => entry.provider === provider && entry.kind !== 'update');
  // Another provider's step is running, and there is room for one.
  const busy = action.isPending || Boolean(setup?.job);
  const retry = failure !== undefined;
  if (!state) return undefined;

  let label: string;
  let text: string;
  let button: ReactNode = null;
  const primary = (words: string, accessible: string, run: () => void) =>
    <Button variant="primary" disabled={busy} aria-label={accessible} onClick={run}>{retry && <RetryIcon size={16} />}{retry ? 'Try again' : words}</Button>;

  if (job) {
    label = jobLabel(job);
    text = job.kind === 'signIn' ? 'Finish signing in in your browser. This page updates when you are done.' : `${jobLabel(job)} ${name}`;
    button = <Button variant="secondary" aria-label={`Cancel ${name} setup`} onClick={() => cancel.mutate({ kind: 'cancel' })}>Cancel</Button>;
  } else if (external && !state.installed) {
    label = 'Install';
    const overridden = settings.external[external].overridden;
    text = overridden ? 'The launch environment sets this executable, and there is nothing to run there.'
      : `Installs ${name} with ${vendors[external]}’s installer. You sign in afterwards.`;
    if (!overridden) button = primary('Install', `Install ${name}`, () => action.mutate({ kind: 'install', provider: external }));
  } else if (external && remote) {
    label = 'Sign in';
    // The agent's sign-in opens the browser on the Mac, which a device never sees.
    text = `${name} is installed. Sign in on your Mac. With no screen on it, run “${signInCommands[external]}” in a thread’s Terminal tab.`;
    button = <CopyButton label="Copy sign-in command" onCopy={() => workbenchClient.agents.copyReplyCode(signInCommands[external])} />;
  } else if (external) {
    label = 'Sign in';
    text = `${name} is installed. Sign in happens in your browser; Yokai does not keep your account details.`;
    button = primary('Sign in', `Sign in to ${name}`, () => action.mutate({ kind: 'signIn', provider: external }));
  } else if (!state.installed) {
    label = 'Download';
    text = `Download ${name} and ${native === 'ollama' ? 'open it' : 'start its local server under Developer'}. Yokai looks for it on port ${settings.local[native].port}.`;
    button = <Button variant="primary" aria-label={`Open the ${name} download page`}
      onClick={() => action.mutate({ kind: 'download', provider: native })}>Open download page</Button>;
  } else if (state.recommendedModel === 'missing') {
    label = 'Model';
    text = `${name} is running. It needs a model; the recommended one is small and can call tools. A few gigabytes.`;
    button = primary('Get model', 'Get the recommended model', () => action.mutate({ kind: 'model' }));
  } else {
    label = 'Model';
    text = `${name} is running. Enter the name of a model it has under Connection.`;
  }

  const problem = failure?.message ?? action.error?.message;
  return { id: 'next', label, description: <span role="status">{text}</span>, below: problem && <Notice form="line">{problem}</Notice>, control: button };
}

/** The version this agent has, and the update waiting for it. */
function useVersionRow(provider: ExternalAgentProvider | undefined, custom: boolean, setup?: SetupSnapshot, state?: ProviderSetupState): SettingRow {
  const cancel = useSetupAction();
  const review = useUpdatesDialog((store) => store.review);
  const { version, latest, updateCommand, updatable } = state ?? {};
  const row = { id: 'version', label: 'Version' };
  if (custom) return { ...row, description: `${version ? version + '. ' : ''}Yokai does not update a file you chose.` };
  const name = provider && agentProviderNames[provider];
  const job = setup?.job?.provider === provider && setup?.job?.kind === 'update';
  const failure = setup?.failures.find((entry) => entry.provider === provider && entry.kind === 'update');

  return {
    ...row,
    description: <span role="status" className="tabular-nums">{job ? `Updating to ${latest ?? 'the newest version'}`
      : updatable ? `${version} is installed. ${latest} is available.`
      : version ? `${version}. ${latest ? 'Up to date.' : 'No newer version is known.'}` : 'Version unknown'}</span>,
    below: failure && <Notice form="line">{failure.message}</Notice>,
    control: job ? <Button variant="secondary" aria-label={`Cancel update of ${name}`} onClick={() => cancel.mutate({ kind: 'cancel' })}>Cancel</Button>
      : provider && updatable && version && latest && updateCommand && <Button variant="secondary" disabled={Boolean(setup?.job)} aria-label={`Update ${name}`}
        onClick={() => review([{ provider, version, latest, command: updateCommand }])}>{failure ? 'Try again' : 'Update'}</Button>,
  };
}
