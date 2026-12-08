import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { TextareaField } from './fields';

const meta = {
  title: 'Controls/Textarea Field',
  component: TextareaField,
  args: { label: 'JSON input', rows: 4 },
} satisfies Meta<typeof TextareaField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Labeled: Story = { args: { defaultValue: '{"text":"hello"}' } };
export const Invalid: Story = {
  args: { defaultValue: '{', error: 'Enter valid JSON.' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'JSON input' })).toHaveAccessibleDescription('Enter valid JSON.');
    await expect(canvas.getByRole('alert')).toHaveTextContent('Enter valid JSON.');
  },
};
