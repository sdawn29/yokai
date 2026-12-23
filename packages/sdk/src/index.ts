export const SDK_VERSION = 1;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonSchema = boolean | { [key: string]: Json };

export interface CommandContribution {
  id: string;
  title: string;
}

export interface ViewContribution extends CommandContribution {
  location: 'sidebar' | 'main' | 'pane';
  /** The icon of a pane tab. */
  icon?: 'branch' | 'gitlab';
}

export interface ToolContribution extends CommandContribution {
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  sideEffects: 'none' | 'read' | 'write';
  resultText?: { field: string; title: string };
}

export type ExtensionCredential =
  | { command: string; endpoint: string }
  | { tool: string; endpoint: string; accept: { json: string; text?: string } };

export interface ExtensionManifest {
  /** Whether it may ask the person's agents to review code. */
  reviews?: boolean;
  /** Whether it may ask the person's agents to write text from what it sends them. */
  writes?: boolean;
  sdkVersion: typeof SDK_VERSION;
  id: string;
  name: string;
  /** One line shown under its name. */
  description?: string;
  /** Its mark, from a fixed set. */
  icon?: 'github' | 'gitlab' | 'jira' | 'yokai';
  version: string;
  main: string;
  /** Program names the extension runs, such as `git`. It gets a PATH and HOME for them. */
  programs?: string[];
  credential?: ExtensionCredential;
  contributes: {
    commands: CommandContribution[];
    views: ViewContribution[];
    tools: ToolContribution[];
  };
}

export interface CommandResult {
  message: string;
}

export type ViewState = 'on' | 'off' | 'running' | 'attention' | 'failed';

export interface ViewAction {
  id: string;
  label: string;
  args?: Json;
  style?: 'primary' | 'secondary' | 'danger';
  /** Yokai asks this before calling the extension. A safeguard for the person, not a limit on the extension. */
  confirm?: { title: string; details: string[]; button: string };
  /** An https link to open. The extension is not called. */
  link?: string;
  /** Draws the button as its icon alone. */
  icon?: ViewIcon;
  /** Scrolls to the `text`, `list` or `field` with this id. The extension is not called. */
  jump?: string;
}

/** What pressing a row or a Back button does. */
export interface ViewPress {
  id: string;
  args?: Json;
}

export type ViewIcon = 'branch' | 'checks' | 'user' | 'folder' | 'refresh' | 'edit' | 'comment' | 'clock' | 'diff';

/** A few words with an icon, or with a state's own shape. */
export interface ViewFact {
  text: string;
  icon?: ViewIcon;
  state?: ViewState;
}

/** Something said about a row, such as a review finding. */
export interface ViewNote {
  id: string;
  title: string;
  facts?: ViewFact[];
  text?: string;
  /** Drawn only while the row's own diff is closed. */
  diff?: string;
  /** Present when the note can be ticked. Ticked notes are in `selected` under the list's id. */
  selected?: boolean;
  actions?: ViewAction[];
  /** A text area in place of the text. */
  field?: { id: string; label: string; value: string };
}

/** One comment of a thread. `sending` draws it as on its way. */
export interface ViewComment {
  author: string;
  time: string;
  text: string;
  markdown?: boolean;
  sending?: boolean;
}

export interface ViewRow {
  id: string;
  title: string;
  meta?: string;
  icon?: ViewIcon;
  status?: { text: string; state: ViewState };
  actions?: ViewAction[];
  selected?: boolean;
  /** `page` names the page the row leads to and its Back action, so both work while it loads. */
  open?: ViewPress & { page?: { title: string; back: string; link?: string } };
  lines?: { added: number; removed: number };
  /** Read under the row, for what does not fit beside the title. */
  text?: string;
  /** Drawn under the row. */
  diff?: string;
  /** Rows of one group stand together under its name. */
  group?: string;
  facts?: ViewFact[];
  notes?: ViewNote[];
}

export type ViewLeafBlock =
  | { type: 'text'; text: string; strong?: boolean; copy?: boolean; markdown?: boolean; icon?: ViewIcon; actions?: ViewAction[];
    /** The small heading of a group, or a line that steps back. */
    label?: boolean; quiet?: boolean; id?: string }
  | { type: 'heading'; title: string; description?: string; back?: ViewPress; link?: string; icon?: ViewIcon;
    /** A refresh button, and how old what is shown is. `at` is in milliseconds since 1970. */
    refresh?: { id: string; at?: number; busy?: boolean } }
  | { type: 'facts'; items: ViewFact[] }
  /** `diff` is the code it is about. `outdated` says it was made on code since changed. A resolved thread starts closed. */
  | { type: 'thread'; file?: string; line?: number; resolved?: boolean; diff?: string; outdated?: boolean; comments: ViewComment[] }
  | { type: 'branches'; source: string; target: string }
  | { type: 'comment'; author: string; time: string; file?: string; text: string; markdown?: boolean }
  | { type: 'status'; text: string; state: ViewState }
  | { type: 'notice'; tone: 'info' | 'caution' | 'danger'; title: string; text: string; actions?: ViewAction[] }
  | { type: 'loading'; text: string; bones?: 'text' | 'list' | 'comments' }
  | { type: 'empty'; title: string; description?: string; actions?: ViewAction[] }
  | { type: 'list'; id: string; label: string; selectable?: boolean; searchable?: boolean;
    /** Offers a tree of the rows, whose `meta` is their folder. */
    tree?: 'open' | 'closed'; rows: ViewRow[] }
  | {
    type: 'field'; id: string; label: string; kind: 'text' | 'textarea' | 'select' | 'switch' | 'segments' | 'tabs';
    value: string | boolean; options?: { value: string; label: string; suffix?: string; bones?: 'text' | 'list' | 'comments' }[]; changes?: boolean;
  }
  | { type: 'diff'; file: string; line?: number; text: string }
  | { type: 'actions'; actions: ViewAction[] }
  | { type: 'command'; commandId: string; label: string };

