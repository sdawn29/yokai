import type { SettingsSnapshot, SetupSnapshot, SetupStep } from '@yokai/workbench-contract';
import { useSetupAction } from '../data/settings-queries';
import { canInstall } from '../model/provider-status';
import { SetupStepRow } from './setup-step-row';

export function SetupList({ settings, setup, steps }: {
  settings: SettingsSnapshot;
  setup: SetupSnapshot;
  steps: SetupStep[];
}) {
  const action = useSetupAction();
  const primary = steps.find((step) => canInstall(settings, step))?.id;

  return <div className="grid gap-2">
    {action.error && <p role="alert" className="ui-surface p-3 text-ui">{action.error.message}</p>}
    <ul className="ui-list">
      {steps.map((step) => <SetupStepRow key={step.id} step={step} setup={setup} installable={canInstall(settings, step)}
        primary={step.id === primary} busy={action.isPending} onAction={action.mutate} />)}
    </ul>
  </div>;
}
