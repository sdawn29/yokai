import { z } from 'zod';
import { projectId } from './projects';

export const agentLimits = { sessions: 12, turns: 24, prompt: 8192, response: 8192, approvalDetails: 4096 } as const;
export const conversationSearchLimits = { query: 160, results: 12, snippet: 240 } as const;
export const agentSessionId = z.uuid();
export const nativeAgentProvider = z.enum(['ollama', 'lmstudio']);
export const externalAgentProvider = z.enum(['cursor', 'codex', 'claude']);
export const agentProvider = z.enum(['mock', ...externalAgentProvider.options, ...nativeAgentProvider.options]);
export type AgentProvider = z.infer<typeof agentProvider>;
export type NativeAgentProvider = z.infer<typeof nativeAgentProvider>;
export type ExternalAgentProvider = z.infer<typeof externalAgentProvider>;
export function isNativeAgent(provider: AgentProvider): provider is NativeAgentProvider {
  return nativeAgentProvider.safeParse(provider).success;
}
export function isExternalAgent(provider: AgentProvider): provider is ExternalAgentProvider {
  return provider !== 'mock' && !isNativeAgent(provider);
}
export const agentProviderNames = { mock: 'Mock', cursor: 'Cursor', codex: 'Codex', claude: 'Claude Code', ollama: 'Ollama', lmstudio: 'LM Studio' } satisfies Record<AgentProvider, string>;
export const mockScenario = z.enum(['reply', 'approval', 'failure']);
export type MockScenario = z.infer<typeof mockScenario>;

const approval = z.strictObject({
  id: z.uuid(),
  description: z.string().min(1).max(256),
  details: z.string().max(agentLimits.approvalDetails).optional(),
  status: z.enum(['pending', 'approved', 'denied', 'expired', 'cancelled']),
});
const turn = z.strictObject({
  id: z.uuid(),
  provider: agentProvider.optional(),
  prompt: z.string().min(1).max(agentLimits.prompt),
  response: z.string().max(agentLimits.response),
  startsContext: z.literal(true).optional(),
  responseTruncated: z.boolean().optional(),
  status: z.enum(['running', 'completed', 'stopped', 'failed', 'interrupted']),
  approval: approval.optional(),
  error: z.string().max(256).optional(),
});
const modelId = z.string().min(1).max(256);
const agentModel = z.strictObject({ id: modelId, name: z.string().trim().min(1).max(120) });
export const agentModelCatalogSchema = z.array(agentModel).min(1).max(1024);
export type AgentModel = z.infer<typeof agentModel>;
const nativeModels = z.partialRecord(nativeAgentProvider, agentModel);
export type NativeModels = z.infer<typeof nativeModels>;
export const agentModelsSchema = z.strictObject({
  current: modelId,
  options: agentModelCatalogSchema,
});
export type AgentModels = z.infer<typeof agentModelsSchema>;

export const agentSessionSchema = z.strictObject({
  id: agentSessionId,
  title: z.string().min(1).max(120),
  provider: agentProvider,
  projectId: projectId.optional(),
  model: agentModel.optional(),
  models: agentModelsSchema.optional(),
  newAgentSession: z.literal(true).optional(),
  historyOnly: z.literal(true).optional(),
  canResume: z.literal(true).optional(),
  turns: z.array(turn).max(agentLimits.turns),
});

export const agentSnapshotSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  cursorAvailable: z.boolean(),
  codexAvailable: z.boolean(),
  claudeAvailable: z.boolean(),
  nativeModels: nativeModels.optional(),
  sessions: z.array(agentSessionSchema).max(agentLimits.sessions),
  historyError: z.string().max(256).optional(),
});
export type AgentSnapshot = z.infer<typeof agentSnapshotSchema>;
export type AgentSession = z.infer<typeof agentSessionSchema>;
export type AgentTurn = z.infer<typeof turn>;

const turnTarget = { sessionId: agentSessionId, turnId: z.uuid() };
const prompt = z.string().trim().min(1).max(agentLimits.prompt);
export const agentActions = {
  agentSnapshot: { args: z.undefined(), result: agentSnapshotSchema },
  searchConversations: {
    args: z.strictObject({ query: z.string().trim().min(1).max(conversationSearchLimits.query) }),
    result: z.array(z.strictObject({
      id: agentSessionId, title: z.string().min(1).max(120), snippet: z.string().max(conversationSearchLimits.snippet),
    })).max(conversationSearchLimits.results),
  },
  listCursorModels: { args: z.strictObject({ requestId: z.uuid() }), result: agentModelCatalogSchema },
  listAcpModels: { args: z.strictObject({ provider: z.enum(['codex', 'claude']), requestId: z.uuid(), projectId: projectId.optional() }), result: agentModelCatalogSchema },
  createAgentSession: {
    args: z.strictObject({
      provider: agentProvider, projectId: projectId.optional(),
      firstPrompt: prompt.optional(), modelId: modelId.optional(),
    }).refine((args) => !args.modelId || (isExternalAgent(args.provider) && Boolean(args.firstPrompt))),
    result: agentSessionId.nullable(),
  },
  resumeAgentSession: { args: z.strictObject({ sessionId: agentSessionId }), result: z.null() },
  sendAgentPrompt: {
    args: z.strictObject({ sessionId: agentSessionId, prompt, scenario: mockScenario }),
    result: z.null(),
  },
  setAgentModel: { args: z.strictObject({ sessionId: agentSessionId, modelId }), result: z.null() },
  switchAgent: {
    args: z.strictObject({ sessionId: agentSessionId, provider: agentProvider, modelId: modelId.optional() })
      .refine((args) => !args.modelId || isExternalAgent(args.provider)),
    result: z.null(),
  },
  stopAgentTurn: { args: z.strictObject(turnTarget), result: z.null() },
  answerAgentApproval: {
    args: z.strictObject({ ...turnTarget, approvalId: z.uuid(), approve: z.boolean() }),
    result: z.null(),
  },
};
