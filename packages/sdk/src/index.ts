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
}

export interface ExtensionManifest {
  sdkVersion: typeof SDK_VERSION;
  id: string;
  name: string;
  version: string;
  main: string;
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

type Awaitable<T> = T | Promise<T>;

export interface Disposable {
  dispose(): Awaitable<void>;
}

export interface ExtensionContext {
  readonly signal: AbortSignal;
  readonly commands: { register(id: string, handler: (context: Invocation) => Awaitable<CommandResult>): void };
  readonly views: { register(id: string, handler: (context: Invocation) => Awaitable<ViewContent>): void };
  readonly tools: { register(id: string, handler: (input: Json, context: Invocation) => Awaitable<Json>): void };
  readonly subscriptions: Disposable[];
  readonly log: (message: string) => void;
}

export interface ExtensionModule {
  activate(context: ExtensionContext): Awaitable<void>;
  deactivate?(): Awaitable<void>;
}
