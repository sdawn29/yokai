import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { TerminalIcon } from '../icons';
import { EmptyState, PageHeading, StatusLabel } from './workbench';

const meta = { title: 'Layout/Workbench', component: PageHeading } satisfies Meta<typeof PageHeading>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Detail: Story = {
  args: {
    title: 'Echo', description: 'Returns the supplied text unchanged.',
    actions: <Button variant="secondary">View server</Button>,
    metadata: <StatusLabel tint indicator="on">No side effects</StatusLabel>,
  },
};

export const Empty: Story = {
  args: { title: 'No tools available' },
  render: (args) => <EmptyState {...args} icon={<TerminalIcon size={16} />}
    description="Add an MCP server that offers a tool." action={<Button variant="primary">Manage tools</Button>} />,
};
