import type { Preview } from '@storybook/react-vite';
import { trackInputTabFocus } from '../src/fields/tab-focus';
import './storybook.css';

const stopTrackingInputFocus = trackInputTabFocus(document);
import.meta.hot?.dispose(stopTrackingInputFocus);

const preview: Preview = {
  tags: ['autodocs'],
  parameters: {
    a11y: { test: 'error' },
    layout: 'padded',
    backgrounds: { disable: true },
  },
};

export default preview;
