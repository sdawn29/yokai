import { agentProviderNames, externalAgentProvider, nativeAgentProvider } from '@yokai/workbench-contract';
import { Button, PageHeading, TerminalIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { useChangeProviderSettings, useProviderSettings, useRestartForSettings } from '../data/settings-queries';
import { LocalProviderForm } from './local-provider-form';

export function ProviderSettings({ panel, title }: { panel: 'external' | 'local'; title: string }) {
  const query = useProviderSettings();
  const change = useChangeProviderSettings();
  const restart = useRestartForSettings();
  const settings = query.data;
  const busy = Boolean(settings?.loadError) || change.isPending || restart.isPending;

  return <section className="page-content" aria-labelledby="provider-settings">
    <PageHeading title={title} id="provider-settings" icon={<TerminalIcon size={17} />}
      description={panel === 'external'
        ? 'Choose trusted executables for Cursor, Codex and Claude Code. Sign in through each agent’s CLI.'
        : 'Set the model identifier and local server port for each provider. Leave the model blank to disable it.'} />
    {workbenchClient.mode === 'preview' ? <p className="mt-4 text-sm text-muted">Open Yokai desktop to configure providers.</p>
      : query.isPending ? <p className="mt-4 text-sm text-muted" role="status">Loading provider settings…</p>
      : query.isError ? <div className="mt-4 flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm">{query.error.message}</p>
        <Button variant="secondary" onClick={() => { void query.refetch(); }}>Retry</Button>
      </div> : settings && <>
        {settings.restartRequired && <div className="ui-surface mt-4 flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <p role="status" className="text-xs text-muted">Restart Yokai to apply saved provider changes.</p>
          <Button variant="secondary" disabled={busy} onClick={() => restart.mutate()}>Restart Yokai</Button>
        </div>}
        {settings.loadError && <p role="alert" className="mt-3 text-sm">{settings.loadError}</p>}
        {(change.error || restart.error) && <p role="alert" className="mt-3 text-sm">{(change.error ?? restart.error)?.message}</p>}
        <div className="ui-list mt-4">
          {panel === 'external' ? externalAgentProvider.options.map((provider) => {
            const config = settings.external[provider];
            const name = agentProviderNames[provider];
            return <div className="ui-row flex-wrap items-center justify-between gap-2 px-3 py-3" key={provider}>
              <div className="min-w-0 flex-1 basis-52">
                <h2 className="text-sm font-semibold">{name}</h2>
                <p className="mt-0.5 wrap-anywhere font-mono text-xs text-muted">{config.path}</p>
                <p className="mt-1 text-xs text-muted">
                  {config.available ? 'Executable found' : 'Executable unavailable'}
                  {config.overridden ? ' · Set by launch environment' : config.custom ? '' : ' · Default path'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {config.custom && !config.overridden && <Button variant="secondary" disabled={busy}
                  aria-label={'Reset ' + name + ' executable'}
                  onClick={() => change.mutate({ kind: 'reset', args: { provider } })}>Use default</Button>}
                <Button variant="secondary" disabled={busy || config.overridden} aria-label={'Choose ' + name + ' executable'}
                  onClick={() => change.mutate({ kind: 'choose', args: { provider } })}>Choose file</Button>
              </div>
            </div>;
          }) : nativeAgentProvider.options.map((provider) => {
            const config = settings.local[provider];
            return <LocalProviderForm key={provider + ':' + config.model + ':' + config.port} provider={provider}
              settings={config} busy={busy} onSave={(args) => change.mutate({ kind: 'save', args })} />;
          })}
        </div>
      </>}
  </section>;
}
