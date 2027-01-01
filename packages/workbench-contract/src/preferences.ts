import { z } from 'zod';
import { agentProvider, agentSessionId, externalAgentProvider } from './agents';
import { projectId, projectLimit } from './projects';
import { themePresets, themeSeed } from './theme';

/** What an agent is asked when it writes a commit message, unless the person has written their own. */
export const defaultCommitPrompt = 'Write a Git commit message for the changes below. Return only the subject line, in the imperative mood and under 72 characters. Omit secrets and personal details.';

/** What an agent is asked when it writes a pull request, unless the person has written their own. */
export const defaultRequestPrompt = 'Write the title and description of a pull request for the change below. Keep the description short and in Markdown.';

export const preferenceLimits = { commitPrompt: 4000, requestPrompt: 4000, branchPrefix: 40, fontName: 128, instructions: 4000, trustedFolders: 10_000, folderPath: 4096 } as const;

/** Full access is left out: it is chosen on a thread and never saved. */
export const defaultAccessLevel = z.enum(['ask', 'edit', 'auto']);
/** The editors a file can be opened in, besides the system's own. */
export const editorId = z.enum(['system', 'vscode', 'cursor', 'zed', 'windsurf', 'sublime', 'xcode']);
const notify = z.enum(['unfocused', 'always', 'never']);
const modelDefault = z.strictObject({ modelId: z.string().min(1).max(256), effort: z.string().min(1).max(256).optional() });
const projectOverride = z.strictObject({
  agent: agentProvider.optional(),
  access: defaultAccessLevel.optional(),
  planMode: z.boolean().optional(),
});

/** Whether a branch name can start with this: what `git check-ref-format` refuses, as far as a prefix can break it. */
export const isBranchPrefix = (prefix: string) => prefix.length <= preferenceLimits.branchPrefix
  && !/[\s~^:?*[\]\\\p{Cc}]|\.\.|\/\/|^[/-]|@\{|(^|\/)\.|\.lock\//u.test(prefix);

/** A font family as the system names it, or empty for the system's own. It goes into a style sheet between quotes. */
const fontName = z.string().max(preferenceLimits.fontName).regex(/^[^"\\\p{Cc}]*$/u);
const pixels = z.union([z.literal(12), z.literal(13), z.literal(14), z.literal(16)]);

const fields = {
  openOnLaunch: z.enum(['last', 'draft']),
  /** `last` keeps what the composer had, `none` is no project; otherwise a project ID. */
  newThreadProject: z.union([z.literal('last'), z.literal('none'), projectId]),
  keepAwake: z.boolean(),
  confirmQuit: z.boolean(),
  followUp: z.enum(['steer', 'queue']),
  threadTitles: z.enum(['generated', 'prompt']),
  confirmDelete: z.boolean(),
  theme: z.enum(['dark', 'light', 'system']),
  /** One theme for each mode, so Dark, Light and System each have theirs. */
  themes: z.strictObject({ dark: themeSeed, light: themeSeed }),
  textSize: z.enum(['small', 'default', 'large']),
  fadeReplies: z.boolean(),
  motion: z.enum(['system', 'reduced']),
  uiFont: fontName,
  codeFont: fontName,
  codeSize: pixels,
  conversationWidth: z.enum(['standard', 'wide', 'full']),
  messageTimes: z.enum(['hover', 'always']),
  timeFormat: z.enum(['age', 'clock']),
  /** Which lines of an agent's work start open. */
  activity: z.enum(['closed', 'running', 'open']),
  spelling: z.boolean(),
  doNotDisturb: z.boolean(),
  notifyDone: notify,
  notifyAsk: notify,
  notifySound: z.boolean(),
  dockBadge: z.boolean(),
  notifyUpdates: z.boolean(),
  /** Of Yokai itself. `notifyUpdates` is about agents. */
  checkAppUpdates: z.boolean(),
  agent: z.union([z.literal('last'), agentProvider]),
  planMode: z.boolean(),
  runIn: z.enum(['local', 'worktree']),
  models: z.partialRecord(externalAgentProvider, modelDefault),
  helperModel: z.enum(['thread', 'ollama', 'lmstudio']),
  access: defaultAccessLevel,
  approvalMinutes: z.union([z.literal(10), z.literal(30), z.literal(60)]),
  shareTools: z.boolean(),
  localTools: z.boolean(),
  instructions: z.string().max(preferenceLimits.instructions),
  /** Empty is the default prompt. */
  commitPrompt: z.string().max(preferenceLimits.commitPrompt),
  replyStyle: z.enum(['default', 'concise', 'detailed']),
  projects: z.record(projectId, projectOverride).refine((value) => Object.keys(value).length <= projectLimit),
  editor: editorId,
  wrapLines: z.boolean(),
  lineNumbers: z.boolean(),
  tabWidth: z.union([z.literal(2), z.literal(4), z.literal(8)]),
  terminalFontSize: pixels,
  terminalScrollback: z.union([z.literal(5000), z.literal(10_000), z.literal(50_000)]),
  terminalBlink: z.boolean(),
  terminalCursor: z.enum(['block', 'bar', 'underline']),
  terminalCopyOnSelect: z.boolean(),
  terminalOptionMeta: z.boolean(),
  /** What the branch of a new worktree starts with. */
  branchPrefix: z.string().refine(isBranchPrefix),
  branchSwitch: z.enum(['ask', 'bring', 'stash']),
  divergedPull: z.enum(['ask', 'rebase', 'merge']),
  /** Minutes between fetches for the open thread. 0 never fetches by itself. */
  fetchMinutes: z.union([z.literal(0), z.literal(5), z.literal(15), z.literal(60)]),
  changesOpen: z.enum(['uncommitted', 'turn']),
  includeNewFiles: z.boolean(),
  pushAfterCommit: z.boolean(),
  worktreeMerge: z.enum(['keep', 'squash']),
  removeMergedWorktree: z.boolean(),
  requestDraft: z.boolean(),
  /** The agent writes a request's title and description. */
  requestWrite: z.boolean(),
  /** Empty is the default prompt. */
  requestPrompt: z.string().max(preferenceLimits.requestPrompt),
  /** `default` is what the project does. */
  requestMethod: z.enum(['default', 'squash', 'merge', 'rebase']),
  requestDeleteBranch: z.boolean(),
};

export const preferencesSchema = z.strictObject(fields);
export type Preferences = z.infer<typeof preferencesSchema>;
export type DefaultAccessLevel = z.infer<typeof defaultAccessLevel>;
export type ProjectOverride = z.infer<typeof projectOverride>;
/** A change names only what it changes. */
export const preferencesPatch = preferencesSchema.partial();
export type PreferencesPatch = z.infer<typeof preferencesPatch>;

const pair = ({ dark, light }: (typeof themePresets)[number]) => ({ dark, light });

export const defaultPreferences: Preferences = {
  openOnLaunch: 'last', newThreadProject: 'last', keepAwake: true, confirmQuit: true, followUp: 'steer',
  threadTitles: 'generated', confirmDelete: true,
  theme: 'dark', themes: pair(themePresets[0]!), textSize: 'default', fadeReplies: true, motion: 'system',
  uiFont: '', codeFont: '', codeSize: 13, conversationWidth: 'standard', messageTimes: 'hover', timeFormat: 'age', activity: 'closed', spelling: true,
  doNotDisturb: false,
  notifyDone: 'unfocused', notifyAsk: 'unfocused', notifySound: false, dockBadge: true, notifyUpdates: true, checkAppUpdates: true,
  agent: 'last', planMode: false, runIn: 'local', models: {}, helperModel: 'thread',
  access: 'ask', approvalMinutes: 10, shareTools: true, localTools: true,
  instructions: '', commitPrompt: '', replyStyle: 'default', projects: {},
  editor: 'system', wrapLines: false, lineNumbers: true, tabWidth: 4, terminalFontSize: 13, terminalScrollback: 5000, terminalBlink: true,
  terminalCursor: 'block', terminalCopyOnSelect: false, terminalOptionMeta: false,
  branchPrefix: 'yokai/', branchSwitch: 'ask', divergedPull: 'ask', fetchMinutes: 0, changesOpen: 'uncommitted', includeNewFiles: false, pushAfterCommit: false,
  worktreeMerge: 'keep', removeMergedWorktree: true,
  requestDraft: false, requestWrite: true, requestPrompt: '', requestMethod: 'default', requestDeleteBranch: true,
};

/** Keeps every saved value that is still valid, so one bad field does not reset the rest. */
export function readPreferences(saved: unknown): Preferences {
  const source = saved && typeof saved === 'object' ? { ...saved } as Record<string, unknown> : {};
  // Before themes had colors of their own, a palette was saved by name.
  const named = themePresets.find(({ id }) => id === source.palette);
  if (named) source.themes ??= pair(named);
  return Object.fromEntries(Object.entries(fields).map(([key, schema]) => {
    const parsed = schema.safeParse(source[key]);
    return [key, parsed.success ? parsed.data : defaultPreferences[key as keyof Preferences]];
  })) as Preferences;
}

const count = z.strictObject({ count: z.number().int().nonnegative() }).nullable();
const folders = z.array(z.string().max(preferenceLimits.folderPath)).max(preferenceLimits.trustedFolders);
const scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('thread'), sessionId: agentSessionId }),
  z.strictObject({ kind: z.literal('project'), projectId }),
]);

