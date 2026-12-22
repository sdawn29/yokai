import type { Meta, StoryObj } from '@storybook/react-vite';
import { GhostIcon } from '../icons';
import { Loading } from './loading';

const meta = { title: 'Feedback/Loading', component: Loading, args: { children: 'Reading changes' } } satisfies Meta<typeof Loading>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Area: Story = {};
export const Line: Story = { args: { size: 'line', children: 'Checking for updates' } };
export const Page: Story = { args: { mark: <GhostIcon size={40} />, children: 'Opening your threads' } };
