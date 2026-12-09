import type { Actions, AgentSnapshot, Json, Project, Workbench } from '@yokai/workbench-contract';

export interface RequestOptions {
  signal?: AbortSignal;
}

/** Shared feature-facing operations. The transport is chosen at startup. */
export interface WorkbenchClient {
  mode: 'desktop' | 'preview';
  projects: {
    list(): Promise<Project[]>;
    pickFolders(args: Actions['pickProjectFolders']['args']): Promise<Actions['pickProjectFolders']['result']>;
    add(args: Actions['addProject']['args']): Promise<Project>;
    remove(id: string): Promise<null>;
  };
  agents: {
    getSnapshot(): Promise<AgentSnapshot>;
    subscribe(listener: (snapshot: AgentSnapshot) => void): () => void;
    create(args: Actions['createAgentSession']['args']): Promise<string | null>;
    send(args: Actions['sendAgentPrompt']['args']): Promise<null>;
    stop(args: Actions['stopAgentTurn']['args']): Promise<null>;
    answer(args: Actions['answerAgentApproval']['args']): Promise<null>;
  };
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
