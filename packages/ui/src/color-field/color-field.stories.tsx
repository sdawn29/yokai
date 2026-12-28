import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ColorField } from './color-field';

function Example() {
  const [value, setValue] = useState('#5b9dff');
  return <ColorField label="Color" value={value} onChange={setValue} />;
}

const meta = { title: 'Controls/ColorField', component: Example } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
