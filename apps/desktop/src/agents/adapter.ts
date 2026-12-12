import { agentActivityLimits } from '@yokai/workbench-contract';
import type { AgentCommand, AgentModels, AgentModelSettings, AgentPlanStep, AgentToolCall, MockScenario } from '@yokai/workbench-contract';

export type ExternalTextTask = 'title' | 'summary';

export type ExternalAgentFactory = (workspace: string, additionalRoots: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, purpose?: ExternalTextTask, initialSettings?: AgentModelSettings) => AgentThread;

export type ApprovalOutcome = 'approved' | 'denied' | 'expired';
export interface TurnContext {
  signal: AbortSignal;
  emitText(chunk: string): void;
  emitThought?(chunk: string): void;
  emitPlan?(steps: AgentPlanStep[]): void;
  emitTool?(update: Pick<AgentToolCall, 'id'> & Partial<AgentToolCall>): void;
  requestApproval(description: string, details?: string, signal?: AbortSignal): Promise<ApprovalOutcome>;
}

export interface AgentThread {
  executable?: string;
  /** Reports the slash commands the agent offers, now and whenever they change. */
  watchCommands?(listener: (commands: AgentCommand[]) => void): void;
  discoverCommands?(): Promise<AgentCommand[]>;
  resume?(sessionId: string): Promise<void>;
  resumableSession?(): string | undefined;
  run(input: { prompt: string; scenario: MockScenario }, context: TurnContext): Promise<void>;
  setModel?(modelId: string, settings?: AgentModelSettings): Promise<void>;
  close(): void | Promise<void>;
}

export function toolPreview(text: string) {
  const limit = agentActivityLimits.toolDetails;
  return text.length > limit ? `${text.slice(0, limit - 2)}\n…` : text;
}
