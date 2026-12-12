import type { SetupSnapshot, SetupStep } from '@yokai/workbench-contract';
import { Button, Progress, ProgressIndicator, ProgressTrack, CircleCheckIcon, CircleDashedIcon, CircleIcon } from '@yokai/ui';
import type { SetupAction } from '../data/settings-queries';

const markers = {
  done: { icon: CircleCheckIcon, label: 'Done', tone: 'text-positive' },
  missing: { icon: CircleIcon, label: 'Not set up', tone: 'text-subtle' },
  unchecked: { icon: CircleDashedIcon, label: 'Not checked', tone: 'text-subtle' },
} as const;

export function SetupStepRow({ step, setup, installable, primary, compact, busy, copied, onAction }: {
  step: SetupStep;
  setup: SetupSnapshot;
  installable: boolean;
  primary: boolean;
  /** Leaves the command and guide to the provider's own page. */
  compact?: boolean;
  busy: boolean;
  copied: boolean;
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
      {!compact && step.command && step.state !== 'done' && <div className="flex min-w-0 items-center gap-1.5">
        <code className="ui-inset min-w-0 flex-1 wrap-anywhere px-2.5 py-1.5 font-mono text-xs text-ink">{step.command}</code>
        <Button variant="ghost" aria-label={`Copy ${step.title} command`}
          onClick={() => onAction({ kind: 'copy', id: step.id })}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>}
      {installing && <div className="grid gap-1">
        <p role="status" className="text-xs text-muted">
          {download ? 'Downloading' : 'Installing'}{installing.percent === undefined ? '…' : `… ${installing.percent}%`}
        </p>
        <Progress value={installing.percent ?? null} aria-label={`${verb} ${name} progress`}>
          <ProgressTrack className="h-1 w-full overflow-hidden rounded-full bg-raised">
            <ProgressIndicator className="h-full rounded-full bg-ink data-indeterminate:w-1/3 motion-safe:data-indeterminate:animate-pulse" />
          </ProgressTrack>
        </Progress>
      </div>}
      {failure && <p role="alert" className="text-xs text-danger">{failure}</p>}
    </div>
    <div className="flex flex-wrap items-center gap-1.5">
      {!compact && step.guide && step.state !== 'done' && <Button variant="ghost" aria-label={`Open ${step.title} guide`}
        onClick={() => onAction({ kind: 'guide', id: step.id })}>Guide</Button>}
      {installing
        ? <Button variant="secondary" aria-label={`Cancel ${verb.toLowerCase()} of ${name}`}
          onClick={() => onAction({ kind: 'cancel' })}>Cancel</Button>
        : installable && <Button variant={primary ? 'primary' : 'secondary'} aria-label={`${verb} ${name}`}
          disabled={busy || Boolean(setup.installing)} onClick={() => onAction({ kind: 'install', id: step.id })}>{verb}</Button>}
    </div>
  </li>;
}
