export const SDK_VERSION = 1;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonSchema = boolean | { [key: string]: Json };

export interface CommandContribution {
  id: string;
  title: string;
}

export interface ViewContribution extends CommandContribution {
  location: 'sidebar' | 'main';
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
  sdkVersion: typeof SDK_VERSION;
  id: string;
  name: string;
  version: string;
  main: string;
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

export interface ViewContent {
  blocks: (
    | { type: 'text'; text: string }
    | { type: 'command'; commandId: string; label: string }
  )[];
}

export interface Invocation {
  signal: AbortSignal;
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
  readonly signal: AbortSignal;
  readonly commands: { register(id: string, handler: (context: CommandInvocation) => Awaitable<CommandResult>): void };
  readonly views: { register(id: string, handler: (context: Invocation) => Awaitable<ViewContent>): void };
  readonly tools: { register(id: string, handler: (input: Json, context: ToolInvocation) => Awaitable<Json>): void };
  readonly subscriptions: Disposable[];
  readonly log: (message: string) => void;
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
