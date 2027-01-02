import { z } from 'zod';
import { projectId } from './projects';
import { threadRequest, threadRequestLimit } from './pull-requests';
import { browserLimits, elementLimits, workspaceBrowserTabs } from './browser';
import { devServerTab, workspaceTerminalTabs } from './terminal';

// `response` is only a backstop against a runaway agent: a turn spans many model requests, so it sits well above any one request's output.
export const agentLimits = { steers: 16, prompt: 8192, response: 4_000_000, copy: 4_000_000, proposedPlan: 32768, approvalDetails: 4096, agentApprovalDetails: 65536 } as const;
export const agentActivityLimits = { turnDiff: 131072, work: 32, workText: 4096, tools: 200, approvals: 8, planSteps: 12, label: 256, toolDetails: 1024, toolOutput: 32768, files: 4, thoughts: 64, thought: 2048, steps: 64, step: 1024, notices: 4, notice: 512, questions: 4, images: 4 } as const;
/** Pages an agent draws in its reply with `show_html`. */
export const visualLimits = { perTurn: 4, html: 200_000, title: 120 } as const;
/** An MCP app is a server's own page, with its libraries built in. */
export const appLimits = { html: 1_000_000, data: 100_000, domains: 20 } as const;
/** Only encrypted origins on the network, never this computer's or its own network's by address. */
const appOrigin = z.string().max(200).regex(/^(https|wss):\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d{1,5})?$/i);
const appDomains = z.array(appOrigin).max(appLimits.domains).optional();
export const mcpApp = z.strictObject({
  /** Names the server, so that its app gets an origin of its own and no other server's storage. */
  server: z.string().regex(/^[a-f0-9]{16}$/),
  csp: z.strictObject({ connectDomains: appDomains, resourceDomains: appDomains }),
  /** The arguments and result of the call that opened it, as JSON. */
  input: z.string().max(appLimits.data),
  result: z.string().max(appLimits.data),
});
export type McpApp = z.infer<typeof mcpApp>;
/** The largest picture an agent made that Yokai will show. */
export const turnImageBytes = 8 * 1024 * 1024;
/** A form past any of these is declined: a question is never shown in part. */
export const questionLimits = { fields: 8, options: 16, title: 64, prompt: 2000, label: 256, description: 1024, answer: 2000 } as const;
/** Slash commands an agent offers. A name is typed as one word after `/`. */
export const agentCommandLimits = { commands: 512, name: 128, description: 256 } as const;
export const activityFileBytes = 256 * 1024;
export const activityDiffLineLimit = 120;
export const workspaceDirectoryLimit = 512;
export const workspaceExpandedLimit = 128;
export const workspaceTreeWidth = { min: 30, max: 60, initial: 35 } as const;
export const workspacePaneWidth = { min: 214, max: 1600 } as const;
/** The side pane can hold several Files tabs, each showing its own file. */
export const workspaceFilesTabs = ['files', 'files-2', 'files-3', 'files-4', 'files-5', 'files-6', 'files-7', 'files-8'] as const;
export type WorkspaceFilesTab = (typeof workspaceFilesTabs)[number];
export const workspacePaneTabs = ['changes', 'subagents', 'requests', ...workspaceFilesTabs, ...workspaceTerminalTabs, ...workspaceBrowserTabs, devServerTab] as const;
export const viewedChangesLimit = 200;
export function isFilesTab(tab: string | undefined): tab is WorkspaceFilesTab {
  return (workspaceFilesTabs as readonly (string | undefined)[]).includes(tab);
}

/**
 * The files the open tabs still show. A closed tab forgets its file, except the last Files tab:
 * its file is what the next one opens with.
 */
export function retainTabFiles<File>(files: Partial<Record<WorkspaceFilesTab, File>>,
  previous: readonly string[], next: readonly string[]): Partial<Record<WorkspaceFilesTab, File>> {
  const open = next.filter(isFilesTab);
  const last = open.length ? undefined : files[previous.find(isFilesTab) ?? 'files'];
  if (!open.length) return last === undefined ? {} : { files: last };
  return Object.fromEntries(open.flatMap((tab) => files[tab] === undefined ? [] : [[tab, files[tab]]]));
}
export const conversationSearchLimits = { query: 160, results: 12, snippet: 240 } as const;
export const agentSessionId = z.uuid();
export const nativeAgentProvider = z.enum(['ollama', 'lmstudio']);
export const externalAgentProvider = z.enum(['grok', 'codex', 'claude', 'cursor']);
export const agentProvider = z.enum(['mock', ...externalAgentProvider.options, ...nativeAgentProvider.options]);
export type AgentProvider = z.infer<typeof agentProvider>;
export type NativeAgentProvider = z.infer<typeof nativeAgentProvider>;
export type ExternalAgentProvider = z.infer<typeof externalAgentProvider>;
/** The local models Yokai offers. None for now; `nativeAgentProvider.options` turns them back on. */
export const offeredNativeAgents: readonly NativeAgentProvider[] = [];
export function isNativeAgent(provider: AgentProvider): provider is NativeAgentProvider {
  return nativeAgentProvider.safeParse(provider).success;
}
export function isExternalAgent(provider: AgentProvider): provider is ExternalAgentProvider {
  return provider !== 'mock' && !isNativeAgent(provider);
}
export const agentProviderNames = { mock: 'Mock', grok: 'Grok Build', codex: 'Codex', claude: 'Claude Code', cursor: 'Cursor', ollama: 'Ollama', lmstudio: 'LM Studio' } satisfies Record<AgentProvider, string>;
export const mockScenario = z.enum(['reply', 'activity', 'approval', 'failure']);
export type MockScenario = z.infer<typeof mockScenario>;
const modelId = z.string().min(1).max(256);
const agentModel = z.strictObject({ id: modelId, name: z.string().trim().min(1).max(120) });

/** A larger request is shown as it arrived instead. */
export const approvalViewLimits = { files: 8, fields: 16, notes: 8, line: 1024, text: 65536 } as const;
const viewLine = z.string().min(1).max(approvalViewLimits.line);
const viewText = z.string().max(approvalViewLimits.text);
/**
 * A request laid out for reading. It holds everything that changes what would happen, or it is left out and the
 * card shows the request as it arrived.
 */
export const approvalView = z.strictObject({
  /** Who asks, when it is not the thread's own agent. */
  requester: viewLine.optional(),
  reason: viewLine.optional(),
  /** Where it happens, only when the agent says or the files are relative to it. */
  folder: viewLine.optional(),
  command: viewText.min(1).optional(),
  /** `diff` lines start with a space, `+`, `-` or `@`. */
  files: z.array(z.strictObject({ path: viewLine, movedTo: viewLine.optional(), diff: viewText })).min(1).max(approvalViewLimits.files).optional(),
  fields: z.array(z.strictObject({ name: viewLine, value: viewText })).min(1).max(approvalViewLimits.fields).optional(),
  notes: z.array(viewLine).min(1).max(approvalViewLimits.notes).optional(),
  warnings: z.array(viewLine).min(1).max(approvalViewLimits.notes).optional(),
});
export type ApprovalView = z.infer<typeof approvalView>;

