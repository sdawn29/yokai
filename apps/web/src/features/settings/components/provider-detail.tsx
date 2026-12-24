import type { ReactNode } from 'react';
import { agentProviderNames, externalAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider, ProviderId, ProviderSetupState, SettingsSnapshot, SetupSnapshot } from '@yokai/workbench-contract';
import { Button, CopyButton, StatusLabel, Switch, Notice } from '@yokai/ui';
import { remote } from '../../../platform/client';
import { AgentLogo } from '../../sessions';
import { useSetupAction } from '../data/settings-queries';
import type { SettingsChange } from '../data/settings-queries';
import { useUpdatesDialog } from '../data/updates-dialog';
import { checkedText } from '../model/checked-text';
import { isReady, jobLabel, providerEnabled, providerStatus } from '../model/provider-status';
import { LocalProviderForm } from './local-provider-form';

const about: Record<ProviderId, string> = {
  claude: 'Anthropic’s coding agent', codex: 'OpenAI’s coding agent', cursor: 'Cursor’s agent in the terminal',
  grok: 'xAI’s coding agent', ollama: 'Open models on this computer', lmstudio: 'Local model server with an app',
};
const vendors: Record<ExternalAgentProvider, string> = { claude: 'Anthropic', codex: 'OpenAI', cursor: 'Cursor', grok: 'xAI' };
const signInCommands: Record<ExternalAgentProvider, string> = {
  claude: 'claude auth login', codex: 'codex login', cursor: 'cursor-agent login', grok: 'grok login --oauth',
};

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
  const state = setup?.providers.find((entry) => entry.provider === provider);
  const config = external && settings.external[external];
  const job = setup?.job?.provider === provider ? setup.job : undefined;
  const failure = setup?.failures.find((entry) => entry.provider === provider);
  const ready = state !== undefined && isReady(settings, state);

  return <section aria-label={name} className="grid min-w-0 content-start gap-6 p-6">
    <div className="flex flex-wrap items-center gap-4">
      <span className="ui-emblem size-10! shrink-0"><AgentLogo provider={provider} size={20} /></span>
      <div className="min-w-0 flex-1">
        <h2 className="ui-page-title wrap-break-word">{name}</h2>
        <p className="text-xs text-muted">{about[provider]}</p>
      </div>
      {(!external || state?.installed || !enabled) && <Switch aria-label={'Enable ' + name} checked={enabled} readOnly={busy}
        onCheckedChange={(next) => onChange(external
          ? { kind: 'enable', args: { provider: external, enabled: next } }
          : { kind: 'save', args: { provider: native, enabled: next } })} />}
    </div>
    {state && enabled && (!ready || job || failure && failure.kind !== 'update') &&
      <NextStep settings={settings} setup={setup!} state={state} />}
    {!external ? <Block title="Updates" hint={`${name} updates itself. Yokai does not update it.`} />
      : state?.installed && enabled && <Updates provider={external} custom={Boolean(config?.custom)} setup={setup!} state={state} />}
    {external && config ? <Block title="Executable" hint="The command-line tool Yokai runs for this agent.">
      <div className="flex flex-wrap items-center gap-2">
        <div className={'ui-inset flex min-h-8 min-w-0 flex-1 basis-48 items-center px-3 py-1 font-mono text-xs wrap-anywhere ' + (config.available ? 'text-ink' : 'text-subtle')}>
          {config.available || config.custom || config.overridden ? config.path : 'No executable found'}
        </div>
        <Button variant="secondary" disabled={busy || config.overridden || Boolean(job)} aria-label={`Choose ${name} executable`}
          onClick={() => onChange({ kind: 'choose', args: { provider: external } })}>Choose file</Button>
        {config.custom && !config.overridden && <Button disabled={busy || Boolean(job)} aria-label={`Use the default ${name} executable`}
          onClick={() => onChange({ kind: 'reset', args: { provider: external } })}>Use default</Button>}
      </div>
      {config.overridden && <p className="text-xs text-muted">Set by the launch environment.</p>}
    </Block> : <Block title="Connection" hint="The local server Yokai connects to.">
      <LocalProviderForm provider={native} settings={settings.local[native]} busy={busy} saved={saved}
        onSave={(args) => onChange({ kind: 'save', args })} />
    </Block>}
    {external && state && !state.installed && state.installCommand &&
      <InstallCommand provider={external} command={state.installCommand} />}
  </section>;
}

function Block({ title, hint, children }: { title: string; hint: string; children?: ReactNode }) {
  return <div className="rule-t grid gap-3 pt-5">
    <div className="grid gap-0.5">
      <h3 className="ui-group-label">{title}</h3>
      <p className="text-xs text-subtle">{hint}</p>
    </div>
    {children}
  </div>;
}

