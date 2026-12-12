import type { SetupSnapshot } from '@yokai/workbench-contract';
import { Progress, ProgressIndicator, ProgressTrack } from '@yokai/ui';

export function SetupProgress({ installing, download, name }: {
  installing: NonNullable<SetupSnapshot['installing']>;
  download: boolean;
  name: string;
}) {
  return <div className="grid gap-1">
    <p role="status" className="text-xs text-muted">
      {download ? 'Downloading' : 'Installing'}{installing.percent === undefined ? '…' : `… ${installing.percent}%`}
    </p>
    <Progress value={installing.percent ?? null} aria-label={`${download ? 'Download' : 'Install'} ${name} progress`}>
      <ProgressTrack className="h-1 w-full overflow-hidden rounded-sm bg-raised">
        <ProgressIndicator className="h-full rounded-sm bg-ink data-indeterminate:w-1/3 motion-safe:data-indeterminate:animate-pulse" />
      </ProgressTrack>
    </Progress>
  </div>;
}
