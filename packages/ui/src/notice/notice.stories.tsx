import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { Notice } from './notice';

const meta = { title: 'Feedback/Notice', component: Notice } satisfies Meta<typeof Notice>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Block: Story = {
  render: () => <div className="grid gap-3">
    <Notice title="The turn failed" actions={<Button variant="secondary">Try again</Button>}>The agent stopped before it finished.</Notice>
    <Notice tone="caution" title="main and origin/main have both moved">2 to push and 1 to pull.</Notice>
    <Notice tone="info" title="MCP servers are trusted code">They run with your access to this computer.</Notice>
    <Notice title="Commit failed" detail={'husky: pre-commit\nlint found 2 problems'} />
  </div>,
};
export const Strip: Story = { args: { form: 'strip', title: 'Saved threads could not be opened.', children: 'Your files are kept.', actions: <Button>Show folder</Button> } };
export const Line: Story = { args: { form: 'line', children: 'A thread with this title exists.' } };
