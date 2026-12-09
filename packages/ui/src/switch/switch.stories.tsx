import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { createAgent } from '@ui-sdk/react/agent';
import { expect } from 'storybook/test';
import { SwitchRow } from './switch';

const meta = { title: 'Controls/Switch Row', component: SwitchRow } satisfies Meta<typeof SwitchRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Preferences: Story = {
  args: { label: 'Show left sidebar', description: 'Show the navigation beside the activity rail.', checked: true, onChange: () => {} },
  render: function Preferences(args) {
    const [checked, setChecked] = useState(args.checked);
    return <div className="ui-list"><SwitchRow {...args} checked={checked} onChange={setChecked} /></div>;
  },
};

export const AgentInteraction: Story = {
  ...Preferences,
  play: async ({ canvas }) => {
    const agent = createAgent();
    const label = 'Show left sidebar';
    const preference = canvas.getByRole('switch', { name: label });
    await expect(preference).toBeChecked();
    const entry = agent.snapshot().find((component) => component.label === label && !component.offPage);
    await expect(entry).toBeDefined();
    const result = await agent.act({ steps: [{ ref: label, action: 'setChecked', args: [false] }] });
    await expect(result.ok, result.error?.message).toBe(true);
    await expect(preference).not.toBeChecked();
  },
};
