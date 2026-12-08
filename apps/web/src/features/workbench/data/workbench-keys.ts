const root = ['workbench'] as const;

export const workbenchKeys = {
  all: () => root,
  snapshot: () => [...root, 'snapshot'] as const,
};
