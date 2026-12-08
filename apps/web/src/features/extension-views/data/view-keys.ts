const root = ['extension-views'] as const;

export const viewKeys = {
  all: () => root,
  detail: (viewId: string) => [...root, 'detail', viewId] as const,
};
