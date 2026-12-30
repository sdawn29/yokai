import { createContext } from 'react';
import type { ThreadRequest } from '@yokai/workbench-contract';

/**
 * What a reply in a thread can do. A preview elsewhere, such as an approval card, has none of it, so its file links,
 * pictures and commands stay text.
 */
export type ReplyActions = {
  sessionId: string;
  openFile?(path: string, line?: number): void;
  /** Opens an address of this computer in a Browser tab of the thread. */
  openPage?(url: string): void;
  /** The pull requests the thread opened. A link to any other is asked about. */
  requests?: ThreadRequest[];
  /** Opens a pull request beside the thread. Rejects when it cannot. */
  openRequest?(url: string): Promise<unknown>;
  /** Runs a command in a new terminal of the thread. Rejects when it cannot. */
  run?(command: string): Promise<void>;
};

export const ReplyContext = createContext<ReplyActions | undefined>(undefined);
/** True while a reply is still arriving, when a diagram or a command may be only part of itself. */
export const StreamingContext = createContext(false);
