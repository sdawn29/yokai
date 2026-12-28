import { settingsActions } from './settings';
import { gitActions } from './git';
export { gitLimits, worktreeLimits } from './git';
export type { GitAction, GitBranch, GitCommit, GitCommitChanges, GitRepository, GitResult, ThreadWorktree } from './git';
import { preferenceActions } from './preferences';
import { remoteSchemas } from './remote';
export type { Machine, MachineSetup, MachineSetupStep, MachineProject, MachinesStatus, ProjectRemote, PairingCode, RemoteAccessStatus, RemoteDevice } from './remote';
export { defaultAccessLevel, defaultCommitPrompt, defaultPreferences, preferenceLimits, preferencesSchema, readPreferences } from './preferences';
export type { DefaultAccessLevel, Preferences, PreferencesPatch, ProjectOverride } from './preferences';
export { contrastRatio, createTheme, formatTheme, parseTheme, readableOn, sameTheme, themePresets, toHex, toLch } from './theme';
export type { Theme, ThemeMode, ThemeSeed } from './theme';
import { terminalActions } from './terminal';
import type { TerminalOutput } from './terminal';
import type { BrowserActions, BrowserEvent } from './browser';
import { z } from 'zod';
import { contributionId, json, message, title } from './basics';
import { viewActionRequest, viewOutcome, viewShown } from './views';
import { workspaceScope } from './agents';
export { contributionId, json, message, title } from './basics';
export type { Json } from './basics';
export { flatBlocks, viewActionInput, viewActionRef, viewActionRequest, viewActionResult, viewContent, viewFields, viewLimits, viewOutcome, viewShown, viewTicks } from './views';
export type { ViewOutcome, ViewShown, ViewAction, ViewActionInput, ViewActionRef, ViewActionRequest, ViewActionResult, ViewBlock, ViewContent } from './views';
import { agentActions } from './agents';
import type { AgentUpdate } from './agents';
export { diffLines, textLines } from './diff';
export type { DiffLine } from './diff';
export { turnPatches } from './turn-diff';
export type { TurnPatch } from './turn-diff';
import { projectActions } from './projects';
export { projectFolderId, projectFolderLimit, projectId, projectLimit, projectName, projectNameLimit, projectSkillLimits, projectSkillName } from './projects';
export type { Project, ProjectFolder, ProjectSkill } from './projects';
export { accessLevel, activityDiffLineLimit, approvalView, approvalViewLimits, activityFileBytes, turnImageBytes, visualLimits, agentActivityLimits, agentCommandLimits, agentCommandSchema, agentLimits, agentModelCatalogSchema, agentModelsSchema, agentProvider, agentProviderNames, agentQuestionsSchema, agentSessionId, agentSessionSchema, agentSnapshotSchema, agentUpdateSchema, agentViewSchema, applyAgentUpdate, diffAgentSnapshot, agentUsageSchema, contextParts, planLimitsSchema, attachmentBytes, attachmentLimits, imageTypes, questionLimits, changedFiles, conversationSearchLimits, externalAgentProvider, isExternalAgent, isFilesTab, isNativeAgent, mockScenario, modelSettingsFromCatalog, nativeAgentProvider, offeredNativeAgents, openPaneTabs, retainTabFiles, viewedChangesLimit, workspaceChangeLimits, workspaceSearchLimits, workspaceDirectoryLimit, workspaceExpandedLimit, workspaceFilesTabs, paneViewLimit, viewOfTab, workspacePaneTab, workspacePaneTabs, workspacePaneWidth, workspaceTreeWidth } from './agents';
export type { ViewMachine, AccessLevel, ChangesState, AgentAnswer, AgentCommand, AgentQuestion, AgentQuestionRequest, AgentUsage, AgentPlanLimits, ContextPart, PlanLimits, ApprovalView, AgentWork, AgentWorkStep, AgentAttachment, AttachedFile, AgentModel, AgentModelConfiguration, AgentModelSettings, AgentModels, AgentPlanStep, AgentProvider, AgentSession, AgentSnapshot, AgentToolCall, AgentTurn, AgentUpdate, AgentView, AgentSessionView, AgentTurnView, AgentToolCallView, ExternalAgentProvider, MockScenario, NativeAgentProvider, NativeModels, WorkspaceChange, WorkspaceChanges, WorkspaceEntry, WorkspaceFilesState, WorkspaceFilesTab, WorkspacePaneTab, WorkspaceScope, WorkspaceScroll } from './agents';

export const macWindowChrome = {
  trafficLightPosition: { x: 12, y: 15 },
  trafficLightInset: 76,
  minimumSidebarWidth: 252,
} as const;

export type ConfirmationIcon = 'account' | 'agents' | 'git' | 'hook' | 'program' | 'rule' | 'sandbox' | 'server' | 'settings' | 'token' | 'write';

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
  isNew?: boolean;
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

