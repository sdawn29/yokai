import { z } from 'zod';
import { projectFolderId, projectId } from './projects';

export const agentLimits = { sessions: 12, turns: 24, prompt: 500, response: 8192, approvalDetails: 4096 } as const;
export const agentSessionId = z.uuid();
const agentProvider = z.enum(['mock', 'cursor']);
export type AgentProvider = z.infer<typeof agentProvider>;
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
  prompt: z.string().min(1).max(agentLimits.prompt),
  response: z.string().max(agentLimits.response),
  responseTruncated: z.boolean().optional(),
  status: z.enum(['running', 'completed', 'stopped', 'failed']),
  approval: approval.optional(),
  error: z.string().max(256).optional(),
});
const session = z.strictObject({
  id: agentSessionId,
  title: z.string().min(1).max(120),
  provider: agentProvider,
  projectId: projectId.optional(),
  turns: z.array(turn).max(agentLimits.turns),
});

export const agentSnapshotSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  cursorAvailable: z.boolean(),
  sessions: z.array(session).max(agentLimits.sessions),
});
export type AgentSnapshot = z.infer<typeof agentSnapshotSchema>;
export type AgentSession = z.infer<typeof session>;
export type AgentTurn = z.infer<typeof turn>;

const turnTarget = { sessionId: agentSessionId, turnId: z.uuid() };
export const agentActions = {
  agentSnapshot: { args: z.undefined(), result: agentSnapshotSchema },
  createAgentSession: {
    args: z.strictObject({ provider: agentProvider, projectId: projectId.optional(), folderId: projectFolderId.optional() })
      .refine(({ provider, projectId, folderId }) => !folderId || (provider === 'cursor' && Boolean(projectId))),
    result: agentSessionId.nullable(),
  },
  sendAgentPrompt: {
    args: z.strictObject({ sessionId: agentSessionId, prompt: z.string().trim().min(1).max(agentLimits.prompt), scenario: mockScenario }),
    result: z.null(),
  },
  stopAgentTurn: { args: z.strictObject(turnTarget), result: z.null() },
  answerAgentApproval: {
    args: z.strictObject({ ...turnTarget, approvalId: z.uuid(), approve: z.boolean() }),
    result: z.null(),
  },
};