const approval = z.strictObject({
  id: z.uuid(),
  description: z.string().min(1).max(256),
  details: z.string().max(agentLimits.agentApprovalDetails).optional(),
  /** `plan`: the details are a plan in Markdown, answered by approving it or planning further. `site`: use of a website for the rest of the thread. */
  kind: z.enum(['plan', 'site']).optional(),
  view: approvalView.optional(),
  /** These edits would be approved at Accept edits, so the card may raise the thread to it. */
  allowsEdits: z.literal(true).optional(),
  status: z.enum(['pending', 'approved', 'denied', 'expired', 'cancelled']),
});
const toolPath = z.string().min(1).max(agentActivityLimits.toolDetails).refine((path) => !path.includes('\0'));
const diffContextKey = z.string().regex(/^context-before-\d{1,3}$/);
const expandedDiffContext = z.array(diffContextKey).max(activityDiffLineLimit);
const diffScroll = z.strictObject({ top: z.int().min(0).max(100_000), left: z.int().min(0).max(100_000) });
const selectedDiffChange = z.int().min(0).max(activityDiffLineLimit * 2 - 1);
const fileLine = z.int().positive().max(0xffffffff);
const responseOffset = z.int().min(0).max(agentLimits.response).optional();
const activityPosition = {
  responseOffset,
  precedingPages: z.int().min(0).max(visualLimits.perTurn).optional(),
};
/** What a call did, in the same terms for every agent. Left out when an agent gives only a title. */
const toolAbout = z.strictObject({
  action: z.enum(['search', 'find', 'list', 'read', 'edit', 'delete', 'move', 'run', 'fetch', 'web', 'tool', 'agent', 'page']),
  /** The file, words, command, address, tool or task. */
  subject: z.string().min(1).max(agentActivityLimits.label),
  /** The folder it was in, the server of a tool or the kind of subagent. */
  place: z.string().min(1).max(agentActivityLimits.label).optional(),
  /** The first short thing a tool was given. */
  argument: z.string().min(1).max(agentActivityLimits.label).optional(),
  /** What a command is for, in the agent's words. */
  purpose: z.string().min(1).max(agentActivityLimits.label).optional(),
});
const toolCall = z.strictObject({
  id: z.string().min(1).max(agentActivityLimits.label),
  title: z.string().min(1).max(agentActivityLimits.label),
  name: z.string().min(1).max(agentActivityLimits.label).optional(),
  kind: z.enum(['read', 'edit', 'execute', 'browse']).optional(),
  about: toolAbout.optional(),
  /** What came back, in a few words, such as 2 matches. Only what the agent reported. */
  result: z.string().min(1).max(agentActivityLimits.label).optional(),
  detailsOpen: z.boolean().optional(),
  groupOpen: z.literal(true).optional(),
  /** Whether the line of work that starts with this call is open. The turn's first line has `activityOpen`. */
  lineOpen: z.literal(true).optional(),
  ...activityPosition,
  startsGroup: z.literal(true).optional(),
  status: z.enum(['pending', 'in_progress', 'completed', 'failed', 'unconfirmed']),
  input: z.string().max(agentActivityLimits.toolOutput).optional(),
  output: z.string().max(agentActivityLimits.toolOutput).optional(),
  paths: z.array(z.strictObject({ path: toolPath, line: fileLine.optional() })).max(agentActivityLimits.files).optional(),
  diffs: z.array(z.strictObject({
    path: toolPath,
    before: z.string().max(agentActivityLimits.toolDetails).nullable(),
    after: z.string().max(agentActivityLimits.toolDetails),
    truncated: z.literal(true).optional(),
    /** The line of the file that `before` and `after` begin at, when they are not from its start. */
    startLine: fileLine.optional(),
    expandedContext: expandedDiffContext.optional(),
    position: z.strictObject({
      change: selectedDiffChange.optional(),
      unified: diffScroll.optional(),
      split: diffScroll.optional(),
    }).optional(),
  })).max(agentActivityLimits.files).optional(),
  command: z.string().max(agentActivityLimits.toolDetails).optional(),
  terminalOutput: z.string().max(agentActivityLimits.toolOutput).optional(),
});
const planStep = z.strictObject({
  content: z.string().min(1).max(agentActivityLimits.label),
  status: z.enum(['pending', 'in_progress', 'completed']),
});
/** Reasoning an agent chose to report. `after` names the tool call it followed. */
const thought = z.strictObject({
  ...activityPosition,
  text: z.string().min(1).max(agentActivityLimits.thought),
  after: z.string().min(1).max(agentActivityLimits.label).optional(),
});
const questionText = (max: number) => z.string().min(1).max(max);
const agentQuestion = z.strictObject({
  key: questionText(questionLimits.label),
  title: questionText(questionLimits.title).optional(),
  prompt: questionText(questionLimits.prompt),
  multiple: z.literal(true).optional(),
  required: z.literal(true).optional(),
  /** Without options the answer is typed. */
  options: z.array(z.strictObject({
    value: questionText(questionLimits.label), label: questionText(questionLimits.label),
    description: questionText(questionLimits.description).optional(),
  })).min(1).max(questionLimits.options).optional(),
  /** Where a typed answer beside the choices goes. */
  otherKey: questionText(questionLimits.label).optional(),
});
export const agentQuestionsSchema = z.array(agentQuestion).min(1).max(questionLimits.fields);
export type AgentQuestion = z.infer<typeof agentQuestion>;
const agentAnswer = z.strictObject({
  picks: z.array(questionText(questionLimits.label)).max(questionLimits.options),
  text: z.string().max(questionLimits.answer).optional(),
});
export type AgentAnswer = z.infer<typeof agentAnswer>;
const agentAnswers = z.array(agentAnswer).max(questionLimits.fields);
const questionRequest = z.strictObject({
  id: z.uuid(),
  /** What a server says its form is for. */
  intro: questionText(questionLimits.prompt).optional(),
  questions: agentQuestionsSchema,
  answers: agentAnswers.optional(),
  status: z.enum(['pending', 'answered', 'skipped', 'expired', 'cancelled']),
});
export type AgentQuestionRequest = z.infer<typeof questionRequest>;
/** One ACP message cannot pass `maxMessageBytes` (4 MiB), so an image is smaller than that once encoded. */
export const attachmentLimits = {
  count: 8, image: 2_621_440, text: 262_144, total: 8_388_608, source: 20_971_520, name: 255, thumbnail: 32_768,
  /** Characters of terminal output a thread keeps, from its end. */
  savedOutput: 32_768,
} as const;
const attachmentName = z.string().min(1).max(attachmentLimits.name).regex(/^\P{Cc}+$/u);
const thumbnail = z.string().max(attachmentLimits.thumbnail).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).optional();
/** The command that printed some terminal output, and the code it failed with, where the shell tells. */
const printedBy = { command: z.string().min(1).max(512).regex(/^\P{Cc}+$/u).optional(), code: z.number().int().optional() };
export const imageTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;
const agentAttachment = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('image'), name: attachmentName, mimeType: z.enum(imageTypes), thumbnail,
    data: z.string().min(1).max(Math.ceil(attachmentLimits.image / 3) * 4).regex(/^[A-Za-z0-9+/]*={0,2}$/),
    /** The picture is of this element of a web page. The agent is given the note with it. */
    element: z.strictObject({ selector: z.string().max(elementLimits.selector), note: z.string().max(elementLimits.note) }).optional(),
  }),
  z.strictObject({
    kind: z.literal('text'), name: attachmentName,
    text: z.string().refine((text) => new TextEncoder().encode(text).length <= attachmentLimits.text),
    /** The text is what went wrong in a web page or the dev server, which `from` names, or what a dev server that has not failed prints. */
    errors: z.strictObject({ of: z.enum(['page', 'server', 'output']), from: z.string().max(browserLimits.address), count: z.int().positive() }).optional(),
    /** The text is what a terminal shows. */
    terminal: z.strictObject(printedBy).optional(),
  }),
]);
export type AgentAttachment = z.infer<typeof agentAttachment>;
export function attachmentBytes(attachment: AgentAttachment) {
  if (attachment.kind === 'text') return new TextEncoder().encode(attachment.text).length;
  return Math.floor(attachment.data.length * 3 / 4) - (attachment.data.endsWith('==') ? 2 : attachment.data.endsWith('=') ? 1 : 0);
}
const agentAttachments = z.array(agentAttachment).min(1).max(attachmentLimits.count)
  .refine((items) => items.reduce((total, item) => total + attachmentBytes(item), 0) <= attachmentLimits.total);
