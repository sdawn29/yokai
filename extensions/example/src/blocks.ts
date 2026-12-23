import type { ExtensionContext, ViewBlock } from '@yokai/sdk';

const id = 'example.hello.blocks';

/** One view with every block, to copy from and to test against. */
export function registerBlocks(views: ExtensionContext['views']) {
  let saves = 0, resets = 0, refreshed = 0, note = '';
  const requests = [{ id: '1', title: 'First request', meta: 'Just now' }, { id: '2', title: 'Second request', meta: 'Yesterday' }];
  const main = (): Extract<ViewBlock, { type: 'columns' }>['main'] => [
    { type: 'list', id: 'requests', label: 'Requests', selectable: true, searchable: true, rows: requests },
    { type: 'field', id: 'name', label: 'Name', kind: 'text', value: '' },
    { type: 'field', id: 'about', label: 'About', kind: 'textarea', value: '' },
    { type: 'field', id: 'host', label: 'Host', kind: 'select', value: 'a', options: [{ value: 'a', label: 'First' }, { value: 'b', label: 'Second' }] },
    { type: 'field', id: 'draft', label: 'Draft', kind: 'switch', value: false },
    { type: 'field', id: 'size', label: 'Size', kind: 'segments', value: 's', options: [{ value: 's', label: 'Small' }, { value: 'l', label: 'Large' }] },
    { type: 'actions', actions: [
      { id: 'save', label: 'Save', style: 'primary' },
      { id: 'details', label: 'Details' },
      { id: 'refresh', label: 'Refresh me' },
      { id: 'fail', label: 'Fail halfway' },
      { id: 'reset', label: 'Reset', style: 'danger', confirm: { title: 'Reset the count?', details: [], button: 'Reset' } },
    ] },
  ];
  views.register('example.hello.side', ({ folder }) => ({ blocks: [
    { type: 'text', text: 'Shown beside the thread.' },
    { type: 'text', text: folder ?? 'No folder' },
  ] }));
  views.register(id, {
    render: () => ({ blocks: [
      { type: 'heading', title: 'Every block', description: 'What an extension can put on screen.' },
      { type: 'status', text: 'Signed in', state: 'on' },
      { type: 'notice', tone: 'info', title: 'Sample', text: 'Nothing here leaves your computer.' },
      { type: 'text', text: `Saves: ${saves}. Resets: ${resets}. Refreshes: ${refreshed}.` },
      { type: 'row', gap: 8, blocks: [
        { type: 'column', gap: 4, padding: 12, blocks: [{ type: 'text', text: 'Open requests' }, { type: 'text', text: '2', strong: true }] },
        { type: 'column', gap: 4, padding: 12, blocks: [{ type: 'text', text: 'Failed checks' }, { type: 'text', text: '0', strong: true }] },
      ] },
      { type: 'columns', main: main(), side: [
        { type: 'text', text: 'Side column' },
        { type: 'diff', file: 'sample.ts', line: 1, text: '@@ -1 +1 @@\n-old line\n+new line' },
        { type: 'loading', text: 'Loading more' },
        { type: 'empty', title: 'Nothing else' },
      ] },
      { type: 'command', commandId: 'example.hello.greet', label: 'Say hello' },
    ] }),
    action({ id: action, values, selected }) {
      if (action === 'save') {
        saves++;
        return { message: `Saved ${String(values.name)}, ${selected.requests?.length ?? 0} selected` };
      }
      if (action === 'reset') resets++;
      if (action === 'fail') {
        saves++;
        throw new Error('Stopped halfway.');
      }
      if (action === 'details') {
        return { dialog: { title: 'Details', blocks: [
          { type: 'field', id: 'note', label: 'Note', kind: 'text', value: note },
          { type: 'actions', actions: [{ id: 'done', label: 'Done', style: 'primary' }] },
        ] } };
      }
      if (action === 'done') {
        note = String(values.note);
        return { close: true, message: `Noted ${note}` };
      }
      if (action === 'refresh') {
        setTimeout(() => {
          refreshed++;
          views.refresh(id);
        }, 1000);
      }
      return {};
    },
  });
}
