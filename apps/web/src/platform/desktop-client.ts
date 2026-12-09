import { actionSchemas, agentSnapshotSchema, problemSchema, YokaiError, workbenchSnapshotSchema } from '@yokai/workbench-contract';
import type { Actions, DesktopApi } from '@yokai/workbench-contract';
import { z } from 'zod';
import type { RequestOptions, WorkbenchClient } from './contracts';

const envelope = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), value: z.unknown() }),
  z.strictObject({ ok: z.literal(false), error: problemSchema }),
]);

export function createDesktopClient(api: DesktopApi): WorkbenchClient {
  async function call<K extends keyof Actions>(action: K, args: Actions[K]['args']): Promise<Actions[K]['result']> {
    const invoke = api[action] as (payload: Actions[K]['args']) => Promise<unknown>;
    const reply = envelope.safeParse(await invoke(args));
    if (!reply.success) throw new YokaiError('PROTOCOL', 'Invalid desktop response');
    if (!reply.data.ok) throw new YokaiError(reply.data.error.code, reply.data.error.message);
    const resultSchema = actionSchemas[action].result;
    const result = resultSchema.safeParse(reply.data.value);
    if (!result.success) throw new YokaiError('PROTOCOL', 'Invalid desktop result');
    return result.data;
  }

  async function run<T>(invoke: (requestId: string) => Promise<T>, { signal }: RequestOptions = {}) {
    signal?.throwIfAborted();
    const requestId = crypto.randomUUID();
    const cancel = () => { void call('cancel', { requestId }).catch(() => {}); };
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      return await invoke(requestId);
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
  }

  return {
    mode: 'desktop',
    projects: {
      list: () => call('listProjects', undefined),
      pickFolders: (args) => call('pickProjectFolders', args),
      add: (args) => call('addProject', args),
      remove: (id) => call('removeProject', { id }),
    },
    agents: {
      getSnapshot: () => call('agentSnapshot', undefined),
      subscribe: (listener) => api.onAgentChanged((value) => {
        const parsed = agentSnapshotSchema.safeParse(value);
        if (parsed.success) listener(parsed.data);
      }),
      create: (args) => call('createAgentSession', args),
      send: (args) => call('sendAgentPrompt', args),
      stop: (args) => call('stopAgentTurn', args),
      answer: (args) => call('answerAgentApproval', args),
    },
    workbench: {
      getSnapshot: () => call('snapshot', undefined),
      subscribe: (listener) => api.onChanged((value) => {
        const parsed = workbenchSnapshotSchema.safeParse(value);
        if (parsed.success) listener(parsed.data);
      }),
    },
    extensions: {
      addFolder: () => call('addFolder', undefined),
      addExample: () => call('addExample', undefined),
      setEnabled: (args) => call('setEnabled', args),
    },
    views: { get: (id, options) => run((requestId) => call('view', { id, requestId }), options) },
    commands: { run: (id, options) => run((requestId) => call('command', { id, requestId }), options) },
    tools: { run: (args, options) => run((requestId) => call('tool', { ...args, requestId }), options) },
  };
}
