import { settingsActions } from './settings';
import { gitActions } from './git';
export { gitLimits, worktreeLimits } from './git';
export type { GitAccount, GitAction, GitBranch, GitCommit, GitCommitChanges, GitRepository, GitResult, GitSetup, ThreadWorktree } from './git';
import { preferenceActions } from './preferences';
import { remoteSchemas } from './remote';
export type { Machine, MachineSetup, MachineSetupStep, MachinesStatus, ProjectRemote, PairingCode, RemoteAccessStatus, RemoteDevice } from './remote';
export { defaultAccessLevel, defaultCommitPrompt, defaultPreferences, defaultRequestPrompt, isBranchPrefix, preferenceLimits, preferencesSchema, readPreferences } from './preferences';
export type { DefaultAccessLevel, Preferences, PreferencesPatch, ProjectOverride } from './preferences';
export { contrastRatio, createTheme, formatTheme, parseTheme, readableOn, sameTheme, themePresets, toHex, toLch } from './theme';
export type { Theme, ThemeMode, ThemeSeed } from './theme';
import { devServerActions } from './dev-server';
import { openWorkActions } from './open-work';
import { terminalActions } from './terminal';
import type { TerminalOutput } from './terminal';
import type { BrowserActions, BrowserEvent } from './browser';
import type { AppUpdate, AppUpdateActions } from './app-updates';
import { z } from 'zod';
import { json } from './basics';
import { viewActionRequest, viewOutcome, viewShown } from './views';
import { threadRequest } from './pull-requests';
import { workspaceScope } from './agents';
export { json, message, title } from './basics';
export type { Json } from './basics';
export { requestAddress, requestStates, sameRequest, threadRequestLimit } from './pull-requests';
export type { RequestAddress, RequestState, ThreadRequest } from './pull-requests';
export { flatBlocks, viewActionInput, viewActionRef, viewActionRequest, viewActionResult, viewContent, viewFields, viewLimits, viewOutcome, viewShown, viewTicks } from './views';
export type { ViewOutcome, ViewAction, ViewActionInput, ViewActionRef, ViewActionRequest, ViewActionResult, ViewBlock, ViewContent, ViewFact, ViewNote, ViewRow, ViewState } from './views';
import { agentActions } from './agents';
import type { AgentUpdate } from './agents';
export { diffLines, textLines } from './diff';
export type { DiffLine } from './diff';
export { turnPatches } from './turn-diff';
export type { TurnPatch } from './turn-diff';
import { projectActions } from './projects';
export { environmentLimits, projectEnvironment, projectFolderId, projectFolderLimit, projectId, projectLimit, projectName, projectNameLimit, projectSkillLimits, projectSkillName } from './projects';
export type { Project, ProjectEnvironment, ProjectFolder, ProjectSkill } from './projects';
export type { McpApp } from './agents';
export { accessLevel, undoLimits, activityDiffLineLimit, approvalView, approvalViewLimits, activityFileBytes, turnImageBytes, visualLimits, appLimits, mcpApp, agentActivityLimits, agentCommandLimits, agentCommandSchema, agentLimits, agentModelCatalogSchema, agentModelsSchema, agentProvider, agentProviderNames, agentQuestionsSchema, agentSessionId, agentSessionSchema, agentSnapshotSchema, agentUpdateSchema, agentViewSchema, applyAgentUpdate, diffAgentSnapshot, agentUsageSchema, contextParts, planLimitsSchema, attachmentBytes, attachmentLimits, imageTypes, questionLimits, changedFiles, conversationSearchLimits, externalAgentProvider, isExternalAgent, isFilesTab, isNativeAgent, mockScenario, modelSettingsFromCatalog, nativeAgentProvider, offeredNativeAgents, openPaneTabs, retainTabFiles, viewedChangesLimit, workspaceChangeLimits, workspaceSearchLimits, workspaceDirectoryLimit, workspaceExpandedLimit, workspaceFilesTabs, workspacePaneTab, workspacePaneTabs, workspacePaneWidth, workspaceTreeWidth } from './agents';
export type { ViewMachine, UndoFile, AccessLevel, ChangesState, AgentAnswer, AgentCommand, AgentQuestion, AgentQuestionRequest, AgentUsage, AgentPlanLimits, ContextPart, PlanLimits, ApprovalView, AgentWork, AgentWorkStep, AgentAttachment, AttachedFile, AgentModel, AgentModelConfiguration, AgentModelSettings, AgentModels, AgentPlanStep, AgentProvider, AgentSession, AgentSnapshot, AgentToolCall, AgentTurn, AgentUpdate, AgentView, AgentSessionView, AgentTurnView, AgentToolCallView, ExternalAgentProvider, MockScenario, NativeAgentProvider, NativeModels, WorkspaceChange, WorkspaceChanges, WorkspaceEntry, WorkspaceFilesState, WorkspaceFilesTab, WorkspacePaneTab, WorkspaceScope, WorkspaceScroll } from './agents';

