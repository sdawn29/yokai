import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Button } from '../button/button';
import { CommandMenu } from './command-menu';

function MenuExample({ empty = false }: { empty?: boolean }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('');
  return <>
    <Button onClick={() => setOpen(true)}>Open commands</Button>
    <CommandMenu open={open} onOpenChange={setOpen} items={empty ? [] : [
      { id: 'example.hello.greet', title: 'Say hello', source: 'Hello Yokai' },
      { id: 'example.other.about', title: 'About', source: 'Workbench utilities' },
    ]} onSelect={setSelected} />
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
