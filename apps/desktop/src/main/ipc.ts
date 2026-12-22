import { actionSchemas, problem, YokaiError } from '@yokai/workbench-contract';
import type { Actions, Result } from '@yokai/workbench-contract';
import { isWorkbenchDocument, workbenchOrigin } from '../config/constants';
import { fitsJsonBudget } from '../shared/validation';

interface Sender {
  matchesWindow: boolean;
  isMainFrame: boolean;
  origin: string | undefined;
  url: string | undefined;
}

/** Only a message carries attachments, so only its two actions may be larger than the default budget. */
const budgets: Partial<Record<keyof Actions, number>> = { sendAgentPrompt: 12 * 1024 * 1024, createAgentSession: 12 * 1024 * 1024, viewAction: 131_072 };

export type IpcHandlers = { [K in keyof Actions]: (args: Actions[K]['args']) => Promise<Actions[K]['result']> };

export function receive<K extends keyof Actions>(
  handlers: IpcHandlers, action: K, sender: Sender, args: unknown,
): Promise<Result<Actions[K]['result']>> {
  const validate = actionSchemas[action].args;
  const run = handlers[action] as (payload: Actions[K]['args']) => Promise<Actions[K]['result']>;
  return invoke();

  async function invoke(): Promise<Result<Actions[K]['result']>> {
    try {
      if (!sender.matchesWindow || !sender.isMainFrame || sender.origin !== workbenchOrigin || !isWorkbenchDocument(sender.url)) {
        throw new YokaiError('FORBIDDEN', 'IPC sender is not the Yokai workbench');
      }
      const parsed = (args === undefined || fitsJsonBudget(args, budgets[action])) && validate.safeParse(args);
      if (!parsed || !parsed.success) throw new YokaiError('INVALID_REQUEST', 'Invalid workbench request');
      return { ok: true, value: await run(parsed.data) };
    } catch (error) {
      return { ok: false, error: problem(error, { code: 'INTERNAL', message: 'Workbench operation failed' }) };
    }
  }
}
