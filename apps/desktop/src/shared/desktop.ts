import type { CommandContribution, CommandResult, Json, ToolContribution, ViewContent, ViewContribution } from '@yokai/sdk';
import type { Problem, Result } from './errors';

export interface ExtensionSummary {
  id: string;
  name: string;
  version: string;
  status: 'ready' | 'activating' | 'active' | 'stopping' | 'disabled' | 'failed';
  logs: string[];
  error?: Problem;
}

export interface Workbench {
  revision: number;
  extensions: ExtensionSummary[];
  commands: CommandContribution[];
  views: ViewContribution[];
  tools: Omit<ToolContribution, 'outputSchema'>[];
}

type Operation = { id: string; requestId: string };
export interface Actions {
  snapshot: { args: undefined; result: Workbench };
  addFolder: { args: undefined; result: null };
  addExample: { args: undefined; result: null };
  setEnabled: { args: { id: string; enabled: boolean }; result: null };
  command: { args: Operation; result: CommandResult };
  view: { args: Operation; result: ViewContent };
  tool: { args: Operation & { input: Json }; result: Json };
  cancel: { args: { requestId: string }; result: null };
}

export type DesktopApi = {
  [K in keyof Actions]: (args: Actions[K]['args']) => Promise<Result<Actions[K]['result']>>;
} & { onChanged: (listener: (workbench: Workbench) => void) => () => void };
