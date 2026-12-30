import type { WorkspaceScope } from '@yokai/workbench-contract';

const root = ['pull-requests'] as const;

export const requestKeys = {
  all: () => root,
  of: (scope: WorkspaceScope) => [...root, scope] as const,
  /** Apart from the tab's own, which is read again each time its screen changes. */
  link: (sessionId: string, url: string) => ['pull-request-link', sessionId, url] as const,
};