/** What a thread keeps of an attachment. The thumbnail is never saved, and only of terminal output is the text. */
const attached = z.strictObject({
  kind: z.enum(['image', 'text']), name: attachmentName, size: z.number().int().nonnegative(), thumbnail,
  /** `lines` counts all that was sent, of which `text` may be the end. */
  terminal: z.strictObject({ ...printedBy, text: z.string().max(attachmentLimits.savedOutput), lines: z.int().positive() }).optional(),
});
export type AttachedFile = z.infer<typeof attached>;
/** The most files one undo changes. */
export const undoLimits = { files: 1000 } as const;
const undonePaths = z.array(z.string().min(1).max(4096)).min(1).max(undoLimits.files);
const turn = z.strictObject({
  id: z.uuid(),
  provider: agentProvider.optional(),
  model: agentModel.optional(),
  /** Empty when the message was attachments alone. */
  prompt: z.string().max(agentLimits.prompt),
  steers: z.array(z.string().min(1).max(agentLimits.prompt)).max(agentLimits.steers).optional(),
  canSteer: z.literal(true).optional(),
  attachments: z.array(attached).min(1).max(attachmentLimits.count).optional(),
  response: z.string().max(agentLimits.response),
  startsContext: z.literal(true).optional(),
  /** The agent was given the conversation before this message, as another agent had answered it. */
  conversationIncluded: z.literal(true).optional(),
  responseTruncated: z.boolean().optional(),
  startedAt: z.int().nonnegative().optional(),
  elapsedMs: z.int().nonnegative().optional(),
  activityOpen: z.literal(true).optional(),
  status: z.enum(['running', 'completed', 'stopped', 'failed', 'interrupted']),
  approval: approval.optional(),
  earlierApprovals: z.array(approval).max(agentActivityLimits.approvals - 1).optional(),
  toolCalls: z.array(toolCall).max(agentActivityLimits.tools).optional(),
  /** Earlier calls of this turn that were let go to stay within the limit. */
  droppedToolCalls: z.number().int().positive().optional(),
  planMode: z.literal(true).optional(),
  proposedPlan: z.strictObject({
    text: z.string().max(agentLimits.proposedPlan), complete: z.boolean(), truncated: z.literal(true).optional(),
  }).optional(),
  turnDiff: z.string().max(agentActivityLimits.turnDiff).nullable().optional(),
  /** Pages the agent drew in this reply. Its scripts run only in a sandboxed frame. */
  visuals: z.array(z.strictObject({
    responseOffset, id: z.uuid(), title: z.string().min(1).max(visualLimits.title), html: z.string().min(1).max(appLimits.html),
    app: mcpApp.optional(),
  })).max(visualLimits.perTurn).optional(),
  /** Pictures the agent made for this reply, by the path it saved each one to. */
  images: z.array(toolPath).max(agentActivityLimits.images).optional(),
  plan: z.array(planStep).max(agentActivityLimits.planSteps).optional(),
  thoughts: z.array(thought).max(agentActivityLimits.thoughts).optional(),
  error: z.string().max(256).optional(),
  /** Things Yokai did on the person's behalf that they would not otherwise see, such as a denial. */
  notices: z.array(z.union([
    z.string().min(1).max(agentActivityLimits.notice),
    z.strictObject({ title: z.string().min(1).max(agentActivityLimits.label), text: z.string().min(1).max(agentActivityLimits.notice) }),
  ])).max(agentActivityLimits.notices).optional(),
  questions: z.array(questionRequest).max(agentActivityLimits.questions).optional(),
  /** Whether Yokai has the files from before this turn. Absent where it changed none, or none were its to change. */
  snapshot: z.enum(['saved', 'missing']).optional(),
  /** Files whose change by this turn was undone. */
  undone: undonePaths.optional(),
});
export const agentModelCatalogSchema = z.array(agentModel).min(1).max(1024);
export type AgentModel = z.infer<typeof agentModel>;
const nativeModels = z.partialRecord(nativeAgentProvider, agentModel);
export type NativeModels = z.infer<typeof nativeModels>;
const modelChoices = {
  current: modelId,
  options: agentModelCatalogSchema,
};
/** What a thread's agent may do without asking. The same levels for every external agent. */
export const accessLevel = z.enum(['ask', 'edit', 'auto', 'full']);
export type AccessLevel = z.infer<typeof accessLevel>;
const agentModelSettings = z.strictObject({
  effort: modelId.optional(), contextLength: modelId.optional(), planMode: z.boolean().optional(),
  /** Answers questions without editing files or running commands. A session cannot also be planning. */
  askMode: z.boolean().optional(),
}).refine((settings) => !(settings.planMode && settings.askMode));
export type AgentModelSettings = z.infer<typeof agentModelSettings>;
/** Without `current`, the agent has not said which it uses. */
const previewChoices = z.strictObject({ ...modelChoices, current: modelId.optional() });
export const agentModelsSchema = z.strictObject({
  ...modelChoices,
  effort: previewChoices.optional(),
  contextLength: z.strictObject(modelChoices).optional(),
  /** For an agent that plans one turn at a time. */
  supportsPlanMode: z.literal(true).optional(),
  /** For an agent whose session plans: whether it is planning now. */
  planMode: z.boolean().optional(),
  /** For an agent with a read-only question mode: whether it is in it now. */
  askMode: z.boolean().optional(),
  /** Levels that behave as Ask here, because the model, the agent or a policy rules them out. */
  asksAt: z.array(accessLevel).max(accessLevel.options.length).optional(),
});
export type AgentModels = z.infer<typeof agentModelsSchema>;
const agentModelConfigurationSchema = z.strictObject({
  effort: previewChoices.optional(),
  contextLength: previewChoices.optional(),
});
export type AgentModelConfiguration = z.infer<typeof agentModelConfigurationSchema>;
const agentModelPreviewSchema = agentModelsSchema.extend({
  /** The agent has not said which model it uses without a choice, so `current` is only the first listed. */
  defaultUnknown: z.literal(true).optional(),
  /** Models that ask at Auto, where that differs from one model to the next. */
  modelsWithoutAuto: z.array(modelId).max(1024).optional(),
  modelEfforts: z.array(z.strictObject({
    modelId, options: z.array(agentModel).min(1).max(32), recommended: modelId.optional(),
  })).max(1024),
  modelContexts: z.array(z.strictObject({ modelId, ...modelChoices })).max(1024).optional(),
});

