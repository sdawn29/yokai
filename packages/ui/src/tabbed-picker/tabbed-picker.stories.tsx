import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { createAgent } from '@ui-sdk/react/agent';
import { expect, within } from 'storybook/test';
import { GhostIcon, TerminalIcon, WrenchIcon } from '../icons';
import { TabbedPicker } from './tabbed-picker';

const meta = { title: 'Controls/Tabbed Picker', component: TabbedPicker } satisfies Meta<typeof TabbedPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Models: Story = {
  args: {
    label: 'Model', groupLabel: 'Agents', searchLabel: 'Search agents or models', value: 'standard', onValueChange: () => {},
    groups: [
      { id: 'cursor', label: 'Cursor', icon: <TerminalIcon size={14} />, items: [
        { value: 'standard', label: 'Standard' }, { value: 'fast', label: 'Fast', keywords: ['cursor-fast-v2'] },
      ] },
      { id: 'codex', label: 'Codex', icon: <WrenchIcon size={14} />, items: [{ value: 'codex-default', label: 'Codex default' }] },
      { id: 'mock', label: 'Mock', icon: <GhostIcon size={14} />, items: [{ value: 'mock-agent', label: 'Mock agent' }] },
    ],
  },
  render: function Models(args) {
    const [value, setValue] = useState(args.value);
    return <div className="flex min-h-96 items-end justify-end p-4">
      <TabbedPicker {...args} value={value} onValueChange={setValue} />
    </div>;
  },
};

export const AgentInteraction: Story = {
  ...Models,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Model' }));
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog', { name: 'Model' });
    const agent = createAgent();
    const result = await agent.act({ steps: [{ ref: 'Codex', action: 'press' }] });
    await expect(result.ok, result.error?.message).toBe(true);
    await expect(within(dialog).getByRole('tab', { name: 'Codex' })).toHaveAttribute('aria-selected', 'true');
  },
};
