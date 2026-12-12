import type { SettingsSnapshot, SetupSnapshot, SetupStep } from '@yokai/workbench-contract';
import { useSetupAction } from '../data/settings-queries';
import { canInstall } from '../model/provider-status';
import { SetupStepRow } from './setup-step-row';

export function SetupList({ settings, setup, steps, compact }: {
  settings: SettingsSnapshot;
  setup: SetupSnapshot;
  steps: SetupStep[];
  compact?: boolean;
}) {
  const action = useSetupAction();
  const primary = steps.find((step) => canInstall(settings, step))?.id;
  const sent = action.variables;

  return <div className="grid gap-2">
    {action.error && <p role="alert" className="ui-surface p-3 text-ui">{action.error.message}</p>}
    <ul className="ui-list">
      {steps.map((step) => <SetupStepRow key={step.id} step={step} setup={setup} installable={canInstall(settings, step)}
        primary={step.id === primary} compact={compact} busy={action.isPending}
        copied={action.isSuccess && sent?.kind === 'copy' && sent.id === step.id} onAction={action.mutate} />)}
    </ul>
  </div>;
}
