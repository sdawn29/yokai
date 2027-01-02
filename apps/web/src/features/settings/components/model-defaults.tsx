import { agentProviderNames, externalAgentProvider } from '@yokai/workbench-contract';
import type { ExternalAgentProvider } from '@yokai/workbench-contract';
import { usePreferences, useSetPreferences } from '../../../app/preferences';
import { AgentLogo, useAgentSnapshot, useModelChoices } from '../../sessions';
import { Choice, SettingEmpty, SettingRows, SettingSection } from './rows';
import type { SettingRow } from './rows';

const none = 'agent-default';

/** The model and effort a new thread starts with, from each agent's own list. */
export function ModelDefaults() {
  const snapshot = useAgentSnapshot().data;
  const { agentCatalogs } = useModelChoices({
    grokAvailable: snapshot?.grokAvailable ?? false, codexAvailable: snapshot?.codexAvailable ?? false,
    claudeAvailable: snapshot?.claudeAvailable ?? false, cursorAvailable: snapshot?.cursorAvailable ?? false,
  });
  const { models } = usePreferences();
  const save = useSetPreferences();
  const available: Record<ExternalAgentProvider, boolean> = {
    grok: Boolean(snapshot?.grokAvailable), codex: Boolean(snapshot?.codexAvailable),
    claude: Boolean(snapshot?.claudeAvailable), cursor: Boolean(snapshot?.cursorAvailable),
  };

  function choose(provider: ExternalAgentProvider, modelId?: string, effort?: string) {
    const rest = Object.fromEntries(Object.entries(models).filter(([key]) => key !== provider));
    save.mutate({ models: { ...rest, ...(modelId && { [provider]: { modelId, ...(effort && { effort }) } }) } });
  }

  const rows = externalAgentProvider.options.filter((provider) => available[provider]).map((provider): SettingRow => {
    const catalog = agentCatalogs[provider];
    // Claude Code's own default row, which could be chosen before, is the same as no choice.
    const chosen = models[provider]?.modelId === 'default' ? undefined : models[provider];
    const name = agentProviderNames[provider];
    const efforts = chosen && (catalog?.modelEfforts.find(({ modelId }) => modelId === chosen.modelId)?.options
      ?? (catalog?.current === chosen.modelId ? catalog.effort?.options : undefined));
    const listed = catalog?.options.map(({ id, name }) => ({ value: id, label: name })) ?? [];
    return {
      id: provider, label: name, icon: <AgentLogo provider={provider} size={16} />,
      description: catalog ? undefined : 'Loading its models',
      reset: chosen ? () => choose(provider) : undefined,
      control: <div className="flex flex-wrap justify-end gap-1">
        <Choice label={`${name} model`} value={chosen?.modelId ?? none}
          options={[{ value: none, label: 'Agent default' }, ...listed,
            ...(chosen && !listed.some(({ value }) => value === chosen.modelId) ? [{ value: chosen.modelId, label: chosen.modelId }] : [])]}
          onChange={(value) => choose(provider, value === none ? undefined : value)} />
        {chosen && efforts && <Choice label={`${name} effort`} value={efforts.some(({ id }) => id === chosen.effort) ? chosen.effort! : none}
          options={[{ value: none, label: 'Default effort' }, ...efforts.map(({ id, name }) => ({ value: id, label: name }))]}
          onChange={(value) => choose(provider, chosen.modelId, value === none ? undefined : value)} />}
      </div>,
    };
  });

  return <SettingSection label="Model by agent" id="settings-models">
    {rows.length ? <SettingRows rows={rows} /> : <SettingEmpty>Set up an agent under Providers to choose its model.</SettingEmpty>}
  </SettingSection>;
}