export const preferenceActions = {
  getPreferences: { args: z.undefined(), result: preferencesSchema },
  setPreferences: { args: preferencesPatch, result: preferencesSchema },
  /** Asks first. Null when the person cancels. */
  resetPreferences: { args: z.undefined(), result: preferencesSchema.nullable() },
  listTrustedFolders: { args: z.undefined(), result: folders },
  revokeTrustedFolder: { args: z.strictObject({ folder: z.string().min(1).max(preferenceLimits.folderPath) }), result: folders },
  getAppInfo: {
    args: z.undefined(),
    result: z.strictObject({
      version: z.string().max(40),
      dataBytes: z.number().int().nonnegative(),
    }),
  },
  showFolder: { args: z.strictObject({ target: z.enum(['data', 'logs']) }), result: z.null() },
  exportThreads: { args: z.undefined(), result: count },
  deleteAllThreads: { args: z.undefined(), result: count },
  copyDiagnostics: { args: z.undefined(), result: z.null() },
  testNotification: { args: z.undefined(), result: z.null() },
  /** With no `path`, every folder of the scope. `editor` defaults to the saved one; `folder` shows it in the system's file manager. */
  openInEditor: { args: z.strictObject({ scope, path: z.string().min(1).max(preferenceLimits.folderPath).optional(), editor: z.union([editorId, z.literal('folder')]).optional() }), result: z.null() },
  /** The editors found on this computer, besides the system's own. */
  listEditors: { args: z.undefined(), result: z.array(z.strictObject({ id: editorId, /** The app's own icon as a PNG, when the system can give it. */ icon: z.string().startsWith('data:image/png;base64,').max(200_000).optional() })) },
};
