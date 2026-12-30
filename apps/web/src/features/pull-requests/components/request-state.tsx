import { MergeIcon, PullRequestIcon } from '@yokai/ui';
import type { RequestState, ThreadRequest } from '@yokai/workbench-contract';

export const stateWords: Record<RequestState, { label: string; color: string; indicator: 'on' | 'off' | 'running' | 'failed' }> = {
  failed: { label: 'Check failed', color: 'text-danger', indicator: 'failed' },
  ready: { label: 'Ready to merge', color: 'text-positive', indicator: 'on' },
  checking: { label: 'Checks running', color: 'text-info', indicator: 'running' },
  review: { label: 'In review', color: 'text-muted', indicator: 'off' },
  draft: { label: 'Draft', color: 'text-muted', indicator: 'off' },
  merged: { label: 'Merged', color: 'text-subtle', indicator: 'on' },
  closed: { label: 'Closed', color: 'text-subtle', indicator: 'off' },
};

/** What the host calls them, for a screen reader. */
export const requestNoun = ({ mark }: Pick<ThreadRequest, 'mark'>) => mark === '!' ? 'merge request' : 'pull request';

export function RequestIcon({ state, className = '' }: { state: RequestState; className?: string }) {
  const Icon = state === 'merged' ? MergeIcon : PullRequestIcon;
  return <Icon size={16} className={className} aria-hidden="true" />;
}
