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
    settings: {
      get: () => call('getSettings', undefined),
      pickExecutable: (args) => call('pickAgentExecutable', args),
      resetExecutable: (args) => call('resetAgentExecutable', args),
      saveLocal: (args) => call('saveLocalProvider', args),
      restart: () => call('restartToApplySettings', undefined),
    },
    projects: {
      list: () => call('listProjects', undefined),
      pickFolders: (args) => call('pickProjectFolders', args),
      add: (args) => call('addProject', args),
      remove: (id) => call('removeProject', { id }),
      listSkills: (projectId, options) => run((requestId) => call('listProjectSkills', { projectId, requestId }), options),
      readSkill: (args, options) => run((requestId) => call('readProjectSkill', { ...args, requestId }), options),
    },
    agents: {
      getSnapshot: () => call('agentSnapshot', undefined),
      searchConversations: (query) => call('searchConversations', { query }),
      listCursorModels: (options) => run((requestId) => call('listCursorModels', { requestId }), options),
      listAcpModels: (provider, projectId, options) => run(
        (requestId) => call('listAcpModels', { requestId, provider, ...(projectId ? { projectId } : {}) }), options,
      ),
      subscribe: (listener) => api.onAgentChanged((value) => {
        const parsed = agentSnapshotSchema.safeParse(value);
        if (parsed.success) listener(parsed.data);
      }),
      create: (args) => call('createAgentSession', args),
      resume: (args) => call('resumeAgentSession', args),
      send: (args) => call('sendAgentPrompt', args),
      setModel: (args) => call('setAgentModel', args),
      switchAgent: (args) => call('switchAgent', args),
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
      updateCredential: (args) => call('updateExtensionCredential', args),
      setEnabled: (args) => call('setEnabled', args),
    },
    views: { get: (id, options) => run((requestId) => call('view', { id, requestId }), options) },
    commands: { run: (id, options) => run((requestId) => call('command', { id, requestId }), options) },
    tools: { run: (args, options) => run((requestId) => call('tool', { ...args, requestId }), options) },
  };
}