/** The one thing standing between this provider and answering in a thread. */
function NextStep({ settings, setup, state }: { settings: SettingsSnapshot; setup: SetupSnapshot; state: ProviderSetupState }) {
  const action = useSetupAction();
  const cancel = useSetupAction();
  const { provider } = state;
  const name = agentProviderNames[provider];
  const parsed = externalAgentProvider.safeParse(provider);
  const external = parsed.success ? parsed.data : undefined;
  const native = provider as NativeAgentProvider;
  const status = providerStatus(settings, setup, provider);
  const job = setup.job?.provider === provider ? setup.job : undefined;
  const failure = setup.failures.find((entry) => entry.provider === provider && entry.kind !== 'update');
  // Another provider's step is running, and there is room for one.
  const busy = action.isPending || Boolean(setup.job);
  const retry = failure !== undefined;

  let text: string;
  let button: ReactNode = null;
  const primary = (label: string, accessible: string, run: () => void) =>
    <Button variant="primary" disabled={busy} aria-label={accessible} onClick={run}>{retry ? 'Try again' : label}</Button>;

  if (job) {
    text = job.kind === 'signIn' ? 'Finish signing in in your browser. This page updates when you are done.' : `${jobLabel(job)} ${name}`;
    button = <Button variant="secondary" aria-label={`Cancel ${name} setup`} onClick={() => cancel.mutate({ kind: 'cancel' })}>Cancel</Button>;
  } else if (external && !state.installed) {
    const overridden = settings.external[external].overridden;
    text = overridden ? 'The launch environment sets this executable, and there is nothing to run there.'
      : `Installs ${name} with ${vendors[external]}’s installer. You sign in afterwards.`;
    if (!overridden) button = primary('Install', `Install ${name}`, () => action.mutate({ kind: 'install', provider: external }));
  } else if (external && remote) {
    // The agent's sign-in opens the browser on the Mac, which a device never sees.
    text = `${name} is installed. Sign in on your Mac. With no screen on it, run “${signInCommands[external]}” in a thread’s Terminal tab.`;
    button = <CopyButton label="Copy sign-in command" onCopy={() => navigator.clipboard.writeText(signInCommands[external])} />;
  } else if (external) {
    text = `${name} is installed. Sign in happens in your browser; Yokai does not keep your account details.`;
    button = primary('Sign in', `Sign in to ${name}`, () => action.mutate({ kind: 'signIn', provider: external }));
  } else if (!state.installed) {
    text = `Download ${name} and ${native === 'ollama' ? 'open it' : 'start its local server under Developer'}. Yokai looks for it on port ${settings.local[native].port}.`;
    button = <Button variant="primary" aria-label={`Open the ${name} download page`}
      onClick={() => action.mutate({ kind: 'download', provider: native })}>Open download page</Button>;
  } else if (state.recommendedModel === 'missing') {
    text = `${name} is running. It needs a model; the recommended one is small and can call tools. A few gigabytes.`;
    button = primary('Get model', 'Get the recommended model', () => action.mutate({ kind: 'model' }));
  } else {
    text = `${name} is running. Enter the name of a model it has under Connection.`;
  }

  return <div className="ui-surface grid justify-items-start gap-3 p-4">
    <StatusLabel indicator={status.indicator}><span className="tabular-nums">{status.label}</span></StatusLabel>
    <p role="status" className="text-ui">{text}</p>
    {(failure?.message ?? action.error?.message) && <Notice form="line">{failure?.message ?? action.error?.message}</Notice>}
    {button}
  </div>;
}

function Updates({ provider, custom, setup, state }: {
  provider: ExternalAgentProvider; custom: boolean; setup: SetupSnapshot; state: ProviderSetupState;
}) {
  const name = agentProviderNames[provider];
  const cancel = useSetupAction();
  const review = useUpdatesDialog((store) => store.review);
  if (custom) return <Block title="Updates" hint="Yokai does not update a file you chose." />;
  const job = setup.job?.provider === provider && setup.job.kind === 'update';
  const failure = setup.failures.find((entry) => entry.provider === provider && entry.kind === 'update');
  const { version, latest, updateCommand, updatable } = state;

  return <Block title="Updates" hint={setup.checking ? 'Checking for a new version' : checkedText(setup.checkedAt)}>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="grid min-w-0 flex-1 basis-40 gap-0.5">
        <p className="text-ui font-medium tabular-nums">
          {updatable ? <>{version} <span aria-label="to" className="text-subtle">→</span> {latest}</> : version ? `Version ${version}` : 'Version unknown'}
        </p>
        <p role="status" className={'text-xs ' + (failure ? 'text-danger' : 'text-muted')}>
          {failure?.message ?? (job ? 'Updating' : updatable ? 'A new version is available.'
            : version && latest ? 'Up to date.' : 'No newer version is known.')}
        </p>
      </div>
      {job ? <Button variant="secondary" aria-label={`Cancel update of ${name}`} onClick={() => cancel.mutate({ kind: 'cancel' })}>Cancel</Button>
        : updatable && version && latest && updateCommand && <Button variant={state.signIn === 'out' ? 'secondary' : 'primary'}
          disabled={Boolean(setup.job)} aria-label={`Update ${name}`}
          onClick={() => review([{ provider, version, latest, command: updateCommand }])}>{failure ? 'Try again' : 'Update'}</Button>}
    </div>
  </Block>;
}

function InstallCommand({ provider, command }: { provider: ExternalAgentProvider; command: string }) {
  const action = useSetupAction();
  return <Block title="Install command" hint="The official script Install runs. Copy it to run it yourself.">
    <div className="flex min-w-0 items-start gap-1">
      <code className="min-w-0 flex-1 self-center bg-transparent p-0 font-mono text-xs wrap-anywhere text-muted">{command}</code>
      <CopyButton label={`Copy ${agentProviderNames[provider]} command`}
        onCopy={async () => { await action.mutateAsync({ kind: 'copy', provider }); }} />
    </div>
  </Block>;
}
