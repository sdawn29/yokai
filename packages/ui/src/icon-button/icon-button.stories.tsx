import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { StopIcon, SummaryIcon, TreeViewIcon } from '../icons';
import { IconButton } from './icon-button';

const meta = {
  title: 'Controls/Icon Button', component: IconButton,
  args: { label: 'Show file tree', children: <TreeViewIcon />, onClick: fn() },
} satisfies Meta<typeof IconButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Show file tree' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onClick).toHaveBeenCalled();
  },
};

export const States: Story = {
  render: (args) => <div className="flex gap-2">
    <IconButton {...args} aria-pressed />
    <IconButton {...args} label="Unavailable" disabled />
    <IconButton {...args} label="Stop" danger><StopIcon /></IconButton>
    <IconButton {...args} label="Summary, waiting for you" dot="caution"><SummaryIcon /></IconButton>
  </div>,
};
