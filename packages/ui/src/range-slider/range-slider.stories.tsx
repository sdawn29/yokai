import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { RangeSlider } from './range-slider';

function Example() {
  const [value, setValue] = useState(50);
  return <RangeSlider label="Range" value={value} onChange={setValue} />;
}

const meta = { title: 'Controls/RangeSlider', component: Example } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
