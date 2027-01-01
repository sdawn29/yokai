import { actionSchemas, problem, YokaiError } from '@yokai/workbench-contract';
import type { Actions, Result } from '@yokai/workbench-contract';
import { fitsJsonBudget } from '../shared/validation';

/** What may be larger than the default budget: a message with attachments, a moved thread, and text to copy, of up to three bytes a character. */
const budgets: Partial<Record<keyof Actions, number>> = { sendAgentPrompt: 12 * 1024 * 1024, createAgentSession: 12 * 1024 * 1024, importThread: 12 * 1024 * 1024, runPullRequestAction: 131_072, undoTurns: 6 * 1024 * 1024, copyReplyCode: 12 * 1024 * 1024 };

export type IpcHandlers = { [K in keyof Actions]: (args: Actions[K]['args']) => Promise<Actions[K]['result']> };

/** Runs one operation the workbench asked for. Who asked is checked by main before the request gets here. */
export function receive<K extends keyof Actions>(
  handlers: IpcHandlers, action: K, args: unknown,
): Promise<Result<Actions[K]['result']>> {
  const validate = actionSchemas[action].args;
  const run = handlers[action] as (payload: Actions[K]['args']) => Promise<Actions[K]['result']>;
  return invoke();

  async function invoke(): Promise<Result<Actions[K]['result']>> {
    try {
      const parsed = (args === undefined || fitsJsonBudget(args, budgets[action])) && validate.safeParse(args);
      if (!parsed || !parsed.success) throw new YokaiError('INVALID_REQUEST', 'Invalid workbench request');
      return { ok: true, value: await run(parsed.data) };
    } catch (error) {
      return { ok: false, error: problem(error, { code: 'INTERNAL', message: 'Workbench operation failed' }) };
    }
  }
}
