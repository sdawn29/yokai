import type { Meta, StoryObj } from '@storybook/react-vite';
import { SettingsIcon } from '../icons';
import { Tooltip } from './tooltip';

const meta = { title: 'Controls/Tooltip', component: Tooltip } satisfies Meta<typeof Tooltip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RailLink: Story = {
  args: {
    text: 'Open layout settings', side: 'right',
    children: <a href="#settings" aria-label="Settings" className="ui-control grid size-control place-items-center rounded-control bg-raised text-ink"><SettingsIcon size={16} aria-hidden="true" /></a>,
  },
};
