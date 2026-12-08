import type { Actions, Json, Workbench } from '@yokai/workbench-contract';

export interface RequestOptions {
  signal?: AbortSignal;
}

/** Shared feature-facing operations. The transport is chosen at startup. */
export interface WorkbenchClient {
  mode: 'desktop' | 'preview';
  workbench: {
    getSnapshot(options?: RequestOptions): Promise<Workbench>;
    subscribe(listener: (snapshot: Workbench) => void): () => void;
  };
  extensions: {
    addFolder(): Promise<null>;
    addExample(): Promise<null>;
    setEnabled(args: Actions['setEnabled']['args']): Promise<null>;
  };
  views: { get(id: string, options?: RequestOptions): Promise<Actions['view']['result']> };
  commands: { run(id: string, options?: RequestOptions): Promise<Actions['command']['result']> };
  tools: { run(args: { id: string; input: Json }, options?: RequestOptions): Promise<Json> };
}
