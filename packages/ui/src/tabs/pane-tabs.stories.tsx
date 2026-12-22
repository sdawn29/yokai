import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { FileTextIcon, GlobeIcon } from '../icons';
import { PaneTabs } from './pane-tabs';

const kinds = [
  { value: 'browser' as const, label: 'Browser', icon: <GlobeIcon size={16} />, content: <p>Local preview</p> },
  { value: 'files' as const, label: 'Files', icon: <FileTextIcon size={16} />, content: <p>README.md</p> },
];
type Kind = typeof kinds[number]['value'];

function TabsExample() {
  const [open, setOpen] = useState<Kind[]>(['browser', 'files']);
  const [tab, setTab] = useState<Kind | undefined>('browser');
  const add = (kind: Kind) => { setOpen((tabs) => tabs.includes(kind) ? tabs : [...tabs, kind]); setTab(kind); };
  return <PaneTabs label="Open tabs" tabs={kinds.filter(({ value }) => open.includes(value))} value={tab} onChange={(next) => setTab(next)}
    onClose={(kind) => { const rest = open.filter((item) => item !== kind); setOpen(rest); setTab(rest[0]); }}
    additions={kinds} onAdd={add} />;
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

export const CloseAndReopen: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('tab', { name: 'Browser' }).querySelector('[data-close]')!);
    await userEvent.click(canvas.getByRole('tab', { name: 'Files' }));
    await userEvent.keyboard('{Delete}');
    await expect(canvas.queryByRole('tab')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Files' }));
    await expect(canvas.getByRole('tab', { name: 'Files' })).toHaveAttribute('aria-selected', 'true');
  },
};
