import { agentProviderNames } from '@yokai/workbench-contract';
import { GhostIcon, TabbedPicker } from '@yokai/ui';
import type { AgentChoices } from '../data/model-choices';
import { AgentLogo } from './agent-logo';

export function ModelPicker({ agents, value, onValueChange, disabled }: {
  agents: readonly AgentChoices[];
  value: string;
  onValueChange(value: string): void;
  disabled?: boolean;
}) {
  return <TabbedPicker label="Model" groupLabel="Agents" searchLabel="Search agents or models" value={value}
    disabled={disabled} onValueChange={onValueChange} groups={agents.map(({ provider, items }) => ({
      id: provider,
      label: agentProviderNames[provider],
      icon: provider === 'mock' ? <GhostIcon size={14} /> : <AgentLogo provider={provider} />,
      items,
    }))} />;
}
