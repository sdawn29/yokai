import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { CopyButton } from '../copy-button/copy-button';
import { FileTypeIcon } from '../file-icons';
import { TriangleAlertIcon } from '../icons';
import { Card } from './card';

const meta = { title: 'Thread/Card', component: Card, args: { title: 'Card' } } satisfies Meta<typeof Card>;
export default meta;
type Story = StoryObj<typeof meta>;

export const InAReply: Story = {
  args: {
    icon: <FileTypeIcon path="a.ts" />, title: 'ts', actions: <CopyButton label="Copy code" onCopy={() => Promise.resolve()} />,
    children: <pre tabIndex={0} aria-label="Code" className="rule-t overflow-x-auto px-3 py-2 font-mono leading-5">const ready = true;</pre>,
  },
};
export const Inset: Story = {
  args: { inset: true, label: 'Changed files', title: '1 file changed', actions: <Button variant="secondary" className="text-xs">View changes</Button>,
    children: <p className="px-3 pb-2 font-mono">sample.test.ts</p> },
};
export const InPlaceOfTheMessageBox: Story = {
  args: {
    dock: true, label: 'Approval required', icon: <TriangleAlertIcon className="shrink-0 text-caution" />, title: 'Run this command?', meta: 'yokai',
    children: <pre tabIndex={0} aria-label="Command" className="rule-t px-3 py-2 font-mono leading-5">pnpm test</pre>,
    footer: <><Button>Deny</Button><Button variant="primary">Allow once</Button></>,
  },
};
