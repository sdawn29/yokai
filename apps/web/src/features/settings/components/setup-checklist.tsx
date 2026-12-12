import { useState } from 'react';
import type { SettingsSnapshot, SetupSnapshot, SetupStep } from '@yokai/workbench-contract';
import {
  Button, CheckIcon, ChevronRightIcon, CircleCheckIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, CopyIcon,
} from '@yokai/ui';
import { useSetupAction } from '../data/settings-queries';
import { canInstall } from '../model/provider-status';
import { SetupProgress } from './setup-progress';

const stateLabels = { done: 'Done', missing: 'Not set up', unchecked: 'Not checked' } as const;

/** A provider's setup as numbered steps, with only the one to do next open. */
export function SetupChecklist({ settings, setup, steps }: {
  settings: SettingsSnapshot;
  setup: SetupSnapshot;
  steps: SetupStep[];
}) {
  const action = useSetupAction();
  const [toggled, setToggled] = useState<Partial<Record<string, boolean>>>({});
  const primary = steps.find((step) => canInstall(settings, step))?.id;
  const next = steps.find((step) => step.state !== 'done')?.id;
  const sent = action.variables;

  return <div className="grid gap-2">
    {action.error && <p role="alert" className="ui-surface p-3 text-ui">{action.error.message}</p>}
    <ol className="ui-list">
      {steps.map((step, index) => {
        const installing = setup.installing?.id === step.id ? setup.installing : undefined;
        const failure = setup.failure?.id === step.id ? setup.failure.message : undefined;
        const copied = action.isSuccess && sent?.kind === 'copy' && sent.id === step.id;
        const download = step.id === 'ollamaModel';
        const verb = download ? 'Download' : 'Install';
        const name = download ? step.title.replace('Recommended model: ', '') : step.title;
        const done = step.state === 'done';
        const open = toggled[step.id] ?? (Boolean(installing || failure) || step.id === (primary ?? next));
        return <li key={step.id} className="ui-row block p-0">
          <Collapsible open={open} onOpenChange={(value) => setToggled((current) => ({ ...current, [step.id]: value }))}>
            <CollapsibleTrigger className="group ui-focus-inside flex min-h-11 w-full items-center gap-3 px-3.5 py-2
              text-start hover:bg-raised/50 after:hidden">
              <span aria-hidden="true" className="grid size-4.5 shrink-0 place-items-center">
                {done ? <CircleCheckIcon size={18} className="text-positive" />
                  : <span className={`grid size-4.5 place-items-center rounded-sm text-caption tabular-nums
                    ${step.id === next ? 'bg-ink font-semibold text-canvas' : 'bg-raised text-subtle'}`}>{index + 1}</span>}
              </span>
              <span className="sr-only">{stateLabels[step.state]}: </span>
              <span className="min-w-0 flex-1 text-ui font-medium wrap-anywhere">{step.title}</span>
              <span aria-hidden="true" className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90
                motion-reduce:transition-none"><ChevronRightIcon size={12} /></span>
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <div className="grid min-w-0 gap-2 ps-11 pe-3.5 pb-3">
                <p className="text-xs text-muted">{step.detail}</p>
                {step.command && !done && <div className="ui-inset flex min-w-0 items-start gap-2 py-1.5 ps-2.5 pe-1.5">
                  <code className="min-w-0 flex-1 self-center bg-transparent p-0 font-mono text-xs wrap-anywhere text-ink">{step.command}</code>
                  <Button aria-label={`Copy ${step.title} command`} title={copied ? 'Copied' : 'Copy'}
                    className="size-6 min-h-6! shrink-0 justify-center rounded-md p-0 text-subtle hover:bg-raised hover:text-ink"
                    onClick={() => action.mutate({ kind: 'copy', id: step.id })}>
                    {copied ? <CheckIcon size={14} className="text-positive" /> : <CopyIcon size={14} />}
                  </Button>
                  <span role="status" className="sr-only">{copied ? 'Copied' : ''}</span>
                </div>}
                {installing && <SetupProgress installing={installing} download={download} name={name} />}
                {failure && <p role="alert" className="text-xs text-danger">{failure}</p>}
                <div className="flex flex-wrap justify-end gap-1.5 empty:hidden">
                  {step.guide && !done && <Button variant="ghost" aria-label={`Open ${step.title} guide`}
                    onClick={() => action.mutate({ kind: 'guide', id: step.id })}>Guide</Button>}
                  {installing
                    ? <Button variant="secondary" aria-label={`Cancel ${verb.toLowerCase()} of ${name}`}
                      onClick={() => action.mutate({ kind: 'cancel' })}>Cancel</Button>
                    : canInstall(settings, step) && <Button variant={step.id === primary ? 'primary' : 'secondary'}
                      aria-label={`${verb} ${name}`} disabled={action.isPending || Boolean(setup.installing)}
                      onClick={() => action.mutate({ kind: 'install', id: step.id })}>{verb}</Button>}
                </div>
              </div>
            </CollapsiblePanel>
          </Collapsible>
        </li>;
      })}
    </ol>
  </div>;
}
