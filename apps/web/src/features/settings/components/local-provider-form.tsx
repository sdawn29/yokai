import { useState } from 'react';
import { agentProviderNames, localProviderSettings, settingsLimits } from '@yokai/workbench-contract';
import type { Actions, NativeAgentProvider, SettingsSnapshot } from '@yokai/workbench-contract';
import { Button, TextField } from '@yokai/ui';

export function LocalProviderForm({ provider, settings, busy, onSave }: {
  provider: NativeAgentProvider;
  settings: SettingsSnapshot['local'][NativeAgentProvider];
  busy: boolean;
  onSave: (args: Actions['saveLocalProvider']['args']) => void;
}) {
  const [model, setModel] = useState(settings.model);
  const [port, setPort] = useState(String(settings.port));
  const [error, setError] = useState<string>();
  const name = agentProviderNames[provider];
  const dirty = (!settings.modelOverride && model.trim() !== settings.model) ||
    (!settings.portOverride && port !== String(settings.port));

  return <form className="ui-row block min-w-0 space-y-3 px-3 py-3" onSubmit={(event) => {
    event.preventDefault();
    if (busy || !dirty) return;
    const parsed = localProviderSettings.safeParse({ model, port: /^\d+$/.test(port) ? Number(port) : NaN });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      setError(field === 'port' ? 'Enter a port from 1 to 65535.' : 'Enter a model name using letters, numbers, dots, slashes, colons, hyphens or underscores.');
      return;
    }
    setError(undefined);
    const changedModel = !settings.modelOverride && parsed.data.model !== settings.model;
    const changedPort = !settings.portOverride && parsed.data.port !== settings.port;
    if (!changedModel && !changedPort) {
      setModel(settings.model);
      setPort(String(settings.port));
      return;
    }
    onSave({
      provider,
      ...(changedModel ? { model: parsed.data.model } : {}),
      ...(changedPort ? { port: parsed.data.port } : {}),
    });
  }}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{name}</h2>
      <span className="text-xs text-muted">{settings.configured ? 'Model configured' : 'Model not configured'}</span>
    </div>
    <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_8rem]">
      <TextField label={name + ' model'} value={model} disabled={busy || settings.modelOverride}
        maxLength={settingsLimits.modelName} placeholder="Model identifier" onValueChange={(value) => { setError(undefined); setModel(value); }} />
      <TextField label={name + ' port'} value={port} disabled={busy || settings.portOverride}
        inputMode="numeric" maxLength={5} onValueChange={(value) => { setError(undefined); setPort(value); }} />
    </div>
    {(settings.modelOverride || settings.portOverride) && <p className="text-xs text-muted">
      {settings.modelOverride && settings.portOverride ? 'Model and port are' : settings.modelOverride ? 'Model is' : 'Port is'} set by the launch environment.
    </p>}
    {error && <p role="alert" className="text-xs">{error}</p>}
    <div className="flex justify-end">
      <Button type="submit" variant="secondary" disabled={busy || !dirty}>Save {name}</Button>
    </div>
  </form>;
}
