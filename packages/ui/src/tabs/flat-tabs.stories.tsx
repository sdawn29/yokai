import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { FlatTabs } from './flat-tabs';

type Source = 'turn' | 'uncommitted' | 'history';
const tabs: { value: Source; label: string; suffix?: string }[] = [
  { value: 'turn', label: 'Last turn', suffix: '3' },
  { value: 'uncommitted', label: 'Uncommitted', suffix: '7' },
  { value: 'history', label: 'Commits' },
];

function Example({ compact }: { compact: boolean }) {
  const [value, setValue] = useState<Source>('uncommitted');
  return <FlatTabs<Source> label="Changes shown" tabs={tabs} value={value} onChange={setValue} compact={compact} />;
}

const meta = { title: 'Layout/Flat Tabs', component: Example, args: { compact: false } } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('tab', { name: 'Last turn 3' }));
    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByRole('tab', { name: 'Uncommitted 7' })).toHaveAttribute('aria-selected', 'true');
  },
};

export const Compact: Story = { args: { compact: true } };