/** The settings a loaded catalog lists for a model, or for the agent's default without one. */
export function modelSettingsFromCatalog(catalog: z.infer<typeof agentModelPreviewSchema>, modelId?: string): AgentModelConfiguration | null {
  const defaults = !modelId || modelId === catalog.current ? catalog : undefined;
  const levels = catalog.modelEfforts.find((entry) => entry.modelId === modelId);
  const context = catalog.modelContexts?.find((entry) => entry.modelId === modelId);
  const effort = defaults?.effort ?? (levels && { options: levels.options, ...(levels.recommended && { current: levels.recommended }) });
  const contextLength = defaults?.contextLength ?? (context && { current: context.current, options: context.options });
  return effort || contextLength ? { ...(effort && { effort }), ...(contextLength && { contextLength }) } : null;
}

const workspacePath = z.string().min(1).max(4096).refine((path) => !path.includes('\0'));
const workspaceAncestors = z.array(workspacePath).max(512);
export const workspaceSearchLimits = { results: 100, scanned: 20_000 } as const;
export const workspaceChangeLimits = { files: 100, scanned: 500, bytes: 2 * 1024 * 1024 } as const;
export const workspaceChange = z.strictObject({
  path: workspacePath,
  /** `U` is a file a merge or rebase left in conflict. */
  status: z.enum(['A', 'M', 'D', 'U']),
  untracked: z.boolean().optional(),
  partlyStaged: z.boolean().optional(),
  before: z.string().max(activityFileBytes).optional(),
  after: z.string().max(activityFileBytes).optional(),
  /** Why the contents are not here. */
  skipped: z.enum(['binary', 'large', 'unreadable']).optional(),
});
export type WorkspaceChange = z.infer<typeof workspaceChange>;
const workspaceChanges = z.strictObject({
  /** False when no folder of the workspace is in a Git repository. */
  repository: z.boolean(),
  limited: z.boolean(),
  files: z.array(workspaceChange).max(workspaceChangeLimits.files),
  /** The branch each folder in a repository is on. It has none on a detached head. */
  branches: z.array(z.strictObject({ path: workspacePath, branch: z.string().min(1).max(256).optional() })).max(64),
});
export type WorkspaceChanges = z.infer<typeof workspaceChanges>;
const workspaceScroll = z.strictObject({ top: z.int().min(0).max(10_000_000), left: z.int().min(0).max(10_000_000) });
export type WorkspaceScroll = z.infer<typeof workspaceScroll>;
const workspaceSelection = z.strictObject({ path: workspacePath, line: fileLine.optional(), scroll: workspaceScroll.optional() });
export const workspacePaneTab = z.enum(workspacePaneTabs);
/** Threads saved while Yokai had extensions name their tabs `view:`. The GitLab one is Pull requests now, and any other is gone. */
const savedTab = (tab: unknown) => typeof tab !== 'string' || !tab.startsWith('view:') ? tab : tab === 'view:yokai.gitlab.requests' ? 'requests' : undefined;
const savedTabs = (tabs: unknown) => Array.isArray(tabs) && tabs.some((tab) => savedTab(tab) !== tab)
  ? [...new Set(tabs.map(savedTab).filter((tab) => tab !== undefined))] : tabs;
export type WorkspacePaneTab = z.infer<typeof workspacePaneTab>;
const changesSource = z.enum(['turn', 'uncommitted', 'base', 'history']).optional();
/** `mark` stands for the file's diff as it was when read, so a further edit makes it unread again. */
const viewedChange = { path: workspacePath, mark: z.string().min(1).max(32) };
/** Not strict: threads saved by earlier versions also hold how the old file list was laid out. */
const changesState = z.object({ source: changesSource, viewed: z.array(z.strictObject(viewedChange)).max(viewedChangesLimit).optional() });
export type ChangesState = z.infer<typeof changesState>;
const workspaceFilesState = z.strictObject({
  open: z.boolean().optional(),
  tab: z.preprocess(savedTab, workspacePaneTab.optional()).optional(),
  tabs: z.preprocess(savedTabs, z.array(workspacePaneTab).max(workspacePaneTabs.length)
    .refine((tabs) => new Set(tabs).size === tabs.length).optional()).optional(),
  treeHidden: z.boolean().optional(),
  /** The files of the further Files tabs. The first tab's is `file`. */
  tabFiles: z.partialRecord(z.enum(workspaceFilesTabs), workspaceSelection).optional(),
  width: z.int().min(workspacePaneWidth.min).max(workspacePaneWidth.max).optional(),
  expanded: z.array(workspacePath).max(workspaceExpandedLimit),
  file: workspaceSelection.optional(),
  treeScroll: workspaceScroll.optional(),
  treeWidthPercent: z.number().min(workspaceTreeWidth.min).max(workspaceTreeWidth.max).optional(),
  changes: changesState.optional(),
});
export type WorkspaceFilesState = z.infer<typeof workspaceFilesState>;

/** The tabs a pane has open. Saves from before tabs could be closed show what they had on screen. */
export function openPaneTabs(pane?: Partial<Pick<WorkspaceFilesState, 'tabs' | 'tab' | 'file'>>): WorkspacePaneTab[] {
  return pane?.tabs ?? (pane?.tab || pane?.file ? [pane.tab ?? 'files'] : []);
}

const agentCommand = z.strictObject({
  name: z.string().max(agentCommandLimits.name).regex(/^[^\s/]+$/),
  description: z.string().max(agentCommandLimits.description),
});
export type AgentCommand = z.infer<typeof agentCommand>;
export const agentCommandSchema = agentCommand;

const tokenCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
/** What can fill a context window. Claude Code names the first seven, and Codex only says how its last request was counted. */
export const contextParts = ['messages', 'system_tools', 'mcp_tools', 'system_prompt', 'memory_files', 'skills', 'other',
  'cached_input', 'new_input', 'output'] as const;
export type ContextPart = typeof contextParts[number];
/** What the agent last said it holds in context and has cost. Yokai estimates neither. */
export const agentUsageSchema = z.strictObject({
  used: tokenCount,
  size: tokenCount.positive(),
  /** What `used` is made of. The parts add up to it. */
  parts: z.array(z.strictObject({ part: z.enum(contextParts), tokens: tokenCount.positive() })).min(1).max(contextParts.length).optional(),
  /** Kept free by the agent to compact into. */
  reserved: tokenCount.positive().optional(),
  cost: z.strictObject({ amount: z.number().nonnegative().max(1e9), currency: z.string().regex(/^[A-Za-z]{1,16}$/) }).optional(),
});
export type AgentUsage = z.infer<typeof agentUsageSchema>;

/** One window of a subscription's allowance. */
const planLimit = z.strictObject({
  /** The percentage used. 100 is reached. */
  used: z.number().min(0).max(100),
  /** In milliseconds. The reading says nothing after this. */
  resetsAt: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
});
/** What an agent said its account has used of its plan: over 5 hours, and over a week. */
export const planLimitsSchema = z.strictObject({ session: planLimit.optional(), week: planLimit.optional() });
export type PlanLimits = z.infer<typeof planLimitsSchema>;
/** One reading for each agent, as every thread of an agent shares its account. Not saved. */
const agentPlanLimits = z.strictObject({ claude: planLimitsSchema.optional(), codex: planLimitsSchema.optional() });
export type AgentPlanLimits = z.infer<typeof agentPlanLimits>;

/** One thing a subagent did, as its agent reported it: a tool call, a thought or something it said. */
const workStep = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('tool'), title: z.string().min(1).max(agentActivityLimits.label),
    tool: z.enum(['read', 'edit', 'execute', 'search']).optional(), status: z.enum(['running', 'completed', 'failed']),
  }),
  z.strictObject({ kind: z.literal('thought'), text: z.string().max(agentActivityLimits.step), live: z.boolean().optional() }),
  z.strictObject({ kind: z.literal('message'), text: z.string().max(agentActivityLimits.step) }),
]);
export type AgentWorkStep = z.infer<typeof workStep>;

const agentWork = z.strictObject({
  id: z.uuid(),
  kind: z.enum(['subagent', 'shell']),
  name: z.string().min(1).max(agentActivityLimits.label),
  owner: z.string().max(agentActivityLimits.label).optional(),
  status: z.enum(['running', 'paused', 'stopping', 'completed', 'failed', 'stopped', 'disconnected']),
  canStop: z.boolean(),
  task: z.string().max(agentActivityLimits.workText).optional(),
  progress: z.string().max(agentActivityLimits.label).optional(),
  output: z.string().max(agentActivityLimits.workText).optional(),
  /** The latest steps, oldest first. Present only when the agent reports them, even if none yet. */
  steps: z.array(workStep).max(agentActivityLimits.steps).optional(),
});
export type AgentWork = z.infer<typeof agentWork>;

export const agentSessionSchema = z.strictObject({
  id: agentSessionId,
  title: z.string().min(1).max(120),
  /** The Mac this thread was moved to. It is read-only from then on. */
  movedTo: z.string().min(1).max(80).optional(),
  provider: agentProvider,
  projectId: projectId.optional(),
  /** The thread works in its own checkout, on this branch. */
  worktree: z.strictObject({
    branch: z.string().min(1).max(256),
    /** The checkout is gone and can be restored. `commits` are those the base lacks, which its branch keeps. */
    removed: z.strictObject({ base: z.string().min(1).max(256).optional(), commits: z.int().min(0) }).optional(),
  }).optional(),
  model: agentModel.optional(),
  models: agentModelsSchema.optional(),
  commands: z.array(agentCommand).max(agentCommandLimits.commands).optional(),
  work: z.array(agentWork).max(agentActivityLimits.work).optional(),
  modelSettings: agentModelSettings.optional(),
  /** Absent is Ask. */
  access: accessLevel.optional(),
  /** Kept at the top of the sidebar. */
  pinned: z.literal(true).optional(),
  /** Put away from the sidebar's lists. */
  archived: z.literal(true).optional(),
  /** A reply finished that has not been looked at. */
  unread: z.literal(true).optional(),
  newAgentSession: z.literal(true).optional(),
  /** The agent has not seen the conversation, and this is what it would be given of it. It is not saved. */
  handoff: z.strictObject({
    /** Messages given in their own words. */
    recent: z.int().nonnegative(),
    /** Messages before those, given as a summary. */
    older: z.int().nonnegative(),
    /** Some of the recent ones are too long to be given whole. */
    shortened: z.literal(true).optional(),
    state: z.enum(['summarizing', 'failed']).optional(),
  }).optional(),
  historyOnly: z.literal(true).optional(),
  canResume: z.literal(true).optional(),
  forkableTurnIds: z.array(z.uuid()).optional(),
  contextLimitReached: z.literal(true).optional(),
  /** A message waiting for the running turn to end. It is not saved. */
  queued: z.string().min(1).max(agentLimits.prompt).optional(),
  usage: agentUsageSchema.optional(),
  /** The pull requests opened in this thread, the first one first. */
  requests: z.array(threadRequest).max(threadRequestLimit).optional(),
  filesPane: workspaceFilesState.optional(),
  /** The last undo, until the next message: the turn gone back to and what was undone of each. It can be redone. */
  undone: z.strictObject({ turnId: z.uuid(), turns: z.array(z.strictObject({ id: z.uuid(), paths: undonePaths })).min(1) }).optional(),
  turns: z.array(turn),
});

export const agentSnapshotSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  grokAvailable: z.boolean(),
  codexAvailable: z.boolean(),
  claudeAvailable: z.boolean(),
  cursorAvailable: z.boolean(),
  nativeModels: nativeModels.optional(),
  limits: agentPlanLimits.optional(),
  sessions: z.array(agentSessionSchema),
  historyError: z.string().max(256).optional(),
});
export type AgentSnapshot = z.infer<typeof agentSnapshotSchema>;