export const macWindowChrome = {
  trafficLightPosition: { x: 12, y: 15 },
  trafficLightInset: 76,
  minimumSidebarWidth: 252,
} as const;

export type ConfirmationIcon = 'git' | 'hook' | 'program' | 'rule' | 'server' | 'settings';

/** One thing that agreeing lets run. */
export interface ConfirmationRow {
  icon: ConfirmationIcon;
  title: string;
  note: string;
  /** The file it was read from. */
  file?: string;
  /** The commands, as that file has them. Shown when the row is opened. */
  runs?: readonly string[];
  open?: boolean;
}

/** A question Electron main asks over the window, in a page of its own. */
export interface Confirmation {
  title: string;
  /** Paths, commands and addresses, shown as written. */
  details: readonly string[];
  /** Why it is asked now. A question with a reason is laid out as a trust question. */
  reason?: string;
  groups?: readonly { label: string; rows: readonly ConfirmationRow[] }[];
  /** What Yokai could not find out. */
  notice?: string;
  body?: string;
  /** The label of the button that agrees. Cancel has the focus. */
  confirm: string;
  /** The label of the button that refuses, in place of Cancel. */
  cancel?: string;
  danger?: boolean;
}

export const errorCodes = [
  'INVALID_REQUEST', 'FORBIDDEN', 'NOT_FOUND',
  'BUSY', 'CANCELLED', 'TIMEOUT', 'HOST_EXITED', 'PROTOCOL',
  'INVALID_INPUT', 'INVALID_OUTPUT', 'INTERNAL',
] as const;
export const problemSchema = z.strictObject({
  code: z.enum(errorCodes),
  message: z.string().max(1024),
});
export type Problem = z.infer<typeof problemSchema>;
export type Result<T> = { ok: true; value: T } | { ok: false; error: Problem };

/** Stable error codes for both desktop operations and browser fixtures. */
export class YokaiError extends Error {
  constructor(readonly code: Problem['code'], message: string) {
    super(message);
    this.name = 'YokaiError';
  }
}

export function problem(error: unknown, fallback: Problem): Problem {
  return error instanceof YokaiError
    ? { code: error.code, message: error.message.slice(0, 1024) }
    : fallback;
}

export const jsonSchema = z.union([z.boolean(), z.record(z.string(), json)]);
export { configuredModelName, executablePath, localModelPort, localProviderSettings, settingsLimits } from './settings';
export type { ProviderId, ProviderSetupState, ProviderUpdates, SettingsSnapshot, SetupJobKind, SetupSnapshot } from './settings';
export { devServerTab, isTerminalTab, shellReport, terminalLimits, terminalOutputSchema, workspaceTerminalTabs } from './terminal';
export type { TerminalOutput, TerminalSlot, WorkspaceTerminalTab } from './terminal';
export type { DevServerState } from './dev-server';
export { openWorkLimits } from './open-work';
export type { FailedRequest, OpenWork } from './open-work';
export { localLinks } from './local-links';
export type { LocalLink } from './local-links';
export { browserActions, browserEventSchema, browserLimits, elementLimits, isBrowserTab, isLocalAddress, pageErrorLimits, pageSizes, sizeOf, webAddress, workspaceBrowserTabs } from './browser';
export type { BrowserActions, BrowserEvent, BrowserPage, PageError, PageSize, PageSizeName, PickedElement, WorkspaceBrowserTab } from './browser';
export { appUpdateActions, appUpdateLimits, appUpdateSchema } from './app-updates';
export type { AppUpdate, AppUpdateActions } from './app-updates';
export { pressedChord } from './chord';
export type { Chord, KeyPress } from './chord';

