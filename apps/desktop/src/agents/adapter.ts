import type { AgentModels, MockScenario } from '@yokai/workbench-contract';

export type ExternalAgentFactory = (workspace: string, additionalRoots: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, purpose?: 'title') => AgentThread;

export type ApprovalOutcome = 'approved' | 'denied' | 'expired';
export interface TurnContext {
  signal: AbortSignal;
  emitText(chunk: string): void;
  requestApproval(description: string, details?: string, signal?: AbortSignal): Promise<ApprovalOutcome>;
}

export interface AgentThread {
  resume?(sessionId: string): Promise<void>;
  resumableSession?(): string | undefined;
  run(input: { prompt: string; scenario: MockScenario }, context: TurnContext): Promise<void>;
  setModel?(modelId: string): Promise<void>;
  close(): void | Promise<void>;
}