const fileDiff = toolCall.shape.diffs.unwrap().element;
const patchSummary = z.strictObject({ path: z.string().max(1024), status: z.enum(['A', 'D', 'M']), added: z.number().int().nonnegative(), removed: z.number().int().nonnegative() });
/** A tool call as the window holds it: what a closed row shows, without its input, output or diff text. */
const toolCallView = toolCall.omit({ input: true, output: true, terminalOutput: true, diffs: true }).extend({
  /** Present when `readTurnDetails` has something to show for this call. It changes when that does. */
  bodyKey: z.string().max(64).optional(),
  diffs: z.array(fileDiff.omit({ before: true, after: true }).extend({
    /** Absent when the preview was cut short. */
    added: z.number().int().nonnegative().optional(),
    removed: z.number().int().nonnegative().optional(),
    created: z.literal(true).optional(),
  })).max(agentActivityLimits.files).optional(),
});
const turnView = turn.omit({ toolCalls: true, turnDiff: true, visuals: true }).extend({
  /** A page's HTML is read with `readTurnVisual`. */
  visuals: z.array(z.strictObject({ responseOffset, id: z.uuid(), title: z.string().max(visualLimits.title) })).max(visualLimits.perTurn).optional(),
  toolCalls: z.array(toolCallView).max(agentActivityLimits.tools).optional(),
  /** The files of the turn's diff. Its lines are read with `readTurnDetails`. */
  patches: z.array(patchSummary).max(128).optional(),
  patchKey: z.string().max(64).optional(),
  patchesUnavailable: z.literal(true).optional(),
});
export const machineStates = ['connecting', 'connected', 'reconnecting', 'offline', 'removed', 'changed'] as const;
const machineState = z.enum(machineStates);
const sessionView = agentSessionSchema.extend({
  turns: z.array(turnView),
  /** The paired Mac this thread runs on. Absent on this one. */
  machine: z.strictObject({ id: z.uuid(), name: z.string().max(40), state: machineState }).optional(),
});
/** A paired Mac as the composer offers it. */
const viewMachine = z.strictObject({
  id: z.uuid(), name: z.string().max(40), state: machineState,
  grokAvailable: z.boolean(), codexAvailable: z.boolean(), claudeAvailable: z.boolean(), cursorAvailable: z.boolean(),
  limits: agentPlanLimits.optional(),
});
export type ViewMachine = z.infer<typeof viewMachine>;
export const agentViewSchema = agentSnapshotSchema.extend({ sessions: z.array(sessionView), machines: z.array(viewMachine).max(20).optional() });
export type AgentView = z.infer<typeof agentViewSchema>;
export type AgentSessionView = z.infer<typeof sessionView>;
export type AgentTurnView = z.infer<typeof turnView>;
export type AgentToolCallView = z.infer<typeof toolCallView>;
/** What changed between two snapshots, so a push costs what changed and not what is stored. */
export const agentUpdateSchema = agentViewSchema.omit({ sessions: true }).extend({
  /** The revision this applies to. A window holding any other asks for the whole snapshot. */
  base: z.number().int().nonnegative(),
  changed: z.array(z.strictObject({
    session: sessionView,
    /** Every turn of a thread the window holds, in order; `session.turns` then has only the changed ones. */
    turnIds: z.array(turn.shape.id).optional(),
  })),
  removed: z.array(agentSessionId),
});
export type AgentUpdate = z.infer<typeof agentUpdateSchema>;

/** Sessions and turns are immutable, so a changed one is a different object. New sessions go at the end. */
export function diffAgentSnapshot(previous: AgentView, next: AgentView): AgentUpdate {
  const { sessions, ...state } = next;
  const before = new Map(previous.sessions.map((session) => [session.id, session]));
  const kept = new Set(sessions.map(({ id }) => id));
  return {
    ...state, base: previous.revision,
    changed: sessions.flatMap((session) => {
      const old = before.get(session.id);
      if (old === session) return [];
      if (!old) return [{ session }];
      const held = new Set(old.turns);
      return [{ session: { ...session, turns: session.turns.filter((entry) => !held.has(entry)) }, turnIds: session.turns.map(({ id }) => id) }];
    }),
    removed: previous.sessions.filter(({ id }) => !kept.has(id)).map(({ id }) => id),
  };
}

/** Undefined when the update does not follow the snapshot it is given. */
export function applyAgentUpdate(previous: AgentView, { base, changed, removed, ...state }: AgentUpdate): AgentView | undefined {
  if (previous.revision !== base) return undefined;
  const held = new Map(previous.sessions.map((session) => [session.id, session]));
  const replaced = new Map<string, AgentSessionView>();
  for (const { session, turnIds } of changed) {
    if (!turnIds) {
      replaced.set(session.id, session);
      continue;
    }
    const old = held.get(session.id);
    if (!old) return undefined;
    const byId = new Map([...old.turns, ...session.turns].map((entry) => [entry.id, entry]));
    const turns = turnIds.flatMap((id) => byId.get(id) ?? []);
    if (turns.length !== turnIds.length) return undefined;
    replaced.set(session.id, { ...session, turns });
  }
  const gone = new Set(removed);
  const sessions = previous.sessions.filter(({ id }) => !gone.has(id)).map((session) => {
    const next = replaced.get(session.id);
    replaced.delete(session.id);
    return next ?? session;
  });
  return { ...state, sessions: [...sessions, ...replaced.values()] };
}
export type AgentSession = z.infer<typeof agentSessionSchema>;
export type AgentTurn = z.infer<typeof turn>;
export type AgentToolCall = z.infer<typeof toolCall>;
/** Files a turn's completed edits touched. Counts add up every edit, and are left out if any diff was truncated. */
export function changedFiles(calls: AgentToolCallView[]) {
  const files = new Map<string, { path: string; toolCallId: string; added?: number; removed?: number }>();
  for (const call of calls) {
    if (call.kind !== 'edit' || call.status !== 'completed') continue;
    for (const { path, added, removed } of call.diffs ?? []) {
      const previous = files.get(path);
      const counted = added !== undefined && removed !== undefined && !(previous && previous.added === undefined);
      files.set(path, {
        path, toolCallId: call.id,
        ...(counted && { added: (previous?.added ?? 0) + added, removed: (previous?.removed ?? 0) + removed }),
      });
    }
  }
  return [...files.values()];
}
export type AgentPlanStep = z.infer<typeof planStep>;

