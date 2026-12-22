/** Requests from the window that can be cancelled. */
import { YokaiError } from '@yokai/workbench-contract';
import type { ExternalAgentProvider } from '@yokai/workbench-contract';
import { desktopLimits } from '../config/constants';
import { quitting } from './runtime';
import { requireExternalProvider } from './providers';
import { agents } from './agents';

export const operations = new Map<string, AbortController>();

export async function run<T>(requestId: string, invoke: (signal: AbortSignal) => Promise<T>) {
  if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
  if (operations.has(requestId) || operations.size >= desktopLimits.rendererOperations) throw new YokaiError('BUSY', 'Operation limit reached');
  const controller = new AbortController();
  operations.set(requestId, controller);
  try {
    return await invoke(controller.signal);
  } finally {
    if (operations.get(requestId) === controller) operations.delete(requestId);
  }
}

export function runExternal<T>(requestId: string, provider: ExternalAgentProvider,
  invoke: (executable: string, signal: AbortSignal) => Promise<T>) {
  return run(requestId, async (requestSignal) => {
    const { executable, controller } = requireExternalProvider(provider);
    const signal = AbortSignal.any([requestSignal, controller.signal]);
    const result = await invoke(executable, signal);
    signal.throwIfAborted();
    return result;
  });
}

export async function cancelOperations(onExit = false) {
  for (const controller of operations.values()) controller.abort();
  operations.clear();
  await agents?.stopAll(onExit);
}
