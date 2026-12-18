import { useState } from 'react';
import { createAgent } from '@ui-sdk/react/agent';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Button } from '../button/button';
import { CommandMenu } from './command-menu';

function MenuExample({ empty = false }: { empty?: boolean }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('');
  const [query, setQuery] = useState('');
  const items = empty ? [] : [
    { id: 'example.hello.greet', title: 'Say hello', detail: 'Hello Yokai' },
    { id: 'example.other.about', title: 'About', detail: 'Workbench utilities' },
  ].filter(item => Object.values(item).join(' ').toLowerCase().includes(query.toLowerCase()));
  return <>
    <Button onClick={() => setOpen(true)}>Open commands</Button>
    <CommandMenu open={open} onOpenChange={setOpen}
      label="Search commands" query={query} onQueryChange={setQuery}
      empty={empty ? 'No commands available.' : 'No matching commands.'}
      groups={new Map(items.length ? [['Commands', items]] : [])} onSelect={setSelected} />
    {selected && <p role="status">Selected {selected}</p>}
  </>;
}

const meta = { title: 'Controls/Command Menu', component: MenuExample } satisfies Meta<typeof MenuExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Keyboard: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole('button', { name: 'Open commands' });
    await userEvent.click(trigger);
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog');
    const search = within(dialog).getByRole('combobox', { name: 'Search commands' });
    await expect(search).toHaveFocus();
    await userEvent.type(search, 'say hello');
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('status')).toHaveTextContent('example.hello.greet');
    await expect(trigger).toHaveFocus();
  },
};

export const Ready: Story = {};
export const Empty: Story = { args: { empty: true } };

export const AgentInteraction: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open commands' }));
    const agent = createAgent();
    const result = await agent.act({ steps: [{ ref: 'Search commands', action: 'setQuery', args: ['example.hello.greet'] }] });
    await expect(result.ok, result.error?.message).toBe(true);
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog');
    await expect(within(dialog).getByRole('option')).toHaveTextContent('Say hello');
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('status')).toHaveTextContent('example.hello.greet');
  },
};