const turnTarget = { sessionId: agentSessionId, turnId: z.uuid() };
const toolCallId = z.string().min(1).max(agentActivityLimits.label);
const activityFileTarget = { ...turnTarget, toolCallId, path: toolPath };
export const workspaceScope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('project'), projectId }),
  z.strictObject({ kind: z.literal('thread'), sessionId: agentSessionId }),
]);
export type WorkspaceScope = z.infer<typeof workspaceScope>;
const workspaceEntry = z.strictObject({ path: workspacePath, name: z.string().min(1).max(4096), kind: z.enum(['directory', 'file']) });
export type WorkspaceEntry = z.infer<typeof workspaceEntry>;
const workspaceFile = { path: workspacePath, text: z.string().max(activityFileBytes) };
const undoVersion = z.string().min(1).max(80);
const undoFile = z.strictObject({
  path: workspacePath,
  /** `none` is a file too large to have been copied. */
  effect: z.enum(['restore', 'delete', 'none']),
  /** What the file is now. An undo is refused if that has changed since it was shown. */
  version: undoVersion,
  added: z.int().nonnegative().optional(),
  removed: z.int().nonnegative().optional(),
  /** Changed by someone else since: the thread named, or else the person. */
  since: z.strictObject({ thread: z.string().max(120).optional() }).optional(),
});
export type UndoFile = z.infer<typeof undoFile>;
const message = z.string().trim().max(agentLimits.prompt);
/** The largest work a move carries, before encoding. */
export const movedWorkBytes = 6 * 1024 * 1024;
/** A thread and its uncommitted work, as one Mac hands it to another. */
const threadPackage = z.strictObject({
  title: z.string().min(1).max(120), provider: externalAgentProvider,
  /** The origin both Macs find the project by. */
  url: z.string().min(1).max(2048),
  commit: z.string().regex(/^([0-9a-f]{40}|[0-9a-f]{64})$/),
  bundle: z.string().min(1).max(Math.ceil(movedWorkBytes / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  turns: agentSessionSchema.shape.turns,
});

export const agentActions = {
  previewThreadMove: { args: z.strictObject({ sessionId: agentSessionId }), result: z.strictObject({ files: z.int().nonnegative() }) },
  exportThread: { args: z.strictObject({ sessionId: agentSessionId }), result: threadPackage },
  importThread: { args: z.strictObject({ thread: threadPackage }), result: agentSessionId.nullable() },
  settleMovedThread: { args: z.strictObject({ sessionId: agentSessionId, to: z.string().min(1).max(80), turns: z.int().positive() }), result: z.null() },
  /** To a paired Mac, or to this one from the paired Mac the thread is on. */
  moveThread: { args: z.strictObject({ sessionId: agentSessionId, machineId: z.uuid().optional() }), result: agentSessionId.nullable() },
  agentSnapshot: { args: z.undefined(), result: agentViewSchema },
  deleteAgentSession: { args: z.strictObject({ sessionId: agentSessionId }), result: z.null() },
  copyReplyCode: { args: z.strictObject({ code: z.string().max(agentLimits.copy) }), result: z.null() },
  openReplyLink: {
    args: z.strictObject({ url: z.string().max(2048).refine((value) => {
      const url = URL.parse(value);
      return !!url && (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
    }) }), result: z.null(),
  },
  readActivityFile: {
    args: z.strictObject({
      ...activityFileTarget, requestId: z.uuid(),
      diffLine: fileLine.max(activityDiffLineLimit).optional(),
    }),
    result: z.strictObject({ ...workspaceFile, line: fileLine.optional(), ancestors: workspaceAncestors }),
  },
  /** The bodies the window's view leaves out: of one tool call, or a whole turn's edit diffs without their input and output. */
  readTurnDetails: {
    args: z.strictObject({ ...turnTarget, toolCallId: toolCallId.optional(), requestId: z.uuid() }),
    result: z.strictObject({
      calls: z.array(toolCall.pick({ id: true, input: true, output: true, terminalOutput: true }).extend({
        diffs: z.array(fileDiff.pick({ path: true, before: true, after: true })).max(agentActivityLimits.files).optional(),
      })).max(agentActivityLimits.tools),
      turnDiff: z.string().max(agentActivityLimits.turnDiff).optional(),
    }),
  },
  readTurnImage: {
    args: z.strictObject({ ...turnTarget, path: toolPath, requestId: z.uuid() }),
    result: z.strictObject({
      dataUrl: z.string().max(Math.ceil(turnImageBytes / 3) * 4 + 64).regex(/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
    }),
  },
  readTurnVisual: {
    args: z.strictObject({ ...turnTarget, visualId: z.uuid(), requestId: z.uuid() }),
    result: z.strictObject({ html: z.string().max(appLimits.html), app: mcpApp.optional() }),
  },
  /** A picture a reply names in the thread's own folders. */
  readReplyImage: {
    args: z.strictObject({ sessionId: z.uuid(), path: toolPath, requestId: z.uuid() }),
    result: z.strictObject({
      dataUrl: z.string().max(Math.ceil(turnImageBytes / 3) * 4 + 64).regex(/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
    }),
  },
  /** A picture a reply names on the web, asked for by the person looking at it. */
  fetchReplyImage: {
    args: z.strictObject({ url: z.url({ protocol: /^https$/ }).max(2048), requestId: z.uuid() }),
    result: z.strictObject({
      dataUrl: z.string().max(Math.ceil(turnImageBytes / 3) * 4 + 64).regex(/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
    }),
  },
  setActivityDiffContext: {
    args: z.strictObject({
      ...activityFileTarget,
      change: z.strictObject({ type: z.literal('section'), key: diffContextKey, expanded: z.boolean() }),
    }),
    result: z.null(),
  },
  setActivityDiffPosition: {
    args: z.strictObject({
      ...activityFileTarget, view: z.enum(['unified', 'split']), scroll: diffScroll, change: selectedDiffChange.optional(),
    }),
    result: z.null(),
  },
  setActivityDisclosure: {
    args: z.strictObject({
      ...turnTarget,
      target: z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('activity') }),
        z.strictObject({ kind: z.literal('details'), toolCallId }),
        z.strictObject({ kind: z.literal('group'), toolCallId }),
        z.strictObject({ kind: z.literal('line'), toolCallId }),
      ]),
      open: z.boolean(),
    }),
    result: z.null(),
  },
  listWorkspaceDirectory: {
    args: z.strictObject({ scope: workspaceScope, directory: workspacePath.optional(), include: workspacePath.optional(), requestId: z.uuid() }),
    result: z.strictObject({ entries: z.array(workspaceEntry).max(workspaceDirectoryLimit + 1), limited: z.boolean() }),
  },
  readWorkspaceFile: {
    args: z.strictObject({ scope: workspaceScope, path: workspacePath, requestId: z.uuid() }),
    result: z.strictObject({ ...workspaceFile, ancestors: workspaceAncestors }),
  },
  searchWorkspaceFiles: {
    args: z.strictObject({ scope: workspaceScope, query: z.string().trim().min(1).max(256), requestId: z.uuid() }),
    result: z.strictObject({ entries: z.array(workspaceEntry).max(workspaceSearchLimits.results), limited: z.boolean() }),
  },
  readWorkspaceChanges: {
    /** `base` compares each of the thread's own checkouts with the branch it was made from. */
    args: z.strictObject({ scope: workspaceScope, base: z.literal(true).optional(), requestId: z.uuid() }),
    result: workspaceChanges,
  },
  setWorkspaceFilesState: {
    args: z.strictObject({
      sessionId: agentSessionId,
      open: workspaceFilesState.shape.open,
      tab: workspaceFilesState.shape.tab,
      tabs: workspaceFilesState.shape.tabs,
      treeHidden: workspaceFilesState.shape.treeHidden,
      width: workspaceFilesState.shape.width,
      expanded: workspaceFilesState.shape.expanded.optional(),
      file: workspaceSelection.optional(),
      /** The Files tab that `file` and `previewScroll` belong to. The first, when absent. */
      fileTab: z.enum(workspaceFilesTabs).optional(),
      treeScroll: workspaceScroll.optional(),
      treeWidthPercent: workspaceFilesState.shape.treeWidthPercent,
      previewScroll: z.strictObject({ path: workspacePath, scroll: workspaceScroll }).optional(),
      /** A file whose mark is null is unread again. */
      changes: z.strictObject({ source: changesSource,
        viewed: z.array(z.strictObject({ path: viewedChange.path, mark: viewedChange.mark.nullable() })).max(viewedChangesLimit).optional() }).optional(),
    }).refine((args) => Object.entries(args).some(([key, value]) => key !== 'sessionId' && value !== undefined)),
    result: z.null(),
  },
  searchConversations: {
    args: z.strictObject({ query: z.string().trim().min(1).max(conversationSearchLimits.query) }),
    result: z.array(z.strictObject({
      id: agentSessionId, title: z.string().min(1).max(120), snippet: z.string().max(conversationSearchLimits.snippet),
    })).max(conversationSearchLimits.results),
  },
  cachedAgentModels: {
    args: z.strictObject({ projectId: projectId.optional() }),
    result: z.strictObject({
      grok: agentModelPreviewSchema.optional(),
      codex: agentModelPreviewSchema.optional(),
      claude: agentModelPreviewSchema.optional(),
      cursor: agentModelPreviewSchema.optional(),
    }),
  },
  listAgentCommands: {
    args: z.strictObject({ provider: externalAgentProvider, requestId: z.uuid(), projectId: projectId.optional() }),
    result: z.array(agentCommand).max(agentCommandLimits.commands),
  },
  listAgentModels: { args: z.strictObject({ provider: externalAgentProvider, requestId: z.uuid(), projectId: projectId.optional(), machineId: z.uuid().optional() }), result: agentModelPreviewSchema },
  previewAgentModel: {
    args: z.strictObject({ provider: externalAgentProvider, modelId: modelId.optional(), scope: workspaceScope.optional(), requestId: z.uuid(), machineId: z.uuid().optional() }),
    result: agentModelConfigurationSchema.nullable(),
  },
  createAgentSession: {
    args: z.strictObject({
      provider: agentProvider, projectId: projectId.optional(),
      /** A paired Mac to start it on. */
      machineId: z.uuid().optional(),
      worktree: z.literal(true).optional(),
      /** Lets `cancel` stop it while its worktree is made and set up. */
      requestId: z.uuid().optional(),
      planMode: z.literal(true).optional(), firstPrompt: message.optional(), attachments: agentAttachments.optional(),
      modelId: modelId.optional(), modelSettings: agentModelSettings.optional(), access: accessLevel.optional(),
    }).refine((args) => !args.planMode || args.provider === 'codex' && Boolean(args.firstPrompt || args.attachments))
      .refine((args) => !(args.modelId || args.modelSettings) || (isExternalAgent(args.provider) && Boolean(args.firstPrompt || args.attachments)))
      .refine((args) => args.firstPrompt !== '' || Boolean(args.attachments))
      .refine((args) => !args.attachments || isExternalAgent(args.provider))
      .refine((args) => !args.access || isExternalAgent(args.provider))
      .refine((args) => !args.worktree || Boolean(args.projectId) && isExternalAgent(args.provider)),
    result: agentSessionId.nullable(),
  },
  forkAgentSession: {
    args: z.strictObject({ requestId: z.uuid(), sessionId: agentSessionId, turnId: z.uuid() }), result: agentSessionId,
  },
  resumeAgentSession: { args: z.strictObject({ sessionId: agentSessionId }), result: z.null() },
  sendAgentPrompt: {
    args: z.strictObject({
      sessionId: agentSessionId, prompt: message, attachments: agentAttachments.optional(),
      planMode: z.literal(true).optional(), scenario: mockScenario, fromTranscript: z.literal(true).optional(),
      /** Gives an agent new to the thread its conversation. The answer can take as long as a summary does. */
      includeConversation: z.literal(true).optional(), requestId: z.uuid().optional(),
    }).refine((args) => Boolean(args.prompt || args.attachments))
      .refine((args) => !args.includeConversation || Boolean(args.requestId) && !args.fromTranscript),
    result: z.null(),
  },
  /** Changes only what it names. A thread that is running or asking cannot be archived. */
  updateAgentSession: {
    args: z.strictObject({
      sessionId: agentSessionId, title: z.string().trim().min(1).max(120).optional(),
      pinned: z.boolean().optional(), archived: z.boolean().optional(), unread: z.boolean().optional(),
    }),
    result: z.null(),
  },
  setAgentAccess: { args: z.strictObject({ sessionId: agentSessionId, access: accessLevel }), result: z.null() },
  queueAgentPrompt: { args: z.strictObject({ sessionId: agentSessionId, prompt: z.string().trim().min(1).max(agentLimits.prompt).nullable() }), result: z.null() },
  setAgentModel: { args: z.strictObject({ sessionId: agentSessionId, modelId, modelSettings: agentModelSettings.optional() }), result: agentModelsSchema.nullable() },
  switchAgent: {
    args: z.strictObject({ sessionId: agentSessionId, provider: agentProvider, modelId: modelId.optional(), modelSettings: agentModelSettings.optional() })
      .refine((args) => !(args.modelId || args.modelSettings) || isExternalAgent(args.provider)),
    result: z.null(),
  },
  /** What going back to before a turn would do to each file it and the later ones changed. */
  previewUndo: { args: z.strictObject({ ...turnTarget, requestId: z.uuid() }), result: z.strictObject({
    files: z.array(undoFile).max(undoLimits.files),
    /** The title of a thread working in the same folder, which has to finish first. */
    busy: z.string().max(120).optional(),
  }) },
  undoTurns: {
    args: z.strictObject({ ...turnTarget, requestId: z.uuid(),
      files: z.array(z.strictObject({ path: workspacePath, version: undoVersion })).min(1).max(undoLimits.files) }),
    result: z.null(),
  },
  redoTurns: { args: z.strictObject({ sessionId: agentSessionId, requestId: z.uuid() }), result: z.null() },
  stopAgentWork: { args: z.strictObject({ sessionId: agentSessionId, workId: z.uuid() }), result: z.null() },
  steerAgentTurn: { args: z.strictObject({ ...turnTarget, prompt: message.min(1) }), result: z.null() },
  stopAgentTurn: { args: z.strictObject(turnTarget), result: z.null() },
  answerAgentQuestion: {
    /** `null` answers skips the questions. */
    args: z.strictObject({ ...turnTarget, questionId: z.uuid(), answers: agentAnswers.nullable() }),
    result: z.null(),
  },
  answerAgentApproval: {
    args: z.strictObject({ ...turnTarget, approvalId: z.uuid(), approve: z.boolean(), acceptEdits: z.literal(true).optional(),
      /** What to change about a plan, sent instead of starting on it. */
      note: message.min(1).optional() }),
    result: z.null(),
  },
};
