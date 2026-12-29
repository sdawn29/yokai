import type { WorkspaceScope } from '@yokai/workbench-contract';

const root = ['pull-requests'] as const;

export const requestKeys = {
  all: () => root,
  of: (scope: WorkspaceScope) => [...root, scope] as const,
};
