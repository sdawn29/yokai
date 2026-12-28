import { browserActions, browserEventSchema, problemSchema, YokaiError } from '@yokai/workbench-contract';
import type { BrowserActions, BrowserApi, BrowserEvent } from '@yokai/workbench-contract';

/** The web pages Electron main keeps for this window. */
export function createPageClient(api: BrowserApi) {
  async function call<K extends keyof BrowserActions>(action: K, args: BrowserActions[K]['args']): Promise<BrowserActions[K]['result']> {
    const invoke = api[action] as (payload: BrowserActions[K]['args']) => Promise<unknown>;
    const reply = await invoke(args) as { ok?: unknown; value?: unknown; error?: unknown };
    if (reply.ok !== true) {
      const error = problemSchema.safeParse(reply.error).data;
      throw new YokaiError(error?.code ?? 'PROTOCOL', error?.message ?? 'Invalid desktop response');
    }
    const value = browserActions[action].result.safeParse(reply.value);
    if (!value.success) throw new YokaiError('PROTOCOL', 'Invalid desktop result');
    return value.data as BrowserActions[K]['result'];
  }
  return {
    call,
    subscribe: (listener: (event: BrowserEvent) => void) => api.onEvent((value) => {
      const event = browserEventSchema.safeParse(value);
      if (event.success) listener(event.data);
    }),
  };
}