import { mcpActions } from './mcp';
export { mcpConfig, mcpFields, mcpValueAllowed, mcpVariables, resolveMcpValue, mcpRecord, mcpTransport } from './mcp';
export type { McpConfig, McpRecord, McpOAuthClient } from './mcp';

const actions = {
  ...mcpActions,
  ...gitActions,
  ...agentActions,
  ...projectActions,
  ...settingsActions,
  ...preferenceActions,
  ...remoteSchemas,
  ...terminalActions,
  ...devServerActions,
  ...openWorkActions,
  /** The Pull requests tab of a project or thread. */
  readPullRequests: { args: z.strictObject({ requestId: z.uuid(), scope: workspaceScope.optional() }), result: viewShown },
  runPullRequestAction: {
    args: z.strictObject({ requestId: z.uuid(), scope: workspaceScope.optional(), request: viewActionRequest }),
    result: viewOutcome,
  },
  /** What an address in a reply leads to, when it is a request of the thread's own project. */
  readPullRequestLink: { args: z.strictObject({ requestId: z.uuid(), scope: workspaceScope, url: z.string().max(2048) }), result: threadRequest.nullable() },
  /** Turns the Pull requests tab to a request. False when it is not one of the thread's own project. */
  showPullRequest: { args: z.strictObject({ requestId: z.uuid(), scope: workspaceScope, url: z.string().max(2048) }), result: z.boolean() },
  cancel: { args: z.strictObject({ requestId: z.uuid() }), result: z.null() },
};

export type Actions = {
  [K in keyof typeof actions]: {
    args: z.infer<(typeof actions)[K]['args']>;
    result: z.infer<(typeof actions)[K]['result']>;
  };
};

export const actionSchemas: {
  [K in keyof Actions]: { args: z.ZodType<Actions[K]['args']>; result: z.ZodType<Actions[K]['result']> };
} = actions;

/** Electron main answers these itself. A paired device has none of them. */
export type BrowserApi = {
  [K in keyof BrowserActions]: (args: BrowserActions[K]['args']) => Promise<Result<BrowserActions[K]['result']>>;
} & { onEvent: (listener: (event: BrowserEvent) => void) => () => void };

/** Electron main answers these itself. A paired device has none of them. */
export type AppUpdateApi = {
  [K in keyof AppUpdateActions]: (args: AppUpdateActions[K]['args']) => Promise<Result<AppUpdateActions[K]['result']>>;
} & { onChange: (listener: (update: AppUpdate) => void) => () => void };

export type DesktopApi = {
  [K in keyof Actions]: (args: Actions[K]['args']) => Promise<Result<Actions[K]['result']>>;
} & {
  readonly nativeTrafficLights: boolean;
  readonly browser: BrowserApi;
  readonly appUpdates: AppUpdateApi;
  onFullscreenChanged: (listener: (fullscreen: boolean) => void) => () => void;
  onAgentChanged: (listener: (update: AgentUpdate) => void) => () => void;
  onTerminalOutput: (listener: (event: TerminalOutput) => void) => () => void;
  /** A dev server started, stopped or found its address, in some project. */
  onDevServerChanged: (listener: () => void) => () => void;
  /** What the Pull requests tab shows changed, in some project. */
  onPullRequestsChanged: (listener: () => void) => () => void;
};
export { formatMention, plainMentions, splitMentions } from './mentions';
export type { Mention } from './mentions';
export { replyParts } from './reply-parts';
export type { Activity } from './reply-parts';
export { groupWorkSteps, isCurrentStep, isWorkTool, summarizeWorkSteps } from './work-steps';
export type { WorkStepGroup } from './work-steps';
export { movedWorkBytes } from './agents';