/** A step of the spacing scale, in pixels. */
export type ViewSpace = 0 | 4 | 8 | 12 | 16 | 24 | 32;

/** A `row` or `column` of blocks, at most three inside one another. */
export interface ViewContainerBlock {
  type: 'row' | 'column';
  blocks: (ViewLeafBlock | ViewContainerBlock)[];
  gap?: ViewSpace;
  padding?: ViewSpace;
  margin?: ViewSpace;
}

export type ViewBlock =
  | ViewLeafBlock
  | ViewContainerBlock
  /** Held at the foot of a pane or dialog. The last block. */
  | { type: 'footer'; text?: string; actions: ViewAction[] }
  | { type: 'columns'; main: (ViewLeafBlock | ViewContainerBlock)[]; side: (ViewLeafBlock | ViewContainerBlock)[] };

export interface ViewContent {
  blocks: ViewBlock[];
}

export interface ViewActionInput {
  id: string;
  args?: Json;
  values: Record<string, string | boolean>;
  selected: Record<string, string[]>;
}

export interface ViewActionResult {
  /** Added to the open thread's message box, and never sent. */
  draft?: string;
  message?: string;
  dialog?: { title: string; blocks: ViewBlock[] };
  close?: true;
  open?: string;
}

export interface Invocation {
  signal: AbortSignal;
}

export interface ViewInvocation extends Invocation {
  /** The first source folder of the open project or thread. */
  folder?: string;
}

export type ViewRender = (context: ViewInvocation) => Awaitable<ViewContent>;

export interface ViewHandlers {
  render: ViewRender;
  action(input: ViewActionInput, context: ViewInvocation): Awaitable<ViewActionResult>;
}

export interface CommandInvocation extends Invocation {
  getAuthenticatedJson(): Promise<Json>;
}

export interface ToolInvocation extends CommandInvocation {
  getAuthenticatedText(): Promise<string>;
}

type Awaitable<T> = T | Promise<T>;

export interface Disposable {
  dispose(): Awaitable<void>;
}

export interface ExtensionContext {
  /** The person's agents. Reviews need `"reviews": true` in the manifest, and Yokai asks each time; text needs `"writes": true`. */
  readonly agents: {
    list(): Promise<ReviewAgent[]>;
    /** Resolves when the review ends, which can take minutes. Do not await it inside a view action. */
    review(input: ReviewInput, signal: AbortSignal): Promise<ReviewResult>;
    /**
     * Text written from the instructions alone, with no tools and no code to read. At most 80,000 characters, within 60 seconds.
     * Yokai does not ask each time. Do not await it inside a view action.
     */
    write(input: { instructions: string }, signal: AbortSignal): Promise<string>;
  };
  readonly signal: AbortSignal;
  readonly commands: { register(id: string, handler: (context: CommandInvocation) => Awaitable<CommandResult>): void };
  readonly views: {
    register(id: string, handler: ViewRender | ViewHandlers): void;
    /** Says the view changed, so an open one renders again. */
    refresh(id: string): void;
  };
  readonly tools: { register(id: string, handler: (input: Json, context: ToolInvocation) => Awaitable<Json>): void };
  readonly subscriptions: Disposable[];
  readonly log: (message: string) => void;
}

/** One thing a review found. `file` is a path from the repository root. */
export interface ReviewFinding {
  level: 'high' | 'medium' | 'low';
  file: string;
  line?: number;
  title: string;
  comment: string;
}

/** An agent that can review. */
export interface ReviewAgent {
  id: string;
  label: string;
  /** The models it offers, when Yokai knows them. */
  models?: { id: string; label: string }[];
  /** The one the person chose for it, or its own default. */
  model?: string;
}

export interface ReviewInput {
  /** The project folder this view was given. */
  folder: string;
  /** A commit the folder's repository already holds. */
  commit: string;
  agent: string;
  /** One of the agent's `models`. Left out, it is the agent's `model`. */
  model?: string;
  /** What the change is: its title, description and diff. At most 80,000 characters. */
  instructions: string;
  /** Paths the change touches, for a model that cannot read the files itself. */
  changed: string[];
}

export interface ReviewResult {
  findings: ReviewFinding[];
  /** False when the model saw only the instructions and the changed files. */
  readCheckout: boolean;
}

export const extensionErrorCodes = ['INVALID_INPUT', 'INVALID_OUTPUT', 'BUSY'] as const;

export class ExtensionError extends Error {
  constructor(readonly code: typeof extensionErrorCodes[number], message: string) {
    super(message);
    this.name = 'YokaiExtensionError';
  }
}

export interface ExtensionModule {
  activate(context: ExtensionContext): Awaitable<void>;
  deactivate?(): Awaitable<void>;
}
