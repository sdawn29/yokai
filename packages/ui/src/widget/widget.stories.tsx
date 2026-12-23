import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { CopyButton } from '../copy-button/copy-button';
import { Widget } from './widget';

const meta = { title: 'Thread/Widget', component: Widget } satisfies Meta<typeof Widget>;
export default meta;
type Story = StoryObj<typeof meta>;
const copy = <CopyButton label="Copy" onCopy={() => Promise.resolve()} />;

export const WithoutATitle: Story = {
  args: { actions: copy, children: <pre tabIndex={0} aria-label="Code" className="overflow-x-auto rounded-field bg-ink/3 px-4 py-3 font-mono leading-5.5">const ready = true;</pre> },
};
export const WithATitle: Story = {
  args: { label: 'Proposed plan', title: 'Proposed plan', actions: copy, children: <p className="pt-1 text-chat">Give each test its own folder.</p>,
    footer: <><Button variant="primary">Implement plan</Button><Button variant="secondary">Request changes</Button></> },
};
