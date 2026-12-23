import type { Result } from '@yokai/workbench-contract';
import { isWorkbenchDocument, workbenchOrigin } from '../config/constants';

interface Sender {
  matchesWindow: boolean;
  isMainFrame: boolean;
  origin: string | undefined;
  url: string | undefined;
}

/** Whether a message came from the workbench page in the main window. Nothing else may ask for anything. */
export function fromWorkbench(sender: Sender) {
  return sender.matchesWindow && sender.isMainFrame && sender.origin === workbenchOrigin && isWorkbenchDocument(sender.url);
}

/** Forwards a call from the workbench page and refuses any other. */
export async function relay(sender: Sender, forward: () => Promise<Result<unknown>>): Promise<Result<unknown>> {
  if (!fromWorkbench(sender)) return { ok: false, error: { code: 'FORBIDDEN', message: 'IPC sender is not the Yokai workbench' } };
  return forward();
}
