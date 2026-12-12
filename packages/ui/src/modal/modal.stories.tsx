import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { Modal } from './modal';

function ModalExample() {
  const [open, setOpen] = useState(false);
  return <>
    <Button onClick={() => setOpen(true)}>New project</Button>
    <Modal open={open} onOpenChange={setOpen} title="New project" initialFocus="#project-name">
      <label className="mt-3 grid gap-1 text-ui">
        Project name
        <input id="project-name" className="ui-input px-3 py-2" />
      </label>
      <div className="mt-4 flex justify-end">
        <Button onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </Modal>
  </>;
}

const meta = { title: 'Controls/Modal', component: ModalExample } satisfies Meta<typeof ModalExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Form: Story = {};
