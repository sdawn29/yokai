import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen } from 'storybook/test';
import { EllipsisIcon } from '../icons';
import { ActionMenu } from './menu';

const meta = {
  title: 'Controls/Action menu',
  component: ActionMenu,
  args: { label: 'Thread actions', trigger: <EllipsisIcon />, onAction: fn(), items: [{ value: 'delete', label: 'Delete thread', danger: true }] },
} satisfies Meta<typeof ActionMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete thread' }));
    await expect(args.onAction).toHaveBeenCalledWith('delete');
    await expect(canvas.getByRole('button', { name: 'Thread actions' })).toBeVisible();
  },
};
