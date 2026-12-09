import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Select } from './select';

function ScopeExample() {
  const [scope, setScope] = useState('standalone');
  return <Select label="Project" value={scope} onValueChange={setScope} items={[
    { value: 'standalone', label: 'No project' },
    { value: 'research', label: 'Research workspace' },
  ]} />;
}

const meta = { title: 'Controls/Select', component: ScopeExample } satisfies Meta<typeof ScopeExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Project: Story = {};
