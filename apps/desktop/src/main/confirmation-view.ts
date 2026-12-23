import { WebContentsView } from 'electron';
import type { BrowserWindow } from 'electron';
import type { Confirmation } from '@yokai/workbench-contract';
import { confirmationUrl } from '../config/constants';
import { currentTheme } from './runtime';

/**
 * Asks over the whole window, in a view that has its own page and no preload. Only main can read the answer,
 * so the workbench cannot agree for the person. Closing the window or losing the view answers no.
 */
export async function confirmOver(owner: BrowserWindow, confirmation: Confirmation) {
  const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const contents = view.webContents;
  view.setBackgroundColor('#00000000');
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-frame-navigate', (event) => event.preventDefault());
  const fill = () => {
    const [width = 0, height = 0] = owner.getContentSize();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  let abandon = () => {};
  const abandoned = new Promise<false>((resolve) => { abandon = () => resolve(false); });
  contents.once('render-process-gone', abandon);
  owner.once('closed', abandon);
  owner.on('resize', fill);
  try {
    await contents.loadURL(confirmationUrl);
    if (owner.isDestroyed()) return false;
    fill();
    owner.contentView.addChildView(view);
    contents.focus();
    const answer: unknown = await Promise.race([
      contents.executeJavaScript(`window.askConfirmation(${JSON.stringify(confirmation)}, ${JSON.stringify(currentTheme())})`), abandoned,
    ]);
    return answer === true;
  } finally {
    if (!owner.isDestroyed()) {
      owner.off('closed', abandon);
      owner.off('resize', fill);
      owner.contentView.removeChildView(view);
      owner.webContents.focus();
    }
    if (!contents.isDestroyed()) contents.close();
  }
}