export const extensionId = z.string().max(80).regex(/^[a-z0-9-]+\.[a-z0-9-]+$/);
export const errorCodes = [
  'INVALID_REQUEST', 'FORBIDDEN', 'INVALID_MANIFEST', 'DUPLICATE_ID', 'NOT_FOUND',
  'BUSY', 'CANCELLED', 'TIMEOUT', 'HOST_EXITED', 'PROTOCOL', 'EXTENSION_FAILED',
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
export const commandContribution = z.strictObject({ id: contributionId, title });
export const viewContribution = commandContribution.extend({
  location: z.enum(['sidebar', 'main', 'pane']),
  /** A pane tab's icon, from a fixed set. */
  icon: z.enum(['branch', 'gitlab']).optional(),
});
export const toolSummary = commandContribution.extend({
  description: message,
  inputSchema: jsonSchema,
  sideEffects: z.enum(['none', 'read', 'write']),
  resultText: z.strictObject({ field: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/), title }).optional(),
});
export const extensionIcon = z.enum(['github', 'gitlab', 'jira', 'yokai']);
export type ExtensionIconName = z.infer<typeof extensionIcon>;
export const extensionDescription = z.string().min(1).max(200);
const contributionCounts = z.strictObject({
  commands: z.int().nonnegative(), views: z.int().nonnegative(), tools: z.int().nonnegative(),
});
const listedExtension = z.strictObject({
  id: extensionId, name: title, version: z.string().max(80),
  description: extensionDescription.optional(), icon: extensionIcon.optional(), adds: contributionCounts,
});
const folderPath = z.string().min(1).max(4096);
/** The folders the person added and what each holds, and which installed extensions still need a token. */
const extensionLibrary = z.strictObject({
  folders: z.array(z.strictObject({
    path: folderPath, extensions: z.array(listedExtension).max(64), unreadable: z.int().nonnegative(),
  })).max(16),
  missingTokens: z.array(extensionId).max(24),
});
export type ExtensionLibrary = z.infer<typeof extensionLibrary>;
export type ListedExtension = z.infer<typeof listedExtension>;

const extensionSummary = z.strictObject({
  description: extensionDescription.optional(),
  icon: extensionIcon.optional(),
  adds: contributionCounts.optional(),
  id: extensionId,
  name: title,
  version: z.string().max(80),
  status: z.enum(['ready', 'activating', 'active', 'stopping', 'disabled', 'failed']),
  logs: z.array(z.string().max(512)).max(12),
  error: problemSchema.optional(),
  credentialEndpoint: z.string().max(1024).optional(),
});

export const workbenchSnapshotSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  extensions: z.array(extensionSummary).max(24),
  commands: z.array(commandContribution).max(768),
  views: z.array(viewContribution).max(768),
  tools: z.array(toolSummary.extend({ credentialRead: z.literal(true).optional() })).max(768),
});
export type Workbench = z.infer<typeof workbenchSnapshotSchema>;
export type ExtensionSummary = z.infer<typeof extensionSummary>;

export const commandResult = z.strictObject({ message });
const operation = { id: contributionId, requestId: z.uuid() };
export { configuredModelName, executablePath, localModelPort, localProviderSettings, settingsLimits } from './settings';
export type { ProviderId, ProviderSetupState, ProviderUpdates, SettingsSnapshot, SetupJobKind, SetupSnapshot } from './settings';
export { isTerminalTab, terminalLimits, terminalOutputSchema, workspaceTerminalTabs } from './terminal';
export type { TerminalOutput, WorkspaceTerminalTab } from './terminal';
export { browserActions, browserEventSchema, browserLimits, isBrowserTab, isLocalAddress, webAddress, workspaceBrowserTabs } from './browser';
export type { BrowserActions, BrowserEvent, BrowserPage, WorkspaceBrowserTab } from './browser';
export { pressedChord } from './chord';
export type { Chord, KeyPress } from './chord';

const actions = {
  ...gitActions,
  ...agentActions,
  ...projectActions,
  ...settingsActions,
  ...preferenceActions,
  ...remoteSchemas,
  ...terminalActions,
  snapshot: { args: z.undefined(), result: workbenchSnapshotSchema },
  addFolder: { args: z.undefined(), result: z.null() },
  addExample: { args: z.undefined(), result: z.null() },
  extensionLibrary: { args: z.undefined(), result: extensionLibrary },
  installExtension: { args: z.strictObject({ folder: folderPath, id: extensionId }), result: z.null() },
  removeExtensionFolder: { args: z.strictObject({ folder: folderPath }), result: z.literal('removed').nullable() },
  setEnabled: { args: z.strictObject({ id: extensionId, enabled: z.boolean() }), result: z.null() },
  removeExtension: { args: z.strictObject({ id: extensionId }), result: z.literal('removed').nullable() },
  updateExtensionCredential: {
    args: z.strictObject({ id: extensionId, action: z.enum(['set', 'remove']) }),
    result: z.enum(['saved', 'removed']).nullable(),
  },
  command: { args: z.strictObject(operation), result: commandResult },
  view: { args: z.strictObject({ ...operation, scope: workspaceScope.optional() }), result: viewShown },
  viewAction: {
    args: z.strictObject({ ...operation, scope: workspaceScope.optional(), request: viewActionRequest }),
    result: viewOutcome,
  },
  tool: { args: z.strictObject({ ...operation, input: json }), result: json },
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

export type DesktopApi = {
  [K in keyof Actions]: (args: Actions[K]['args']) => Promise<Result<Actions[K]['result']>>;
} & {
  readonly nativeTrafficLights: boolean;
  readonly browser: BrowserApi;
  onFullscreenChanged: (listener: (fullscreen: boolean) => void) => () => void;
  onChanged: (listener: (workbench: Workbench) => void) => () => void;
  onAgentChanged: (listener: (update: AgentUpdate) => void) => () => void;
  onTerminalOutput: (listener: (event: TerminalOutput) => void) => () => void;
  onViewChanged: (listener: (viewId: string) => void) => () => void;
};
export { formatMention, plainMentions, splitMentions } from './mentions';
export type { Mention } from './mentions';
export { replyParts } from './reply-parts';
export type { Activity } from './reply-parts';
export { groupWorkSteps, isCurrentStep, isWorkTool, summarizeWorkSteps } from './work-steps';
export type { WorkStepGroup } from './work-steps';
export { movedWorkBytes } from './agents';
export type { ThreadPackage } from './agents';
