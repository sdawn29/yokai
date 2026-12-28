import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { ConfirmDialog } from './confirm-dialog';

function ConfirmExample() {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="danger" onClick={() => setOpen(true)}>Remove</Button>
    <ConfirmDialog open={open} title="Remove Storefront?" confirm="Remove project" onCancel={() => setOpen(false)} onConfirm={() => setOpen(false)}
      description="Its threads are kept without a project. Folders are not touched." />
  </>;
}

const meta = { title: 'Controls/Confirm dialog', component: ConfirmExample } satisfies Meta<typeof ConfirmExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Danger: Story = {};
