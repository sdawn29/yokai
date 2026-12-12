import type { SetupSnapshot, SetupStep } from '@yokai/workbench-contract';
import { Button, CircleCheckIcon, CircleDashedIcon, CircleIcon } from '@yokai/ui';
import type { SetupAction } from '../data/settings-queries';
import { SetupProgress } from './setup-progress';

const markers = {
  done: { icon: CircleCheckIcon, label: 'Done', tone: 'text-positive' },
  missing: { icon: CircleIcon, label: 'Not set up', tone: 'text-subtle' },
  unchecked: { icon: CircleDashedIcon, label: 'Not checked', tone: 'text-subtle' },
} as const;

export function SetupStepRow({ step, setup, installable, primary, busy, onAction }: {
  step: SetupStep;
  setup: SetupSnapshot;
  installable: boolean;
  primary: boolean;
  busy: boolean;
  onAction(action: SetupAction): void;
}) {
  const installing = setup.installing?.id === step.id ? setup.installing : undefined;
  const failure = setup.failure?.id === step.id ? setup.failure.message : undefined;
  const marker = markers[step.state];
  const download = step.id === 'ollamaModel';
  const verb = download ? 'Download' : 'Install';
  const name = download ? step.title.replace('Recommended model: ', '') : step.title;

  return <li className="ui-row flex-wrap items-start gap-x-3 gap-y-2 px-3.5 py-3">
    <span className={'grid h-5 w-3.5 shrink-0 place-items-center text-xs ' + marker.tone}>
      <marker.icon size={14} />
      <span className="sr-only">{marker.label}</span>
    </span>
    <div className="grid min-w-0 flex-1 basis-60 gap-1.5">
      <div>
        <p className="text-ui font-medium">{step.title}</p>
        <p className="mt-0.5 text-xs text-muted">{step.detail}</p>
      </div>
      {installing && <SetupProgress installing={installing} download={download} name={name} />}
      {failure && <p role="alert" className="text-xs text-danger">{failure}</p>}
    </div>
    <div className="flex flex-wrap items-center gap-1.5">
      {installing
        ? <Button variant="secondary" aria-label={`Cancel ${verb.toLowerCase()} of ${name}`}
          onClick={() => onAction({ kind: 'cancel' })}>Cancel</Button>
        : installable && <Button variant={primary ? 'primary' : 'secondary'} aria-label={`${verb} ${name}`}
          disabled={busy || Boolean(setup.installing)} onClick={() => onAction({ kind: 'install', id: step.id })}>{verb}</Button>}
    </div>
  </li>;
}
