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
