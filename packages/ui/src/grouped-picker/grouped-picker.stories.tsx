import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { createAgent } from '@ui-sdk/react/agent';
import { expect, within } from 'storybook/test';
import { EffortIcon, GhostIcon, TerminalIcon, WrenchIcon } from '../icons';
import { GroupedPicker } from './grouped-picker';

const meta = { title: 'Controls/Grouped Picker', component: GroupedPicker } satisfies Meta<typeof GroupedPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

const efforts = [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }];

export const Models: Story = {
  args: {
    label: 'Model', searchLabel: 'Search agents or models', value: 'standard', onValueChange: () => {},
    groups: [
      { id: 'cursor', label: 'Cursor', icon: <TerminalIcon size={16} />, items: [
        { value: 'standard', label: 'Standard' }, { value: 'fast', label: 'Fast', keywords: ['cursor-fast-v2'] },
      ] },
      { id: 'codex', label: 'Codex', icon: <WrenchIcon size={16} />, items: [{ value: 'astra', label: 'Astra' }] },
    ],
  },
  render: function Models(args) {
    const [value, setValue] = useState(args.value);
    const [effort, setEffort] = useState('low');
    const settings = value === 'astra' ? [{ id: 'effort', label: 'Effort', icon: <EffortIcon size={16} />, value: effort, options: efforts, onChange: setEffort }] : [];
    return <div className="flex min-h-128 items-end justify-end p-4">
      <GroupedPicker {...args} value={value} onValueChange={setValue} settings={settings}
        triggerDetail={value === 'astra' ? efforts.find((item) => item.value === effort)?.label : undefined} />
    </div>;
  },
};

/** One agent with more models than fit, to check the list scrolls. */
export const LongList: Story = {
  ...Models,
  args: {
    ...Models.args,
    groups: [
      { id: 'ollama', label: 'Ollama', icon: <GhostIcon size={16} />,
        items: Array.from({ length: 30 }, (_, index) => ({ value: 'local-' + (index + 1), label: 'Local model ' + (index + 1) })) },
      ...Models.args.groups,
    ],
  },
};

export const AgentInteraction: Story = {
  ...Models,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole('button', { name: 'Model' });
    await userEvent.click(trigger);
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog', { name: 'Model' });
    await userEvent.click(within(dialog).getByRole('option', { name: 'Astra' }));
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toHaveFocus();
    await expect(trigger).toHaveTextContent('Astra');
    await userEvent.click(trigger);
    const result = await createAgent().act({ steps: [{ ref: 'Effort', action: 'press' }] });
    await expect(result.ok, result.error?.message).toBe(true);
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole('menuitemradio', { name: 'Low' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(body.getByRole('menuitemradio', { name: 'High' }));
    await userEvent.keyboard('{Escape}');
    await expect(trigger).toHaveFocus();
    await expect(trigger).toHaveTextContent('High');
  },
};
