import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { PanelTabs } from './tabs';
import type { PanelTab } from './tabs';

const tabs: PanelTab<'browser' | 'files'>[] = [
  { value: 'browser', label: 'Browser', content: <p>Local preview</p> },
  { value: 'files', label: 'Files', content: <p>README.md</p> },
];

function TabsExample() {
  const [tab, setTab] = useState<'browser' | 'files'>('browser');
  return <PanelTabs value={tab} onChange={setTab} tabs={tabs} label="Additional windows" />;
}

const meta = { title: 'Layout/Panel Tabs', component: TabsExample } satisfies Meta<typeof TabsExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const UtilityTabs: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('tab', { name: 'Browser' }));
    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByRole('tab', { name: 'Files' })).toHaveAttribute('aria-selected', 'true');
  },
};
