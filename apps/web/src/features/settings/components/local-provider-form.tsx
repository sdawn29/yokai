import { useState } from 'react';
import { agentProviderNames, localProviderSettings, settingsLimits } from '@yokai/workbench-contract';
import type { Actions, NativeAgentProvider, SettingsSnapshot } from '@yokai/workbench-contract';
import { Button, StatusLabel, Switch, TextField } from '@yokai/ui';
import { AgentLogo } from '../../sessions';

type LocalSettings = SettingsSnapshot['local'][NativeAgentProvider];

export function LocalProviderForm({ provider, settings, busy, saved, onSave }: {
  provider: NativeAgentProvider;
  settings: LocalSettings;
  busy: boolean;
  saved: boolean;
  onSave: (args: Actions['saveLocalProvider']['args']) => void;
}) {
  const [draft, setDraft] = useState<{ base: LocalSettings; model: string; port: string }>();
  const [invalidField, setInvalidField] = useState<'model' | 'port'>();
  const { model, port } = draft?.base.model === settings.model && draft.base.port === settings.port
    ? draft : { model: settings.model, port: String(settings.port) };
  const name = agentProviderNames[provider];
  const dirty = (!settings.modelOverride && model.trim() !== settings.model) ||
    (!settings.portOverride && port !== String(settings.port));

  return <form aria-labelledby={provider + '-local-settings'} className="ui-surface @container flex min-w-0 flex-col" onSubmit={(event) => {
    event.preventDefault();
    if (busy || !dirty) return;
    const parsed = localProviderSettings.safeParse({ model, port: /^\d+$/.test(port) ? Number(port) : NaN });
    if (!parsed.success) {
      setInvalidField(parsed.error.issues[0]?.path[0] === 'port' ? 'port' : 'model');
      return;
    }
    setInvalidField(undefined);
    const changedModel = !settings.modelOverride && parsed.data.model !== settings.model;
    const changedPort = !settings.portOverride && parsed.data.port !== settings.port;
    if (!changedModel && !changedPort) {
      setDraft(undefined);
      return;
    }
    onSave({
      provider,
      ...(changedModel ? { model: parsed.data.model } : {}),
      ...(changedPort ? { port: parsed.data.port } : {}),
    });
  }}>
    <header className="rule-b flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <div className="flex items-center gap-2.5">
        <span className="ui-emblem"><AgentLogo provider={provider} /></span>
        <h3 id={provider + '-local-settings'} className="ui-section-title">{name}</h3>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusLabel indicator={settings.enabled && settings.configured ? 'on' : 'off'}>
          {!settings.enabled ? 'Disabled' : settings.configured ? 'Model configured' : 'Model not configured'}
        </StatusLabel>
        <Switch aria-label={'Enable ' + name} checked={settings.enabled} readOnly={busy}
          onCheckedChange={(enabled) => onSave({ provider, enabled })} />
      </div>
    </header>
    <div className="grid grow content-start gap-3 px-4 py-4">
      <div className="grid items-start gap-3 @min-[21rem]:grid-cols-[minmax(0,1fr)_7rem]">
        <TextField label={name + ' model'} value={model} disabled={settings.modelOverride} readOnly={busy}
          error={invalidField === 'model' ? 'Use letters, numbers, dots, slashes, colons, hyphens or underscores.' : undefined}
          maxLength={settingsLimits.modelName} placeholder="Model identifier"
          onValueChange={(value) => { setInvalidField(undefined); setDraft({ base: settings, model: value, port }); }} />
        <TextField label={name + ' port'} value={port} disabled={settings.portOverride} readOnly={busy}
          error={invalidField === 'port' ? 'Enter a port from 1 to 65535.' : undefined}
          inputMode="numeric" maxLength={5}
          onValueChange={(value) => { setInvalidField(undefined); setDraft({ base: settings, model, port: value }); }} />
      </div>
      {(settings.modelOverride || settings.portOverride) && <p className="text-xs text-muted">
        {settings.modelOverride && settings.portOverride ? 'Model and port are' : settings.modelOverride ? 'Model is' : 'Port is'} set by the launch environment.
      </p>}
    </div>
    <div className="rule-t flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <p role="status" className="text-xs text-muted">{saved && !dirty ? `${name} settings saved.` : 'Changes apply when saved.'}</p>
      <Button type="submit" variant="secondary" aria-disabled={busy || !dirty} className="aria-disabled:opacity-60">Save {name}</Button>
    </div>
  </form>;
}
