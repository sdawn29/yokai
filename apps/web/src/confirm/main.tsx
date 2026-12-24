import { createRoot } from 'react-dom/client';
import type { Confirmation, Theme } from '@yokai/workbench-contract';
import { ConfirmationDialog } from './confirmation-dialog';
import './confirm.css';

declare global {
  // Electron main calls this and waits for the answer, so the page needs no bridge of its own.
  interface Window { askConfirmation(confirmation: Confirmation, theme: Theme): Promise<boolean> }
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing confirmation root');
window.askConfirmation = (confirmation, { mode, colors }) => new Promise((answer) => {
  const { dataset, style } = document.documentElement;
  dataset.theme = mode;
  for (const [name, color] of Object.entries(colors)) style.setProperty(`--color-${name}`, color);
  createRoot(root).render(<ConfirmationDialog {...confirmation} answer={answer} />);
});
