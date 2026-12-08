import type { MockScenario } from '@yokai/workbench-contract';

export type ApprovalOutcome = 'approved' | 'denied' | 'expired';
export interface TurnContext {
  signal: AbortSignal;
  emitText(chunk: string): void;
  requestApproval(description: string, details?: string): Promise<ApprovalOutcome>;
}

export interface AgentThread {
  run(input: { prompt: string; scenario: MockScenario }, context: TurnContext): Promise<void>;
  close(): void | Promise<void>;
}
