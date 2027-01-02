import type { McpApp } from '@yokai/workbench-contract';
import { agentActivityLimits } from '@yokai/workbench-contract';
import type { AccessLevel, AgentSession, AgentTurn, AgentAnswer, AgentAttachment, AgentCommand, AgentQuestion, AgentModels, AgentModelSettings, AgentPlanStep, AgentToolCall, AgentUsage, AgentWork, DevServerState, MockScenario, PlanLimits, ApprovalView } from '@yokai/workbench-contract';

import type { BrowseAction, BrowseResult } from '../shared/browse';
import type { ApprovalSubject } from './access';

export type ExternalTextTask = 'title' | 'summary' | 'review' | 'write';

/**
 * How a one-off run is held back. `locked` turns off what a sandbox does not reach, as for text
 * someone else wrote. Only a review reads code.
 */
export const lockdown = (purpose: ExternalTextTask | undefined) =>
  ({ textOnly: Boolean(purpose), locked: purpose === 'review' || purpose === 'write', readsCode: purpose === 'review' });

export type ExternalAgentFactory = (workspace: string, additionalRoots: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, purpose?: ExternalTextTask, initialSettings?: AgentModelSettings, scope?: { project?: string; thread?: string }) => AgentThread;

/** `note` is what the person wants changed about a plan they did not start. */
export type ApprovalOutcome = 'approved' | 'denied' | 'expired' | { note: string };
/** The pages in the thread's side pane. */
export interface TurnBrowser {
  act(action: BrowseAction, signal: AbortSignal): Promise<BrowseResult>;
  /** Remembers, for this thread, that the person allowed the site of an address. */
  allow(url: string): void;
  /** The sites the person said no to in this turn, so an agent that tries again does not ask again. */
  refused: Set<string>;
}
export interface DevServerReport {
  folder: string;
  /** Nothing when none is set up. */
  command?: string;
  state: DevServerState;
  /** The newest of what it printed, as plain text. */
  output: string;
}
export interface TurnDevServer {
  read(): Promise<DevServerReport>;
  /** Refuses when the saved command is no longer the one that was approved. */
  start(command: string, signal: AbortSignal): Promise<DevServerReport>;
}
/** The other threads of the same project. */
export interface TurnThreads {
  /** The thread that asks. */
  own: string;
  others(): readonly AgentSession[];
  search(query: string): { id: string; snippet: string }[];
}

export interface TurnContext {
  signal: AbortSignal;
  browser?: TurnBrowser;
  devServer?: TurnDevServer;
  threads?: TurnThreads;
  recordTurnId?(id: string): void;
  enableSteering?(steer: (prompt: string) => Promise<void>): void;
  emitText(chunk: string): void;
  emitThought?(chunk: string): void;
  emitProposedPlan?(plan: NonNullable<AgentTurn['proposedPlan']>): void;
  emitTurnDiff?(diff: string | null): void;
  /** A page to draw in the reply. False when the reply has as many as it takes. */
  emitVisual?(visual: { title: string; html: string; app?: McpApp }): boolean;
  /** A picture the agent saved, by its absolute path. */
  emitImage?(path: string): void;
  emitPlan?(steps: AgentPlanStep[]): void;
  emitTool?(update: Pick<AgentToolCall, 'id'> & Partial<AgentToolCall>): void;
  emitNotice?(text: string, title?: string): void;
  /** Waits for the person to answer. `cancelled` covers Stop and a question left too long. */
  requestAnswers?(questions: AgentQuestion[], intro?: string, signal?: AbortSignal): Promise<AgentAnswer[] | 'skipped' | 'cancelled'>;
  /** Whether a request for this would be approved without a card, so its size does not matter. */
  approves?(subject?: ApprovalSubject): boolean;
  requestApproval(description: string, details?: string, signal?: AbortSignal, subject?: ApprovalSubject,
    view?: ApprovalView): Promise<ApprovalOutcome>;
  /** Passes on a plan's `note` for an agent whose refusal has no room for one: into the turn, or queued when it takes nothing. */
  followUp?(note: string): void;
}

export interface AgentThread {
  executable?: string;
  /** Reports the slash commands the agent offers, now and whenever they change. */
  watchCommands?(listener: (commands: AgentCommand[]) => void): void;
  discoverCommands?(): Promise<AgentCommand[]>;
  watchWork?(listener: (work: AgentWork[]) => void): void;
  stopWork?(workId: string): Promise<void>;
  /** Reports context use and cost whenever the agent does, in or out of a turn. */
  watchUsage?(listener: (usage: AgentUsage) => void): void;
  /** Reports what the account has used of its plan. A window left out keeps its last reading, and an undefined one has none. */
  watchLimits?(listener: (limits: PlanLimits) => void): void;
  recoverForkPoints?(turns: readonly AgentTurn[]): Promise<Record<string, string>>;
  fork?(sessionId: string, lastTurnId: string): Promise<{ sessionId: string; models: AgentModels }>;
  resume?(sessionId: string): Promise<void>;
  resumableSession?(): string | undefined;
  /** `access` is the thread's level. The agent is told what to ask about on every run. */
  run(input: { access?: AccessLevel; planMode?: true; prompt: string; scenario: MockScenario; attachments?: AgentAttachment[] }, context: TurnContext): Promise<void>;
  setModel?(modelId: string, settings?: AgentModelSettings): Promise<void>;
  close(): void | Promise<void>;
}

/** A tool's input or output, which is only kept while Yokai runs and so can be longer. */
export const outputPreview = (text: string) => toolPreview(text, agentActivityLimits.toolOutput);

/** Cuts a command or one side of a diff, which are saved. */
export function toolPreview(text: string, limit: number = agentActivityLimits.toolDetails) {
  return text.length > limit ? `${text.slice(0, limit - 2)}\n…` : text;
}
