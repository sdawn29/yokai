import type { Preview } from '@storybook/react-vite';
import './storybook.css';

const preview: Preview = {
  tags: ['autodocs'],
  parameters: {
    a11y: { test: 'error' },
    layout: 'padded',
    backgrounds: { disable: true },
  },
};

export default preview;
