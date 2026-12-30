import { appUpdateActions, appUpdateSchema, problemSchema, YokaiError } from '@yokai/workbench-contract';
import type { AppUpdate, AppUpdateActions, AppUpdateApi } from '@yokai/workbench-contract';

/** What Electron main says and does about a newer Yokai. */
export function createAppUpdateClient(api: AppUpdateApi) {
  return {
    async call<K extends keyof AppUpdateActions>(action: K): Promise<AppUpdateActions[K]['result']> {
      const reply = await (api[action] as () => Promise<unknown>)() as { ok?: unknown; value?: unknown; error?: unknown };
      if (reply.ok !== true) {
        const error = problemSchema.safeParse(reply.error).data;
        throw new YokaiError(error?.code ?? 'PROTOCOL', error?.message ?? 'Invalid desktop response');
      }
      const value = appUpdateActions[action].result.safeParse(reply.value);
      if (!value.success) throw new YokaiError('PROTOCOL', 'Invalid desktop result');
      return value.data as AppUpdateActions[K]['result'];
    },
    subscribe: (listener: (update: AppUpdate) => void) => api.onChange((value) => {
      const update = appUpdateSchema.safeParse(value);
      if (update.success) listener(update.data);
    }),
  };
}
