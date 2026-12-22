import type { ExtensionContext, ViewBlock } from '@yokai/sdk';

/** A list that opens into a detail, to show those blocks. */
export function registerBrowse(views: ExtensionContext['views']) {
  let open = false;
  let tab = 'overview';
  let file = false;
  views.register('example.hello.browse', {
    render: () => {
      const blocks: ViewBlock[] = open ? [
        { type: 'heading', title: 'Request 1', back: { id: 'back' }, link: 'https://example.invalid/1' },
        { type: 'text', text: 'Cache the model list', strong: true },
        { type: 'branches', source: 'model-cache', target: 'main' },
        { type: 'field', id: 'tab', label: 'Parts', kind: 'tabs', value: tab, changes: true,
          options: [{ value: 'overview', label: 'Overview' }, { value: 'changes', label: 'Changes', suffix: '1' }, { value: 'comments', label: 'Comments' }] },
        ...(tab === 'overview' ? [{ type: 'text' as const, text: 'npm run example', copy: true }]
          : tab === 'changes' ? [{ type: 'list' as const, id: 'files', label: 'Files', rows: [{
            id: 'cache', title: 'src/cache.ts', lines: { added: 1, removed: 1 }, open: { id: 'file' },
            ...(file && { diff: '@@ -1 +1 @@\n-before\n+after' }),
          }] }]
          : [{ type: 'comment' as const, author: 'mira', time: '2 hours ago', file: 'src/cache.ts:1', text: 'Should this expire?' }]),
      ] : [
        { type: 'list', id: 'requests', label: 'Requests', rows: [{ id: 'one', title: 'Cache the model list', meta: 'mira', open: { id: 'open' } }] },
        { type: 'actions', actions: [{ id: 'docs', label: 'Read the docs', link: 'https://example.invalid/docs' }] },
      ];
      return { blocks };
    },
    action: ({ id, values }) => {
      if (id === 'open') open = true;
      if (id === 'back') { open = false; tab = 'overview'; file = false; }
      if (id === 'tab' && typeof values.tab === 'string') tab = values.tab;
      if (id === 'file') file = !file;
      return {};
    },
  });
}
