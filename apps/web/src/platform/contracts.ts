import type { Actions, AgentSnapshot, Json, Project, Workbench } from '@yokai/workbench-contract';

export interface RequestOptions {
  signal?: AbortSignal;
}

/** Shared feature-facing operations. The transport is chosen at startup. */
export interface WorkbenchClient {
  mode: 'desktop' | 'preview';
  settings: {
    get(): Promise<Actions['getSettings']['result']>;
    pickExecutable(args: Actions['pickAgentExecutable']['args']): Promise<Actions['pickAgentExecutable']['result']>;
    resetExecutable(args: Actions['resetAgentExecutable']['args']): Promise<Actions['resetAgentExecutable']['result']>;
    saveLocal(args: Actions['saveLocalProvider']['args']): Promise<Actions['saveLocalProvider']['result']>;
    restart(): Promise<null>;
  };
  projects: {
    list(): Promise<Project[]>;
    pickFolders(args: Actions['pickProjectFolders']['args']): Promise<Actions['pickProjectFolders']['result']>;
    add(args: Actions['addProject']['args']): Promise<Project>;
    remove(id: string): Promise<null>;
    listSkills(projectId: string, options?: RequestOptions): Promise<Actions['listProjectSkills']['result']>;
    readSkill(args: Omit<Actions['readProjectSkill']['args'], 'requestId'>, options?: RequestOptions): Promise<string>;
  };
  agents: {
    getSnapshot(): Promise<AgentSnapshot>;
    searchConversations(query: string): Promise<Actions['searchConversations']['result']>;
    listCursorModels(options?: RequestOptions): Promise<Actions['listCursorModels']['result']>;
    listAcpModels(provider: Actions['listAcpModels']['args']['provider'], projectId?: string, options?: RequestOptions): Promise<Actions['listAcpModels']['result']>;
    subscribe(listener: (snapshot: AgentSnapshot) => void): () => void;
    create(args: Actions['createAgentSession']['args']): Promise<string | null>;
    resume(args: Actions['resumeAgentSession']['args']): Promise<null>;
    send(args: Actions['sendAgentPrompt']['args']): Promise<null>;
    setModel(args: Actions['setAgentModel']['args']): Promise<null>;
    switchAgent(args: Actions['switchAgent']['args']): Promise<null>;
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
    updateCredential(args: Actions['updateExtensionCredential']['args']): Promise<Actions['updateExtensionCredential']['result']>;
    setEnabled(args: Actions['setEnabled']['args']): Promise<null>;
  };
  views: { get(id: string, options?: RequestOptions): Promise<Actions['view']['result']> };
  commands: { run(id: string, options?: RequestOptions): Promise<Actions['command']['result']> };
  tools: { run(args: { id: string; input: Json }, options?: RequestOptions): Promise<Json> };
}
