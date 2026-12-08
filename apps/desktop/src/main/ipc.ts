import { z } from 'zod';
import type { Actions, DesktopApi } from '../shared/desktop';
import { problem, YokaiError } from '../shared/errors';
import type { Result } from '../shared/errors';
import { contributionId, extensionId, fitsJsonBudget, json } from '../shared/validation';

export const workbenchUrl = 'yokai://workbench/index.html';
export const workbenchOrigin = 'yokai://workbench';

interface Sender {
  matchesWindow: boolean;
  isMainFrame: boolean;
  origin: string | undefined;
  url: string | undefined;
}

const operation = { id: contributionId, requestId: z.uuid() };
const schemas: { [K in keyof Actions]: z.ZodType<Actions[K]['args']> } = {
  snapshot: z.undefined(),
  addFolder: z.undefined(),
  addExample: z.undefined(),
  setEnabled: z.strictObject({ id: extensionId, enabled: z.boolean() }),
  command: z.strictObject(operation),
  view: z.strictObject(operation),
  tool: z.strictObject({ ...operation, input: json }),
  cancel: z.strictObject({ requestId: z.uuid() }),
};

type Handlers = Omit<DesktopApi, 'onChanged'>;
export type IpcHandlers = { [K in keyof Handlers]: (args: Actions[K]['args']) => Promise<Actions[K]['result']> };

export function receive<K extends keyof Actions>(
  handlers: IpcHandlers, action: K, sender: Sender, args: unknown,
): Promise<Result<Actions[K]['result']>> {
  const validate: z.ZodType<Actions[K]['args']> = schemas[action];
  const run = handlers[action] as (payload: Actions[K]['args']) => Promise<Actions[K]['result']>;
  return invoke();

  async function invoke(): Promise<Result<Actions[K]['result']>> {
    try {
      if (!sender.matchesWindow || !sender.isMainFrame || sender.origin !== workbenchOrigin || sender.url !== workbenchUrl) {
        throw new YokaiError('FORBIDDEN', 'IPC sender is not the Yokai workbench');
      }
      const parsed = (args === undefined || fitsJsonBudget(args)) && validate.safeParse(args);
      if (!parsed || !parsed.success) throw new YokaiError('INVALID_REQUEST', 'Invalid workbench request');
      return { ok: true, value: await run(parsed.data) };
    } catch (error) {
      return { ok: false, error: problem(error, { code: 'INTERNAL', message: 'Workbench operation failed' }) };
    }
  }
}
